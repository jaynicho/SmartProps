#!/usr/bin/env python3
"""Recover archived NBA FanDuel closing player props from DunkAPI.

One game per run. Only points, rebounds and assists are retained. The API's
closing snapshot is pregame-only; live/in-play quotes are never substituted.
"""
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

API_KEY = os.getenv("DUNKAPI_API_KEY", "").strip()
BASE = "https://mcp.dunkapi.com/v1/get_player_props"
OUT = Path("public/data/nba-player-props-history.json")
ALLOWED = {"player_points", "player_rebounds", "player_assists"}


def fetch(game_id):
    body = json.dumps({
        "game_id": str(game_id),
        "bookmaker": "fanduel",
        "snapshot_type": "closing",
        "limit": 2000
    }).encode()
    req = urllib.request.Request(
        BASE, data=body, method="POST",
        headers={"x-api-key": API_KEY, "Content-Type": "application/json",
                 "Accept": "application/json", "User-Agent": "SmartProps/1.0"}
    )
    with urllib.request.urlopen(req, timeout=60) as response:
        payload = json.loads(response.read().decode())
    return payload.get("data", payload) if isinstance(payload, dict) else {}


def main():
    if not API_KEY:
        raise SystemExit("Missing DUNKAPI_API_KEY; no archive file changed.")
    game_id = os.getenv("GAME_ID", "").strip()
    if not game_id:
        raise SystemExit("GAME_ID is required (ESPN NBA game ID).")
    result = fetch(game_id)
    props = result.get("props", [])
    rows = []
    for p in props:
        market = str(p.get("market", "")).lower()
        if market not in ALLOWED or str(p.get("bookmaker", "")).lower() != "fanduel":
            continue
        if p.get("line") is None or p.get("over_odds") is None:
            continue
        rows.append({
            "gameId": str(p.get("game_id") or game_id),
            "gameDate": p.get("game_date"),
            "player": p.get("player_name"),
            "playerId": str(p.get("player_id") or ""),
            "market": market,
            "line": p["line"],
            "odds": p["over_odds"],
            "side": "Over",
            "bookmaker": "FanDuel",
            "capturedAt": p.get("captured_at"),
            "scheduledStart": p.get("scheduled_start"),
            "minutesBeforeStart": p.get("minutes_before_scheduled_start"),
            "source": p.get("source") or "DunkAPI archive",
            "snapshotType": "closing"
        })
    if not rows:
        raise SystemExit(
            "DunkAPI returned no verified FanDuel points/rebounds/assists closing props; "
            "existing archive preserved."
        )
    archive = json.loads(OUT.read_text()) if OUT.exists() else {
        "ok": True, "source": "DunkAPI historical archive / FanDuel",
        "updatedAt": None, "events": []
    }
    events = {str(e.get("gameId")): e for e in archive.get("events", [])}
    previous = events.get(str(game_id), {})
    events[str(game_id)] = {
        "gameId": str(game_id),
        "gameDate": rows[0].get("gameDate"),
        "scheduledStart": rows[0].get("scheduledStart"),
        "bookmaker": "FanDuel",
        "lineStatus": "ARCHIVE_CLOSING",
        "snapshotType": "closing",
        "archiveSource": "DunkAPI",
        "recoveredAt": datetime.now(timezone.utc).isoformat(),
        "outcomes": rows
    }
    archive["events"] = sorted(events.values(), key=lambda e: (e.get("gameDate") or "", e.get("gameId") or ""))
    archive["updatedAt"] = datetime.now(timezone.utc).isoformat()
    archive["propsCount"] = sum(len(e.get("outcomes", [])) for e in archive["events"])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(archive, indent=2) + "\n", encoding="utf-8")
    print(f"Recovered {len(rows)} FanDuel closing props for NBA game {game_id}.")
    print("Markets: " + ", ".join(sorted({r["market"] for r in rows})))
    print("Archive events: " + str(len(archive["events"])))


if __name__ == "__main__":
    main()
