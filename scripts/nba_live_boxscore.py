"""Pure helpers for matching official NBA live boxscores to ESPN events."""
from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo


def _truthy(value):
    return value is True or str(value).strip().lower() in {"1", "true", "yes"}


def canonical_tricode(value):
    """Normalize known ESPN/NBA abbreviation differences."""
    code = str(value or "").strip().upper()
    return {"WSH": "WAS"}.get(code, code)


def find_nba_game(scoreboard_payload, espn_event):
    """Match an NBA CDN scoreboard game to an ESPN event by both team tricodes."""
    scoreboard = scoreboard_payload.get("scoreboard", {}) if isinstance(scoreboard_payload, dict) else {}
    games = scoreboard.get("games", []) if isinstance(scoreboard, dict) else []
    competitions = espn_event.get("competitions", []) if isinstance(espn_event, dict) else []
    competitors = competitions[0].get("competitors", []) if competitions else []
    espn_codes = {canonical_tricode((row.get("team") or {}).get("abbreviation")) for row in competitors}
    espn_codes.discard("")
    if len(espn_codes) != 2:
        return None
    event_date = None
    raw_event_date = espn_event.get("date")
    if raw_event_date:
        try:
            parsed = datetime.fromisoformat(str(raw_event_date).replace("Z", "+00:00"))
            event_date = parsed.astimezone(ZoneInfo("America/New_York")).date()
        except (TypeError, ValueError):
            return None

    for game in games:
        home = canonical_tricode((game.get("homeTeam") or {}).get("teamTricode"))
        away = canonical_tricode((game.get("awayTeam") or {}).get("teamTricode"))
        if {home, away} != espn_codes or not game.get("gameId"):
            continue

        # NBA's gameDateEst is the local Eastern calendar date. ESPN's
        # timestamp is UTC, so convert it before comparing across midnight.
        raw_game_date = game.get("gameDateEst") or game.get("gameDate") or game.get("gameTimeUTC")
        if event_date is not None:
            if not raw_game_date:
                continue
            try:
                parsed_game_date = datetime.fromisoformat(str(raw_game_date).replace("Z", "+00:00"))
                if parsed_game_date.tzinfo is not None:
                    game_date = parsed_game_date.astimezone(ZoneInfo("America/New_York")).date()
                else:
                    game_date = parsed_game_date.date()
            except (TypeError, ValueError):
                try:
                    game_date = datetime.strptime(str(raw_game_date)[:10], "%Y-%m-%d").date()
                except ValueError:
                    continue
            if game_date != event_date:
                continue
        return game
    return None


def confirmed_starters_by_tricode(boxscore_payload):
    """Return exactly-five, explicitly marked starters from an NBA live boxscore."""
    game = boxscore_payload.get("game", {}) if isinstance(boxscore_payload, dict) else {}
    result = {}
    for side in ("homeTeam", "awayTeam"):
        team = game.get(side) or {}
        tricode = str(team.get("teamTricode") or "").upper()
        players = team.get("players") or []
        if not tricode or not isinstance(players, list):
            continue
        starters = []
        for player in players:
            if not isinstance(player, dict) or not _truthy(player.get("starter")):
                continue
            person_id = str(player.get("personId") or player.get("id") or "")
            name = player.get("name") or player.get("nameI")
            if person_id and name:
                starters.append({"id": person_id, "name": name, "position": player.get("position") or ""})
        unique = {row["id"]: row for row in starters}
        if len(unique) == 5:
            result[tricode] = list(unique.values())
    return result


def confirmed_starters_from_espn_summary(summary_payload):
    """Return exact-five ESPN boxscore starters using the explicit starter flag.

    Do not filter on the separate active flag: a player can have started and
    later become inactive (for example, after leaving the game injured).
    """
    boxscore = summary_payload.get("boxscore", {}) if isinstance(summary_payload, dict) else {}
    result = {}
    for group in boxscore.get("players", []) if isinstance(boxscore, dict) else []:
        team = group.get("team") or {}
        team_id = str(team.get("id") or "")
        if not team_id:
            continue
        starters = []
        for category in group.get("statistics", []) or []:
            for row in category.get("athletes", []) or []:
                if not _truthy(row.get("starter")):
                    continue
                athlete = row.get("athlete") or {}
                person_id = str(athlete.get("id") or "")
                name = athlete.get("displayName") or athlete.get("fullName")
                if not person_id or not name:
                    continue
                position = athlete.get("position") or {}
                if isinstance(position, dict):
                    position = position.get("abbreviation") or position.get("name") or ""
                starters.append({
                    "id": person_id,
                    "name": name,
                    "position": position,
                })
        unique = {row["id"]: row for row in starters}
        if len(starters) == 5 and len(unique) == 5:
            result[team_id] = list(unique.values())
    return result
