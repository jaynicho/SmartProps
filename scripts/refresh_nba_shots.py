#!/usr/bin/env python3
"""Shadow NBA Stats shot-chart collector.

Writes only to data/nba_shots_v2/. It never modifies the existing DunkAPI
cache. NBA Stats requests are paced, retried, validated, and atomically saved.
"""
from __future__ import annotations

import argparse
import json
import os
import random
import re
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "nba_shots_v2"
RAW_DIR = OUT_DIR / "raw"
NBA_FILE = ROOT / "data" / "nba.json"
ODDS_FILE = ROOT / "data" / "odds.json"
SEASON_TYPE = "Regular Season"
REQUIRED = {"LOC_X", "LOC_Y", "SHOT_MADE_FLAG", "SHOT_ZONE_BASIC"}
HEADERS = {
    "Host": "stats.nba.com",
    "User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                   "AppleWebKit/537.36 (KHTML, like Gecko) "
                   "Chrome/131.0.0.0 Safari/537.36"),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.nba.com/",
    "Origin": "https://www.nba.com",
    "Connection": "keep-alive",
}
ZONE_MAP = {
    "restricted area": "restricted_area",
    "in the paint (non-ra)": "paint",
    "in the paint": "paint",
    "mid-range": "midrange",
    "mid range": "midrange",
    "left corner 3": "corner_three",
    "right corner 3": "corner_three",
    "above the break 3": "above_break_three",
    "backcourt": "backcourt",
}


class ShotCacheValidationError(ValueError):
    """Raised when a shot payload is malformed or unsafe to cache."""


def norm(value: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(value or "").lower())


def validate_shot_payload(payload: Any, allow_empty_rows: bool = False) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise ShotCacheValidationError("NBA response must be an object.")
    headers, rows = payload.get("headers"), payload.get("rows")
    if not isinstance(headers, list) or not all(isinstance(x, str) for x in headers):
        raise ShotCacheValidationError("headers must be a list of strings.")
    if not isinstance(rows, list):
        raise ShotCacheValidationError("rows must be a list.")
    missing = REQUIRED - set(headers)
    if missing and rows:
        raise ShotCacheValidationError(f"Missing columns: {sorted(missing)}")
    if not rows and not allow_empty_rows:
        raise ShotCacheValidationError("Zero shot rows; refusing to replace cache.")
    for index, row in enumerate(rows):
        if not isinstance(row, dict):
            raise ShotCacheValidationError(f"Shot row {index} is not an object.")
        missing = REQUIRED - set(row)
        if missing:
            raise ShotCacheValidationError(f"Shot row {index} missing {sorted(missing)}.")
        flag = row["SHOT_MADE_FLAG"]
        if str(flag) not in ("0", "1") or isinstance(flag, bool):
            raise ShotCacheValidationError(f"Shot row {index} has invalid made flag {flag!r}.")
        for key in ("LOC_X", "LOC_Y"):
            try:
                value = float(row[key])
            except (TypeError, ValueError):
                raise ShotCacheValidationError(f"Shot row {index} has invalid {key}.")
            if not (-3000 <= value <= 3000):
                raise ShotCacheValidationError(f"Shot row {index} has out-of-range {key}.")
    return {"headers": headers, "rows": rows}


def atomic_write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", dir=path.parent,
            prefix=f".{path.stem}.", suffix=".tmp", delete=False
        ) as handle:
            temp_path = Path(handle.name)
            json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp_path, path)
        temp_path = None
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink(missing_ok=True)


def _zone_name(raw: Any) -> str:
    value = str(raw or "").strip().lower()
    return ZONE_MAP.get(value, re.sub(r"[^a-z0-9]+", "_", value).strip("_") or "unknown")


def _number(value: Any) -> float | None:
    try:
        result = float(value)
        return result if result == result else None
    except (TypeError, ValueError):
        return None


