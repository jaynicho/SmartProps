#!/usr/bin/env python3
"""Slate-aware DunkAPI shot-chart refresh with a strict per-run credit ceiling."""
import argparse
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

API = "https://mcp.dunkapi.com/v1"
OUT = Path("data/shotcharts.json")
ODDS = Path("data/odds.json")
NBA = Path("data/nba.json")
ALIASES = {"SA": "SAS", "GS": "GSW", "NO": "NOP", "NY": "NYK", "UTAH": "UTA", "WSH": "WAS"}


def norm(value):
    return re.sub(r"[^a-z0-9]+", "", str(value or "").lower())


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
        raise RuntimeError(f"{tool} HTTP {response.status_code}: {body.get('message') or body.get('error') or response.text[:300]}")
    if body.get("error"):
        raise RuntimeError(f"{tool}: {body.get('message') or body['error']}")
    return body.get("data", body)


def parse_time(value):
    try:
        result = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return result.replace(tzinfo=timezone.utc) if result.tzinfo is None else result
    except (TypeError, ValueError):
        return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-credits", type=int, default=100)
    parser.add_argument("--team-budget", type=int, default=40)
    parser.add_argument("--refresh-after-days", type=int, default=7)
    parser.add_argument("--season", type=int, default=2027)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--dry-run", action="store_true", help="Show slate priorities and credit plan without calling DunkAPI")
    args = parser.parse_args()

    if not 1 <= args.max_credits <= 100:
        raise SystemExit("max-credits must be between 1 and 100.")
    if not 0 <= args.team_budget <= args.max_credits:
        raise SystemExit("team-budget must be between 0 and max-credits.")
    if not 1 <= args.refresh_after_days <= 30:
        raise SystemExit("refresh-after-days must be between 1 and 30.")
    key = os.environ.get("DUNKAPI_API_KEY")
    if not key and not args.dry_run:
        raise SystemExit("Missing DUNKAPI_API_KEY GitHub Actions secret.")
    if not ODDS.exists() or not NBA.exists():
        raise SystemExit("Slate refresh requires data/odds.json and data/nba.json.")

    odds = json.loads(ODDS.read_text(encoding="utf-8"))
    nba = json.loads(NBA.read_text(encoding="utf-8"))
    roster = nba.get("feeds", {}).get("rosters", {}).get("players", [])
    roster_by_name = {norm(p.get("name")): p for p in roster if p.get("name") and p.get("team_abbreviation")}
    if not roster_by_name:
        raise SystemExit("Current NBA roster is unavailable; no credits spent.")

    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=args.refresh_after_days)
    player_markets = defaultdict(set)
    player_counts = Counter()
    opponent_counts = Counter()
    slate_matchups = set()

    for event in odds.get("events", []):
        start = parse_time(event.get("commence_time"))
        if not start or start < now - timedelta(hours=4) or start > now + timedelta(hours=36):
            continue
        home, away = event.get("home_team"), event.get("away_team")
        if not home or not away:
            continue
        matched_in_event = False
        for outcome in event.get("outcomes", []):
            if outcome.get("side", "Over").lower() != "over":
                continue
            name = outcome.get("player")
            player = roster_by_name.get(norm(name))
            if not player or player.get("team") not in (home, away):
                continue
            opponent = away if player["team"] == home else home
            opponent_team = next((p.get("team_abbreviation") for p in roster if p.get("team") == opponent), None)
            if not opponent_team:
                continue
            player_markets[name].add(outcome.get("provider_market") or outcome.get("market") or "unknown")
            player_counts[name] += 1
            opponent_counts[ALIASES.get(opponent_team.upper(), opponent_team.upper())] += 1
            matched_in_event = True
        if matched_in_event:
            slate_matchups.add(f"{away} @ {home}")

    if not slate_matchups:
        raise SystemExit("No current FanDuel slate props matched players on the current NBA rosters. No credits spent.")

    players = sorted(player_counts, key=lambda name: (len(player_markets[name]), player_counts[name], name), reverse=True)
    teams = [team for team, _ in opponent_counts.most_common()]
    print(f"Slate: {len(slate_matchups)} matchups | {len(players)} roster-matched prop players.")
    print("Top player priorities: " + ", ".join(players[:12]))
    print("Top opponent-chart priorities: " + ", ".join(teams[:12]))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    cache = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {"source": "DunkAPI", "players": {}, "teams": {}}
    cache.setdefault("players", {})
    cache.setdefault("teams", {})
    # Freeze the legacy cache timestamp onto old entries before the root
    # timestamp is advanced by this run; otherwise untouched charts look new.
    legacy_stamp = cache.get("updated_at")
    if legacy_stamp:
        for entry in cache["players"].values():
            entry.setdefault("chart_updated_at", legacy_stamp)
        for entry in cache["teams"].values():
            entry.setdefault("chart_updated_at", legacy_stamp)
    spent = 0
    successes = 0
    api_exhausted = False

    def is_fresh(entry):
        if args.force or not entry or entry.get("season") != args.season:
            return False
        stamp = parse_time(entry.get("chart_updated_at") or cache.get("updated_at"))
        return bool(stamp and stamp >= cutoff)

    def fetch_team(team):
        nonlocal spent, successes
        old = cache["teams"].get(team)
        if is_fresh(old):
            print(f"Fresh team chart: {team} (skip)")
            return False
        if spent + 10 > args.max_credits:
            return False
        if args.dry_run:
            spent += 10
            successes += 1
            print(f"PLAN team chart: {team} (10 credits)")
            return True
        data = post("get_shot_chart", {
            "team": team, "opponent": True, "season": args.season,
            "season_type": "regular", "include_shots": True, "league": "nba"
        }, key)
        cache["teams"][team] = {
            "team": team, "season": args.season, "opponent": True,
            "chart_updated_at": datetime.now(timezone.utc).isoformat(), **data
        }
        spent += 10
        successes += 1
        print(f"Fetched opponent defence chart: {team} (10 credits)")
        return True

    def fetch_player(name):
        nonlocal spent, successes
        old = next((v for v in cache["players"].values()
                    if norm(v.get("name")) == norm(name) and v.get("season") == args.season), None)
        if is_fresh(old):
            print(f"Fresh player chart: {name} (skip)")
            return False
        if spent + 11 > args.max_credits:
            return False
        if args.dry_run:
            spent += 11
            successes += 1
            print(f"PLAN player chart: {name} (11 credits including lookup)")
            return True
        found = post("search_players", {"name": name, "limit": 10, "league": "nba"}, key)
        spent += 1
        candidates = found.get("players", [])
        exact = [p for p in candidates if norm(p.get("name")) == norm(name)]
        if not exact:
            print(f"No exact DunkAPI player match for {name}; skipped after 1 search credit.")
            return False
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
            "chart_updated_at": datetime.now(timezone.utc).isoformat(), **data
        }
        spent += 10
        successes += 1
        print(f"Fetched player shot chart: {name} (11 credits)")
        return True

    def safely_fetch(fetcher, value):
        nonlocal api_exhausted
        try:
            return fetcher(value)
        except RuntimeError as exc:
            message = str(exc)
            if "HTTP 402" in message:
                print(f"DunkAPI credit balance reached its limit; stopping safely: {message}")
                api_exhausted = True
                return False
            raise

    # First reserve the chosen portion of the budget for defensive charts.
    team_pass_spend = 0
    for team in teams:
        if api_exhausted or team_pass_spend + 10 > args.team_budget or spent + 10 > args.max_credits:
            break
        before = spent
        safely_fetch(fetch_team, team)
        team_pass_spend += spent - before

    # Use the remaining budget for the most widely represented prop players.
    for name in players:
        if api_exhausted or spent + 11 > args.max_credits:
            break
        safely_fetch(fetch_player, name)

    # If the player queue is exhausted, use remaining credits on more slate defenses.
    for team in teams:
        if api_exhausted or spent + 10 > args.max_credits:
            break
        if not is_fresh(cache["teams"].get(team)):
            safely_fetch(fetch_team, team)

    # Save every successful chart even if DunkAPI refuses a later request for
    # insufficient credits. This prevents paid API work from being lost.
    if successes and not args.dry_run:
        cache["updated_at"] = datetime.now(timezone.utc).isoformat()
        cache["credits_used_this_run"] = spent
        cache["source"] = "DunkAPI"
        cache["refresh_mode"] = "current_fanduel_slate"
        cache["slate_matchups"] = sorted(slate_matchups)
        OUT.write_text(json.dumps(cache, separators=(",", ":")), encoding="utf-8")
    label = "Dry run" if args.dry_run else "Run complete"
    unit = "planned" if args.dry_run else "used"
    print(f"{label}: {successes} charts selected; {spent}/{args.max_credits} credits {unit}.")
    if api_exhausted:
        print("Partial cache saved; rerun after credits refill or account balance is increased.")
    if spent > args.max_credits:
        raise RuntimeError("Internal budget guard breached.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        raise
