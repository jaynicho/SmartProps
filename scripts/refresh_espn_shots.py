#!/usr/bin/env python3
"""Build SmartProps player shot charts from ESPN NBA play-by-play.

This collector writes only data/nba_shots_v2/shotcharts.json. The existing
DunkAPI cache and live website are never modified by this script.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
NBA_FILE = ROOT / "data" / "nba.json"
ODDS_FILE = ROOT / "data" / "odds.json"
OUT_DIR = ROOT / "data" / "nba_shots_v2"
CACHE_FILE = OUT_DIR / "shotcharts.json"
BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
HEADERS = {"User-Agent": "Mozilla/5.0 SmartProps/1.0", "Accept": "application/json"}
MIN_PLAYER_SHOTS = 20


class EspnShotError(ValueError):
    """Raised when ESPN data cannot safely become a shot chart."""


def norm(value: Any) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(value or "").lower())


def atomic_write_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = None
    try:
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent,
                                         prefix=f".{path.stem}.", suffix=".tmp",
                                         delete=False) as handle:
            temp = Path(handle.name)
            json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp, path)
        temp = None
    finally:
        if temp and temp.exists():
            temp.unlink(missing_ok=True)


def fetch_json(url: str, timeout: int = 25, retries: int = 3) -> dict[str, Any]:
    last = None
    for attempt in range(retries):
        try:
            request = Request(url, headers=HEADERS)
            with urlopen(request, timeout=timeout) as response:
                data = json.loads(response.read().decode("utf-8"))
            if not isinstance(data, dict):
                raise EspnShotError(f"Expected JSON object from {url}")
            return data
        except (HTTPError, URLError, TimeoutError, json.JSONDecodeError, EspnShotError) as exc:
            last = exc
            if attempt + 1 < retries:
                time.sleep((1.5 * (2 ** attempt)) + random.uniform(0.1, 0.5))
    raise EspnShotError(f"ESPN request failed after {retries} attempts: {url}: {last}")


def select_slate_players(max_players: int = 8) -> list[dict[str, str]]:
    nba = json.loads(NBA_FILE.read_text(encoding="utf-8"))
    roster = nba.get("feeds", {}).get("rosters", {}).get("players", [])
    events = nba.get("feeds", {}).get("scoreboard", {}).get("events", [])
    active_teams = set()
    for event in events:
        for comp in event.get("competitions", []):
            for competitor in comp.get("competitors", []):
                if competitor.get("team"):
                    active_teams.add(norm(competitor["team"]))
    odds = json.loads(ODDS_FILE.read_text(encoding="utf-8")) if ODDS_FILE.exists() else {}
    prop_counts: dict[str, int] = {}
    for event in odds.get("events", []):
        for outcome in event.get("outcomes", []):
            key = norm(outcome.get("player"))
            if key and str(outcome.get("side", "Over")).lower() == "over":
                prop_counts[key] = prop_counts.get(key, 0) + 1
    candidates = [p for p in roster if p.get("name") and norm(p.get("team")) in active_teams]
    candidates.sort(key=lambda p: (-prop_counts.get(norm(p["name"]), 0), p["name"]))
    result = []
    seen = set()
    for player in candidates:
        key = norm(player["name"])
        if key in seen:
            continue
        seen.add(key)
        result.append({
            "name": player["name"], "player_id": str(player["id"]),
            "team": player.get("team", ""),
            "team_id": str(player.get("team_id", "")),
        })
        if len(result) >= max_players:
            break
    if not result:
        raise EspnShotError("No active slate players matched the current roster and scoreboard.")
    return result


def completed_game_ids(team_id: str, season_year: int, limit: int) -> list[str]:
    url = f"{BASE}/teams/{team_id}/schedule?season={season_year}"
    payload = fetch_json(url)
    events = payload.get("events", [])
    games = []
    for event in events:
        event_id = str(event.get("id") or "")
        competitions = event.get("competitions") or []
        status = (competitions[0].get("status", {}).get("type", {})
                  if competitions else {})
        if event_id and status.get("completed") is True:
            games.append((str(event.get("date") or ""), event_id))
    games.sort(reverse=True)
    return [game_id for _, game_id in games[:limit]]


def _field(obj: dict[str, Any], snake: str, camel: str | None = None) -> Any:
    """Read either parsed snake_case fields or raw ESPN camelCase fields."""
    if snake in obj:
        return obj[snake]
    if camel and camel in obj:
        return obj[camel]
    return None


def _as_number(value: Any) -> float | None:
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None


def _is_player_shot(play: dict[str, Any], player: dict[str, str]) -> bool:
    """Prefer ESPN participant ids when present; fall back to exact text prefix."""
    target_id = str(player["player_id"])
    participants = _field(play, "participants") or []
    if isinstance(participants, str):
        try:
            participants = json.loads(participants)
        except json.JSONDecodeError:
            participants = []
    found_ids = set()
    for participant in participants if isinstance(participants, list) else []:
        if not isinstance(participant, dict):
            continue
        athlete = participant.get("athlete") or participant.get("player") or {}
        if isinstance(athlete, dict) and athlete.get("id") is not None:
            found_ids.add(str(athlete["id"]))
        for key in ("athlete_id", "player_id", "id"):
            if participant.get(key) is not None:
                found_ids.add(str(participant[key]))
    if target_id in found_ids:
        return True
    text = str(_field(play, "text") or _field(play, "short_text", "shortText") or "")
    return norm(text[:len(player["name"])]) == norm(player["name"])


def extract_player_shots(summary: dict[str, Any], player: dict[str, str],
                         game_id: str) -> list[dict[str, Any]]:
    plays = summary.get("plays")
    if not isinstance(plays, list):
        raise EspnShotError(f"ESPN summary {game_id} has no plays array.")
    shots = []
    for play in plays:
        if not isinstance(play, dict) or not _field(play, "shooting_play", "shootingPlay"):
            continue
        text = str(_field(play, "text") or _field(play, "short_text", "shortText") or "")
        if re.search(r"free throw", text, re.I) or not _is_player_shot(play, player):
            continue
        coordinate = play.get("coordinate") or {}
        x = _as_number(_field(play, "coordinate_x", "coordinateX"))
        y = _as_number(_field(play, "coordinate_y", "coordinateY"))
        if isinstance(coordinate, dict):
            x = x if x is not None else _as_number(coordinate.get("x"))
            y = y if y is not None else _as_number(coordinate.get("y"))
        points = _as_number(_field(play, "points_attempted", "pointsAttempted"))
        if x is None or y is None or x < 0 or x > 50 or y < -2 or y > 35:
            continue
        if points not in (2, 3):
            continue
        # ESPN's fitted frame has the hoop at (25, 1), with y measured toward
        # half-court. Shift to the existing SmartProps/NBA baseline frame:
        # hoop at y=5.25, so y_baseline = ESPN_y + 4.25.
        shots.append({
            "x": round(x, 2), "y": round(y + 4.25, 2),
            "made": bool(_field(play, "scoring_play", "scoringPlay")),
            "pts": int(points), "game_id": str(game_id),
        })
    return shots


def zone_for_shot(x: float, y_baseline: float, points: int) -> str:
    hoop_y = 5.25
    distance = math.hypot(x - 25, y_baseline - hoop_y)
    if points == 3:
        return "corner_three" if x <= 3.5 or x >= 46.5 else "above_break_three"
    if distance <= 4:
        return "restricted_area"
    if distance <= 10:
        return "paint"
    return "midrange"


def build_player_chart(player: dict[str, str], shots: list[dict[str, Any]],
                       season_year: int, updated_at: str | None = None) -> dict[str, Any]:
    if len(shots) < MIN_PLAYER_SHOTS:
        raise EspnShotError(
            f"{player['name']} has only {len(shots)} located field-goal attempts; "
            f"need at least {MIN_PLAYER_SHOTS} to publish."
        )
    buckets: dict[str, dict[str, int]] = {}
    normalized_shots = []
    games = set()
    for shot in shots:
        x, y, points = float(shot["x"]), float(shot["y"]), int(shot["pts"])
        zone = zone_for_shot(x, y, points)
        made = bool(shot["made"])
        bucket = buckets.setdefault(zone, {"attempts": 0, "made": 0, "points": 0})
        bucket["attempts"] += 1
        bucket["made"] += int(made)
        bucket["points"] += int(made) * points
        games.add(str(shot.get("game_id", "")))
        normalized_shots.append({"x": x, "y": y, "made": made, "pts": points})
    zones = []
    for zone, value in sorted(buckets.items()):
        attempts = value["attempts"]
        zones.append({
            "zone": zone, "attempts": attempts, "made": value["made"],
            "pct": round(value["made"] / attempts, 3),
            "points_per_shot": round(value["points"] / attempts, 3),
            "expected_points_per_shot": None,
            "expected_points_per_shot_point_in_time": None,
        })
    return {
        "player_id": str(player["player_id"]), "name": player["name"],
        "team": player.get("team", ""), "season": season_year,
        "source": "ESPN NBA play-by-play",
        "chart_updated_at": updated_at or datetime.now(timezone.utc).isoformat(),
        "zones": zones, "field_goal_attempts": len(normalized_shots),
        "games_sampled": len(games),
        "share": {z["zone"]: round(z["attempts"] / len(normalized_shots), 4) for z in zones},
        "shots": normalized_shots[:3000],
        "shots_note": "ESPN play-by-play coordinates; y shifted 4.25 ft to match the SmartProps baseline court frame. Raw camelCase and parsed snake_case ESPN fields are supported.",
    }


def run(max_players: int = 8, games_per_team: int = 5,
        season_year: int | None = None, dry_run: bool = False) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    season_year = season_year or (now.year if now.month >= 7 else now.year - 1)
    if not 5 <= max_players <= 10:
        raise ValueError("--max-players must be between 5 and 10.")
    if not 1 <= games_per_team <= 10:
        raise ValueError("--games-per-team must be between 1 and 10.")
    players = select_slate_players(max_players)
    team_games: dict[str, list[str]] = {}
    for player in players:
        team_id = player.get("team_id")
        if not team_id:
            raise EspnShotError(f"Missing ESPN team id for {player['name']}.")
        if team_id not in team_games:
            team_games[team_id] = completed_game_ids(team_id, season_year, games_per_team)
    plan = {
        "source": "ESPN NBA Site API v2", "season": season_year,
        "players": [p["name"] for p in players],
        "teams": len(team_games),
        "unique_games": len(set(g for ids in team_games.values() for g in ids)),
        "games_per_team": games_per_team,
    }
    print(json.dumps({"preview": plan}, indent=2))
    if dry_run:
        return {"dry_run": True, **plan}

    game_ids = sorted(set(g for ids in team_games.values() for g in ids))
    summaries: dict[str, dict[str, Any]] = {}
    for index, game_id in enumerate(game_ids):
        if index:
            time.sleep(random.uniform(0.5, 1.0))
        summaries[game_id] = fetch_json(f"{BASE}/summary?event={game_id}")
    stamp = datetime.now(timezone.utc).isoformat()
    old = json.loads(CACHE_FILE.read_text(encoding="utf-8")) if CACHE_FILE.exists() else {}
    player_cache = dict(old.get("players", {}))
    results = []
    for player in players:
        relevant_games = team_games[player["team_id"]]
        shots = []
        for game_id in relevant_games:
            shots.extend(extract_player_shots(summaries[game_id], player, game_id))
        try:
            chart = build_player_chart(player, shots, season_year, stamp)
            player_cache[player["player_id"]] = chart
            results.append({"player": player["name"], "status": "updated",
                            "shots": len(shots), "games": chart["games_sampled"]})
        except EspnShotError as exc:
            results.append({"player": player["name"], "status": "preserved_old_cache",
                            "shots": len(shots), "reason": str(exc)})
    updated = sum(r["status"] == "updated" for r in results)
    if updated:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        atomic_write_json(CACHE_FILE, {
            "source": "ESPN NBA play-by-play (shadow cache)",
            "updated_at": stamp, "season": season_year,
            "players": player_cache, "teams": old.get("teams", {}),
            "schema_version": 1,
        })
    summary = {**plan, "results": results, "updated_players": updated,
               "cache_file": str(CACHE_FILE)}
    print(json.dumps(summary, indent=2))
    if not updated:
        raise EspnShotError("No player chart met the minimum sample; existing cache was left untouched.")
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--max-players", type=int, default=8)
    parser.add_argument("--games-per-team", type=int, default=5)
    parser.add_argument("--season-year", type=int)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    run(args.max_players, args.games_per_team, args.season_year, args.dry_run)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