def build_smartprop_player_chart(name: str, player_id: str, team: str,
                                 season: int, payload: dict[str, Any],
                                 updated_at: str | None = None) -> dict[str, Any]:
    """Convert NBA ShotChartDetail rows to the current SmartProps court schema."""
    valid = validate_shot_payload(payload)
    grouped: dict[str, dict[str, float]] = {}
    shots = []
    for row in valid["rows"]:
        x_raw, y_raw = _number(row.get("LOC_X")), _number(row.get("LOC_Y"))
        if x_raw is None or y_raw is None:
            continue
        zone = _zone_name(row.get("SHOT_ZONE_BASIC"))
        made = int(str(row["SHOT_MADE_FLAG"]))
        shot_type = str(row.get("SHOT_TYPE") or "")
        points = 3 if "3PT" in shot_type.upper() or zone in ("corner_three", "above_break_three") else 2
        bucket = grouped.setdefault(zone, {"attempts": 0, "made": 0, "points": 0})
        bucket["attempts"] += 1
        bucket["made"] += made
        bucket["points"] += made * points
        # NBA LOC_X/LOC_Y are tenths of a foot; SmartProps court uses x=0..50
        # with the basket centered at x=25 and y=0.
        shots.append({
            "x": round(x_raw / 10 + 25, 2),
            "y": round(y_raw / 10, 2),
            "made": bool(made),
            "pts": points,
        })
    total = len(shots)
    if total == 0:
        raise ShotCacheValidationError("No usable coordinate rows in NBA shot data.")
    zones = []
    for zone, values in sorted(grouped.items()):
        attempts, made, points = int(values["attempts"]), int(values["made"]), int(values["points"])
        zones.append({
            "zone": zone,
            "attempts": attempts,
            "made": made,
            "pct": round(made / attempts, 3) if attempts else None,
            "points_per_shot": round(points / attempts, 3) if attempts else None,
            # NBA's raw endpoint does not provide a league-adjusted expected
            # value. Keep it explicitly null rather than inventing a baseline.
            "expected_points_per_shot": None,
            "expected_points_per_shot_point_in_time": None,
        })
    return {
        "player_id": str(player_id),
        "name": name,
        "team": team,
        "season": season,
        "source": "NBA Stats ShotChartDetail",
        "chart_updated_at": updated_at or datetime.now(timezone.utc).isoformat(),
        "zones": zones,
        "field_goal_attempts": total,
        "share": {z["zone"]: round(z["attempts"] / total, 4) for z in zones},
        "shots": shots[:3000],
        "shots_note": "NBA LOC_X/LOC_Y converted from tenths of a foot; x=0-50 ft, basket at (25, 0). Capped at 3,000 shots.",
    }


def select_slate_players(max_players: int = 8) -> list[dict[str, str]]:
    if not NBA_FILE.exists():
        raise RuntimeError("data/nba.json is missing; refresh the NBA roster first.")
    nba = json.loads(NBA_FILE.read_text(encoding="utf-8"))
    roster = nba.get("feeds", {}).get("rosters", {}).get("players", [])
    playing_teams = set()
    for event in nba.get("feeds", {}).get("scoreboard", {}).get("events", []):
        for competition in event.get("competitions", []):
            for competitor in competition.get("competitors", []):
                if competitor.get("team"):
                    playing_teams.add(norm(competitor["team"]))
    candidates = {norm(p.get("name")): p for p in roster
                  if p.get("name") and norm(p.get("team")) in playing_teams}
    counts: dict[str, int] = {}
    if ODDS_FILE.exists():
        odds = json.loads(ODDS_FILE.read_text(encoding="utf-8"))
        for event in odds.get("events", []):
            for outcome in event.get("outcomes", []):
                key = norm(outcome.get("player"))
                if key in candidates and str(outcome.get("side", "Over")).lower() == "over":
                    counts[key] = counts.get(key, 0) + 1
    ordered = sorted(candidates.values(),
                     key=lambda p: (-counts.get(norm(p.get("name")), 0), p.get("name", "")))
    return [{
        "name": p["name"], "player_id": str(p["id"]),
        "team": p.get("team", ""), "team_abbreviation": p.get("team_abbreviation", ""),
    } for p in ordered[:max_players]]


def fetch_nba_payload(player_id: int, season: str, timeout: int = 35) -> dict[str, Any]:
    try:
        from nba_api.stats.endpoints import shotchartdetail
    except ImportError as exc:
        raise RuntimeError("Install nba_api first: pip install nba_api") from exc
    endpoint = shotchartdetail.ShotChartDetail(
        team_id=0,
        player_id=player_id,
        season_nullable=season,
        season_type_all_star=SEASON_TYPE,
        context_measure_simple="FGA",
        headers=HEADERS,
        timeout=timeout,
    )
    result = endpoint.get_normalized_dict().get("Shot_Chart_Detail", [])
    if not result:
        raise ShotCacheValidationError("NBA Stats returned zero shots.")
    return {"headers": list(result[0].keys()), "rows": result}


def refresh_one(player: dict[str, str], season_year: int, max_retries: int = 3,
                refresh_after_days: int = 7, force: bool = False) -> dict[str, Any]:
    player_id = int(player["player_id"])
    season = f"{season_year}-{str(season_year + 1)[-2:]}"
    raw_file = RAW_DIR / f"p{player_id}_{season.replace('-', '_')}_regular_fga.json"
    chart_file = OUT_DIR / "players" / f"{player_id}.json"
    last_error = None
    if chart_file.exists() and not force:
        try:
            cached = json.loads(chart_file.read_text(encoding="utf-8"))
            stamp = datetime.fromisoformat(str(cached.get("chart_updated_at", "")).replace("Z", "+00:00"))
            age_seconds = (datetime.now(timezone.utc) - stamp).total_seconds()
            if cached.get("season") == season_year and age_seconds < refresh_after_days * 86400:
                return {"name": player["name"], "status": "fresh_cache",
                        "attempts": 0, "shots": cached.get("field_goal_attempts", 0)}
        except (ValueError, TypeError, json.JSONDecodeError):
            pass
    for attempt in range(1, max_retries + 1):
        try:
            payload = fetch_nba_payload(player_id, season)
            payload = validate_shot_payload(payload)
            stamp = datetime.now(timezone.utc).isoformat()
            chart = build_smartprop_player_chart(
                player["name"], str(player_id), player.get("team", ""),
                season_year, payload, stamp,
            )
            atomic_write_json(raw_file, payload)
            atomic_write_json(chart_file, chart)
            return {"name": player["name"], "status": "updated",
                    "attempts": attempt, "shots": chart["field_goal_attempts"]}
        except Exception as exc:
            last_error = exc
            if attempt < max_retries:
                delay = 2 ** (attempt - 1) * 1.5 + random.uniform(0.25, 0.85)
                print(f"Retry {attempt}/{max_retries} for {player['name']}: {exc}; wait {delay:.1f}s")
                time.sleep(delay)
    existing = chart_file.exists()
    return {"name": player["name"],
            "status": "preserved_cache" if existing else "failed_no_cache",
            "attempts": max_retries, "error": repr(last_error)}


