#!/usr/bin/env python3
"""Refresh free public NBA schedule, team, injury and recent defensive data.

ESPN's public site endpoints are unofficial and may change. This script records
feed failures explicitly and never fills missing statistics with estimates.
"""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo
import json
import time
import urllib.request

from nba_live_boxscore import find_nba_game, confirmed_starters_by_tricode, canonical_tricode


# Daily free-data snapshot consumed by the SmartProp NBA dashboard.
BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
NOW = datetime.now(timezone.utc)
LOCAL_NOW = NOW.astimezone(ZoneInfo("America/Toronto"))
DATA_PATH = Path("data/nba.json")
try:
    PREVIOUS_SNAPSHOT = json.loads(DATA_PATH.read_text(encoding="utf-8"))
except Exception:
    PREVIOUS_SNAPSHOT = {}

def fetch(url):
    # ESPN's public endpoints generally work best without a browser User-Agent.
    request = urllib.request.Request(url)
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))

def fetch_nba_live(url):
    # NBA's CDN rejects the default urllib identity from GitHub Actions.
    # Use normal browser request headers for its public live scoreboard/boxscore.
    request = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "en-US,en;q=0.9",
        "Origin": "https://www.nba.com",
        "Referer": "https://www.nba.com/",
    })
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))

def fetch_nba_daily_lineups(day):
    """Best-effort official NBA daily lineup feed; never treat projections as confirmed."""
    url = f"https://stats.nba.com/js/data/leaders/00_daily_lineups_{day}.json"
    request = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
        "Referer": "https://www.nba.com/",
        "Origin": "https://www.nba.com",
        "Accept": "application/json, text/plain, */*",
    })
    with urllib.request.urlopen(request, timeout=18) as response:
        return json.loads(response.read().decode("utf-8"))

def clean_team_key(value):
    return "".join(ch for ch in str(value or "").lower() if ch.isalnum())

def daily_lineup_teams(payload):
    """Normalize NBA daily-lineup file team records."""
    root = payload.get("resultSets", payload) if isinstance(payload, dict) else {}
    games = root.get("games", []) if isinstance(root, dict) else []
    found = {}
    for game in games if isinstance(games, list) else []:
        if not isinstance(game, dict):
            continue
        for side in ("homeTeam", "awayTeam", "home_team", "away_team"):
            team = game.get(side)
            if not isinstance(team, dict):
                continue
            name = team.get("teamName") or team.get("team_name") or team.get("name") or team.get("teamTricode") or team.get("tricode") or team.get("abbreviation")
            players = team.get("players") or team.get("starters") or []
            if not isinstance(players, list):
                continue
            normalized = []
            for player in players:
                if not isinstance(player, dict):
                    continue
                pid = player.get("personId") or player.get("playerId") or player.get("player_id") or player.get("id")
                pname = player.get("playerName") or player.get("fullName") or player.get("name")
                if not pname:
                    pname = " ".join(x for x in (player.get("firstName"), player.get("lastName")) if x)
                if pname:
                    normalized.append({"id": str(pid or ""), "name": pname, "position": player.get("position") or player.get("pos") or ""})
            if name and len(normalized) == 5:
                found[clean_team_key(name)] = {
                    "players": normalized,
                    "status": str(team.get("lineupStatus") or team.get("lineup_status") or game.get("lineupStatus") or "Expected").title(),
                    "source": "NBA.com daily lineup file",
                }
    return found

def depth_chart_players(team_id):
    """Return ordered ESPN depth-chart players grouped by position."""
    data = fetch(f"{BASE}/teams/{team_id}/depthcharts")
    result = defaultdict(list)
    position_map = {"pg":"PG", "point guard":"PG", "sg":"SG", "shooting guard":"SG",
                    "sf":"SF", "small forward":"SF", "pf":"PF", "power forward":"PF",
                    "c":"C", "center":"C"}
    def walk(node, current_position=None):
        if isinstance(node, dict):
            label = str(node.get("abbreviation") or node.get("name") or node.get("displayName") or "").strip().lower()
            pos = position_map.get(label, current_position)
            athlete = node.get("athlete") if isinstance(node.get("athlete"), dict) else node
            if pos and (athlete.get("id") or athlete.get("uid")) and (athlete.get("fullName") or athlete.get("displayName") or athlete.get("name")):
                result[pos].append({"id": str(athlete.get("id") or athlete.get("uid")), "name": athlete.get("fullName") or athlete.get("displayName") or athlete.get("name"), "position": pos})
            for key, value in node.items():
                next_pos = position_map.get(str(key).lower(), pos)
                if isinstance(value, (dict, list)):
                    walk(value, next_pos)
        elif isinstance(node, list):
            for value in node:
                walk(value, current_position)
    walk(data)
    for pos in result:
        seen = set()
        result[pos] = [p for p in result[pos] if not (p["id"] in seen or seen.add(p["id"]))]
    return result

def normalize_position_roles(value):
    """Normalize ESPN single- and multi-position labels into standard NBA roles."""
    if isinstance(value, (list, tuple, set)):
        raw_values = list(value)
    else:
        raw_values = [value]
    roles = set()
    for raw in raw_values:
        label = str(raw or "").strip().upper()
        if not label:
            continue
        # Handle labels such as C-F, F/C, Center-Forward and Center/Forward.
        if "C" == label or "CENTER" in label or label.startswith("C-") or label.endswith("-C") or "/C" in label or "C/" in label:
            roles.add("C")
        if label in ("F", "PF", "SF") or "FORWARD" in label or "F-" in label or "-F" in label or "/F" in label or "F/" in label:
            roles.add("F")
        if label in ("G", "PG", "SG") or "GUARD" in label or "G-" in label or "-G" in label or "/G" in label or "G/" in label:
            roles.add("G")
        for role in ("PG", "SG", "SF", "PF"):
            if role in label:
                roles.add(role)
    return roles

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

# Tier 1: official NBA daily lineup file. Cloud runners may be blocked; fallbacks remain active.
nba_daily_lineups = {}
try:
    raw_daily = fetch_nba_daily_lineups(LOCAL_NOW.strftime("%Y%m%d"))
    nba_daily_lineups = daily_lineup_teams(raw_daily)
    snapshot["feeds"]["official_lineups"] = {
        "ok": bool(nba_daily_lineups), "count": len(nba_daily_lineups),
        "source": "NBA.com daily lineup JSON", "updated_at": NOW.isoformat(),
        "error": None if nba_daily_lineups else "No recognized five-player team lineups in response",
    }
except Exception as exc:
    snapshot["feeds"]["official_lineups"] = {
        "ok": False, "count": 0, "source": "NBA.com daily lineup JSON",
        "updated_at": NOW.isoformat(), "error": str(exc)[:180],
    }

