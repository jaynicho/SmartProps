#!/usr/bin/env python3
"""Render the current Toronto-date NBA slate into the static SmartProp homepage."""
from datetime import datetime
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo
import json

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "data" / "nba.json"
PAGE_PATH = ROOT / "index.html"
TORONTO = ZoneInfo("America/Toronto")

def main():
    if not DATA_PATH.exists() or not PAGE_PATH.exists():
        raise SystemExit("Missing data/nba.json or index.html")
    snapshot = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    page = PAGE_PATH.read_text(encoding="utf-8")
    feeds = snapshot.get("feeds", {})
    scoreboard = feeds.get("scoreboard", {})
    roster = feeds.get("rosters", {})
    recent_feed = feeds.get("player_logs", {})
    if not scoreboard.get("ok") or not roster.get("ok"):
        raise SystemExit("Cannot render homepage: scoreboard or roster feed is not healthy")

    slate_date = datetime.now(TORONTO).strftime("%A, %B %-d")
    scheduled_names = set()
    for event in scoreboard.get("events", []):
        for competition in event.get("competitions", []):
            for competitor in competition.get("competitors", []):
                name = competitor.get("team")
                if name:
                    scheduled_names.add(str(name).strip().casefold())

    players = roster.get("players", [])
    team_map = {}
    for player in players:
        team_id = str(player.get("team_id", ""))
        if team_id:
            team_map[team_id] = {
                "id": team_id,
                "name": player.get("team", "Unknown team"),
                "abbr": player.get("team_abbreviation", ""),
            }

    teams = sorted(
        (team for team in team_map.values()
         if team["name"].strip().casefold() in scheduled_names),
        key=lambda item: item["name"],
    )
    scheduled_ids = {team["id"] for team in teams}
    slate_players = [p for p in players if str(p.get("team_id", "")) in scheduled_ids]
    recent_by_id = {
        str(row.get("player_id")): row
        for row in recent_feed.get("players", [])
        if row.get("player_id") is not None
    }

    cards, options, rows = [], [], []
    for team in teams:
        tid = escape(team["id"], quote=True)
        abbr = escape(team["abbr"], quote=True)
        cards.append(
            f'<button type="button" class="roster-team-card" data-roster-team="{tid}">'
            f'<img loading="lazy" alt="" src="https://a.espncdn.com/i/teamlogos/nba/500/{abbr.lower()}.png">'
            f'<span>{abbr}</span></button>'
        )
        options.append(f'<option value="{tid}">{escape(team["name"])}</option>')

    for player in sorted(slate_players, key=lambda p: (p.get("team", ""), p.get("name", ""))):
        team_id = escape(str(player.get("team_id", "")), quote=True)
        name = escape(str(player.get("name", "Unknown player")))
        team_name = escape(str(player.get("team", "Unknown team")))
        abbr = escape(str(player.get("team_abbreviation", "")))
        position = escape(str(player.get("position") or ""))
        jersey = escape(str(player.get("jersey") or ""))
        searchable = escape((str(player.get("name", "")) + " " + str(player.get("team", ""))).lower(), quote=True)
        detail = " • ".join(v for v in (abbr, position, f"#{jersey}" if jersey else "") if v)
        recent = recent_by_id.get(str(player.get("id")))
        if recent:
            sample = int(recent.get("games_l5") or recent.get("games_sampled") or 0)
            stats = (
                f'{sample}-game avg: PTS {recent.get("points_l5", "—")} · '
                f'REB {recent.get("rebounds_l5", "—")} · AST {recent.get("assists_l5", "—")} · '
                f'MIN {recent.get("minutes_l5", "—")}'
            )
        else:
            stats = "Recent box-score sample unavailable"
        rows.append(
            f'<div class="roster-player" data-roster-player data-team="{team_id}" data-search="{searchable}">'
            f'<span>{name}</span><small>{detail}</small>'
            f'<small class="roster-player-stats">{escape(stats)}</small></div>'
        )

    empty = '<p class="muted">No NBA games scheduled for this date.</p>'
    replacements = {
        "<!--ROSTER_TEAM_GRID-->": "".join(cards) or empty,
        "<!--ROSTER_TEAM_OPTIONS-->": "".join(options),
        "<!--ROSTER_RESULTS-->": "".join(rows) or empty,
        "<!--ROSTER_SLATE_DATE-->": escape(slate_date),
    }
    for marker, value in replacements.items():
        if marker not in page:
            raise SystemExit(f"Homepage template marker missing: {marker}")
        page = page.replace(marker, value)
    PAGE_PATH.write_text(page, encoding="utf-8")
    remaining = [marker for marker in replacements if marker in page]
    if remaining:
        raise SystemExit(f"Unrendered homepage markers remain: {remaining}")
    print(f"Rendered {len(teams)} teams and {len(slate_players)} players for {slate_date}")

if __name__ == "__main__":
    main()
