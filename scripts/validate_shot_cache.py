#!/usr/bin/env python3
"""Audit raw and normalized NBA Stats shadow shot-chart JSON before use."""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

RAW_REQUIRED = {"LOC_X", "LOC_Y", "SHOT_MADE_FLAG", "SHOT_ZONE_BASIC"}
ZONE_REQUIRED = {
    "zone", "attempts", "made", "pct", "points_per_shot",
    "expected_points_per_shot", "expected_points_per_shot_point_in_time",
}
SHOT_REQUIRED = {"x", "y", "made", "pts"}


class CacheAuditError(Exception):
    """Raised when a cached shot JSON file fails validation or freshness."""


def _freshness_timestamp(payload: dict[str, Any], path: Path) -> float:
    stamp = payload.get("chart_updated_at") or payload.get("updated_at")
    if stamp:
        try:
            return datetime.fromisoformat(str(stamp).replace("Z", "+00:00")).timestamp()
        except (TypeError, ValueError, OverflowError) as exc:
            raise CacheAuditError(f"Invalid chart timestamp: {stamp!r}") from exc
    # Raw ShotChartDetail files have no embedded metadata; use filesystem time.
    return path.stat().st_mtime


def _numeric(value: Any) -> bool:
    return not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value)


def validate_raw_payload(payload: dict[str, Any], allow_empty_rows: bool = False) -> int:
    headers, rows = payload.get("headers"), payload.get("rows")
    if not isinstance(headers, list) or not all(isinstance(h, str) for h in headers):
        raise CacheAuditError("'headers' must be a list of column-name strings.")
    if not isinstance(rows, list):
        raise CacheAuditError("'rows' must be a list.")
    missing = RAW_REQUIRED - set(headers)
    if missing:
        raise CacheAuditError(f"Missing required header columns: {sorted(missing)}")
    if not rows and not allow_empty_rows:
        raise CacheAuditError("Payload contains zero shot rows.")
    for idx, row in enumerate(rows):
        if not isinstance(row, dict):
            raise CacheAuditError(f"Row {idx} is not a JSON object.")
        missing = RAW_REQUIRED - set(row)
        if missing:
            raise CacheAuditError(f"Row {idx} missing fields: {sorted(missing)}")
        flag = row["SHOT_MADE_FLAG"]
        if isinstance(flag, bool) or str(flag) not in ("0", "1"):
            raise CacheAuditError(f"Row {idx} has invalid SHOT_MADE_FLAG={flag!r}.")
        for key in ("LOC_X", "LOC_Y"):
            value = row[key]
            if not _numeric(value) or not -3000 <= value <= 3000:
                raise CacheAuditError(f"Row {idx} has invalid {key}={value!r}.")
    return len(rows)


def validate_player_chart(payload: dict[str, Any]) -> int:
    for key in ("player_id", "name", "team", "season", "zones", "field_goal_attempts", "shots"):
        if key not in payload:
            raise CacheAuditError(f"Player chart missing '{key}'.")
    zones, shots = payload["zones"], payload["shots"]
    if not isinstance(zones, list) or not zones:
        raise CacheAuditError("'zones' must be a non-empty list.")
    if not isinstance(shots, list) or not shots:
        raise CacheAuditError("'shots' must be a non-empty list.")
    total_attempts = 0
    for idx, zone in enumerate(zones):
        if not isinstance(zone, dict) or not ZONE_REQUIRED.issubset(zone):
            raise CacheAuditError(f"Zone {idx} missing required zone fields.")
        attempts, made = zone["attempts"], zone["made"]
        if isinstance(attempts, bool) or not isinstance(attempts, int) or attempts <= 0:
            raise CacheAuditError(f"Zone {idx} has invalid attempts.")
        if isinstance(made, bool) or not isinstance(made, int) or not 0 <= made <= attempts:
            raise CacheAuditError(f"Zone {idx} has invalid made count.")
        for key in ("pct", "points_per_shot"):
            if not _numeric(zone[key]) or not 0 <= zone[key] <= 3:
                raise CacheAuditError(f"Zone {idx} has invalid {key}.")
        for key in ("expected_points_per_shot", "expected_points_per_shot_point_in_time"):
            if zone[key] is not None and (not _numeric(zone[key]) or not 0 <= zone[key] <= 3):
                raise CacheAuditError(f"Zone {idx} has invalid {key}.")
        total_attempts += attempts
    if payload["field_goal_attempts"] != total_attempts:
        raise CacheAuditError("field_goal_attempts does not equal summed zone attempts.")
    for idx, shot in enumerate(shots):
        if not isinstance(shot, dict) or not SHOT_REQUIRED.issubset(shot):
            raise CacheAuditError(f"Shot point {idx} missing required court fields.")
        if not _numeric(shot["x"]) or not 0 <= shot["x"] <= 50:
            raise CacheAuditError(f"Shot point {idx} has invalid x coordinate.")
        if not _numeric(shot["y"]) or not 0 <= shot["y"] <= 94:
            raise CacheAuditError(f"Shot point {idx} has invalid y coordinate.")
        if not isinstance(shot["made"], bool) or shot["pts"] not in (2, 3):
            raise CacheAuditError(f"Shot point {idx} has invalid made/pts values.")
    return total_attempts


