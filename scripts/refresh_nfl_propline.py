#!/usr/bin/env python3
"""Refresh upcoming NFL FanDuel player props from the existing PropLine key.

Only main Over/Under lines for passing yards, rushing yards, receiving yards
and receptions are stored. Missing markets stay missing; no lines or prices
are estimated.
"""
import json
import os
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path

API_KEY = os.getenv("PROPLINE_API_KEY", "").strip()
BASE = "https://api.prop-line.com/v1"
MARKETS = ["player_pass_yds", "player_rush_yds", "player_reception_yds", "player_receptions"]
MARKET_LABELS = {
    "player_pass_yds": "passingYards",
    "player_rush_yds": "rushingYards",
    "player_reception_yds": "receivingYards",
    "player_receptions": "receptions",
}
OUT = Path("public/data/nfl-player-props.json")  # Keep separate from the ESPN schedule snapshot.
SLATE = Path("public/data/nfl-analytics.json")


def request_json(url):
    req = urllib.request.Request(url, headers={
        "X-API-Key": API_KEY,
        "Accept": "application/json",
        "User-Agent": "SmartProps/1.0",
    })
    with urllib.request.urlopen(req, timeout=45) as response:
        return json.loads(response.read().decode("utf-8"))


def items(payload):
    if isinstance(payload, list):
        return payload
    for key in ("data", "events", "results"):
        value = payload.get(key) if isinstance(payload, dict) else None
        if isinstance(value, list):
            return value
    return []


def norm(value):
    return " ".join(str(value or "").lower().replace("&", "and").split())