def run(max_players: int = 8, season_year: int | None = None,
        player_names: list[str] | None = None, dry_run: bool = False,
        refresh_after_days: int = 7, force: bool = False) -> dict[str, Any]:
    season_year = season_year or (datetime.now(timezone.utc).year if datetime.now(timezone.utc).month >= 7
                                  else datetime.now(timezone.utc).year - 1)
    if player_names:
        try:
            from nba_api.stats.static import players as nba_players
        except ImportError as exc:
            raise RuntimeError("Install nba_api first: pip install nba_api") from exc
        selected = []
        for name in player_names[:max_players]:
            matches = nba_players.find_players_by_full_name(name)
            exact = [p for p in matches if norm(p.get("full_name")) == norm(name)]
            if not exact:
                raise RuntimeError(f"Could not find exact NBA player match for {name}.")
            selected.append({"name": name, "player_id": str(exact[0]["id"]), "team": ""})
    else:
        selected = select_slate_players(max_players)
        # data/nba.json is sourced from ESPN, so its player IDs are not NBA Stats IDs.
        # Resolve exact names through nba_api's official static player directory.
        try:
            from nba_api.stats.static import players as nba_players
        except ImportError as exc:
            raise RuntimeError("Install nba_api first: pip install nba_api") from exc
        for player in selected:
            matches = nba_players.find_players_by_full_name(player["name"])
            exact = [p for p in matches if norm(p.get("full_name")) == norm(player["name"])]
            if not exact:
                raise RuntimeError(f"Could not find exact NBA Stats player ID for {player['name']}.")
            player["player_id"] = str(exact[0]["id"])
    if not selected:
        raise RuntimeError("No active slate players matched the current roster and schedule.")
    season = f"{season_year}-{str(season_year + 1)[-2:]}"
    print(f"NBA Stats shadow refresh: {len(selected)} players | season {season}")
    print("Players: " + ", ".join(p["name"] for p in selected))
    if dry_run:
        return {"season": season, "selected": selected, "updated": 0, "dry_run": True}

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    old_path = OUT_DIR / "shotcharts.json"
    old = json.loads(old_path.read_text(encoding="utf-8")) if old_path.exists() else {}
    players_cache = dict(old.get("players", {}))
    results = []
    for index, player in enumerate(selected):
        if index:
            time.sleep(random.uniform(1.2, 2.4))
        result = refresh_one(player, season_year, refresh_after_days=refresh_after_days, force=force)
        results.append(result)
        if result["status"] == "updated":
            chart_file = OUT_DIR / "players" / f"{player['player_id']}.json"
            players_cache[player["player_id"]] = json.loads(chart_file.read_text(encoding="utf-8"))
    updated = sum(x["status"] == "updated" for x in results)
    if updated:
        atomic_write_json(old_path, {
            "source": "NBA Stats ShotChartDetail (shadow cache)",
            "updated_at": datetime.now(timezone.utc).isoformat(),
            "season": season_year,
            "players": players_cache,
            # Team defense remains sourced from the existing cache until a
            # separately validated opponent-team query is implemented.
            "teams": old.get("teams", {}),
            "schema_version": 1,
        })
    summary = {"season": season, "selected": selected, "results": results,
               "updated": updated, "cache_file": str(old_path)}
    print(json.dumps(summary, indent=2))
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max-players", type=int, default=8)
    parser.add_argument("--season-year", type=int, default=None,
                        help="Season start year; defaults to the current NBA season.")
    parser.add_argument("--player-names", default="",
                        help="Optional comma-separated exact NBA player names for a controlled test.")
    parser.add_argument("--dry-run", action="store_true", help="Select players without making NBA Stats requests.")
    parser.add_argument("--refresh-after-days", type=int, default=7)
    parser.add_argument("--force", action="store_true", help="Refresh even when a player chart is still fresh.")
    args = parser.parse_args()
    if not 1 <= args.max_players <= 10:
        raise SystemExit("--max-players must be between 1 and 10.")
    names = [x.strip() for x in args.player_names.split(",") if x.strip()] or None
    if not 1 <= args.refresh_after_days <= 30:
        raise SystemExit("--refresh-after-days must be between 1 and 30.")
    run(args.max_players, args.season_year, names, args.dry_run,
        args.refresh_after_days, args.force)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
