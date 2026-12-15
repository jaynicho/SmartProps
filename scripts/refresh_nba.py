#!/usr/bin/env python3
"""Refresh free public NBA schedule, team, injury and recent defensive data.

ESPN's public site endpoints are unofficial and may change. This script records
feed failures explicitly and never fills missing statistics with estimates.
"""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import time
import urllib.request

BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
NOW = datetime.now(timezone.utc)

def fetch(url):
    # ESPN's public endpoints generally work best without a browser User-Agent.
    request = urllib.request.Request(url)
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))

def team_list(data):
    sports = data.get("sports", [])
    leagues = sports[0].get("leagues", []) if sports else []
    entries = leagues[0].get("teams", []) if leagues else []
    return [entry.get("team", {}) for entry in entries]

snapshot = {
    "updated_at": NOW.isoformat(),
    "source": "ESPN public site API (unofficial; free)",
    "feeds": {},
}

# Today's schedule, league teams and current injury feed.
for name, url in {
    "scoreboard": f"{BASE}/scoreboard?dates={NOW.strftime('%Y%m%d')}",
    "teams": f"{BASE}/teams?limit=100",
    "injuries": f"{BASE}/injuries",
}.items():
    try:
        data = fetch(url)
        if name == "scoreboard":
            events = data.get("events", [])
            snapshot["feeds"][name] = {
                "ok": True, "count": len(events),
                "events": [{
                    "id": event.get("id"),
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
            teams = team_list(data)
            snapshot["feeds"][name] = {"ok": True, "count": len(teams), "teams": teams}
        else:
            items = data.get("items", data.get("injuries", []))
            snapshot["feeds"][name] = {"ok": True, "count": len(items), "items": items}
    except Exception as exc:
        snapshot["feeds"][name] = {"ok": False, "error": str(exc)}

# Build team-level defensive soft spots from completed box scores over the
# last 10 calendar days. These are team averages allowed, not position DvP.
try:
    games = []
    for offset in range(10):
        day = (NOW - timedelta(days=offset)).strftime("%Y%m%d")
        data = fetch(f"{BASE}/scoreboard?dates={day}")
        for event in data.get("events", []):
            status = event.get("status", {}).get("type", {})
            if status.get("completed") and event.get("id"):
                games.append({"id": event["id"], "date": event.get("date")})
    unique_games = {game["id"]: game for game in games}
    allowed = defaultdict(list)
    for event_id, game in unique_games.items():
        summary = fetch(f"{BASE}/summary?event={event_id}")
        box = summary.get("boxscore", {})
        teams = box.get("teams", [])
        if len(teams) < 2:
            continue
        parsed = []
        for entry in teams:
            team = entry.get("team", {})
            stats = {}
            for stat in entry.get("statistics", []):
                key = stat.get("name")
                raw = stat.get("displayValue", stat.get("value"))
                try:
                    stats[key] = float(str(raw).replace(",", ""))
                except (TypeError, ValueError):
                    continue
            parsed.append((str(team.get("id", "")), team.get("displayName", "Unknown"), stats))
        if len(parsed) != 2:
            continue
        for idx, (team_id, team_name, _) in enumerate(parsed):
            opponent_id, opponent_name, opponent_stats = parsed[1 - idx]
            # The opponent's box-score totals are what this defense allowed.
            values = {}
            for key in ("points", "rebounds", "assists"):
                if key in opponent_stats:
                    values[key] = opponent_stats[key]
            if values:
                allowed[team_id].append({
                    "team": team_name, "opponent": opponent_name,
                    "date": game.get("date"), **values
                })
        time.sleep(0.7)

    defense = []
    for team_id, records in allowed.items():
        records.sort(key=lambda row: row.get("date") or "", reverse=True)
        row = {"team_id": team_id, "team": records[0]["team"], "games_sampled": len(records)}
        for window in (5, 10):
            sample = records[:window]
            for stat in ("points", "rebounds", "assists"):
                vals = [game[stat] for game in sample if stat in game]
                row[f"{stat}_allowed_l{window}"] = round(sum(vals) / len(vals), 1) if vals else None
        row["recent_games"] = records[:10]
        defense.append(row)
    defense.sort(key=lambda row: row.get("points_allowed_l10") or -1, reverse=True)
    for stat in ("points", "rebounds", "assists"):
        ranked = sorted(
            [row for row in defense if row.get(f"{stat}_allowed_l10") is not None],
            key=lambda row: row[f"{stat}_allowed_l10"], reverse=True
        )
        for rank, row in enumerate(ranked, 1):
            row[f"{stat}_allowed_rank_l10"] = rank
    snapshot["feeds"]["team_defense"] = {
        "ok": True, "window_days": 10, "count": len(defense),
        "note": "Team-level opponent box-score averages; not position-based DvP.",
        "teams": defense,
    }
except Exception as exc:
    snapshot["feeds"]["team_defense"] = {"ok": False, "error": str(exc)}

Path("data").mkdir(exist_ok=True)
Path("data/nba.json").write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
print("Wrote data/nba.json")