def main():
    if not API_KEY:
        raise SystemExit("Missing PROPLINE_API_KEY; existing NFL props snapshot preserved.")
    if not SLATE.exists():
        raise SystemExit("NFL analytics snapshot is missing; existing props snapshot preserved.")
    slate = json.loads(SLATE.read_text(encoding="utf-8"))
    previous = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    previous_events = {str(event.get("gameId")): event for event in previous.get("events", [])}
    now = datetime.now(timezone.utc)

    def parse_time(value):
        if not value:
            return None
        try:
            parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            return parsed.replace(tzinfo=timezone.utc) if parsed.tzinfo is None else parsed.astimezone(timezone.utc)
        except (TypeError, ValueError):
            return None
    slate_games = [
        game for game in slate.get("slateGames", [])
        if game.get("date") and not game.get("completed")
        and now <= datetime.fromisoformat(game["date"].replace("Z", "+00:00")) <= now + timedelta(days=8)
    ]
    if not slate_games:
        raise SystemExit("No upcoming NFL slate games found; existing props snapshot preserved.")

    events_url = BASE + "/sports/football_nfl/events"
    provider_events = items(request_json(events_url))
    if not provider_events:
        raise SystemExit("PropLine returned no NFL events; existing props snapshot preserved.")

    collected = []
    failures = []
    # Poll every 15 minutes for games starting within six hours; poll the wider slate hourly.
    # Manual workflow dispatches always refresh the full upcoming slate.
    force_full_refresh = os.getenv("GITHUB_EVENT_NAME") == "workflow_dispatch"
    for event in provider_events:
        home = norm(event.get("home_team"))
        away = norm(event.get("away_team"))
        commence = event.get("commence_time") or event.get("date")
        if not home or not away or not commence:
            continue
        match = next((game for game in slate_games
            if norm(game.get("homeTeam", {}).get("name")) == home
            and norm(game.get("awayTeam", {}).get("name")) == away), None)
        if not match:
            continue
        kickoff = parse_time(commence)
        # Refresh every upcoming event each cycle. The old six-hour gate skipped
        # the full-slate capture, leaving stale snapshots in place until near kickoff.
        event_id = str(event.get("id") or "")
        if not event_id:
            continue
        params = urllib.parse.urlencode({"markets": ",".join(MARKETS)})
        url = BASE + "/sports/football_nfl/events/" + urllib.parse.quote(event_id, safe="") + "/odds?" + params
        try:
            odds_payload = request_json(url)
        except Exception as exc:
            failures.append({"event": event_id, "error": str(exc)})
            continue
        books = odds_payload.get("bookmakers", []) if isinstance(odds_payload, dict) else []
        fanduel = next((book for book in books if str(book.get("key", "")).lower() == "fanduel"), None)
        outcomes = []
        for market in (fanduel or {}).get("markets", []):
            key = market.get("key")
            if key not in MARKET_LABELS:
                continue
            for outcome in market.get("outcomes", []):
                outcome_side = str(outcome.get("name", "")).strip().title()
                if outcome_side not in ("Over", "Under"):
                    continue
                if outcome.get("point") is None or outcome.get("price") is None:
                    continue
                if outcome.get("line_type", "main") not in ("main", "standard", None):
                    continue
                outcomes.append({
                    "player": outcome.get("description") or outcome.get("player_name") or "",
                    "playerId": str(outcome.get("player_id") or ""),
                    "market": MARKET_LABELS[key],
                    "providerMarket": key,
                    "line": outcome["point"],
                    "odds": outcome["price"],
                    "side": outcome_side,
                    "lineType": outcome.get("line_type", "main"),
                    "updatedAt": outcome.get("last_seen_at") or outcome.get("last_update"),
                })
        # Some provider responses omit passing yards when several prop markets are
        # requested together. Retry that market by itself before declaring it missing.
        if not any(outcome.get("market") == "passingYards" for outcome in outcomes):
            pass_params = urllib.parse.urlencode({"markets": "player_pass_yds"})
            pass_url = BASE + "/sports/football_nfl/events/" + urllib.parse.quote(event_id, safe="") + "/odds?" + pass_params
            try:
                pass_payload = request_json(pass_url)
                pass_books = pass_payload.get("bookmakers", []) if isinstance(pass_payload, dict) else []
                pass_fd = next((book for book in pass_books if str(book.get("key", "")).lower() == "fanduel"), None)
                for market in (pass_fd or {}).get("markets", []):
                    if market.get("key") != "player_pass_yds":
                        continue
                    for outcome in market.get("outcomes", []):
                        outcome_side = str(outcome.get("name", "")).strip().title()
                        if outcome_side not in ("Over", "Under") or outcome.get("point") is None or outcome.get("price") is None:
                            continue
                        if outcome.get("line_type", "main") not in ("main", "standard", None):
                            continue
                        outcomes.append({
                            "player": outcome.get("description") or outcome.get("player_name") or "",
                            "playerId": str(outcome.get("player_id") or ""),
                            "market": "passingYards",
                            "providerMarket": "player_pass_yds",
                            "line": outcome["point"],
                            "odds": outcome["price"],
                            "side": outcome_side,
                            "lineType": outcome.get("line_type", "main"),
                            "updatedAt": outcome.get("last_seen_at") or outcome.get("last_update"),
                        })
            except Exception as exc:
                failures.append({"event": event_id, "market": "player_pass_yds_retry", "error": str(exc)})

        previous_event = previous_events.get(str(match.get("id")))
        if kickoff and now >= kickoff:
            # Never accept a live/post-kickoff quote as a pregame prop.
            prior_capture = parse_time(previous_event.get("capturedAt")) if previous_event else None
            if previous_event and prior_capture and prior_capture < kickoff:
                locked_event = dict(previous_event)
                locked_event["lineStatus"] = "LOCKED_PREGAME"
                locked_event["lockedAt"] = now.isoformat()
                collected.append(locked_event)
            else:
                collected.append({
                    "gameId": str(match.get("id")),
                    "eventId": event_id,
                    "homeTeam": match.get("homeTeam", {}).get("name"),
                    "awayTeam": match.get("awayTeam", {}).get("name"),
                    "commenceTime": commence,
                    "bookmaker": None,
                    "capturedAt": None,
                    "lineStatus": "NO_VERIFIED_PREGAME_CAPTURE",
                    "lockedAt": now.isoformat(),
                    "outcomes": [],
                })
            continue

        if not outcomes and previous_event and previous_event.get("outcomes"):
            previous_capture = parse_time(previous_event.get("capturedAt"))
            if previous_capture and kickoff and previous_capture < kickoff:
                preserved = dict(previous_event)
                preserved["lastCheckedAt"] = now.isoformat()
                preserved["lastFetchEmpty"] = True
                collected.append(preserved)
                continue

        collected.append({
            "gameId": str(match.get("id")),
            "eventId": event_id,
            "homeTeam": match.get("homeTeam", {}).get("name"),
            "awayTeam": match.get("awayTeam", {}).get("name"),
            "commenceTime": commence,
            "bookmaker": "FanDuel" if fanduel else None,
            "capturedAt": now.isoformat(),
            "lineStatus": "PREGAME_TRACKING",
            "outcomes": outcomes,
        })

    # Preserve snapshots for games not polled on this 15-minute cycle, and lock games at kickoff.
    collected_ids = {str(event.get("gameId")) for event in collected}
    for game_id, previous_event in previous_events.items():
        if game_id in collected_ids:
            continue
        kickoff = parse_time(previous_event.get("commenceTime"))
        if not kickoff:
            continue
        prior_capture = parse_time(previous_event.get("capturedAt"))
        if now < kickoff:
            # A game outside the current polling window must not disappear from the snapshot.
            collected.append(previous_event)
        elif prior_capture and prior_capture < kickoff and previous_event.get("outcomes"):
            locked_event = dict(previous_event)
            locked_event["lineStatus"] = "LOCKED_PREGAME"
            locked_event["lockedAt"] = now.isoformat()
            collected.append(locked_event)
        else:
            no_capture_event = dict(previous_event)
            no_capture_event["bookmaker"] = None
            no_capture_event["outcomes"] = []
            no_capture_event["lineStatus"] = "NO_VERIFIED_PREGAME_CAPTURE"
            no_capture_event["lockedAt"] = now.isoformat()
            collected.append(no_capture_event)

    total = sum(len(game["outcomes"]) for game in collected)
    if not collected:
        raise SystemExit("No upcoming NFL events matched the ESPN slate; existing props snapshot preserved.")
    payload = {
        "ok": True,
        "source": "PropLine / FanDuel",
        "updatedAt": now.isoformat(),
        "eventsCount": len(collected),
        "propsCount": total,
        "marketsRequested": MARKETS,
        "limitations": "Main Over/Under lines for passing yards, rushing yards, receiving yards and receptions. Pregame prices refresh before kickoff and are frozen at kickoff. Games without a verified pregame capture are not assigned live prices. Missing FanDuel markets are not estimated.",
        "failures": failures,
        "events": collected,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    market_counts = {label: sum(1 for game in collected for outcome in game.get("outcomes", []) if outcome.get("market") == label) for label in MARKET_LABELS.values()}
    print(f"Saved {total} FanDuel NFL main Over lines across {len(collected)} upcoming games; markets={market_counts}; {len(failures)} fetch failures.")


if __name__ == "__main__":
    main()
