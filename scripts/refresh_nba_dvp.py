#!/usr/bin/env python3
"""Build SmartProps DvP from official NBA schedule and per-game box scores.

Positions are the position labels carried by each game's official box score.
They are not inferred from today's roster and are not live on-court assignments.
Ambiguous hybrid labels are excluded rather than guessed.
"""
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timezone, timedelta
import os
import re
from pathlib import Path
import json
import time
import urllib.request

BASE = "https://cdn.nba.com/static/json"
SCHEDULE_URLS = [
    BASE + "/staticData/scheduleLeagueV2.json",
    BASE + "/staticData/scheduleLeagueV2_2.json",
    BASE + "/staticData/scheduleLeagueV2_1.json",
]
BOX_URL = BASE + "/liveData/boxscore/boxscore_{game_id}.json"
CACHE_PATH = Path("data/nba_dvp_games.json")
NBA_PATH = Path("data/nba.json")
NBA_TEAMS = {
    "ATL": "Atlanta Hawks", "BOS": "Boston Celtics", "BKN": "Brooklyn Nets",
    "CHA": "Charlotte Hornets", "CHI": "Chicago Bulls", "CLE": "Cleveland Cavaliers",
    "DAL": "Dallas Mavericks", "DEN": "Denver Nuggets", "DET": "Detroit Pistons",
    "GSW": "Golden State Warriors", "HOU": "Houston Rockets", "IND": "Indiana Pacers",
    "LAC": "Los Angeles Clippers", "LAL": "Los Angeles Lakers", "MEM": "Memphis Grizzlies",
    "MIA": "Miami Heat", "MIL": "Milwaukee Bucks", "MIN": "Minnesota Timberwolves",
    "NOP": "New Orleans Pelicans", "NYK": "New York Knicks", "OKC": "Oklahoma City Thunder",
    "ORL": "Orlando Magic", "PHI": "Philadelphia 76ers", "PHX": "Phoenix Suns",
    "POR": "Portland Trail Blazers", "SAC": "Sacramento Kings", "SAS": "San Antonio Spurs",
    "TOR": "Toronto Raptors", "UTA": "Utah Jazz", "WAS": "Washington Wizards",
}
POSITIONS = ("PG", "SG", "SF", "PF", "C")
POSITION_MAP = {
    "PG": "PG", "POINTGUARD": "PG",
    "SG": "SG", "SHOOTINGGUARD": "SG",
    "SF": "SF", "SMALLFORWARD": "SF",
    "PF": "PF", "POWERFORWARD": "PF",
    "C": "C", "CENTER": "C",
}
STATS = ("points", "rebounds", "assists", "steals", "blocks", "turnovers")
RANK_WINDOWS = {"l10": (10, 8), "l20": (20, 15), "season": (None, 20)}
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Origin": "https://www.nba.com",
    "Referer": "https://www.nba.com/",
}


def resolve_proxy_url(url, base_url=None):
    """Route only the two fixed NBA CDN resources through the SmartProps Worker."""
    base = (base_url or os.environ.get("NBA_CDN_PROXY_URL") or os.environ.get("SHOTCHART_API_URL") or "https://smartprop-shotcharts.jaynicho1994.workers.dev").rstrip("/")
    if not base:
        return url
    if "/staticData/scheduleLeagueV2" in url:
        return base + "/api/nba-schedule"
    match = re.search(r"/boxscore/boxscore_(\d{10})\.json$", url)
    if match:
        return base + "/api/nba-boxscore?game_id=" + match.group(1)
    return url


