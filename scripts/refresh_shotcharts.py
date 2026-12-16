#!/usr/bin/env python3
"""Fetch selected DunkAPI shot charts into a public, key-free JSON cache.

Each player costs 1 search credit + 10 shot-chart credits. Each team defence
chart costs 10 credits. The default run cap is 100 credits (20% of the monthly
free allowance); no paid wallet top-ups are attempted.
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

import requests

API = "https://mcp.dunkapi.com/v1"
OUT = Path("data/shotcharts.json")


def post(tool, payload, key):
    response = requests.post(
        f"{API}/{tool}",
        headers={"x-api-key": key, "Content-Type": "application/json"},
        json=payload,
        timeout=90,
    )
    try:
        body = response.json()
    except ValueError:
        response.raise_for_status()
        raise RuntimeError(f"{tool} returned non-JSON data")
    if not response.ok:
        message = body.get("message") or body.get("error") or response.text[:300]
        raise RuntimeError(f"{tool} HTTP {response.status_code}: {message}")
    if body.get("error"):
        raise RuntimeError(f"{tool}: {body.get('message') or body['error']}")
    return body.get("data", body)


def norm(value):
    return re.sub(r"[^a-z0-9]+", "", str(value).lower())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--players", default="", help="Comma-separated player names")
    parser.add_argument("--teams", default="", help="Comma-separated team abbreviations")
    parser.add_argument("--max-credits", type=int, default=100)
    parser.add_argument("--season", type=int, default=2027)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    if not 1 <= args.max_credits <= 100:
        raise SystemExit("max-credits must be between 1 and 100; the workflow never spends more than 100 credits per run.")
    key = os.environ.get("DUNKAPI_API_KEY")
    if not key:
        raise SystemExit("Missing DUNKAPI_API_KEY GitHub Actions secret.")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    if OUT.exists():
        cache = json.loads(OUT.read_text(encoding="utf-8"))
    else:
        cache = {"source": "DunkAPI", "players": {}, "teams": {}}
    cache.setdefault("players", {})
    cache.setdefault("teams", {})
    spent = 0
    successes = 0

    team_aliases = {"SA": "SAS", "GS": "GSW", "NO": "NOP", "NY": "NYK", "UTAH": "UTA", "WSH": "WAS"}
    for team in [team_aliases.get(x.strip().upper(), x.strip().upper()) for x in args.teams.split(",") if x.strip()]:
        if spent + 10 > args.max_credits:
            print(f"Credit cap reached before team {team}; stopping.")
            break
        old = cache["teams"].get(team)
        if old and old.get("season") == args.season and not args.force:
            print(f"Cached defence chart exists for {team}; skipped.")
            continue
        data = post("get_shot_chart", {
            "team": team, "opponent": True, "season": args.season,
            "season_type": "regular", "include_shots": True, "league": "nba"
        }, key)
        cache["teams"][team] = {
            "team": team, "season": args.season, "opponent": True,
            "chart_updated_at": datetime.now(timezone.utc).isoformat(),
            **data
        }
        spent += 10
        successes += 1
        print(f"Saved opponent shot chart for {team} (10 credits).")

    for name in [x.strip() for x in args.players.split(",") if x.strip()]:
        normalized = norm(name)
        old_entry = next((v for v in cache["players"].values()
                          if norm(v.get("name", "")) == normalized
                          and v.get("season") == args.season), None)
        if old_entry and not args.force:
            print(f"Cached player chart exists for {name}; skipped.")
            continue
        if spent + 11 > args.max_credits:
            print(f"Credit cap reached before player {name}; stopping.")
            break
        found = post("search_players", {"name": name, "limit": 10, "league": "nba"}, key)
        candidates = found.get("players", [])
        exact = [p for p in candidates if norm(p.get("name", "")) == normalized]
        if not exact:
            raise RuntimeError(f"Could not find an exact DunkAPI player match for '{name}'. No chart was cached.")
        exact.sort(key=lambda p: (p.get("last_season", 0), p.get("player_id", "")), reverse=True)
        match = exact[0]
        player_id = str(match["player_id"])
        data = post("get_shot_chart", {
            "player_id": player_id, "season": args.season,
            "season_type": "regular", "include_shots": True, "league": "nba"
        }, key)
        cache["players"][player_id] = {
            "player_id": player_id, "name": match.get("name", name),
            "team": match.get("team"), "season": args.season,
            "chart_updated_at": datetime.now(timezone.utc).isoformat(),
            **data
        }
        spent += 11
        successes += 1
        print(f"Saved player chart for {match.get('name', name)} (11 credits including lookup).")

    if successes:
        cache["updated_at"] = datetime.now(timezone.utc).isoformat()
        cache["credits_used_this_run"] = spent
        cache["source"] = "DunkAPI"
        OUT.write_text(json.dumps(cache, separators=(",", ":")), encoding="utf-8")
        print(f"Updated {OUT}: {successes} new charts, {spent}/{args.max_credits} credits used.")
    else:
        print("No new chart requests were needed; preserving the original data timestamp.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