def validate_file(file_path: Path, *, max_age_hours: float | None = None,
                  allow_empty_rows: bool = False, now_ts: float | None = None) -> dict[str, Any]:
    if not file_path.is_file():
        raise CacheAuditError("Not a regular file.")
    try:
        payload = json.loads(file_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise CacheAuditError(f"Invalid JSON syntax: {exc}") from exc
    except OSError as exc:
        raise CacheAuditError(f"Unreadable file: {exc}") from exc
    if not isinstance(payload, dict):
        raise CacheAuditError("Top-level JSON value must be an object.")

    # Aggregate index: validate its envelope and each embedded player chart.
    if "players" in payload and "source" in payload:
        if not isinstance(payload["players"], dict) or not payload["players"]:
            raise CacheAuditError("Aggregate 'players' must be a non-empty object.")
        rows = 0
        for player_id, chart in payload["players"].items():
            if not isinstance(chart, dict):
                raise CacheAuditError(f"Aggregate player {player_id} is not an object.")
            rows += validate_player_chart(chart)
        count = rows
        kind = "aggregate player charts"
    elif "headers" in payload or "rows" in payload:
        count = validate_raw_payload(payload, allow_empty_rows)
        kind = "raw shots"
    elif "zones" in payload or "shots" in payload:
        count = validate_player_chart(payload)
        kind = "court chart"
    else:
        raise CacheAuditError("Unrecognized JSON format (expected raw shots or SmartProps court chart).")

    if max_age_hours is not None:
        age_hours = ((time.time() if now_ts is None else now_ts) -
                     _freshness_timestamp(payload, file_path)) / 3600.0
        if age_hours < -1:
            raise CacheAuditError(f"Timestamp is {abs(age_hours):.1f}h in the future.")
        if age_hours > max_age_hours:
            raise CacheAuditError(
                f"Stale cache: age is {age_hours:.1f}h (> {max_age_hours:.1f}h limit)."
            )
    return {"file": str(file_path), "rows": count, "kind": kind}


def audit_cache_directory(cache_dir: Path, *, max_age_hours: float | None = None,
                          allow_empty_rows: bool = False,
                          require_non_empty_dir: bool = True) -> tuple[bool, list[str]]:
    messages: list[str] = []
    if not cache_dir.exists() or not cache_dir.is_dir():
        return False, [f"[FAIL] Cache directory does not exist: {cache_dir}"]
    # Recursive because the collector separates raw/, players/, and its aggregate index.
    files = sorted(p for p in cache_dir.rglob("*.json") if p.is_file())
    if not files:
        if require_non_empty_dir:
            return False, [f"[FAIL] No .json cache files found in: {cache_dir}"]
        return True, [f"[OK] No .json files in {cache_dir} (empty directory allowed)."]
    failures, total_rows = 0, 0
    for path in files:
        try:
            stats = validate_file(path, max_age_hours=max_age_hours,
                                  allow_empty_rows=allow_empty_rows)
            total_rows += stats["rows"]
            messages.append(f"[OK]   {path.relative_to(cache_dir)} ({stats['kind']}; {stats['rows']} rows/shots)")
        except CacheAuditError as exc:
            failures += 1
            messages.append(f"[FAIL] {path.relative_to(cache_dir)}: {exc}")
    messages.append(
        f"Summary: {len(files) - failures}/{len(files)} files valid, {total_rows} rows/shots."
    )
    return failures == 0, messages


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dir", type=Path, default=Path("data/nba_shots_v2"))
    parser.add_argument("--max-age-hours", type=float, default=48.0,
                        help="Fail when data is older than this; use 0 to disable.")
    parser.add_argument("--allow-empty-rows", action="store_true")
    parser.add_argument("--allow-empty-dir", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    max_age = None if args.max_age_hours <= 0 else args.max_age_hours
    ok, messages = audit_cache_directory(
        args.dir, max_age_hours=max_age, allow_empty_rows=args.allow_empty_rows,
        require_non_empty_dir=not args.allow_empty_dir,
    )
    print("\n".join(messages))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