def fetch_json(url, attempts=6):
    last_error = None
    for attempt in range(attempts):
        try:
            request_url = resolve_proxy_url(url)
            request_headers = dict(HEADERS)
            if request_url != url:
                request_headers.pop("Origin", None)
                # The Worker only accepts browser-origin requests from the
                # SmartProps Pages site; identify this fixed server relay as
                # that same first-party origin.
                request_headers["Origin"] = "https://jaynicho.github.io"
            request = urllib.request.Request(request_url, headers=request_headers)
            with urllib.request.urlopen(request, timeout=30) as response:
                raw = response.read().decode("utf-8")
            parsed = json.loads(raw)
            if not isinstance(parsed, dict):
                raise ValueError("NBA CDN returned a non-object JSON payload")
            return parsed
        except Exception as exc:
            last_error = exc
            if attempt + 1 < attempts:
                time.sleep(2 * (attempt + 1))
    raise RuntimeError(str(last_error))


def _team(team):
    tricode = str((team or {}).get("teamTricode") or (team or {}).get("teamTricodeName") or "").upper()
    name = NBA_TEAMS.get(tricode)
    team_id = str((team or {}).get("teamId") or "")
    if not name or not team_id:
        return None
    return {"team_id": team_id, "team": name, "tricode": tricode}


def parse_schedule(payload):
    league = payload.get("leagueSchedule") or payload.get("LeagueSchedule") or payload
    games = []
    for date_group in league.get("gameDates", []) or []:
        for game in date_group.get("games", []) or []:
            status = str(game.get("gameStatus") or "")
            status_text = str(game.get("gameStatusText") or "").lower()
            if status != "3" and "final" not in status_text:
                continue
            game_id = str(game.get("gameId") or "")
            # DvP is regular-season only; exclude preseason, play-in and playoffs.
            if not game_id.startswith("002"):
                continue
            home = _team(game.get("homeTeam"))
            away = _team(game.get("awayTeam"))
            if len(game_id) != 10 or not home or not away:
                continue
            date = str(game.get("gameDateEst") or game.get("gameDateTimeUTC") or "")[:10]
            games.append({
                "game_id": game_id, "date": date,
                "home_team_id": home["team_id"], "home_team": home["team"],
                "home_tricode": home["tricode"],
                "away_team_id": away["team_id"], "away_team": away["team"],
                "away_tricode": away["tricode"],
            })
    unique = {game["game_id"]: game for game in games}
    return sorted(unique.values(), key=lambda row: (row["date"], row["game_id"]))


def position_bucket(value):
    """Return only an exact official starter slot; never infer bench positions."""
    token = str(value or "").strip().upper().replace(" ", "")
    if not token or any(separator in token for separator in ("-", "/", "&")):
        return None
    return POSITION_MAP.get(token)


def _number(value):
    if value is None or str(value).strip() in ("", "--", "-"):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _played(player):
    # The official CDN serializes this flag as "1"/"0" in some feeds and
    # booleans in others. Treat only explicit positive evidence as played.
    played = player.get("played")
    if played is False or played == 0 or str(played).strip().lower() in ("0", "false", "no"):
        return False
    if played is True or played == 1 or str(played).strip().lower() in ("1", "true", "yes"):
        return True
    minutes = _number(player.get("minutes"))
    return minutes is not None and minutes > 0


def _normalize_side(team):
    identity = _team(team)
    if not identity:
        raise ValueError("Box score is missing a recognized NBA team identity")
    grouped = defaultdict(lambda: defaultdict(float))
    seen = set()
    player_rows = []
    for player in team.get("players", []) or []:
        played = _played(player)
        position = position_bucket(player.get("position"))
        starter_value = player.get("starter")
        starter = starter_value is True or str(starter_value).strip().lower() in ("1", "true", "yes")
        # In the NBA CDN feed, a non-null PG/SG/SF/PF/C position is itself
        # the official starting-slot assignment.
        starter = starter or position is not None
        player_id = str(player.get("personId") or player.get("playerId") or player.get("player_id") or "")
        if player_id:
            player_rows.append({
                "player_id": player_id,
                "name": str((" ".join([str(player.get("firstName") or "").strip(), str(player.get("familyName") or "").strip()])).strip() or player.get("name") or player.get("nameI") or ""),
                "played": played,
                "starter": bool(starter and position),
                "position": position if starter else None,
            })
        if not played or not starter or not position:
            continue
        stats = player.get("statistics") or {}
        seen.add(position)
        for stat, source_key in {
            "points": "points", "rebounds": "reboundsTotal", "assists": "assists",
            "steals": "steals", "blocks": "blocks", "turnovers": "turnovers",
        }.items():
            value = _number(stats.get(source_key))
            if value is not None:
                grouped[position][stat] += value
    positions = {
        position: {stat: round(values[stat], 2) for stat in STATS if stat in values}
        for position, values in grouped.items()
    }
    if not positions:
        raise ValueError(f"No played starters with official position slots for {identity['team']}")
    return {**identity, "positions": positions, "positions_seen": sorted(seen), "players": player_rows}


