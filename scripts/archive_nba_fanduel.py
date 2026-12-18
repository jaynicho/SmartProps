#!/usr/bin/env python3
"""Append verified FanDuel NBA P/R/A snapshots from PropLine.

This collector is deliberately standalone: it has no DunkAPI client or imports.
Only api.prop-line.com is permitted as an outbound host.
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

API_KEY = os.getenv("PROPLINE_API_KEY", "").strip()
BASE = "https://api.prop-line.com/v1/sports/basketball_nba/odds"
OUT_DIR = Path("data/archive/nba/fanduel")
ALLOWED_HOSTS = {"api.prop-line.com"}
MARKETS = {
    "player_points": "points",
    "player_rebounds": "rebounds",
    "player_assists": "assists",
}


def request_json(url):
    from urllib.parse import urlparse
    host = urlparse(url).hostname
    if "dunkapi" in url.lower() or host not in ALLOWED_HOSTS:
        raise SystemExit(f"Blocked outbound host: {host}")
    req = urllib.request.Request(
        url,
        headers={
            "X-API-Key": API_KEY,
            "Accept": "application/json",
            "Accept-Encoding": "gzip",
            "User-Agent": "SmartProps-Free-Archive/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=60) as response:
        raw = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            import gzip
            raw = gzip.decompress(raw)
        return json.loads(raw.decode("utf-8")), host


def norm(value):
    import unicodedata
    value = unicodedata.normalize("NFKD", str(value or ""))
    return "".join(
        ch for ch in value.lower()
        if ch.isalnum() and not unicodedata.combining(ch)
    )


def player_name_key(value):
    # PropLine may omit generational suffixes (e.g. "Jabari Smith").
    parts = norm(value).split()
    if parts and parts[-1] in {"jr", "sr", "ii", "iii", "iv"}:
        parts = parts[:-1]
    return "".join(parts)


def main():
    if not API_KEY:
        raise SystemExit("PROPLINE_API_KEY is missing; archive not changed.")
    params = urllib.parse.urlencode({
        "markets": ",".join(MARKETS),
        "bookmakers": "fanduel",
        "includeLinks": "true",
    })
    payload, host = request_json(f"{BASE}?{params}")
    events = payload if isinstance(payload, list) else payload.get("data", payload.get("events", []))
    if isinstance(events, dict):
        events = events.get("events", [])

    # Join PropLine player names to the existing free ESPN roster and season logs.
    # The roster schema lives at feeds.rosters.players (not a top-level players array).
    nba_path = Path("data/nba.json")
    roster_by_name = {}
    logs_by_name = {}
    team_abbr_by_name = {}
    if nba_path.exists():
        nba = json.loads(nba_path.read_text(encoding="utf-8"))
        feeds = nba.get("feeds", {})
        roster_players = feeds.get("rosters", {}).get("players", [])
        season_players = feeds.get("season_gamelogs", {}).get("players", [])
        teams = feeds.get("teams", {}).get("teams", [])
        for team_info in teams:
            abbr = team_info.get("abbreviation")
            if abbr:
                for team_label in (
                    team_info.get("displayName"),
                    team_info.get("name"),
                    team_info.get("location"),
                    team_info.get("nickname"),
                    team_info.get("shortDisplayName"),
                    abbr,
                ):
                    if team_label:
                        team_abbr_by_name[norm(team_label)] = abbr
        for p in roster_players:
            name_key = player_name_key(p.get("name"))
            if name_key:
                roster_by_name[name_key] = p
        for p in season_players:
            name_key = player_name_key(p.get("player"))
            if name_key:
                logs_by_name[name_key] = p

    def event_team_abbr(team_name):
        return team_abbr_by_name.get(norm(team_name))

    def player_identity(player_name, event):
        key = player_name_key(player_name)
        roster_player = roster_by_name.get(key, {})
        log_player = logs_by_name.get(key, {})
        player_id = roster_player.get("id") or log_player.get("player_id")
        player_team = (
            roster_player.get("team_abbreviation")
            or team_abbr_by_name.get(norm(roster_player.get("team")))
            or team_abbr_by_name.get(norm(log_player.get("team")))
        )
        home_name = event.get("home_team")
        away_name = event.get("away_team")
        home_abbr = event_team_abbr(home_name)
        away_abbr = event_team_abbr(away_name)
        # Provider team labels vary (e.g. "Los Angeles Clippers" vs ESPN
        # "LA Clippers"). Add only deterministic, well-known aliases.
        aliases = {
            "losangelesclippers": "LAC",
            "goldenstate": "GS",
            "goldenstatewarriors": "GS",
            "newyork": "NY",
            "newyorkknicks": "NY",
            "neworleans": "NO",
            "neworleanspelicans": "NO",
            "sanantonio": "SA",
            "sanantoniospurs": "SA",
            "utah": "UTAH",
            "washington": "WSH",
            "washingtonwizards": "WSH",
        }
        home_abbr = home_abbr or aliases.get(norm(home_name))
        away_abbr = away_abbr or aliases.get(norm(away_name))
        # Only attach matchup labels when the player's ESPN team is one of
        # the two teams in this exact PropLine event.
        if player_team == home_abbr and away_abbr:
            return str(player_id or "") or None, player_team, away_abbr
        if player_team == away_abbr and home_abbr:
            return str(player_id or "") or None, player_team, home_abbr
        return str(player_id or "") or None, None, None

    captured = datetime.now(timezone.utc)
    rows = []
    for event in events or []:
        commence = event.get("commence_time")
        if not commence:
            continue
        slate_date = datetime.fromisoformat(commence.replace("Z", "+00:00")).astimezone(
            ZoneInfo("America/Toronto")
        ).date().isoformat()
        fanduel = next(
            (b for b in event.get("bookmakers", []) if str(b.get("key", "")).lower() == "fanduel"),
            None,
        )
        if not fanduel:
            continue
        for market in fanduel.get("markets", []):
            market_key = str(market.get("key", "")).lower()
            if market_key not in MARKETS:
                continue
            for outcome in market.get("outcomes", []):
                if str(outcome.get("name", "")).lower() != "over":
                    continue
                if outcome.get("point") is None or outcome.get("price") is None:
                    continue
                player_name = outcome.get("description") or outcome.get("player_name") or ""
                player_id, team, opponent = player_identity(player_name, event)
                rows.append({
                    "player": player_name,
                    "player_id": player_id,
                    "team": team,
                    "opponent": opponent,
                    "market": MARKETS[market_key],
                    "line": float(outcome["point"]),
                    "over_odds": int(outcome["price"]),
                    "book": "fanduel",
                    "event_id": str(event.get("id") or ""),
                    "commence_time_utc": commence,
                    "line_updated_at": market.get("last_update"),
                })

    if not rows:
        raise SystemExit(
            f"No verified FanDuel P/R/A Over lines returned by PropLine. "
            f"No empty archive written. Hosts hit: [{host}]"
        )

    # Daily append-only JSONL: each collector run adds one immutable snapshot line.
    by_date = {}
    for event in events or []:
        commence = event.get("commence_time")
        if commence:
            d = datetime.fromisoformat(commence.replace("Z", "+00:00")).astimezone(
                ZoneInfo("America/Toronto")
            ).date().isoformat()
            by_date.setdefault(d, [])
    for row in rows:
        d = datetime.fromisoformat(row["commence_time_utc"].replace("Z", "+00:00")).astimezone(
            ZoneInfo("America/Toronto")
        ).date().isoformat()
        by_date.setdefault(d, []).append(row)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    written = []
    for slate_date, props in by_date.items():
        if not props:
            continue
        snapshot = {
            "captured_at_utc": captured.isoformat().replace("+00:00", "Z"),
            "source": "propline_fanduel_free",
            "sport": "nba",
            "slate_date": slate_date,
            "book": "fanduel",
            "props": props,
        }
        path = OUT_DIR / f"{slate_date}.jsonl"
        with path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(snapshot, separators=(",", ":")) + "\n")
        written.append(str(path))

    print(f"Hosts hit: [{host}]")
    print("DunkAPI outbound requests: 0 (blocked by host allowlist).")
    print(f"Verified FanDuel P/R/A Over props archived: {len(rows)}")
    print("Append-only snapshot files: " + ", ".join(sorted(set(written))))


if __name__ == "__main__":
    main()
