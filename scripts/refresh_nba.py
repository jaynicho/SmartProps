#!/usr/bin/env python3
"""Refresh a free, public NBA data snapshot for SmartProp.

ESPN's public site endpoints are unofficial and may change. Missing feeds are
recorded as errors; this script never fabricates statistics.
"""
from datetime import datetime, timezone
from pathlib import Path
import json
import urllib.request

BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
TODAY = datetime.now(timezone.utc).strftime("%Y%m%d")
FEEDS = {
    "scoreboard": f"{BASE}/scoreboard?dates={TODAY}",
    "teams": f"{BASE}/teams?limit=100",
    "injuries": f"{BASE}/injuries",
}

def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "SmartProp/1.0 (personal research)"})
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))

snapshot = {
    "updated_at": datetime.now(timezone.utc).isoformat(),
    "source": "ESPN public site API (unofficial; free)",
    "feeds": {},
}
for name, url in FEEDS.items():
    try:
        data = fetch(url)
        if name == "scoreboard":
            events = data.get("events", [])
            snapshot["feeds"][name] = {
                "ok": True,
                "count": len(events),
                "events": [{
                    "name": event.get("name"),
                    "date": event.get("date"),
                    "status": event.get("status", {}).get("type", {}).get("detail"),
                    "competitions": [{
                        "competitors": [{
                            "team": c.get("team", {}).get("displayName"),
                            "score": c.get("score"),
                            "home_away": c.get("homeAway"),
                        } for c in comp.get("competitors", [])]
                    } for comp in event.get("competitions", [])]
                } for event in events],
            }
        elif name == "teams":
            sports = data.get("sports", [])
            leagues = sports[0].get("leagues", []) if sports else []
            teams = leagues[0].get("teams", []) if leagues else []
            snapshot["feeds"][name] = {
                "ok": True,
                "count": len(teams),
                "teams": [item.get("team", {}) for item in teams],
            }
        else:
            items = data.get("items", data.get("injuries", []))
            snapshot["feeds"][name] = {"ok": True, "count": len(items), "items": items}
    except Exception as exc:
        snapshot["feeds"][name] = {"ok": False, "error": str(exc)}

Path("data").mkdir(exist_ok=True)
Path("data/nba.json").write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
print("Wrote data/nba.json")