def normalize_boxscore(payload, scheduled_game):
    game = payload.get("game") or {}
    game_id = str(game.get("gameId") or "")
    if game_id != scheduled_game["game_id"]:
        raise ValueError("NBA CDN box-score game ID does not match schedule")
    status = str(game.get("gameStatus") or "")
    status_text = str(game.get("gameStatusText") or "").lower()
    if status != "3" and "final" not in status_text:
        raise ValueError("NBA CDN box score is not marked final")
    home = _normalize_side(game.get("homeTeam") or {})
    away = _normalize_side(game.get("awayTeam") or {})
    if home["team_id"] != scheduled_game["home_team_id"] or away["team_id"] != scheduled_game["away_team_id"]:
        raise ValueError("NBA CDN box-score teams do not match the official schedule")
    return {
        "game_id": game_id, "date": scheduled_game["date"],
        "home": home, "away": away,
        "source": "NBA official CDN game box score",
    }


def _window_complete(required_ids, record_ids):
    return bool(required_ids) and set(required_ids).issubset(set(record_ids))


def build_player_position_map(game_cache, scheduled_games):
    """Resolve each player's recent official starting slot from their last five played games."""
    appearances = defaultdict(list)
    for schedule in sorted(scheduled_games, key=lambda row: (row["date"], row["game_id"])):
        record = game_cache.get(schedule["game_id"])
        if not record:
            continue
        for side_name in ("home", "away"):
            side = record.get(side_name) or {}
            for player in side.get("players", []) or []:
                player_id = str(player.get("player_id") or "")
                if not player_id:
                    continue
                appearances[player_id].append({
                    "date": schedule["date"],
                    "team": side.get("team"),
                    "played": player.get("played") is True,
                    "starter": player.get("starter") is True,
                    "position": player.get("position"),
                    "name": player.get("name") or "",
                })
    resolved = {}
    for player_id, rows in appearances.items():
        played_games = [row for row in rows if row["played"]]
        if not played_games:
            continue
        latest_team = played_games[-1]["team"]
        current_team_games = [row for row in played_games if row["team"] == latest_team]
        last5 = current_team_games[-5:]
        if len(last5) < 3:
            continue
        slot_counts = Counter(
            row["position"] for row in last5
            if row["starter"] and row["position"] in POSITIONS
        )
        if not slot_counts:
            continue
        position, starts = slot_counts.most_common(1)[0]
        if starts < 3:
            continue
        latest = last5[-1]
        try:
            days_since_last_game = (datetime.now(timezone.utc).date() - date.fromisoformat(latest["date"])).days
        except (TypeError, ValueError):
            continue
        if days_since_last_game < 0 or days_since_last_game > 14:
            continue
        resolved[player_id] = {
            "position": position,
            "starts_last5": starts,
            "games_last5": len(last5),
            "team": latest["team"],
            "last_game_date": latest["date"],
            "days_since_last_game": days_since_last_game,
            "name": latest["name"],
        }
    return resolved