# Today's schedule, league teams and current injury feed.
for name, url in {
    "scoreboard": f"{BASE}/scoreboard?dates={LOCAL_NOW.strftime('%Y%m%d')}",
    "teams": f"{BASE}/teams?limit=100",
    "injuries": f"{BASE}/injuries",
}.items():
    try:
        data = fetch(url)
        if name == "scoreboard":
            events = data.get("events", [])

            # ESPN's free game summary exposes pickcenter odds (spread, total,
            # moneyline and provider). Fetch one summary per scheduled game.
            # A missing odds array stays empty; never synthesize betting lines.
            # The NBA CDN scoreboard supplies the official NBA game ID needed
            # for its live boxscore endpoint. Match on both team tricodes.
            nba_live_scoreboard = {}
            nba_live_scoreboard_error = None
            try:
                nba_live_scoreboard = fetch_nba_live(
                    "https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json"
                )
            except Exception as exc:
                nba_live_scoreboard_error = str(exc)[:180]

            def get_game_odds(event):
                event_id = str(event.get("id") or "")
                if not event_id:
                    return event_id, [], {}, None, "Missing ESPN event id"
                competitions = event.get("competitions", [])
                competitors = competitions[0].get("competitors", []) if competitions else []
                event_codes = {
                    canonical_tricode((row.get("team") or {}).get("abbreviation"))
                    for row in competitors
                }
                is_tor_was = event_codes == {"TOR", "WAS"}
                if is_tor_was:
                    print(
                        "TOR/WAS LIVE SOURCE CHECK:",
                        "event_id=", event_id,
                        "event_date=", event.get("date"),
                        "state=", (event.get("status") or {}).get("type", {}).get("state"),
                        "nba_scoreboard_error=", nba_live_scoreboard_error,
                        "nba_scoreboard_game_count=", len((nba_live_scoreboard.get("scoreboard") or {}).get("games", [])),
                    )
                try:
                    summary = fetch(f"{BASE}/summary?event={event_id}")
                    picks = summary.get("pickcenter") or summary.get("odds") or []
                    confirmed = {}
                    if is_tor_was:
                        box = summary.get("boxscore") or {}
                        groups = box.get("players") or []
                        shape = []
                        for group in groups:
                            cats = group.get("statistics") or []
                            sample_rows = [
                                row for category in cats
                                for row in (category.get("athletes") or [])
                            ][:3]
                            shape.append({
                                "team_id": (group.get("team") or {}).get("id"),
                                "team_name": (group.get("team") or {}).get("displayName"),
                                "group_keys": list(group.keys()),
                                "category_count": len(cats),
                                "sample_rows": [{
                                    "row_keys": list(row.keys()),
                                    "starter": row.get("starter"),
                                    "active": row.get("active"),
                                    "athlete": (row.get("athlete") or {}).get("displayName"),
                                    "athlete_keys": list((row.get("athlete") or {}).keys()),
                                } for row in sample_rows],
                            })
                        print("TOR/WAS ESPN BOXSCORE SHAPE:", json.dumps({
                            "summary_keys": list(summary.keys()),
                            "boxscore_keys": list(box.keys()),
                            "player_group_count": len(groups),
                            "groups": shape,
                        })[:9000])
                    source = None
                    for group in (summary.get("boxscore") or {}).get("players", []):
                        team = group.get("team") or {}
                        team_id = str(team.get("id") or "")
                        if not team_id:
                            continue
                        found = {}
                        for category in group.get("statistics", []):
                            for row in category.get("athletes", []):
                                athlete = row.get("athlete") or {}
                                pid = str(athlete.get("id") or "")
                                if not pid:
                                    continue
                                starter = row.get("starter") is True or str(row.get("starter", "")).lower() in ("1", "true", "yes")
                                if starter and row.get("active") is not False:
                                    found[pid] = {"id": pid, "name": athlete.get("displayName") or athlete.get("fullName") or "Unknown", "position": (athlete.get("position") or {}).get("abbreviation") if isinstance(athlete.get("position"), dict) else athlete.get("position")}
                        if len(found) == 5:
                            confirmed[team_id] = list(found.values())
                    if confirmed:
                        source = "ESPN game summary boxscore"

                    # During live/final games, use the NBA's own live boxscore.
                    # It exposes the explicit starter flag and is independent of
                    # ESPN's summary schema.
                    state = str((event.get("status") or {}).get("type", {}).get("state") or "").lower()
                    if state in ("in", "post"):
                        nba_game = find_nba_game(nba_live_scoreboard, event)
                        if is_tor_was:
                            scoreboard_games = (nba_live_scoreboard.get("scoreboard") or {}).get("games", [])
                            code_matches = []
                            for candidate in scoreboard_games:
                                candidate_codes = {
                                    canonical_tricode((candidate.get(side) or {}).get("teamTricode"))
                                    for side in ("homeTeam", "awayTeam")
                                }
                                if candidate_codes == {"TOR", "WAS"}:
                                    code_matches.append({
                                        "gameId": candidate.get("gameId"),
                                        "gameDateEst": candidate.get("gameDateEst"),
                                        "gameTimeUTC": candidate.get("gameTimeUTC"),
                                    })
                            print("TOR/WAS NBA SCOREBOARD MATCH:", "matched=", bool(nba_game), "candidates=", code_matches[:3])
                        if nba_game and nba_game.get("gameId"):
                            live_box = fetch_nba_live(
                                "https://cdn.nba.com/static/json/liveData/boxscore/boxscore_"
                                + str(nba_game["gameId"]) + ".json"
                            )
                            nba_starters = confirmed_starters_by_tricode(live_box)
                            if is_tor_was:
                                print(
                                    "TOR/WAS NBA BOXSCORE STARTERS:",
                                    "gameId=", nba_game.get("gameId"),
                                    "team_counts=", {code: len(players) for code, players in nba_starters.items()},
                                )
                            for competitor in competitors:
                                team = competitor.get("team") or {}
                                tricode = canonical_tricode(team.get("abbreviation"))
                                team_id = str(competitor.get("id") or team.get("id") or "")
                                if tricode in nba_starters and team_id:
                                    confirmed[team_id] = nba_starters[tricode]
                            if nba_starters:
                                source = "NBA official live boxscore"
                    return event_id, picks if isinstance(picks, list) else [], confirmed, source, None
                except Exception as exc:
                    if is_tor_was:
                        print("TOR/WAS ESPN SUMMARY ERROR:", repr(exc)[:500])
                    return event_id, [], {}, None, str(exc)[:180]

            odds_by_event, confirmed_by_event, confirmed_source_by_event, odds_errors = {}, {}, {}, []
            if events:
                with ThreadPoolExecutor(max_workers=6) as pool:
                    futures = [pool.submit(get_game_odds, event) for event in events]
                    for future in as_completed(futures):
                        event_id, picks, confirmed, source, error = future.result()
                        odds_by_event[event_id] = picks
                        confirmed_by_event[event_id] = confirmed
                        confirmed_source_by_event[event_id] = source
                        if error:
                            odds_errors.append({"event_id": event_id, "error": error})

            events_with_odds = sum(bool(odds_by_event.get(str(event.get("id") or ""))) for event in events)
            snapshot["feeds"]["game_odds"] = {
                "ok": events_with_odds > 0,
                "source": "ESPN public game summary / pickcenter (free)",
                "updated_at": NOW.isoformat(),
                "events_count": len(events),
                "events_with_odds": events_with_odds,
                "provider_note": "Provider is reported per game; it may not be FanDuel.",
                "errors": odds_errors[:10],
            }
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
                        } for c in comp.get("competitors", [])],
                        "odds": odds_by_event.get(str(event.get("id") or ""), []),
                        "lineups": [{
                            "team_id": str(c.get("id") or c.get("team", {}).get("id") or ""),
                            "team": c.get("team", {}).get("displayName") or c.get("team", {}).get("name") or "Unknown",
                            "status": "Confirmed" if len(confirmed_by_event.get(str(event.get("id") or ""), {}).get(str(c.get("id") or c.get("team", {}).get("id") or ""), [])) == 5 else "Not announced",
                            "confirmed": confirmed_by_event.get(str(event.get("id") or ""), {}).get(str(c.get("id") or c.get("team", {}).get("id") or ""), []),
                            "expected": [],
                            "source": confirmed_source_by_event.get(str(event.get("id") or "")) or "ESPN game summary boxscore",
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


# Current team rosters. ESPN's public roster endpoint is unofficial; failures
# are recorded per team so the dashboard can distinguish missing data.
try:
    roster_rows = []
    roster_errors = []
    teams_for_roster = snapshot.get("feeds", {}).get("teams", {}).get("teams", [])
    for team in teams_for_roster:
        team_id = str(team.get("id", ""))
        if not team_id:
            continue
        try:
            roster_data = fetch(f"{BASE}/teams/{team_id}/roster")
            found = {}
            def collect_athletes(node):
                if isinstance(node, dict):
                    athlete_id = node.get("id")
                    # Ignore category/group nodes such as "Center" that also
                    # carry an ESPN id and displayName but are not athletes.
                    athlete_name = node.get("fullName")
                    if not athlete_name and node.get("firstName") and node.get("lastName"):
                        athlete_name = str(node["firstName"]) + " " + str(node["lastName"])
                    if athlete_id and athlete_name:
                        pos = node.get("position")
                        found[str(athlete_id)] = {
                            "id": str(athlete_id),
                            "name": athlete_name,
                            "position": pos.get("abbreviation") if isinstance(pos, dict) else pos,
                            "jersey": node.get("jersey"),
                            "team_id": team_id,
                            "team": team.get("displayName", "Unknown"),
                            "team_abbreviation": team.get("abbreviation", ""),
                        }
                    for value in node.values():
                        if isinstance(value, (dict, list)):
                            collect_athletes(value)
                elif isinstance(node, list):
                    for value in node:
                        if isinstance(value, (dict, list)):
                            collect_athletes(value)
            collect_athletes(roster_data.get("athletes", roster_data))
            roster_rows.extend(found.values())
            time.sleep(0.15)
        except Exception as exc:
            roster_errors.append({"team": team.get("displayName", team_id), "error": str(exc)})
    snapshot["feeds"]["rosters"] = {
        "ok": len(roster_rows) > 0,
        "count": len(roster_rows),
        "teams_loaded": len({p["team_id"] for p in roster_rows}),
        "errors": roster_errors[:10],
        "players": sorted(roster_rows, key=lambda p: (p["team"], p["name"])),
        "note": "Current roster directory; not game-log or availability data."
    }
except Exception as exc:
    snapshot["feeds"]["rosters"] = {"ok": False, "count": 0, "error": str(exc), "players": []}


# Full-season ESPN player game logs, cached once per UTC day.
def parse_season_gamelog(player, season):
    url = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/" + str(player["id"]) + "/gamelog?season=" + str(season)
    try:
        data = fetch(url)
    except Exception as exc:
        return player, [], str(exc)
    meta_events = data.get("events", {})
    if isinstance(meta_events, list):
        meta_events = {str(x.get("id")): x for x in meta_events if x.get("id")}
    default_labels = data.get("labels") or data.get("names") or []
    rows, seen = [], set()
    def add(event_row, season_type=""):
        event_id = str(event_row.get("eventId") or event_row.get("id") or "")
        if not event_id or event_id in seen:
            return
        stats_values = event_row.get("stats") or []
        labels = event_row.get("labels") or event_row.get("names") or default_labels
        # Some ESPN flat gamelog responses include DATE/OPP/RESULT in the
        # header even though those fields are stored in event metadata, not stats.
        if len(labels) - len(stats_values) == 3 and [str(x).strip().lower() for x in labels[:3]] == ["date", "opp", "result"]:
            labels = labels[3:]
        if len(labels) > len(stats_values):
            labels = labels[-len(stats_values):] if stats_values else []
        raw = {str(k).strip().lower().replace(" ", "").replace("_", ""): v for k, v in zip(labels, stats_values)}
        aliases = {
            "points": ("pts", "points"),
            "rebounds": ("reb", "trb", "totalrebounds", "rebounds"),
            "assists": ("ast", "assists"),
            "threes": ("3pm", "3ptm", "fg3m", "threepointersmade", "3p", "3pt", "threepointfieldgoalsmade-threepointfieldgoalsattempted"),
            "steals": ("stl", "steals"),
            "blocks": ("blk", "blocks"),
            "turnovers": ("to", "tov", "turnovers"),
            "fouls": ("pf", "personalfouls", "fouls"),
            "ft_attempted": ("fta", "freethrowsattempted", "ft", "freethrowsmade-freethrowsattempted"),
            "minutes": ("min", "mins", "minutes", "mp"),
        }
        values = {}
        for target, keys in aliases.items():
            value = next((raw[k] for k in keys if k in raw), None)
            if value is None:
                continue
            try:
                token = str(value).strip()
                if token in ("", "--", "-", "N/A", "DNP"):
                    continue
                if ":" in token and target == "minutes":
                    parts = token.split(":")
                    number = float(parts[0]) + (float(parts[1]) / 60 if len(parts) > 1 else 0)
                elif target in ("threes", "ft_attempted") and ("-" in token or "–" in token):
                    made_attempted = token.replace("–", "-").split("-", 1)
                    number = float(made_attempted[0] if target == "threes" else made_attempted[1])
                else:
                    number = float(token.replace(",", ""))
                values[target] = round(number, 2)
            except (TypeError, ValueError):
                pass
        if not any(k in values for k in ("points", "rebounds", "assists")):
            return
        meta = meta_events.get(event_id, {}) if isinstance(meta_events, dict) else {}
        opponent = meta.get("opponent") or event_row.get("opponent") or {}
        opponent_name = opponent if isinstance(opponent, str) else (opponent.get("displayName") or opponent.get("name") or opponent.get("abbreviation"))
        rows.append({
            "game_id": event_id,
            "date": meta.get("gameDate") or meta.get("date") or event_row.get("date"),
            "opponent": opponent_name,
            "result": meta.get("gameResult") or event_row.get("gameResult"),
            "season_type": season_type,
            **values,
        })
        seen.add(event_id)
    for st in data.get("seasonTypes", []):
        st_name = st.get("displayName") or st.get("name") or ""
        if st_name and "regular" not in st_name.lower():
            continue
        for category in st.get("categories", []):
            for event_row in category.get("events", []):
                add(event_row, st_name)
    if not rows and isinstance(data.get("events"), list):
        for event_row in data["events"]:
            add(event_row, "Regular Season")
    rows.sort(key=lambda x: x.get("date") or "", reverse=True)
    return player, rows, None


def summarize_game_log(rows):
    # Derived combo totals use only recorded box-score components.
    for row in rows:
        for combo, parts in {
            "pts_ast": ("points", "assists"),
            "pts_reb": ("points", "rebounds"),
            "reb_ast": ("rebounds", "assists"),
            "pts_reb_ast": ("points", "rebounds", "assists"),
        }.items():
            row[combo] = sum(row[key] for key in parts) if all(row.get(key) is not None for key in parts) else None
        counted = [row.get(key, 0) for key in ("points", "rebounds", "assists", "steals", "blocks")]
        row["double_double"] = sum(value >= 10 for value in counted) >= 2 if any(row.get(key) is not None for key in ("points", "rebounds", "assists", "steals", "blocks")) else None
        row["triple_double"] = sum(value >= 10 for value in counted) >= 3 if any(row.get(key) is not None for key in ("points", "rebounds", "assists", "steals", "blocks")) else None
    stats = ("points", "rebounds", "assists", "threes", "pts_ast", "pts_reb", "reb_ast", "pts_reb_ast",
             "steals", "blocks", "turnovers", "fouls", "ft_attempted", "minutes")
    result = {"games_played": len(rows), "season_averages": {}}
    for stat in stats:
        vals = [row[stat] for row in rows if row.get(stat) is not None]
        result["season_averages"][stat] = round(sum(vals) / len(vals), 2) if vals else None
        for window in (5, 10, 15, 20):
            sample = rows[:window]
            sample_vals = [row[stat] for row in sample if row.get(stat) is not None]
            result[stat + "_l" + str(window)] = round(sum(sample_vals) / len(sample_vals), 2) if sample_vals else None
            result[stat + "_games_l" + str(window)] = len(sample_vals)
    result["double_doubles"] = sum(row.get("double_double") is True for row in rows)
    result["triple_doubles"] = sum(row.get("triple_double") is True for row in rows)
    return result


try:
    roster_players = snapshot.get("feeds", {}).get("rosters", {}).get("players", [])
    season_year = NOW.year + 1 if NOW.month >= 7 else NOW.year
    old_feed = PREVIOUS_SNAPSHOT.get("feeds", {}).get("season_gamelogs", {})
    cache_fresh = old_feed.get("collector_version") == 4 and old_feed.get("season") == season_year and old_feed.get("refreshed_date") == NOW.strftime("%Y-%m-%d") and isinstance(old_feed.get("players"), list)
    cached = {str(x.get("player_id")): x for x in old_feed.get("players", []) if x.get("player_id") is not None} if cache_fresh else {}
    todo = [p for p in roster_players if str(p.get("id", "")) and str(p.get("id")) not in cached]
    fetched_count, errors = 0, []
    if todo:
        with ThreadPoolExecutor(max_workers=6) as pool:
            futures = [pool.submit(parse_season_gamelog, player, season_year) for player in todo]
            for future in as_completed(futures):
                player, games, error = future.result()
                pid = str(player.get("id"))
                if error:
                    errors.append({"player": player.get("name"), "error": error[:160]})
                    continue
                cached[pid] = {
                    "player_id": pid, "player": player.get("name"),
                    "team_id": str(player.get("team_id", "")), "team": player.get("team"),
                    "position": player.get("position"), "games": games,
                    **summarize_game_log(games),
                }
                fetched_count += 1
    for player in roster_players:
        pid = str(player.get("id", ""))
        if pid and pid not in cached:
            cached[pid] = {
                "player_id": pid, "player": player.get("name"),
                "team_id": str(player.get("team_id", "")), "team": player.get("team"),
                "position": player.get("position"), "games": [],
                **summarize_game_log([]),
            }
    season_rows = sorted(cached.values(), key=lambda x: (x.get("team") or "", x.get("player") or ""))
    snapshot["feeds"]["season_gamelogs"] = {
        "ok": bool(season_rows), "source": "ESPN public Web API v3 (unofficial; free)",
        "season": season_year, "collector_version": 4,
        "refreshed_date": old_feed.get("refreshed_date") if cache_fresh else NOW.strftime("%Y-%m-%d"),
        "players_count": len(season_rows),
        "players_with_games": sum(1 for x in season_rows if x.get("games_played", 0) > 0),
        "new_logs_fetched_this_run": fetched_count,
        "request_errors": len(errors), "errors": errors[:12],
        "note": "Regular-season game logs with box-score counting stats, derived combo totals, double-double/triple-double flags, L5/L10/L15/L20 and season averages. Fantasy scoring and split-period markets require separate source data. Missing values are not estimated.",
        "players": season_rows,
    }
except Exception as exc:
    snapshot["feeds"]["season_gamelogs"] = PREVIOUS_SNAPSHOT.get("feeds", {}).get("season_gamelogs", {"ok": False, "error": str(exc), "players": []})

# Historical player logs for H2H. Keep these separate from current-season form.
# Five prior seasons are cached by stable ESPN athlete ID + season, so a trade
# never changes the player's opponent history and completed seasons are not
# downloaded again on every refresh.
try:
    current_year = season_year
    history_feed = PREVIOUS_SNAPSHOT.get("feeds", {}).get("h2h_gamelogs", {})
    old_players = {str(row.get("player_id")): row for row in history_feed.get("players", []) if row.get("player_id") is not None}
    history_rows, history_errors, history_fetched = [], [], 0
    seasons_to_keep = list(range(max(2003, current_year - 5), current_year))
    pending = {}
    season_logs_by_player = {}
    roster_by_id = {}
    for roster_player in roster_players:
        pid = str(roster_player.get("id") or "")
        if not pid:
            continue
        roster_by_id[pid] = roster_player
        old_row = old_players.get(pid, {})
        old_seasons = old_row.get("seasons", {}) if isinstance(old_row.get("seasons"), dict) else {}
        season_logs_by_player[pid] = {}
        for hist_season in seasons_to_keep:
            cached_games = old_seasons.get(str(hist_season))
            if isinstance(cached_games, list):
                season_logs_by_player[pid][str(hist_season)] = cached_games
            else:
                pending[(pid, str(hist_season))] = (roster_player, hist_season)
    # Fetch missing player/season combinations concurrently; all completed
    # seasons are cached on subsequent daily refreshes.
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = {
            pool.submit(parse_season_gamelog, player, hist_season): (pid, str(hist_season))
            for (pid, _), (player, hist_season) in pending.items()
        }
        for future in as_completed(futures):
            pid, hist_season = futures[future]
            player, fetched_games, error = future.result()
            if error:
                history_errors.append({"player": player.get("name"), "season": int(hist_season), "error": error[:120]})
                continue
            for game in fetched_games:
                game["season"] = int(hist_season)
            season_logs_by_player[pid][hist_season] = fetched_games
            history_fetched += 1
    for pid, roster_player in roster_by_id.items():
        season_logs = season_logs_by_player[pid]
        combined = [game for games_for_season in season_logs.values() for game in games_for_season]
        combined.sort(key=lambda game: game.get("date") or "", reverse=True)
        history_rows.append({"player_id": pid, "player": roster_player.get("name"), "team": roster_player.get("team"), "seasons": season_logs, "games": combined})
    snapshot["feeds"]["h2h_gamelogs"] = {
        "ok": bool(history_rows), "source": "ESPN public Web API v3 (unofficial; free)",
        "seasons_covered": seasons_to_keep, "players_count": len(history_rows),
        "historical_seasons_fetched_this_run": history_fetched, "request_errors": len(history_errors),
        "errors": history_errors[:20],
        "note": "Historical regular-season box-score logs cached by stable ESPN athlete ID. Separate from current-season form; coverage is limited to the listed seasons.",
        "players": history_rows,
    }
except Exception as exc:
    snapshot["feeds"]["h2h_gamelogs"] = PREVIOUS_SNAPSHOT.get("feeds", {}).get("h2h_gamelogs", {"ok": False, "error": str(exc), "players": []})

# Position splits use full-season player logs and the source's broad G/F/C labels.
try:
    position_players = snapshot.get("feeds", {}).get("season_gamelogs", {}).get("players", [])
    position_feed = build_position_defense(position_players)
    position_feed["updated_at"] = NOW.isoformat()
    position_feed["season"] = season_year
    position_feed["rank_scale"] = "#1-#10 tough; #11-#20 neutral; #21-#30 soft"
    position_feed["rank_coverage_required"] = 30
    snapshot["feeds"]["position_defense"] = position_feed
except Exception as exc:
    snapshot["feeds"]["position_defense"] = {"ok": False, "error": str(exc), "teams": []}


# Build team-level defensive soft spots from completed box scores over the
# last 10 calendar days. These are team averages allowed, not position DvP.
try:
    games = []
    for offset in range(35):
        day = (NOW - timedelta(days=offset)).strftime("%Y%m%d")
        data = fetch(f"{BASE}/scoreboard?dates={day}")
        for event in data.get("events", []):
            status = event.get("status", {}).get("type", {})
            if status.get("completed") and event.get("id"):
                games.append({"id": event["id"], "date": event.get("date"), "competitors": event.get("competitions", [{}])[0].get("competitors", [])})
    unique_games = {game["id"]: game for game in games}
    allowed = defaultdict(list)
    player_games = defaultdict(list)
    player_starts = defaultdict(list)
    for event_id, game in unique_games.items():
        try:
            summary = fetch(f"{BASE}/summary?event={event_id}")
        except Exception as exc:
            print(f"Skipping unavailable boxscore {event_id}: {exc}")
            continue
        box = summary.get("boxscore", {})
        teams = box.get("teams", [])
        # ESPN boxscore player groups expose stat labels alongside each player's
        # stat values. Keep only fields whose labels are explicitly present.
        for player_group in box.get("players", []):
            team_name = player_group.get("team", {}).get("displayName", "Unknown")
            team_id = str(player_group.get("team", {}).get("id", ""))
            for category in player_group.get("statistics", []):
                labels = category.get("names", category.get("labels", []))
                for athlete_row in category.get("athletes", []):
                    athlete = athlete_row.get("athlete", {})
                    raw_stats = athlete_row.get("stats", [])
                    if not athlete.get("id") or not labels or not isinstance(raw_stats, list):
                        continue
                    values = {}
                    for label, raw in zip(labels, raw_stats):
                        key = str(label).lower().replace(" ", "").replace("_", "").replace(".", "")
                        aliases = {
                            "pts": "points", "point": "points", "points": "points",
                            "reb": "rebounds", "trb": "rebounds", "totalrebounds": "rebounds",
                            "rebounds": "rebounds",
                            "ast": "assists", "assist": "assists", "assists": "assists",
                            "min": "minutes", "mins": "minutes", "minutes": "minutes",
                        }
                        stat_name = aliases.get(key)
                        try:
                            if stat_name:
                                # ESPN commonly formats minutes as MM:SS.
                                value = float(str(raw).split(":")[0]) if stat_name == "minutes" else float(str(raw).replace(",", ""))
                                values[stat_name] = value
                        except (TypeError, ValueError):
                            continue
                    started_raw = athlete_row.get("starter", athlete_row.get("isStarter", False))
                    started = started_raw is True or str(started_raw).strip().lower() in ("true", "1", "yes")
                    player_starts[str(athlete["id"])].append({
                        "team_id": team_id, "game_id": event_id,
                        "date": game.get("date"), "started": started,
                        "minutes": values.get("minutes"),
                    })
                    if any(k in values for k in ("points", "rebounds", "assists")):
                        player_games[str(athlete["id"])].append({
                            "player_id": str(athlete["id"]),
                            "player": athlete.get("displayName", athlete.get("fullName", "Unknown")),
                            "team_id": team_id,
                            "team": team_name,
                            "date": game.get("date"),
                            "game_id": event_id,
                            "started": started,
                            **values,
                        })
        if len(teams) < 2:
            continue
        parsed = []
        for entry in teams:
            team = entry.get("team", {})
            stats = {}
            for stat in entry.get("statistics", []):
                raw_key = stat.get("name") or stat.get("abbreviation") or stat.get("displayName") or ""
                key_token = str(raw_key).lower().replace(" ", "").replace("_", "").replace(".", "")
                aliases = {
                    "pts": "points", "point": "points", "points": "points",
                    "reb": "rebounds", "trb": "rebounds", "totalrebounds": "rebounds", "rebounds": "rebounds",
                    "ast": "assists", "assist": "assists", "assists": "assists",
                }
                key = aliases.get(key_token, key_token)
                raw = stat.get("displayValue", stat.get("value"))
                try:
                    stats[key] = float(str(raw).replace(",", ""))
                except (TypeError, ValueError):
                    continue
            parsed.append((str(team.get("id", "")), team.get("displayName", "Unknown"), stats))
        if len(parsed) != 2:
            continue
        # ESPN team boxscore statistics may omit points; the completed scoreboard
        # carries the official final score, which is the opponent's points allowed.
        score_by_team = {
            str(c.get("id") or c.get("team", {}).get("id", "")): c.get("score")
            for c in game.get("competitors", [])
            if (c.get("id") or c.get("team", {}).get("id")) and c.get("score") is not None
        }
        for idx, (team_id, team_name, _) in enumerate(parsed):
            opponent_id, opponent_name, opponent_stats = parsed[1 - idx]
            # The opponent's box-score totals are what this defense allowed.
            values = {}
            for key in ("points", "rebounds", "assists"):
                if key in opponent_stats:
                    values[key] = opponent_stats[key]
            if "points" not in values:
                try:
                    scoreboard_points = score_by_team.get(opponent_id)
                    if scoreboard_points is not None:
                        values["points"] = float(str(scoreboard_points).replace(",", ""))
                except (TypeError, ValueError):
                    pass
            if values:
                allowed[team_id].append({
                    "team": team_name, "opponent": opponent_name,
                    "date": game.get("date"), **values
                })
        time.sleep(0.7)

    # Count starts across each team's five most recent completed games.
    team_recent_game_ids = defaultdict(list)
    for game in sorted(unique_games.values(), key=lambda x: x.get("date") or "", reverse=True):
        for competitor in game.get("competitors", []):
            team_id = str(competitor.get("id") or competitor.get("team", {}).get("id") or "")
            if team_id and len(team_recent_game_ids[team_id]) < 5:
                team_recent_game_ids[team_id].append(game["id"])
    rotation_by_player = {}
    for player_id, starts in player_starts.items():
        team_id = str(starts[0].get("team_id") or "")
        sample_ids = set(team_recent_game_ids.get(team_id, []))
        sample = [row for row in starts if row.get("game_id") in sample_ids]
        rotation_by_player[player_id] = {
            "starts_last5": sum(1 for row in sample if row.get("started")),
            "team_games_sampled": len(sample_ids),
            "last_started_date": next((row.get("date") for row in sorted(sample, key=lambda x: x.get("date") or "", reverse=True) if row.get("started")), None),
            "rotation_sample_source": "ESPN completed-game boxscores",
        }
    for roster_player in snapshot.get("feeds", {}).get("rosters", {}).get("players", []):
        roster_player.update(rotation_by_player.get(str(roster_player.get("id")), {
            "starts_last5": None, "team_games_sampled": 0,
            "last_started_date": None,
            "rotation_sample_source": "No verified recent boxscore sample",
        }))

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
            key=lambda row: row[f"{stat}_allowed_l10"]
        )
        for rank, row in enumerate(ranked, 1):
            row[f"{stat}_allowed_rank_l10"] = rank
            row[f"{stat}_allowed_rank_count_l10"] = len(ranked)
    snapshot["feeds"]["team_defense"] = {
        "ok": True, "window_days": 10, "count": len(defense),
        "note": "Team-level opponent box-score averages; not position-based DvP.",
        "teams": defense,
    }

    players = []
    for player_id, records in player_games.items():
        records.sort(key=lambda row: row.get("date") or "", reverse=True)
        row = {
            "player_id": player_id,
            "player": records[0]["player"],
            "team_id": records[0]["team_id"],
            "team": records[0]["team"],
            "games_sampled": len(records),
            "recent_games": records[:10],
        }
        for window in (5, 10):
            sample = records[:window]
            row[f"games_l{window}"] = len(sample)
            for stat in ("points", "rebounds", "assists", "minutes"):
                vals = [game[stat] for game in sample if stat in game]
                row[f"{stat}_l{window}"] = round(sum(vals) / len(vals), 1) if vals else None
        players.append(row)
    players.sort(key=lambda row: row.get("games_l10", 0), reverse=True)
    snapshot["feeds"]["player_logs"] = {
        "ok": True, "window_days": 10, "count": len(players),
        "note": "Player box-score averages from completed games in the last 10 calendar days; sample sizes vary.",
        "players": players,
    }
except Exception as exc:
    snapshot["feeds"]["team_defense"] = {"ok": False, "error": str(exc)}

# Build lineups independently of defensive-stat processing failures.
injury_by_id = {}
injury_names_by_team = defaultdict(set)

def clean_player_key(value):
    key = clean_team_key(value)
    for suffix in ("jr", "sr", "ii", "iii", "iv", "v"):
        if key.endswith(suffix):
            key = key[:-len(suffix)]
    return key

for injury_team in snapshot.get("feeds", {}).get("injuries", {}).get("items", []):
    team_obj = injury_team.get("team") if isinstance(injury_team.get("team"), dict) else {}
    injury_team_id = str(team_obj.get("id") or injury_team.get("teamId") or injury_team.get("team_id") or injury_team.get("id") or "")
    team_keys = {key for key in (
        injury_team_id,
        clean_team_key(team_obj.get("displayName") or team_obj.get("name") or ""),
        clean_team_key(injury_team.get("displayName") or injury_team.get("name") or ""),
    ) if key}
    for injury in injury_team.get("injuries", []):
        athlete = injury.get("athlete") or {}
        pid = str(athlete.get("id") or injury.get("player_id") or "")
        injury_type = injury.get("type")
        type_description = injury_type.get("description") if isinstance(injury_type, dict) else injury_type
        status = injury.get("status") or type_description or "Unknown"
        entry = {"status": status, "note": injury.get("shortComment") or ""}
        if pid:
            injury_by_id[pid] = entry
        if any(token in str(status).lower() for token in ("out", "inactive", "suspend", "doubtful", "injured reserve")):
            athlete_name = athlete.get("displayName") or athlete.get("fullName") or injury.get("name") or ""
            name_key = clean_player_key(athlete_name)
            if name_key:
                for team_key in team_keys:
                    injury_names_by_team[team_key].add(name_key)

def unavailable_player(player, team_id="", team_name=""):
    pid = str(player.get("id") or player.get("player_id") or "")
    injury = injury_by_id.get(pid)
    status = str((injury or {}).get("status") or "").lower()
    if any(token in status for token in ("out", "inactive", "suspend", "doubtful", "injured reserve")):
        return True
    name_key = clean_player_key(player.get("name") or player.get("fullName") or "")
    team_keys = (str(team_id or ""), clean_team_key(team_name))
    return bool(name_key and any(name_key in injury_names_by_team.get(key, set()) for key in team_keys if key))

roster_by_team = defaultdict(list)
for player in snapshot.get("feeds", {}).get("rosters", {}).get("players", []):
    roster_by_team[str(player.get("team_id") or "")].append(player)
for event in snapshot.get("feeds", {}).get("scoreboard", {}).get("events", []):
    for lineup in event.get("competitions", [{}])[0].get("lineups", []):
        team_id = str(lineup.get("team_id") or "")
        confirmed = lineup.get("confirmed") or []
        # Prefer the official NBA daily lineup file when it supplies five players.
        team_name = str(lineup.get("team") or "")
        official = nba_daily_lineups.get(clean_team_key(team_name))
        if not official:
            abbr = next((p.get("team_abbreviation") for p in roster_by_team.get(team_id, []) if p.get("team_abbreviation")), "")
            official = nba_daily_lineups.get(clean_team_key(abbr))
        if official and len(official.get("players", [])) == 5:
            official_players = [p for p in official["players"] if not unavailable_player(p, team_id, team_name)]
            if len(official_players) == 5:
                if str(official.get("status", "")).lower() == "confirmed":
                    lineup["confirmed"] = official_players
                    lineup["expected"] = official_players
                    lineup["status"] = "Confirmed"
                else:
                    lineup["confirmed"] = []
                    lineup["expected"] = official_players
                    lineup["status"] = "Expected"
                lineup["source"] = official["source"]
                continue
        # A posted lineup can be superseded by a team-scoped injury update.
        if len(confirmed) == 5 and not any(unavailable_player(p, team_id, team_name) for p in confirmed):
            lineup["status"] = "Confirmed"
            lineup["expected"] = confirmed
            continue
        lineup["confirmed"] = []
        candidates = []
        recent_game_ids = team_recent_game_ids.get(team_id, [])
        recent_team_games = set(recent_game_ids)
        for player in roster_by_team.get(team_id, []):
            player_id = str(player.get("id") or "")
            if not player_id:
                continue
            injury = injury_by_id.get(player_id)
            if unavailable_player(player, team_id, team_name):
                continue
            # Use every athlete row from recent ESPN boxscores, not only
            # rows that also contained parsed points/rebounds/assists stats.
            # Some ESPN categories omit those stats for rotation players,
            # which previously left fewer than five lineup candidates.
            appearances = [
                row for row in player_starts.get(player_id, [])
                if row.get("game_id") in recent_team_games and row.get("team_id") == team_id
            ]
            if not appearances:
                continue
            starts = sum(1 for row in appearances if row.get("started"))
            minutes = [float(row.get("minutes") or 0) for row in appearances if row.get("minutes") is not None]
            avg_minutes = sum(minutes) / len(minutes) if minutes else 0
            # Prioritize actual recent starters, then established rotation players
            # by minutes. This allows a healthy replacement to fill a vacancy
            # when an injured regular has not played in the recent sample.
            candidates.append({
                "id": player_id, "name": player.get("name"),
                "position": player.get("position"),
                "starts_last5": starts, "recent_appearances": len(appearances),
                "recent_minutes": round(avg_minutes, 1),
                "injury_status": (injury or {}).get("status")
            })
        # A starter from the most recent completed game takes precedence
        # over someone who started more often earlier in the sample. This
        # prevents a returning starter (e.g. Jaylen Brown) being displaced by
        # a temporary replacement (e.g. Dominick Barlow) on a 2-of-4 count.
        most_recent_game_id = recent_game_ids[0] if recent_game_ids else None
        for candidate in candidates:
            candidate["started_most_recent"] = any(
                row.get("game_id") == most_recent_game_id and row.get("started")
                for row in player_starts.get(candidate["id"], [])
                if row.get("team_id") == team_id
            )
        candidates.sort(key=lambda p: (
            p["started_most_recent"], p["starts_last5"],
            p["recent_minutes"], p["recent_appearances"]
        ), reverse=True)
        # Tier 2: injury-adjusted recent starters. If fewer than five remain,
        # promote healthy players from ESPN's positional depth chart.
        if len(candidates) < 5:
            try:
                depth = depth_chart_players(team_id)
                by_id = {str(p.get("id")): p for p in roster_by_team.get(team_id, [])}
                by_name = {clean_team_key(p.get("name")): p for p in roster_by_team.get(team_id, []) if p.get("name")}
                already = {str(p.get("id") or "") for p in candidates}
                already_names = {clean_team_key(p.get("name")) for p in candidates if p.get("name")}
                represented_roles = set()
                for current in candidates:
                    represented_roles.update(normalize_position_roles(current.get("position")))
                position_priority = {"C": 0, "PF": 1, "SF": 2, "SG": 3, "PG": 4}
                position_order = sorted(
                    ("PG", "SG", "SF", "PF", "C"),
                    key=lambda pos: (bool(normalize_position_roles(pos) & represented_roles), position_priority[pos])
                )
                for pos in position_order:
                    if len(candidates) >= 5:
                        break
                    for rank, dp in enumerate(depth.get(pos, []), 1):
                        player_id = str(dp.get("id") or "")
                        depth_name = str(dp.get("name") or "").strip()
                        name_key = clean_team_key(depth_name)
                        roster_player = by_id.get(player_id) or by_name.get(name_key)
                        # The depth-chart endpoint is already scoped to this team.
                        # Do not discard its athlete just because the separate roster
                        # endpoint omitted the player or returned a different ID.
                        if (player_id and player_id in already) or (name_key and name_key in already_names):
                            continue
                        if not player_id and not depth_name:
                            continue
                        injury = injury_by_id.get(player_id) if player_id else None
                        if unavailable_player(dp, team_id, team_name):
                            continue
                        candidate_id = player_id or ("depth-" + name_key)
                        candidates.append({
                            "id": candidate_id, "name": (roster_player or {}).get("name") or depth_name,
                            "position": pos, "starts_last5": 0, "recent_appearances": 0,
                            "recent_minutes": 0, "depth_chart_rank": rank,
                            "injury_status": (injury or {}).get("status"),
                            "projection_basis": "ESPN team depth chart; roster-feed ID/name mismatch tolerated",
                        })
                        already.add(candidate_id)
                        if name_key:
                            already_names.add(name_key)
                        break
            except Exception as exc:
                lineup["depth_chart_error"] = str(exc)[:160]
        # Last-resort free fallback: use the current ESPN roster and recent
        # rotation evidence to complete a clearly PROJECTED five. This is not
        # marked confirmed and still excludes players reported OUT/Doubtful.
        if len(candidates) < 5:
            already = {str(p.get("id") or "") for p in candidates}
            roster_fallback = []
            for player in roster_by_team.get(team_id, []):
                player_id = str(player.get("id") or "")
                if not player_id or player_id in already:
                    continue
                injury = injury_by_id.get(player_id)
                if unavailable_player(player, team_id, team_name):
                    continue
                roster_fallback.append({
                    "id": player_id, "name": player.get("name") or "Unknown",
                    "position": player.get("position") or "",
                    "starts_last5": int(player.get("starts_last5") or 0),
                    "recent_appearances": int(player.get("team_games_sampled") or 0),
                    "recent_minutes": 0,
                    "injury_status": (injury or {}).get("status"),
                    "projection_basis": "Current ESPN roster; limited recent rotation evidence",
                })
            # Fill missing positional roles before adding another player at
            # a position already represented. In particular, do not rank C
            # below guards/forwards when the projected five has no center.
            represented = set()
            for current in candidates:
                represented.update(normalize_position_roles(current.get("position")))
            def fallback_position_priority(player):
                positions = normalize_position_roles(player.get("position"))
                missing = positions - represented
                # Centers and forwards are deliberately preferred when those
                # roles are absent; this is a projection, not a confirmed lineup.
                role_score = max(({"C": 5, "PF": 4, "SF": 3, "SG": 2, "PG": 1}.get(pos, 0) for pos in missing), default=0)
                return role_score
            roster_fallback.sort(key=lambda p: (
                fallback_position_priority(p),
                p["starts_last5"], p["recent_appearances"],
                p["recent_minutes"]
            ), reverse=True)
            candidates.extend(roster_fallback[:max(0, 5 - len(candidates))])
            if roster_fallback:
                lineup["projection_note"] = "Projected using current roster because recent starter/depth-chart data did not identify five."
        # Deduplicate by both provider ID and normalized player name. ESPN's
        # roster, boxscore and depth-chart feeds can disagree on player IDs.
        unique_candidates = []
        seen_candidate_ids, seen_candidate_names = set(), set()
        for candidate in candidates:
            candidate_id = str(candidate.get("id") or "")
            candidate_name = clean_player_key(candidate.get("name"))
            if (candidate_id and candidate_id in seen_candidate_ids) or (candidate_name and candidate_name in seen_candidate_names):
                continue
            unique_candidates.append(candidate)
            if candidate_id:
                seen_candidate_ids.add(candidate_id)
            if candidate_name:
                seen_candidate_names.add(candidate_name)
        candidates = unique_candidates
        # Refill any slot exposed by deduplication, selecting the next best
        # eligible roster player while updating positional coverage each time.
        represented_after_dedupe = set()
        for current in candidates:
            represented_after_dedupe.update(normalize_position_roles(current.get("position")))
        while len(candidates) < 5:
            remaining = []
            for player in roster_by_team.get(team_id, []):
                player_id = str(player.get("id") or "")
                player_name = clean_player_key(player.get("name"))
                if not player_id or player_id in seen_candidate_ids or (player_name and player_name in seen_candidate_names):
                    continue
                if unavailable_player(player, team_id, team_name):
                    continue
                roles = normalize_position_roles(player.get("position"))
                missing = roles - represented_after_dedupe
                role_score = max(({"C": 5, "PF": 4, "SF": 3, "SG": 2, "PG": 1, "F": 3, "G": 1}.get(pos, 0) for pos in missing), default=0)
                remaining.append((role_score, int(player.get("starts_last5") or 0), player.get("name") or "", player))
            if not remaining:
                break
            remaining.sort(key=lambda item: (item[0], item[1]), reverse=True)
            player = remaining[0][3]
            candidate = {
                "id": str(player.get("id")), "name": player.get("name") or "Unknown",
                "position": player.get("position") or "", "starts_last5": int(player.get("starts_last5") or 0),
                "recent_appearances": int(player.get("team_games_sampled") or 0), "recent_minutes": 0,
                "projection_basis": "Healthy current-roster backfill after ID/name deduplication",
            }
            candidates.append(candidate)
            seen_candidate_ids.add(str(player.get("id")))
            if player_name := clean_player_key(player.get("name")):
                seen_candidate_names.add(player_name)
            represented_after_dedupe.update(normalize_position_roles(candidate.get("position")))

        # Preserve partial projections; the UI can show named players plus
        # TBD positions instead of discarding the whole lineup.
        lineup["expected"] = candidates[:5]
        lineup["status"] = "Expected" if candidates else "Not announced"
        lineup["source"] = "ESPN recent starters + current injury report + ESPN depth chart fallback"

# Audit all 30 clubs on every refresh, not just teams on today's slate.
lineup_audit = []
slate_lineups = {
    str(lineup.get("team_id") or ""): lineup
    for event in snapshot.get("feeds", {}).get("scoreboard", {}).get("events", [])
    for lineup in event.get("competitions", [{}])[0].get("lineups", [])
}
for team in snapshot.get("feeds", {}).get("teams", {}).get("teams", []):
    team_id = str(team.get("id") or "")
    team_name = str(team.get("displayName") or team.get("name") or team_id)
    team_roster = roster_by_team.get(team_id, [])
    eligible_roster = [p for p in team_roster if not unavailable_player(p, team_id, team_name)]
    recent_ids = set(team_recent_game_ids.get(team_id, []))
    recent_rotation = []
    for player in eligible_roster:
        pid = str(player.get("id") or "")
        appearances = [row for row in player_starts.get(pid, []) if row.get("game_id") in recent_ids and row.get("team_id") == team_id]
        if appearances:
            recent_rotation.append(player)
    lineup = slate_lineups.get(team_id)
    selected = (lineup.get("confirmed") or []) if lineup and lineup.get("status") == "Confirmed" else ((lineup or {}).get("expected") or [])
    selected_ids = [str(p.get("id") or p.get("player_id") or "") for p in selected]
    selected_names = [clean_player_key(p.get("name") or p.get("fullName")) for p in selected]
    duplicate_ids = len([x for x in selected_ids if x]) != len(set(x for x in selected_ids if x))
    duplicate_names = len([x for x in selected_names if x]) != len(set(x for x in selected_names if x))
    lineup_audit.append({
        "team_id": team_id, "team": team_name,
        "roster_count": len(team_roster),
        "eligible_roster_count": len(eligible_roster),
        "recent_rotation_count": len(recent_rotation),
        "recent_starter_count": sum(1 for p in recent_rotation if int(p.get("starts_last5") or 0) > 0),
        "on_slate": bool(lineup),
        "lineup_status": (lineup or {}).get("status"),
        "selected_count": len(selected),
        "confirmed_count": len(lineup.get("confirmed") or []) if lineup and lineup.get("status") == "Confirmed" else 0,
        "expected_count": len(lineup.get("expected") or []) if lineup else 0,
        "unresolved_slots": max(0, 5 - len(selected)) if lineup else None,
        "duplicate_ids": duplicate_ids,
        "duplicate_names": duplicate_names,
        "source": (lineup or {}).get("source"),
        "reason": (lineup or {}).get("reason") or (lineup or {}).get("projection_note") or (lineup or {}).get("depth_chart_error"),
    })
snapshot["feeds"]["lineup_audit"] = {
    "ok": len(lineup_audit) == 30,
    "team_count": len(lineup_audit),
    "slate_team_count": sum(1 for row in lineup_audit if row["on_slate"]),
    "complete_slate_lineups": sum(1 for row in lineup_audit if row["on_slate"] and row["selected_count"] == 5 and not row["duplicate_ids"] and not row["duplicate_names"]),
    "incomplete_slate_lineups": [row for row in lineup_audit if row["on_slate"] and (row["selected_count"] != 5 or row["duplicate_ids"] or row["duplicate_names"])],
    "teams": lineup_audit,
    "note": "All-team roster, recent rotation, injury eligibility and scheduled-lineup audit. Expected lineups are projections, not confirmations.",
}
print(
    "NBA lineup audit:",
    sum(1 for row in lineup_audit if row["confirmed_count"] == 5 and not row["duplicate_ids"] and not row["duplicate_names"]),
    "/", sum(1 for row in lineup_audit if row["on_slate"]),
    "slate teams with confirmed fives;",
    len(lineup_audit), "teams scanned",
)

# Emit an explicit TOR/WAS payload audit to the Actions log so a successful
# refresh cannot be mistaken for proof that a live boxscore supplied both fives.
for event in snapshot.get("feeds", {}).get("scoreboard", {}).get("events", []):
    competitions = event.get("competitions", [])
    competitors = competitions[0].get("competitors", []) if competitions else []
    team_labels = set()
    for row in competitors:
        raw_team = row.get("team")
        if isinstance(raw_team, dict):
            label = raw_team.get("abbreviation") or raw_team.get("displayName") or raw_team.get("name") or ""
        else:
            label = raw_team or row.get("team_abbreviation") or ""
        team_labels.add(str(label).strip().casefold())
    if team_labels == {"toronto raptors", "washington wizards"} or team_labels == {"tor", "was"}:
        for lineup in (competitions[0].get("lineups", []) if competitions else []):
            confirmed = lineup.get("confirmed") or []
            expected = lineup.get("expected") or []
            print(
                "LIVE STARTER PAYLOAD:",
                "event=", event.get("id"),
                "team=", lineup.get("team"),
                "status=", lineup.get("status"),
                "confirmed_count=", len(confirmed),
                "expected_count=", len(expected),
                "source=", lineup.get("source"),
            )

# Compact per-game audit sidecar. This stays small and is intentionally
# separate from the full NBA snapshot so individual matchups can be verified
# without downloading the 60+ MB data/nba.json artifact.
def audit_team(tricode, lineup, source_error=None):
    confirmed = (lineup or {}).get("confirmed") or []
    valid = (lineup or {}).get("status") == "Confirmed" and len(confirmed) == 5
    return {
        "tricode": tricode,
        "starterCount": len(confirmed),
        "status": "Confirmed" if valid else "Missing",
        "starters": [p.get("name") or "Unknown" for p in confirmed],
        "error": None if valid else (source_error or "No exactly-five confirmed starters returned by ESPN summary or NBA live boxscore"),
    }

audit_games = []
audit_skip_counts = defaultdict(int)
audit_skip_samples = []
scoreboard_events = snapshot.get("feeds", {}).get("scoreboard", {}).get("events", [])

# The persisted snapshot intentionally normalizes ESPN's raw response:
# competitor.team becomes a display-name string, homeAway becomes home_away,
# and lineups live on the competition. Build an ID/name lookup from the
# already-fetched team feed so the audit can consume that persisted schema.
team_rows = snapshot.get("feeds", {}).get("teams", {}).get("teams", [])
team_by_id = {
    str(team.get("id") or ""): team
    for team in team_rows
    if isinstance(team, dict) and team.get("id")
}
team_by_name = {
    clean_team_key(team.get("displayName") or team.get("name")): team
    for team in team_rows
    if isinstance(team, dict) and (team.get("displayName") or team.get("name"))
}

def audit_competitor_code(competitor):
    raw_team = competitor.get("team")
    if isinstance(raw_team, dict):
        direct = raw_team.get("abbreviation") or raw_team.get("shortDisplayName")
        if direct:
            return canonical_tricode(direct)
        team_id = str(raw_team.get("id") or competitor.get("id") or "")
    else:
        team_id = str(competitor.get("id") or "")
    team = team_by_id.get(team_id) or team_by_name.get(clean_team_key(raw_team))
    if team:
        return canonical_tricode(team.get("abbreviation") or team.get("shortDisplayName"))
    # Last-resort normalization for already-abbreviated team labels.
    return canonical_tricode(raw_team)

for event in scoreboard_events:
    competitions = event.get("competitions", [])
    if not competitions:
        audit_skip_counts["no_competitions"] += 1
        if len(audit_skip_samples) < 5:
            audit_skip_samples.append({"event_id": event.get("id"), "reason": "no_competitions"})
        continue
    competition = competitions[0]
    competitors = competition.get("competitors", [])
    if len(competitors) != 2:
        audit_skip_counts["competitor_count_not_two"] += 1
        if len(audit_skip_samples) < 5:
            audit_skip_samples.append({"event_id": event.get("id"), "reason": "competitor_count_not_two"})
        continue

    by_side = {
        str(row.get("homeAway") or row.get("home_away") or "").strip().lower(): row
        for row in competitors
    }
    home_comp, away_comp = by_side.get("home"), by_side.get("away")
    if not home_comp or not away_comp:
        audit_skip_counts["missing_home_away_markers"] += 1
        if len(audit_skip_samples) < 5:
            audit_skip_samples.append({
                "event_id": event.get("id"),
                "reason": "missing_home_away_markers",
                "homeAway_values": [row.get("homeAway", row.get("home_away")) for row in competitors],
                "competitor_team_values": [row.get("team") for row in competitors],
            })
        continue

    home_code, away_code = audit_competitor_code(home_comp), audit_competitor_code(away_comp)
    raw_lineups = competition.get("lineups", [])
    lineups_by_id = {
        str(row.get("team_id") or ""): row
        for row in raw_lineups
        if isinstance(row, dict) and row.get("team_id")
    }
    lineups_by_name = {
        clean_team_key(row.get("team")): row
        for row in raw_lineups
        if isinstance(row, dict) and row.get("team")
    }

    def lineup_for(competitor):
        raw_team = competitor.get("team")
        team_id = str((raw_team.get("id") if isinstance(raw_team, dict) else None) or competitor.get("id") or "")
        return lineups_by_id.get(team_id) or lineups_by_name.get(clean_team_key(raw_team)) or {}

    home_lineup, away_lineup = lineup_for(home_comp), lineup_for(away_comp)
    raw_date = event.get("date") or ""
    try:
        local_date = datetime.fromisoformat(raw_date.replace("Z", "+00:00")).astimezone(ZoneInfo("America/Toronto")).date().isoformat()
    except (TypeError, ValueError):
        local_date = LOCAL_NOW.date().isoformat()
    raw_status = event.get("status")
    if isinstance(raw_status, dict):
        state = str((raw_status.get("type") or {}).get("state") or "").lower()
        status_detail = str((raw_status.get("type") or {}).get("detail") or "")
    else:
        status_detail = str(raw_status or "")
        normalized_status = status_detail.strip().lower()
        state = "in" if any(token in normalized_status for token in ("in progress", "live", "halftime", "quarter")) else ("post" if any(token in normalized_status for token in ("final", "complete")) else "pre")
    match_event = {
        **event,
        "competitions": [{
            "competitors": [
                {"team": {"abbreviation": home_code}},
                {"team": {"abbreviation": away_code}},
            ],
        }],
    }
    nba_game = find_nba_game(nba_live_scoreboard, match_event) if state in ("in", "post") else None
    nba_game_id = str((nba_game or {}).get("gameId") or "") or None
    source = confirmed_source_by_event.get(str(event.get("id") or ""))
    if source == "NBA official live boxscore":
        source_used = "nba_live_boxscore"
    elif source == "ESPN game summary boxscore":
        source_used = "espn_summary"
    else:
        source_used = None
    fallback_tried = ["espn_summary"]
    if state in ("in", "post"):
        fallback_tried.append("nba_live_boxscore")
    event_error = next((row.get("error") for row in odds_errors if row.get("event_id") == str(event.get("id") or "")), None)
    home_audit = audit_team(home_code, home_lineup, event_error)
    away_audit = audit_team(away_code, away_lineup, event_error)
    gate_passed = home_audit["starterCount"] == 5 and away_audit["starterCount"] == 5
    audit_games.append({
        "matchKey": f"{local_date}_{away_code}@{home_code}",
        "espnGameId": str(event.get("id") or "") or None,
        "nbaGameId": nba_game_id,
        "gameStatus": state or status_detail or "unknown",
        "lineupGatePassed": gate_passed,
        "sourceUsed": source_used,
        "fallbackTried": fallback_tried,
        "home": home_audit,
        "away": away_audit,
    })

print(
    "LINEUP AUDIT INPUT:",
    "scoreboard_events=", len(scoreboard_events),
    "games_built=", len(audit_games),
    "skip_counts=", json.dumps(dict(audit_skip_counts), sort_keys=True),
    "skip_samples=", json.dumps(audit_skip_samples, sort_keys=True),
)
audit_summary = {
    "gamesTotal": len(audit_games),
    "gamesConfirmed": sum(1 for game in audit_games if game["lineupGatePassed"]),
    "gamesPending": sum(1 for game in audit_games if not game["lineupGatePassed"]),
    "gamesErrored": sum(1 for game in audit_games if (game["home"]["error"] or game["away"]["error"]) and any("HTTP" in str(x.get("error") or "") for x in odds_errors)),
}
Path("data").mkdir(exist_ok=True)
Path("data/lineup-audit.json").write_text(json.dumps({
    "generatedAt": NOW.isoformat(),
    "slateDate": LOCAL_NOW.date().isoformat(),
    "summary": audit_summary,
    "games": audit_games,
}, indent=2), encoding="utf-8")
print("Wrote data/lineup-audit.json:", json.dumps(audit_summary, sort_keys=True))
Path("data/nba.json").write_text(json.dumps(snapshot, indent=2), encoding="utf-8")
print("Wrote data/nba.json")

# Render the directory into index.html during the data refresh. This gives
# GitHub Pages a visible roster immediately, even if browser fetch/JS fails.
page_path = Path("index.html")
if page_path.exists():
    page = page_path.read_text(encoding="utf-8")
    roster = snapshot.get("feeds", {}).get("rosters", {})
    logs = snapshot.get("feeds", {}).get("player_logs", {})
    players = roster.get("players", []) if isinstance(roster.get("players"), list) else []
    log_by_id = {
        str(row.get("player_id")): row
        for row in (logs.get("players", []) if isinstance(logs.get("players"), list) else [])
    }
    team_map = {}
    for player in players:
        team_id = str(player.get("team_id", ""))
        if team_id:
            team_map[team_id] = {
                "id": team_id,
                "name": player.get("team", "Unknown team"),
                "abbr": player.get("team_abbreviation", ""),
            }
    # Only teams with a game on the scoreboard date appear on the homepage.
    scheduled_names = set()
    scoreboard = snapshot.get("feeds", {}).get("scoreboard", {})
    for event in scoreboard.get("events", []):
        # ESPN timestamps are UTC. Keep only games that are still upcoming on
        # the current Toronto calendar date; otherwise a late-night UTC date
        # rollover can make yesterday's completed games appear as tonight's slate.
        raw_date = event.get("date") or ""
        try:
            event_date = datetime.fromisoformat(raw_date.replace("Z", "+00:00"))
            event_local = event_date.astimezone(ZoneInfo("America/Toronto"))
        except (TypeError, ValueError):
            continue
        if event_local.date() != LOCAL_NOW.date() or event_local <= LOCAL_NOW:
            continue
        for competition in event.get("competitions", []):
            for competitor in competition.get("competitors", []):
                if competitor.get("team"):
                    scheduled_names.add(str(competitor["team"]).strip().casefold())
    teams = sorted(
        [team for team in team_map.values() if team["name"].strip().casefold() in scheduled_names],
        key=lambda row: row["name"],
    )
    scheduled_ids = {team["id"] for team in teams}
    player_rows_source = [p for p in players if str(p.get("team_id", "")) in scheduled_ids]
    team_cards = []
    team_options = []
    for team in teams:
        tid = escape(team["id"], quote=True)
        abbr = escape(team["abbr"], quote=True)
        team_cards.append(
            f'<button type="button" class="roster-team-card" data-roster-team="{tid}">'
            f'<img loading="lazy" alt="" src="https://a.espncdn.com/i/teamlogos/nba/500/{abbr.lower()}.png">'
            f'<span>{abbr}</span></button>'
        )
        team_options.append(f'<option value="{tid}">{escape(team["name"])}</option>')
    player_rows = []
    for player in sorted(player_rows_source, key=lambda row: (row.get("team", ""), row.get("name", ""))):
        pid = escape(str(player.get("team_id", "")), quote=True)
        name = escape(str(player.get("name", "Unknown player")))
        team_name = escape(str(player.get("team", "Unknown team")))
        abbr = escape(str(player.get("team_abbreviation", "")))
        position = escape(str(player.get("position") or ""))
        jersey = escape(str(player.get("jersey") or ""))
        searchable = escape((str(player.get("name", "")) + " " + str(player.get("team", ""))).lower(), quote=True)
        detail = " • ".join(value for value in (abbr, position, f"#{jersey}" if jersey else "") if value)
        recent = log_by_id.get(str(player.get("id")))
        if recent:
            games = int(recent.get("games_l5") or 0)
            sample_label = f"{games}-game avg" if games else "Recent sample"
            stat_line = (
                f'{sample_label}: PTS {recent.get("points_l5", "—")} · '
                f'REB {recent.get("rebounds_l5", "—")} · AST {recent.get("assists_l5", "—")} · '
                f'MIN {recent.get("minutes_l5", "—")}'
            )
        else:
            stat_line = "Recent box-score sample unavailable"
        player_rows.append(
            f'<div class="roster-player" data-roster-player data-team="{pid}" data-search="{searchable}">'
            f'<span>{name}</span><small>{detail}</small>'
            f'<small class="roster-player-stats">{escape(stat_line)}</small></div>'
        )
    page = page.replace("<!--ROSTER_TEAM_GRID-->", "".join(team_cards) or '<p class="muted">No NBA games scheduled for this date.</p>')
    page = page.replace("<!--ROSTER_TEAM_OPTIONS-->", "".join(team_options))
    page = page.replace("<!--ROSTER_RESULTS-->", "".join(player_rows) or '<p class="muted">No NBA games scheduled for this date.</p>')
    page = page.replace("<!--ROSTER_SLATE_DATE-->", escape(LOCAL_NOW.strftime("%A, %B %-d")))
    page_path.write_text(page, encoding="utf-8")
    print(f"Rendered {len(teams)} scheduled teams and {len(player_rows_source)} scheduled-team players into index.html")
