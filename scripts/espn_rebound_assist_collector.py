#!/usr/bin/env python3
"""Collect conservative ESPN assist and rebound event context.

Important: ESPN's shot coordinates describe the shot, not the passer's or
rebounder's physical location. Output fields explicitly identify them as
assisted-shot or missed-shot context; no player XY is fabricated.
"""
from __future__ import annotations

import argparse
import json
import re
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
from pathlib import Path
from typing import Any

try:
    from .espn_shot_collector import (
        BASE, EspnCollectorError, _athlete_names, _id_from_ref, _num,
        _participants, _shooter_id, classify_shot_zone, espn_to_nba_coords,
        fetch_json,
    )
except ImportError:
    from espn_shot_collector import (
        BASE, EspnCollectorError, _athlete_names, _id_from_ref, _num,
        _participants, _shooter_id, classify_shot_zone, espn_to_nba_coords,
        fetch_json,
    )

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_GAMES = ROOT / "data" / "nba_rebound_assist_v1" / "games"
DEFAULT_OUTPUT = ROOT / "data" / "rebound_assist_events.json"


def _play_type(play: dict[str, Any]) -> str:
    value = play.get("type") or {}
    if isinstance(value, dict):
        return str(value.get("text") or value.get("name") or "").strip()
    return str(value).strip()


def _period(play: dict[str, Any]) -> int | None:
    value = play.get("period") or {}
    if isinstance(value, dict):
        value = value.get("number")
    try:
        return int(value) if value is not None else None
    except (TypeError, ValueError):
        return None


def _clock(play: dict[str, Any]) -> str:
    value = play.get("clock") or {}
    if isinstance(value, dict):
        value = value.get("displayValue") or value.get("value") or ""
    return str(value)


def _play_coords(play: dict[str, Any]) -> tuple[float, float] | None:
    coord = play.get("coordinate") or {}
    x = _num(play.get("coordinate_x", coord.get("x") if isinstance(coord, dict) else None))
    y = _num(play.get("coordinate_y", coord.get("y") if isinstance(coord, dict) else None))
    if x is None or y is None or abs(x) > 100 or abs(y) > 100:
        return None
    return espn_to_nba_coords(x, y)


def _actor_id(play: dict[str, Any]) -> str:
    for participant in _participants(play):
        if not isinstance(participant, dict):
            continue
        athlete = participant.get("athlete") or participant.get("player") or {}
        pid = _id_from_ref(athlete)
        if not pid:
            pid = str(participant.get("athlete_id") or participant.get("player_id") or "")
        if pid:
            return pid
    return ""


def _assist_id(play: dict[str, Any], names: dict[str, str]) -> str:
    """Return an assister from ESPN's explicit participant slot or play text."""
    # ESPN NBA play participants are ordered: shooter first, assister second.
    # Accept the second participant only when their ID is present in this game's roster.
    participants = _participants(play)
    if len(participants) > 1 and isinstance(participants[1], dict):
        participant = participants[1]
        athlete = participant.get("athlete") or participant.get("player") or {}
        assister_id = _id_from_ref(athlete)
        if not assister_id:
            assister_id = str(participant.get("athlete_id") or participant.get("player_id") or "")
        if assister_id in names:
            return assister_id
    text = re.sub(r"\s+", " ", str(play.get("text") or play.get("shortText") or "")).casefold()
    for pid, name in names.items():
        label = re.escape(name.casefold())
        # ESPN feeds use several explicit forms, including:
        # "(Player Name assist: 1)", "(assisted by Player Name)",
        # and "assists: Player Name". Require a boundary after the full name.
        patterns = (
            rf"(?<![\w]){label}(?![\w])\s+assists?\s*:? ",
            rf"assists?\s*:?\s*{label}(?![\w])",
            rf"assisted by\s*:?\s*{label}(?![\w])",
            rf"assist by\s*:?\s*{label}(?![\w])",
        )
        if any(re.search(pattern, text) for pattern in patterns):
            return pid
    return ""