def build_position_defense(game_cache, scheduled_games, updated_at=None, fetch_errors=None):
    """Build opponent production allowed per game, ranked only on complete windows."""
    scheduled_by_team = defaultdict(list)
    team_names = {}
    for game in scheduled_games:
        scheduled_by_team[game["home_team_id"]].append(game["game_id"])
        scheduled_by_team[game["away_team_id"]].append(game["game_id"])
        team_names[game["home_team_id"]] = game["home_team"]
        team_names[game["away_team_id"]] = game["away_team"]
    for team_id in scheduled_by_team:
        scheduled_by_team[team_id].sort(key=lambda gid: next(
            (g["date"] for g in scheduled_games if g["game_id"] == gid), ""
        ))

    allowed = defaultdict(list)
    player_positions = build_player_position_map(game_cache, scheduled_games)
    cached_game_ids = set(game_cache)
    for schedule in scheduled_games:
        record = game_cache.get(schedule["game_id"])
        if not record:
            continue
        for defense_side, offense_side in (("home", "away"), ("away", "home")):
            defense = record.get(defense_side) or {}
            offense = record.get(offense_side) or {}
            defense_id = str(defense.get("team_id") or "")
            if defense_id not in scheduled_by_team:
                continue
            for position, totals in (offense.get("positions") or {}).items():
                if position not in POSITIONS:
                    continue
                allowed[(defense_id, position)].append({
                    "game_id": schedule["game_id"], "date": schedule["date"],
                    "opponent": offense.get("team"),
                    **{stat: totals.get(stat) for stat in STATS},
                })

    rows = []
    for team_id, team_name in team_names.items():
        for position in POSITIONS:
            records = sorted(allowed.get((team_id, position), []), key=lambda r: (r["date"], r["game_id"]), reverse=True)
            if not records:
                continue
            row = {
                "team_id": team_id, "team": team_name, "position": position,
                "games_sampled": len(records),
            }
            record_ids = [record["game_id"] for record in records]
            # Every displayed window average must represent the actual latest
            # scheduled games. Missing box scores/position rows suppress values
            # instead of silently substituting an older game.
            for window in (5, 10, 20):
                required = scheduled_by_team[team_id][-window:]
                complete_window = _window_complete(required, record_ids)
                row[f"_complete_l{window}"] = complete_window
                sample = records[:window]
                row[f"games_l{window}"] = len(sample) if complete_window else 0
                for stat in STATS:
                    values = [game[stat] for game in sample if game.get(stat) is not None]
                    row[f"{stat}_allowed_l{window}"] = (
                        round(sum(values) / len(values), 2) if values and complete_window else None
                    )
                    row[f"{stat}_games_l{window}"] = len(values) if complete_window else 0
            season_complete = _window_complete(scheduled_by_team[team_id], record_ids)
            row["_complete_season"] = season_complete
            for stat in STATS:
                values = [game[stat] for game in records if game.get(stat) is not None]
                row[f"{stat}_allowed_season"] = (
                    round(sum(values) / len(values), 2) if values and season_complete else None
                )
                row[f"{stat}_games_season"] = len(values) if season_complete else 0
            row["recent_games"] = records[:10] if row["_complete_l10"] else []
            rows.append(row)

    for position in POSITIONS:
        for stat in STATS:
            for window, (_, minimum) in RANK_WINDOWS.items():
                allowed_key = f"{stat}_allowed_{window}"
                sample_key = f"{stat}_games_{window}"
                rank_key = f"{stat}_allowed_rank_{window}"
                count_key = f"{stat}_allowed_rank_count_{window}"
                candidates = [
                    row for row in rows
                    if row["position"] == position
                    and row.get(allowed_key) is not None
                    and int(row.get(sample_key) or 0) >= minimum
                    and row.get(f"_complete_{window}") is True
                ]
                complete = len(candidates) == 30 and len({row["team_id"] for row in candidates}) == 30
                for row in rows:
                    if row["position"] != position:
                        continue
                    row[rank_key] = None
                    row[count_key] = len(candidates)
                    row[f"{stat}_rank_status_{window}"] = "complete" if complete else "incomplete_or_missing_game_coverage"
                if complete:
                    ranked = sorted(candidates, key=lambda row: row[allowed_key])
                    for row in ranked:
                        value = row[allowed_key]
                        row[rank_key] = 1 + sum(other[allowed_key] < value for other in ranked)
                        row[count_key] = 30
                        row[f"{stat}_rank_status_{window}"] = "complete"

    rows.sort(key=lambda row: (row["team"], row["position"]))
    coverage = {}
    for position in POSITIONS:
        coverage[position] = {}
        for stat in STATS:
            coverage[position][stat] = {}
            for window, (_, minimum) in RANK_WINDOWS.items():
                coverage[position][stat][window] = sum(
                    1 for row in rows
                    if row["position"] == position
                    and row.get(f"{stat}_games_{window}", 0) >= minimum
                    and row.get(f"_complete_{window}") is True
                )
    clean_rows = []
    for row in rows:
        clean_rows.append({key: value for key, value in row.items() if not key.startswith("_complete_")})
    total_scheduled = len(scheduled_games)
    cached_scheduled = sum(1 for game in scheduled_games if game["game_id"] in cached_game_ids)
    return {
        "ok": bool(clean_rows),
        "source": "NBA official CDN season schedule + per-game box scores",
        "position_source": "Official box-score starting-lineup slot (PG/SG/SF/PF/C); non-starters have no position slot and are excluded.",
        "position_granularity": "PG/SG/SF/PF/C starting slots only",
        "league_team_coverage": 30,
        "team_identity_policy": "Official NBA team tricodes normalized to the 30 current NBA franchises.",
        "rank_scale": "Fixed 30-team league ranks: #1–#10 tough, #11–#20 neutral, #21–#30 soft.",
        "minimum_rank_samples": {"l10": 8, "l20": 15, "season": 20},
        "rank_policy": "A rank is published only when all 30 teams have complete scheduled-game coverage for that window and meet the stat sample minimum.",
        "coverage": coverage,
        "schedule_games_final": total_scheduled,
        "boxscores_cached": cached_scheduled,
        "boxscore_coverage_pct": round(100 * cached_scheduled / total_scheduled, 1) if total_scheduled else 0,
        "fetch_errors": (fetch_errors or [])[:20],
        "note": "Starter-position DvP: allowed production is the points, rebounds, assists, steals, blocks and turnovers recorded by the opposing starter assigned to each official PG/SG/SF/PF/C lineup slot. The NBA CDN leaves position blank for non-starters, so bench players are excluded and must not inherit a starter DvP grade. These are starting slots, not every on-court matchup. Hybrid/unknown positions are excluded. Missing scheduled games suppress averages and ranks rather than shifting the sample window.",
        "updated_at": updated_at or datetime.now(timezone.utc).isoformat(),
        "count": len(clean_rows),
        "player_positions": player_positions,
        "teams": clean_rows,
    }


