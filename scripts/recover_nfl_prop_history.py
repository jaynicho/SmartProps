#!/usr/bin/env python3
"""Recover one completed NFL game's archived FanDuel closing player props."""
import json
import os
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

API = "https://mcp.endzoneapi.com/v1/get_player_props"
KEY = os.getenv("ENDZONEAPI_API_KEY", "").strip()
GAME_ID = os.getenv("ENDZONE_GAME_ID", "").strip()
OUT = Path("public/data/nfl-player-props.json")
SLATE = Path("public/data/nfl-analytics.json")
MARKETS = {
    "player_rush_yds": "rushingYards",
    "player_reception_yds": "receivingYards",
    "player_receptions": "receptions",
}

def main():
    if not KEY or not GAME_ID:
        raise SystemExit("ENDZONEAPI_API_KEY and ENDZONE_GAME_ID are required.")
    if not OUT.exists() or not SLATE.exists():
        raise SystemExit("Required NFL data snapshots are missing.")
    req = urllib.request.Request(
        API,
        data=json.dumps({
            "game_id": GAME_ID,
            "bookmaker": "fanduel",
            "snapshot_type": "closing",
            "limit": 2000,
        }).encode(),
        headers={"x-api-key": KEY, "Content-Type": "application/json", "Accept": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as response:
        payload = json.loads(response.read().decode())
    if payload.get("error"):
        raise SystemExit(f"EndzoneAPI error: {payload.get('message') or payload['error']}")
    data = payload.get("data", payload)
    props = data.get("props", [])
    if not props:
        raise SystemExit(f"No archived FanDuel closing props returned for {GAME_ID}; existing data preserved.")
    away_code, home_code = GAME_ID.split("_")[-2:]
    analytics = json.loads(SLATE.read_text())
    game = next((g for g in analytics.get("slateGames", [])
        if g.get("awayTeam", {}).get("abbreviation") == away_code
        and g.get("homeTeam", {}).get("abbreviation") == home_code), None)
    if not game:
        raise SystemExit(f"Could not match {GAME_ID} to the ESPN slate; existing data preserved.")
    outcomes = []
    for row in props:
        market = MARKETS.get(row.get("market"))
        if not market or row.get("line") is None or row.get("over_odds") is None:
            continue
        outcomes.append({
            "player": row.get("player_name") or "",
            "playerId": row.get("gsis_id") or "",
            "market": market,
            "providerMarket": row.get("market"),
            "line": row["line"],
            "odds": row["over_odds"],
            "side": "Over",
            "lineType": "main",
            "updatedAt": row.get("captured_at"),
            "source": "EndzoneAPI archive",
            "sourceBookmaker": row.get("bookmaker"),
        })
    if not outcomes:
        raise SystemExit(f"No supported FanDuel markets found for {GAME_ID}; existing data preserved.")
    previous = json.loads(OUT.read_text())
    events = [e for e in previous.get("events", []) if str(e.get("gameId")) != str(game.get("id"))]
    captured = [r.get("captured_at") for r in props if r.get("captured_at")]
    events.append({
        "gameId": str(game.get("id")),
        "eventId": GAME_ID,
        "homeTeam": game.get("homeTeam", {}).get("name"),
        "awayTeam": game.get("awayTeam", {}).get("name"),
        "commenceTime": game.get("date"),
        "bookmaker": "FanDuel",
        "capturedAt": max(captured) if captured else None,
        "lineStatus": "ARCHIVE_CLOSING",
        "archiveSource": "EndzoneAPI",
        "snapshotType": data.get("snapshot_type", "closing"),
        "outcomes": outcomes,
    })
    previous["events"] = events
    previous["eventsCount"] = len(events)
    previous["propsCount"] = sum(len(e.get("outcomes", [])) for e in events)
    previous["updatedAt"] = datetime.now(timezone.utc).isoformat()
    previous["archiveRecovery"] = {"provider": "EndzoneAPI", "gameId": GAME_ID, "bookmaker": "FanDuel", "snapshotType": "closing"}
    OUT.write_text(json.dumps(previous, indent=2) + "\n")
    print(f"Recovered {len(outcomes)} FanDuel closing Over props for {GAME_ID} (ESPN game {game.get('id')}).")

if __name__ == "__main__":
    main()