def parse_game_events(summary: dict[str, Any], game_date: str | None = None) -> list[dict[str, Any]]:
    header = summary.get("header") or {}
    competition = (header.get("competitions") or [{}])[0]
    game_id = str(header.get("id") or competition.get("id") or "")
    date_text = game_date or str(competition.get("date") or "")[:10]
    names = _athlete_names(summary)
    teams: dict[str, dict[str, str]] = {}
    competitors = competition.get("competitors") or []
    if len(competitors) == 2:
        first, second = (item.get("team") or {} for item in competitors)
        a, b = str(first.get("id") or ""), str(second.get("id") or "")
        teams[a] = {"team": str(first.get("abbreviation") or ""), "opp": str(second.get("abbreviation") or "")}
        teams[b] = {"team": str(second.get("abbreviation") or ""), "opp": str(first.get("abbreviation") or "")}

    output: list[dict[str, Any]] = []
    previous_miss: dict[str, Any] | None = None
    for index, play in enumerate(summary.get("plays") or []):
        if not isinstance(play, dict):
            continue
        kind = _play_type(play)
        text = str(play.get("text") or play.get("shortText") or "")
        if previous_miss and index != previous_miss["event_index"] + 1:
            previous_miss = None
        period = _period(play)
        team_id = str(play.get("team_id") or (play.get("team") or {}).get("id") or "")
        team = teams.get(team_id, {})
        coords = _play_coords(play)
        is_shot = bool(play.get("shootingPlay", play.get("shooting_play", False)))
        points = _num(play.get("points_attempted", play.get("pointsAttempted")))
        is_field_goal = is_shot and points in (2, 3) and "free throw" not in kind.casefold()

        if is_field_goal:
            made = bool(play.get("scoringPlay", play.get("scoring_play", False)))
            shooter_id = _shooter_id(play)
            if made:
                assister_id = _assist_id(play, names)
                if assister_id and shooter_id and assister_id != shooter_id:
                    x, y = coords if coords else (None, None)
                    is_three = points == 3
                    output.append({
                        "event_id": f"{game_id}:{index}:assist",
                        "event_type": "assist",
                        "game_id": game_id, "game_date": date_text,
                        "event_index": index, "period": period, "clock": _clock(play),
                        "player_id": assister_id, "player_name": names.get(assister_id, assister_id),
                        "teammate_id": shooter_id, "teammate_name": names.get(shooter_id, shooter_id),
                        "team": team.get("team", ""), "opponent": team.get("opp", ""),
                        "context_location": {"x": x, "y": y} if x is not None and y is not None else None,
                        "context_zone": classify_shot_zone(x, y, is_three) if x is not None and y is not None else None,
                        "location_semantics": "assisted_shot_location_not_passer_location",
                        "source_event_text": text, "source": "ESPN NBA Site API v2",
                    })
                previous_miss = None
            else:
                previous_miss = {
                    "game_id": game_id, "event_index": index, "period": period,
                    "clock": _clock(play), "shooter_id": shooter_id,
                    "shooter_name": names.get(shooter_id, shooter_id),
                    "coords": coords, "points": int(points),
                    "zone": classify_shot_zone(coords[0], coords[1], points == 3) if coords else None,
                }
            continue

        if "rebound" in kind.casefold() and "team rebound" not in kind.casefold():
            rebounder_id = _actor_id(play)
            if not rebounder_id:
                # Text-only fallback is permitted only for an exact roster-name match.
                folded = text.casefold()
                matches = [(pid, name) for pid, name in names.items() if folded.startswith(name.casefold())]
                if matches:
                    rebounder_id = max(matches, key=lambda item: len(item[1]))[0]
            if rebounder_id:
                miss = previous_miss if previous_miss and (
                    previous_miss.get("period") is None or period is None or previous_miss.get("period") == period
                ) else None
                output.append({
                    "event_id": f"{game_id}:{index}:rebound",
                    "event_type": "rebound",
                    "rebound_type": "offensive" if "offensive" in kind.casefold() else (
                        "defensive" if "defensive" in kind.casefold() else "unspecified"
                    ),
                    "game_id": game_id, "game_date": date_text,
                    "event_index": index, "period": period, "clock": _clock(play),
                    "player_id": rebounder_id, "player_name": names.get(rebounder_id, rebounder_id),
                    "team": team.get("team", ""), "opponent": team.get("opp", ""),
                    "missed_shot_context": ({
                        "shooter_id": miss["shooter_id"], "shooter_name": miss["shooter_name"],
                        "shot_zone": miss["zone"],
                        "shot_location": {"x": miss["coords"][0], "y": miss["coords"][1]} if miss["coords"] else None,
                        "shot_event_index": miss["event_index"],
                    } if miss else None),
                    "location_semantics": "missed_shot_context_not_rebounder_location",
                    "source_event_text": text, "source": "ESPN NBA Site API v2",
                })
            previous_miss = None
            continue

        # Do not carry a missed-shot link across unrelated game events.
        if previous_miss and (period is not None and previous_miss.get("period") is not None
                              and period != previous_miss["period"]):
            previous_miss = None

    return output


def collect(days: int = 7, games_dir: Path = DEFAULT_GAMES, output: Path = DEFAULT_OUTPUT) -> dict[str, Any]:
    if days < 1 or days > 30:
        raise ValueError("--days must be between 1 and 30")
    end = datetime.now(ZoneInfo("America/New_York")).date() - timedelta(days=1)
    game_files = 0
    for offset in range(days - 1, -1, -1):
        day = end - timedelta(days=offset)
        stamp = day.strftime("%Y%m%d")
        scoreboard = fetch_json(f"{BASE}/scoreboard?dates={stamp}")
        for event in scoreboard.get("events") or []:
            status = (event.get("status") or {}).get("type", {}).get("name", "")
            event_id = str(event.get("id") or "")
            if status != "STATUS_FINAL" or not event_id:
                continue
            summary = fetch_json(f"{BASE}/summary?event={event_id}")
            rows = parse_game_events(summary, game_date=day.isoformat())
            target = games_dir / f"game_{stamp}_{event_id}.json"
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps({
                "game_id": event_id, "game_date": day.isoformat(),
                "source": "ESPN NBA Site API v2", "events": rows,
            }, indent=2), encoding="utf-8")
            game_files += 1
            time.sleep(0.4)

    all_events = []
    for path in sorted(games_dir.glob("game_*.json")):
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            all_events.extend(payload.get("events") or [])
        except (OSError, json.JSONDecodeError):
            continue
    all_events.sort(key=lambda row: (row.get("game_date") or "", row.get("game_id") or "", row.get("event_index", -1)))
    result = {
        "source": "ESPN NBA Site API v2",
        "generated_at": datetime.now(ZoneInfo("UTC")).isoformat(timespec="seconds"),
        "coverage_note": "Assists require an explicitly labelled assister in the event text. Rebound locations are not available here; missed-shot locations are context only.",
        "game_files": len(list(games_dir.glob("game_*.json"))),
        "events": len(all_events),
        "assist_events": sum(row.get("event_type") == "assist" for row in all_events),
        "rebound_events": sum(row.get("event_type") == "rebound" for row in all_events),
        "rows": all_events,
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps({k: result[k] for k in ("game_files", "events", "assist_events", "rebound_events")}, indent=2))
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days", type=int, default=7)
    parser.add_argument("--games-dir", type=Path, default=DEFAULT_GAMES)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    collect(args.days, args.games_dir, args.output)


if __name__ == "__main__":
    main()
