#!/usr/bin/env python3
"""Collect FanDuel alternate player prop outcomes using a server-side API key."""
import json, os, urllib.parse, urllib.request
from datetime import datetime, timezone
from pathlib import Path

API_KEY = os.getenv("ODDS_API_KEY", "").strip()
BASE = "https://api.the-odds-api.com/v4"
MARKETS = ["player_points_alternate", "player_rebounds_alternate", "player_assists_alternate"]
OUT = Path("data/odds.json")

def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "SmartProp-data-collector/1.0"})
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))

def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    if not API_KEY:
        payload = {"ok": False, "source": "The Odds API", "updated_at": datetime.now(timezone.utc).isoformat(),
                   "error": "ODDS_API_KEY GitHub secret is not configured.", "events": []}
        OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(payload["error"])
        return
    query = urllib.parse.urlencode({"apiKey": API_KEY})
    events = get_json(f"{BASE}/sports/basketball_nba/events?{query}")
    collected = []
    # Limit requests to the first eight upcoming events to control API usage.
    for event in events[:8]:
        params = urllib.parse.urlencode({
            "apiKey": API_KEY, "regions": "us", "markets": ",".join(MARKETS),
            "bookmakers": "fanduel", "oddsFormat": "american"
        })
        try:
            data = get_json(f"{BASE}/sports/basketball_nba/events/{event['id']}/odds?{params}")
            book = next((b for b in data.get("bookmakers", []) if b.get("key") == "fanduel"), None)
            outcomes = []
            for market in (book or {}).get("markets", []):
                for outcome in market.get("outcomes", []):
                    if outcome.get("name") != "Over":
                        continue
                    if outcome.get("point") is None or outcome.get("price") is None:
                        continue
                    outcomes.append({
                        "player": outcome.get("description", ""),
                        "market": market.get("key", ""),
                        "line": outcome["point"],
                        "odds": outcome["price"],
                        "side": "Over"
                    })
            collected.append({
                "id": event.get("id"), "home_team": event.get("home_team"),
                "away_team": event.get("away_team"), "commence_time": event.get("commence_time"),
                "outcomes": outcomes
            })
        except Exception as exc:
            collected.append({"id": event.get("id"), "home_team": event.get("home_team"),
                              "away_team": event.get("away_team"), "commence_time": event.get("commence_time"),
                              "outcomes": [], "error": str(exc)})
    payload = {"ok": True, "source": "The Odds API / FanDuel", "updated_at": datetime.now(timezone.utc).isoformat(),
               "events_count": len(collected), "markets_requested": MARKETS, "events": collected}
    OUT.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(f"Saved FanDuel alternate player props for {len(collected)} events.")

if __name__ == "__main__":
    main()
