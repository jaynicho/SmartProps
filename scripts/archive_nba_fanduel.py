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
    return "".join(ch for ch in str(value or "").lower() if ch.isalnum())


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

    # Use the already-collected ESPN roster/game-log snapshot only for team labels.
    nba_path = Path("data/nba.json")
    players_by_name = {}
    if nba_path.exists():
        nba = json.loads(nba_path.read_text(encoding="utf-8"))
        players_by_name = {norm(p.get("name")): p for p in nba.get("players", [])}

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
                player = players_by_name.get(norm(player_name), {})
                team = player.get("teamAbbreviation") or player.get("team") or None
                opponent = None
                if team:
                    home = event.get("home_team")
                    away = event.get("away_team")
                    team_norm = norm(team)
                    if team_norm in (norm(home), norm(away)):
                        opponent = away if team_norm == norm(home) else home
                    else:
                        # ESPN team abbreviations can differ from provider full names.
                        opponent = None
                rows.append({
                    "player": player_name,
                    "player_id": str(player.get("playerId") or "") or None,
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