def main():
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    try:
        cache = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
    except Exception:
        cache = {}
    game_cache = cache.get("games", {}) if isinstance(cache.get("games"), dict) else {}
    if int(cache.get("collector_version") or 0) < 2:
        # Re-fetch once so the cache includes official starter flags and player IDs.
        game_cache = {}
    schedule_error = None
    schedule_url_used = None
    scheduled_games = []
    schedule_failures = []
    attempted_schedule_requests = set()
    for schedule_url in SCHEDULE_URLS:
        request_url = resolve_proxy_url(schedule_url)
        if request_url in attempted_schedule_requests:
            continue
        attempted_schedule_requests.add(request_url)
        try:
            schedule_payload = fetch_json(schedule_url)
            league_schedule = schedule_payload.get("leagueSchedule") or {}
            if not isinstance(league_schedule.get("gameDates"), list) or not league_schedule.get("gameDates"):
                raise RuntimeError("schedule payload is missing leagueSchedule.gameDates")
            candidate_games = parse_schedule(schedule_payload)
            if not candidate_games:
                raise RuntimeError("schedule payload contained no completed regular-season games")
            scheduled_games = candidate_games
            schedule_url_used = schedule_url
            break
        except Exception as exc:
            schedule_failures.append(f"{schedule_url}: {str(exc)[:160]}")
    if not scheduled_games:
        schedule_error = " | ".join(schedule_failures) or "No usable NBA schedule was returned"
        scheduled_games = cache.get("scheduled_games", []) if isinstance(cache.get("scheduled_games"), list) else []

    errors = []
    refresh_cutoff = (datetime.now(timezone.utc).date() - timedelta(days=7)).isoformat()
    # Recheck the latest week daily so official stat corrections are picked up.
    todo = [
        game for game in scheduled_games
        if game["game_id"] not in game_cache or game["date"] >= refresh_cutoff
    ]
    if todo:
        with ThreadPoolExecutor(max_workers=5) as pool:
            futures = {
                pool.submit(fetch_json, BOX_URL.format(game_id=game["game_id"])): game
                for game in todo
            }
            for future in as_completed(futures):
                game = futures[future]
                try:
                    payload = future.result()
                    game_cache[game["game_id"]] = normalize_boxscore(payload, game)
                except Exception as exc:
                    errors.append({"game_id": game["game_id"], "error": str(exc)[:180]})

    cache_out = {
        "source": "NBA official CDN season schedule + per-game box scores",
        "collector_version": 2,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "scheduled_games": scheduled_games,
        "schedule_url": schedule_url_used or cache.get("schedule_url"),
        "games": game_cache,
    }
    CACHE_PATH.write_text(json.dumps(cache_out, separators=(",", ":")), encoding="utf-8")

    updated_at = datetime.now(timezone.utc).isoformat()
    feed = build_position_defense(game_cache, scheduled_games, updated_at, errors)
    if schedule_url_used:
        feed["schedule_url"] = schedule_url_used
    if schedule_error:
        feed["schedule_error"] = schedule_error
        feed.update({"ok": False, "teams": [], "count": 0, "rank_policy": "Unavailable: official schedule refresh failed; no DvP ranks are published."})
    try:
        snapshot = json.loads(NBA_PATH.read_text(encoding="utf-8"))
    except Exception:
        snapshot = {"feeds": {}}
    # Keep the all-player ESPN G/F/C feed as the primary UI feed. This official
    # NBA CDN collector currently has starter-slot positions only and can fail
    # when the CDN schedule is unavailable; it must never overwrite the
    # broader feed with an empty or narrower dataset.
    snapshot.setdefault("feeds", {})["position_defense_official"] = feed
    snapshot["feeds"]["position_defense_official_source"] = {
        "ok": feed.get("ok") is True and not schedule_error,
        "source": feed.get("source"),
        "updated_at": updated_at,
        "schedule_games_final": feed.get("schedule_games_final", 0),
        "boxscores_cached": feed.get("boxscores_cached", 0),
        "boxscore_coverage_pct": feed.get("boxscore_coverage_pct", 0),
        "fetch_errors": len(errors),
        "schedule_error": schedule_error,
        "schedule_url": schedule_url_used,
    }
    NBA_PATH.write_text(json.dumps(snapshot, separators=(",", ":")), encoding="utf-8")
    print("Official DvP schedule:", schedule_url_used or "UNAVAILABLE", schedule_error or "")
    print(
        "Official DvP refresh:",
        f"{feed.get('boxscores_cached', 0)}/{feed.get('schedule_games_final', 0)} box scores cached;",
        f"{len(feed.get('teams', []))} team-position rows;",
        f"{len(errors)} fetch errors."
    )


if __name__ == "__main__":
    main()
