#!/usr/bin/env python3
"""Refresh SmartProp's FanDuel NBA player-prop board from PropLine.

The API key is read only from the PROPLINE_API_KEY environment variable.
One bulk request covers the NBA slate and stays within the free-tier quota.
"""
import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

API_KEY = os.getenv("PROPLINE_API_KEY", "").strip()
BASE = "https://api.prop-line.com/v1"
MARKET_ALIASES = {
    "player_points": "player_points_alternate",
    "player_rebounds": "player_rebounds_alternate",
    "player_assists": "player_assists_alternate",
    "player_threes": "player_threes_alternate",
    "player_steals": "player_steals_alternate",
    "player_blocks": "player_blocks_alternate",
    "player_turnovers": "player_turnovers_alternate",
    "player_points_rebounds": "player_points_rebounds_alternate",
    "player_points_assists": "player_points_assists_alternate",
    "player_rebounds_assists": "player_rebounds_assists_alternate",
    "player_points_rebounds_assists": "player_points_rebounds_assists_alternate",
    "player_double_double": "player_double_double_alternate",
    "player_triple_double": "player_triple_double_alternate",
}
OUT = Path("data/odds.json")


def fetch_board():
    params = urllib.parse.urlencode({
        "markets": ",".join(MARKET_ALIASES),
        "bookmakers": "fanduel",
        "includeLinks": "true",
    })
    request = urllib.request.Request(
        f"{BASE}/sports/basketball_nba/odds?{params}",
        headers={
            "X-API-Key": API_KEY,
            "Accept": "application/json",
            "Accept-Encoding": "gzip",
            "User-Agent": "SmartProp/1.0",
        },
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        raw = response.read()
        if response.headers.get("Content-Encoding") == "gzip":
            import gzip
            raw = gzip.decompress(raw)
        quota = {
            "daily_limit": response.headers.get("X-Daily-Limit"),
            "daily_used": response.headers.get("X-Daily-Used"),
            "daily_remaining": response.headers.get("X-Daily-Remaining"),
        }
        return json.loads(raw.decode("utf-8")), quota


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc).isoformat()
    if not API_KEY:
        payload = {
            "ok": False,
            "source": "PropLine",
            "provider": "PropLine",
            "updated_at": now,
            "error": "PROPLINE_API_KEY GitHub Actions secret is not configured.",
            "events": [],
        }
        OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(payload["error"])
        return

    response, quota = fetch_board()
    events = response if isinstance(response, list) else response.get("data", response.get("events", []))
    if isinstance(events, dict):
        events = events.get("events", [])

    collected = []
    for event in events or []:
        bookmakers = event.get("bookmakers", [])
        fanduel = next((b for b in bookmakers if b.get("key") == "fanduel"), None)
        outcomes = []
        for market in (fanduel or {}).get("markets", []):
            market_key = market.get("key")
            if market_key not in MARKET_ALIASES:
                continue
            for outcome in market.get("outcomes", []):
                # SmartProp is deliberately over-only. Never turn a missing
                # price or line into an estimate.
                if str(outcome.get("name", "")).lower() != "over":
                    continue
                if outcome.get("point") is None or outcome.get("price") is None:
                    continue
                outcomes.append({
                    "player": outcome.get("description") or outcome.get("player_name") or "",
                    "market": MARKET_ALIASES[market_key],
                    "provider_market": market_key,
                    "line": outcome["point"],
                    "odds": outcome["price"],
                    "side": "Over",
                    "line_type": market.get("line_type", "main"),
                    "last_update": market.get("last_update"),
                })
        collected.append({
            "id": str(event.get("id", "")),
            "home_team": event.get("home_team"),
            "away_team": event.get("away_team"),
            "commence_time": event.get("commence_time"),
            "bookmaker": "FanDuel",
            "bookmaker_link": fanduel.get("link") if fanduel else None,
            "outcomes": outcomes,
        })

    total = sum(len(event["outcomes"]) for event in collected)
    payload = {
        "ok": True,
        "source": "PropLine / FanDuel",
        "provider": "PropLine",
        "updated_at": now,
        "events_count": len(collected),
        "props_count": total,
        "markets_requested": list(MARKET_ALIASES),
        "quota": quota,
        "events": collected,
    }
    OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"PropLine returned {len(collected)} NBA events and {total} FanDuel over outcomes.")
    if not collected:
        raise SystemExit("PropLine returned no NBA events; refusing to report a successful data refresh.")


if __name__ == "__main__":
    main()
