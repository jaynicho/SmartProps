#!/usr/bin/env python3
"""Collect every located NBA field-goal attempt from ESPN game summaries.

ESPN's play coordinates are already fitted to a half-court frame (the hoop is
approximately x=25, y=1). Do not fold a 94-foot full court or scale the raw
coordinates as though they were tenths of a foot.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import tempfile
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; SmartProps/1.0)",
    "Accept": "application/json",
}
ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / "data" / "nba_shots_v2" / "games"

ZONES = (
    "Restricted Area",
    "In The Paint (Non-RA)",
    "Mid-Range",
    "Left Corner 3",
    "Right Corner 3",
    "Above the Break 3",
)


class EspnCollectorError(ValueError):
    pass


def fetch_json(url: str, timeout: int = 25, retries: int = 3) -> dict[str, Any]:
    last: Exception | None = None
    for attempt in range(retries):
        try:
            req = Request(url, headers=HEADERS)
            with urlopen(req, timeout=timeout) as response:
                payload = json.loads(response.read().decode("utf-8"))
            if not isinstance(payload, dict):
                raise EspnCollectorError(f"Expected JSON object: {url}")
            return payload
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError,
                EspnCollectorError) as exc:
            last = exc
            if attempt + 1 < retries:
                time.sleep(1.2 * (2 ** attempt) + random.uniform(0.1, 0.5))
    raise EspnCollectorError(f"ESPN request failed after {retries} attempts: {url}: {last}")


def atomic_write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            "w", encoding="utf-8", dir=path.parent,
            prefix=f".{path.stem}.", suffix=".tmp", delete=False
        ) as handle:
            temp = Path(handle.name)
            json.dump(payload, handle, ensure_ascii=False, indent=2)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp, path)
        temp = None
    finally:
        if temp and temp.exists():
            temp.unlink(missing_ok=True)


def default_game_date() -> str:
    # At the morning refresh, collect the previous Eastern calendar day.
    today_et = datetime.now(ZoneInfo("America/New_York")).date()
    return (today_et - timedelta(days=1)).strftime("%Y%m%d")


def _num(value: Any) -> float | None:
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None


def _id_from_ref(value: Any) -> str:
    if isinstance(value, dict):
        if value.get("id") is not None:
            return str(value["id"])
        ref = value.get("$ref") or value.get("ref")
        if ref:
            match = re.search(r"/athletes/(\d+)", str(ref))
            if match:
                return match.group(1)
    return ""


def _participants(play: dict[str, Any]) -> list[dict[str, Any]]:
    value = play.get("participants") or []
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError:
            return []
    return value if isinstance(value, list) else []


def _shooter_id(play: dict[str, Any]) -> str:
    # ESPN participants are ordered; participant 1 is the shooter on a shot.
    for participant in _participants(play):
        if not isinstance(participant, dict):
            continue
        athlete = participant.get("athlete") or participant.get("player") or {}
        athlete_id = _id_from_ref(athlete)
        if not athlete_id:
            athlete_id = str(participant.get("athlete_id") or participant.get("player_id") or "")
        if athlete_id:
            return athlete_id
    return ""


def _athlete_names(summary: dict[str, Any]) -> dict[str, str]:
    names: dict[str, str] = {}
    for team_block in (summary.get("boxscore") or {}).get("players", []):
        for group in team_block.get("statistics", []):
            for athlete in group.get("athletes", []):
                info = athlete.get("athlete") or {}
                athlete_id = _id_from_ref(info)
                name = info.get("displayName") or info.get("fullName")
                if athlete_id and name:
                    names[athlete_id] = str(name)
    return names


def espn_to_nba_coords(espn_x: float, espn_y: float) -> tuple[float, float]:
    """Return tenths-of-a-foot coordinates with the hoop centered at (0, 0)."""
    return round((espn_x - 25.0) * 10.0, 1), round((espn_y - 1.0) * 10.0, 1)


def classify_shot_zone(loc_x: float, loc_y: float, is_three: bool) -> str:
    distance = math.hypot(loc_x, loc_y) / 10.0
    if not is_three:
        if distance <= 4.0:
            return "Restricted Area"
        if abs(loc_x) <= 80.0 and loc_y <= 142.5:
            return "In The Paint (Non-RA)"
        return "Mid-Range"
    if loc_y <= 92.5:
        return "Left Corner 3" if loc_x < 0 else "Right Corner 3"
    return "Above the Break 3"


def parse_game_shots(summary: dict[str, Any], game_date_override: str | None = None) -> list[dict[str, Any]]:
    header = summary.get("header") or {}
    competition = (header.get("competitions") or [{}])[0]
    game_id = str(header.get("id") or competition.get("id") or "")
    game_date = game_date_override or str(competition.get("date") or "")[:10]
    competitors = competition.get("competitors") or []
    teams: dict[str, dict[str, str]] = {}
    if len(competitors) == 2:
        first, second = (item.get("team") or {} for item in competitors)
        id_a, id_b = str(first.get("id") or ""), str(second.get("id") or "")
        teams[id_a] = {"team": first.get("abbreviation", ""), "opp": second.get("abbreviation", "")}
        teams[id_b] = {"team": second.get("abbreviation", ""), "opp": first.get("abbreviation", "")}

    athlete_names = _athlete_names(summary)
    rows: list[dict[str, Any]] = []
    for play in summary.get("plays") or []:
        if not isinstance(play, dict) or not play.get("shootingPlay", play.get("shooting_play", False)):
            continue
        play_type = play.get("type") or {}
        type_text = play_type.get("text", "") if isinstance(play_type, dict) else str(play.get("type_text") or "")
        if "free throw" in str(type_text).lower():
            continue
        coord = play.get("coordinate") or {}
        raw_x = _num(play.get("coordinate_x", coord.get("x") if isinstance(coord, dict) else None))
        raw_y = _num(play.get("coordinate_y", coord.get("y") if isinstance(coord, dict) else None))
        # ESPN uses huge negative sentinels when location is unavailable.
        if raw_x is None or raw_y is None or abs(raw_x) > 100 or abs(raw_y) > 100:
            continue
        points = _num(play.get("points_attempted", play.get("pointsAttempted")))
        if points not in (2, 3):
            continue
        shooter = _shooter_id(play)
        if not shooter:
            continue
        loc_x, loc_y = espn_to_nba_coords(raw_x, raw_y)
        is_three = points == 3
        meta = teams.get(str(play.get("team_id") or (play.get("team") or {}).get("id") or ""), {})
        made = bool(play.get("scoringPlay", play.get("scoring_play", False)))
        rows.append({
            "GAME_ID": game_id,
            "GAME_DATE": game_date,
            "PLAYER_ID": shooter,
            "PLAYER_NAME": athlete_names.get(shooter, shooter),
            "TEAM": meta.get("team", ""),
            "OPP_TEAM": meta.get("opp", ""),
            "LOC_X": loc_x,
            "LOC_Y": loc_y,
            "SHOT_DISTANCE": round(math.hypot(loc_x, loc_y) / 10.0, 1),
            "SHOT_ZONE_BASIC": classify_shot_zone(loc_x, loc_y, is_three),
            "SHOT_MADE_FLAG": 1 if made else 0,
            "ACTION_TYPE": str(type_text or "Field Goal Attempt"),
            "POINTS_ATTEMPTED": int(points),
        })
    return rows


def collect_date_games(game_date: str, out_dir: Path = DEFAULT_OUT) -> dict[str, Any]:
    if not re.fullmatch(r"\d{8}", game_date):
        raise ValueError("Date must use YYYYMMDD.")
    scoreboard = fetch_json(f"{BASE}/scoreboard?dates={game_date}")
    events = scoreboard.get("events") or []
    saved, skipped = [], []
    for event in events:
        status = (event.get("status") or {}).get("type", {}).get("name", "")
        if status != "STATUS_FINAL":
            continue
        event_id = str(event.get("id") or "")
        if not event_id:
            continue
        target = out_dir / f"game_{game_date}_{event_id}.json"
        if target.exists():
            skipped.append({"game_id": event_id, "reason": "Already cached."})
            continue
        time.sleep(random.uniform(0.5, 1.0))
        summary = fetch_json(f"{BASE}/summary?event={event_id}")
        rows = parse_game_shots(summary, game_date_override=f"{game_date[:4]}-{game_date[4:6]}-{game_date[6:8]}")
        if not rows:
            skipped.append({"game_id": event_id, "reason": "No located field-goal attempts with shooter IDs."})
            continue
        atomic_write_json(target, {"headers": list(rows[0]), "rows": rows,
                                   "game_id": event_id, "game_date": f"{game_date[:4]}-{game_date[4:6]}-{game_date[6:8]}",
                                   "source": "ESPN NBA Site API v2"})
        saved.append({"game_id": event_id, "shots": len(rows), "file": str(target)})
    result = {"date": game_date, "final_games_seen": sum(
        1 for e in events if (e.get("status") or {}).get("type", {}).get("name") == "STATUS_FINAL"
    ), "saved_games": saved, "skipped_games": skipped}
    if result["final_games_seen"] and not saved and not any(x["reason"] == "Already cached." for x in skipped):
        raise EspnCollectorError(f"No game files were saved: {json.dumps(result)}")
    print(json.dumps(result, indent=2))
    return result


def collect_recent_days(days: int, out_dir: Path = DEFAULT_OUT) -> list[dict[str, Any]]:
    if days < 1 or days > 30:
        raise ValueError("--days must be between 1 and 30.")
    end = datetime.strptime(default_game_date(), "%Y%m%d").date()
    results = []
    for offset in range(days - 1, -1, -1):
        date_text = (end - timedelta(days=offset)).strftime("%Y%m%d")
        results.append(collect_date_games(date_text, out_dir))
    print(json.dumps({
        "backfill_summary": {
            "days_checked": days,
            "games_saved": sum(len(x["saved_games"]) for x in results),
            "shots_saved": sum(sum(g["shots"] for g in x["saved_games"]) for x in results),
        }
    }, indent=2))
    return results


def collect_date_range(start_date: str, end_date: str | None = None,
                       out_dir: Path = DEFAULT_OUT) -> list[dict[str, Any]]:
    """Backfill every calendar day in a season range; existing game files are retained."""
    if not re.fullmatch(r"\\d{8}", start_date):
        raise ValueError("Start date must use YYYYMMDD.")
    start = datetime.strptime(start_date, "%Y%m%d").date()
    end = datetime.strptime(end_date, "%Y%m%d").date() if end_date else datetime.strptime(default_game_date(), "%Y%m%d").date()
    if end < start:
        raise ValueError("End date must be on or after start date.")
    if (end - start).days > 200:
        raise ValueError("Refusing to scan more than 201 calendar days in one run.")
    results=[]
    cursor=start
    while cursor <= end:
        date_text=cursor.strftime("%Y%m%d")
        results.append(collect_date_games(date_text,out_dir))
        cursor += timedelta(days=1)
    summary={"start":start.strftime("%Y%m%d"),"end":end.strftime("%Y%m%d"),
             "days_checked":len(results),
             "games_saved":sum(len(x["saved_games"]) for x in results),
             "shots_saved":sum(sum(g["shots"] for g in x["saved_games"]) for x in results),
             "already_cached":sum(sum(1 for g in x["skipped_games"] if g["reason"]=="Already cached.") for x in results)}
    print(json.dumps({"season_backfill_summary":summary},indent=2))
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", default=None, help="Single Eastern calendar date, YYYYMMDD")
    parser.add_argument("--days", type=int, default=7, help="Backfill this many days ending yesterday ET (1-30)")
    parser.add_argument("--season-to-date", action="store_true", help="Backfill from season start through yesterday ET")
    parser.add_argument("--season-start", default="20261001", help="Season start date YYYYMMDD (default: 2026-10-01)")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()
    if args.date:
        collect_date_games(args.date, args.out_dir)
    elif args.season_to_date:
        collect_date_range(args.season_start, out_dir=args.out_dir)
    else:
        collect_recent_days(args.days, args.out_dir)


if __name__ == "__main__":
    main()
