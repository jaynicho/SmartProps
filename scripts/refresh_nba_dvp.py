#!/usr/bin/env python3
"""Build conservative NBA DvP from ESPN game summaries and exact player positions.

Only players who logged minutes and have an exact PG/SG/SF/PF/C position from
the game summary or ESPN's athlete core profile are counted. Broad G/F labels
are never guessed into specific positions; games with unresolved players are
withheld from DvP so position totals are not silently understated.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
CORE_ATHLETE_BASE = "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/athletes"
DATA_PATH = Path("data/nba.json")
CACHE_PATH = Path("data/nba_dvp_games.json")
POSITIONS = ("PG", "SG", "SF", "PF", "C")
STATS = ("points", "rebounds", "assists", "steals", "blocks", "turnovers")
WINDOWS = {"l5": 5, "l10": 10, "l20": 20, "season": None}
MIN_RANK_SAMPLES = {"l10": 8, "l20": 15, "season": 20}
POSITION_ALIASES = {
    "PG": "PG", "POINT GUARD": "PG", "POINTGUARD": "PG",
    "SG": "SG", "SHOOTING GUARD": "SG", "SHOOTINGGUARD": "SG",
    "SF": "SF", "SMALL FORWARD": "SF", "SMALLFORWARD": "SF",
    "PF": "PF", "POWER FORWARD": "PF", "POWERFORWARD": "PF",
    "C": "C", "CENTER": "C",
}
STAT_ALIASES = {
    "PTS": "points", "POINTS": "points",
    "REB": "rebounds", "REBOUNDS": "rebounds", "TRB": "rebounds",
    "AST": "assists", "ASSISTS": "assists",
    "STL": "steals", "STEALS": "steals",
    "BLK": "blocks", "BLOCKS": "blocks",
    "TO": "turnovers", "TOV": "turnovers", "TURNOVERS": "turnovers",
    "MIN": "minutes", "MINS": "minutes", "MINUTES": "minutes",
}


def utc_now():
    return datetime.now(timezone.utc)


def season_for_now(today=None):
    today = today or utc_now().date()
    return today.year + 1 if today.month >= 7 else today.year


def read_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def write_json(path, payload):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")


def fetch_json(url, attempts=3):
    errors = []
    for attempt in range(attempts):
        try:
            request = urllib.request.Request(url, headers={"Accept": "application/json"})
            with urllib.request.urlopen(request, timeout=25) as response:
                return json.loads(response.read().decode("utf-8"))
        except Exception as exc:  # network errors are recorded by the caller
            errors.append(str(exc))
            if attempt + 1 < attempts:
                time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"ESPN request failed: {url} :: {' | '.join(errors[-2:])}")


def normalize_position(raw):
    if isinstance(raw, dict):
        raw = raw.get("abbreviation") or raw.get("shortName") or raw.get("displayName") or raw.get("name")
    value = " ".join(str(raw or "").upper().replace(".", " ").split())
    return POSITION_ALIASES.get(value)


def parse_number(value):
    if value is None:
        return None
    try:
        cleaned = str(value).replace(",", "").strip()
        if cleaned in ("", "-", "--", "—"):
            return None
        return float(cleaned)
    except (TypeError, ValueError):
        return None


def parse_minutes(value):
    if value is None:
        return None
    text = str(value).strip()
    if not text or text in ("-", "--", "—"):
        return None
    try:
        if ":" in text:
            minutes, seconds = text.split(":", 1)
            return float(minutes) + float(seconds) / 60.0
        return float(text)
    except (TypeError, ValueError):
        return None


def stat_key(label):
    key = " ".join(str(label or "").upper().replace(".", " ").split())
    return STAT_ALIASES.get(key)


def parse_event_date(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00")).date()
    except ValueError:
        try:
            return date.fromisoformat(str(value)[:10])
        except ValueError:
            return None


def parse_scoreboard(payload, season_start, end_date):
    games = []
    for event in payload.get("events", []) or []:
        event_date = parse_event_date(event.get("date"))
        if not event_date or event_date < season_start or event_date > end_date:
            continue
        status = ((event.get("status") or {}).get("type") or {})
        completed = status.get("completed") is True or status.get("name") == "STATUS_FINAL"
        if not completed:
            continue
        competitions = event.get("competitions") or []
        if not competitions:
            continue
        competitors = competitions[0].get("competitors") or []
        if len(competitors) != 2:
            continue
        teams = []
        for competitor in competitors:
            team = competitor.get("team") or {}
            team_id = str(competitor.get("id") or team.get("id") or "")
            team_name = team.get("displayName") or team.get("name") or competitor.get("name") or ""
            if not team_id or not team_name:
                teams = []
                break
            teams.append({"team_id": team_id, "team": str(team_name)})
        if len(teams) != 2 or teams[0]["team_id"] == teams[1]["team_id"]:
            continue
        game_id = str(event.get("id") or "")
        if not game_id:
            continue
        games.append({
            "game_id": game_id,
            "date": event_date.isoformat(),
            "teams": teams,
        })
    return games


def month_starts(start_date, end_date):
    year, month = start_date.year, start_date.month
    while (year, month) <= (end_date.year, end_date.month):
        yield date(year, month, 1)
        month += 1
        if month == 13:
            year += 1
            month = 1


def filter_nba_schedule(games, allowed_team_ids):
    allowed = {str(value) for value in (allowed_team_ids or [])}
    return [
        game for game in games
        if len(game.get("teams") or []) == 2
        and all(str(team.get("team_id")) in allowed for team in game["teams"])
    ]


def fetch_season_schedule(season_start, end_date, allowed_team_ids=None):
    games_by_id = {}
    errors = []
    for month_start in month_starts(season_start, end_date):
        month_key = month_start.strftime("%Y%m")
        url = f"{BASE}/scoreboard?{urllib.parse.urlencode({'dates': month_key, 'seasontype': 2, 'limit': 1000})}"
        next_month = date(month_start.year + (month_start.month == 12), 1 if month_start.month == 12 else month_start.month + 1, 1)
        month_end = min(end_date, next_month - timedelta(days=1))
        try:
            payload = fetch_json(url)
            month_games = filter_nba_schedule(parse_scoreboard(payload, season_start, end_date), allowed_team_ids)
        except Exception:
            month_games = []
        # A real full-month NBA schedule contains many games. If ESPN returns
        # only a handful (for example, a single-day response), fetch the days
        # individually instead of trusting a partial month payload.
        month_game_days = len({game["date"] for game in month_games})
        if (month_end - month_start).days >= 10 and (len(month_games) < 10 or month_game_days < 5):
            month_games = []
        if not month_games:
            cursor = month_start
            while cursor <= month_end:
                day_url = f"{BASE}/scoreboard?{urllib.parse.urlencode({'dates': cursor.strftime('%Y%m%d'), 'seasontype': 2, 'limit': 1000})}"
                try:
                    day_payload = fetch_json(day_url)
                    for game in filter_nba_schedule(parse_scoreboard(day_payload, season_start, end_date), allowed_team_ids):
                        games_by_id[game["game_id"]] = game
                except Exception as exc:
                    errors.append(f"{cursor.isoformat()}: {exc}")
                cursor += timedelta(days=1)
        else:
            for game in month_games:
                games_by_id[game["game_id"]] = game
    games = sorted(games_by_id.values(), key=lambda row: (row["date"], row["game_id"]))
    return games, errors


def normalize_summary(payload, scheduled_game, athlete_positions=None):
    athlete_positions = athlete_positions or {}
    boxscore = payload.get("boxscore") or {}
    groups = boxscore.get("players") or []
    if len(groups) < 2:
        raise ValueError("ESPN summary has no two-team player box score.")
    teams = []
    players = []
    position_complete = True
    for group in groups:
        team = group.get("team") or {}
        team_id = str(team.get("id") or group.get("teamId") or "")
        team_name = str(team.get("displayName") or team.get("name") or "")
        if not team_id or not team_name:
            raise ValueError("ESPN box-score team identity is incomplete.")
        teams.append({"team_id": team_id, "team": team_name})
        statistics_groups = group.get("statistics") or []
        for stat_group in statistics_groups:
            labels = stat_group.get("labels") or stat_group.get("names") or stat_group.get("keys") or []
            for athlete_row in stat_group.get("athletes") or []:
                athlete = athlete_row.get("athlete") or {}
                values = athlete_row.get("stats") or []
                stats = {}
                for label, raw_value in zip(labels, values):
                    key = stat_key(label)
                    if key == "minutes":
                        stats["minutes"] = parse_minutes(raw_value)
                    elif key in STATS:
                        stats[key] = parse_number(raw_value)
                minutes = stats.get("minutes")
                if minutes is None:
                    minutes = parse_minutes(athlete_row.get("minutes"))
                if minutes is None or minutes <= 0:
                    continue
                player_id = str(athlete.get("id") or athlete_row.get("id") or "")
                position = normalize_position(athlete.get("position") or athlete_row.get("position"))
                position = position or normalize_position(athlete_positions.get(player_id))
                if position not in POSITIONS:
                    position_complete = False
                for stat in STATS:
                    stats[stat] = float(stats.get(stat) or 0)
                players.append({
                    "player_id": player_id,
                    "name": str(athlete.get("displayName") or athlete.get("fullName") or athlete.get("shortName") or ""),
                    "team_id": team_id,
                    "team": team_name,
                    "position": position,
                    "minutes": round(float(minutes), 3),
                    "starter": athlete_row.get("starter") is True or str(athlete_row.get("starter", "")).lower() in ("1", "true"),
                    "stats": {stat: round(stats[stat], 2) for stat in STATS},
                })
    if not players:
        position_complete = False
    return {
        "game_id": scheduled_game["game_id"],
        "date": scheduled_game["date"],
        "teams": teams,
        "players": players,
        "position_complete": position_complete,
        "source": "ESPN per-game summary box score",
    }


def fetch_athlete_position(player_id):
    payload = fetch_json(f"{CORE_ATHLETE_BASE}/{urllib.parse.quote(str(player_id))}", attempts=2)
    return normalize_position(payload.get("position"))


def resolve_cached_game_positions(game_cache, athlete_positions):
    resolved = 0
    for game in game_cache.values():
        complete = True
        for player in game.get("players", []) or []:
            if float(player.get("minutes") or 0) <= 0:
                continue
            position = normalize_position(player.get("position"))
            if not position:
                position = normalize_position(athlete_positions.get(str(player.get("player_id") or "")))
                if position:
                    player["position"] = position
                    resolved += 1
            if not position:
                complete = False
        game["position_complete"] = complete and bool(game.get("players"))
    return resolved


def build_player_position_map(game_cache, today=None):
    appearances = defaultdict(list)
    for game in sorted(game_cache.values(), key=lambda row: (row.get("date", ""), row.get("game_id", ""))):
        for player in game.get("players", []) or []:
            if not player.get("player_id") or float(player.get("minutes") or 0) <= 0:
                continue
            appearances[str(player["player_id"])].append({
                "date": game.get("date"),
                "team_id": str(player.get("team_id") or ""),
                "team": player.get("team") or "",
                "name": player.get("name") or "",
                "position": player.get("position"),
            })
    resolved = {}
    today = today or utc_now().date()
    for player_id, rows in appearances.items():
        if not rows:
            continue
        latest_team = rows[-1]["team_id"]
        current_team_rows = [row for row in rows if row["team_id"] == latest_team]
        last5 = current_team_rows[-5:]
        if len(last5) < 3:
            continue
        counts = Counter(row["position"] for row in last5 if row["position"] in POSITIONS)
        if not counts:
            continue
        position, position_games = counts.most_common(1)[0]
        if position_games < 3:
            continue
        last_date = parse_event_date(last5[-1]["date"])
        if not last_date:
            continue
        days_since = (today - last_date).days
        if days_since < 0 or days_since > 14:
            continue
        resolved[player_id] = {
            "position": position,
            "position_games_last5": position_games,
            "games_last5": len(last5),
            "team": last5[-1]["team"],
            "team_id": latest_team,
            "last_game_date": last5[-1]["date"],
            "days_since_last_game": days_since,
            "name": last5[-1]["name"],
        }
    return resolved


def build_position_defense(game_cache, scheduled_games, schedule_errors=None):
    schedule_errors = schedule_errors or []
    team_names = {}
    team_games = defaultdict(list)
    for game in scheduled_games:
        for team in game["teams"]:
            team_names[team["team_id"]] = team["team"]
            team_games[team["team_id"]].append(game["game_id"])
    for team_id in team_games:
        team_games[team_id].sort(key=lambda game_id: next(
            (row["date"] for row in scheduled_games if row["game_id"] == game_id), ""
        ))

    allowed = defaultdict(lambda: defaultdict(dict))
    valid_game_ids = set()
    for game in scheduled_games:
        record = game_cache.get(game["game_id"])
        if not record or not record.get("position_complete"):
            continue
        game_teams = record.get("teams") or []
        if len(game_teams) != 2:
            continue
        team_ids = [str(team["team_id"]) for team in game_teams]
        if len(set(team_ids)) != 2:
            continue
        game_players = record.get("players") or []
        if any(player.get("position") not in POSITIONS for player in game_players):
            continue
        valid_game_ids.add(game["game_id"])
        for defense_id in team_ids:
            offense_id = team_ids[1] if defense_id == team_ids[0] else team_ids[0]
            offense_players = [player for player in game_players if str(player.get("team_id")) == offense_id]
            if not offense_players:
                continue
            for position in POSITIONS:
                group = [player for player in offense_players if player.get("position") == position]
                totals = {
                    stat: round(sum(float(player.get("stats", {}).get(stat) or 0) for player in group), 2)
                    for stat in STATS
                }
                allowed[defense_id][position][game["game_id"]] = totals

    rows = []
    team_ids = sorted(team_games.keys(), key=lambda value: team_names.get(value, value))
    for team_id in team_ids:
        team_game_ids = team_games[team_id]
        team_name = team_names[team_id]
        for position in POSITIONS:
            row = {
                "team": team_name,
                "team_id": team_id,
                "position": position,
                "games_in_season_schedule": len(team_game_ids),
                "valid_games": sum(game_id in allowed[team_id][position] for game_id in team_game_ids),
            }
            for window, length in WINDOWS.items():
                window_ids = team_game_ids[-length:] if length else team_game_ids
                valid_ids = [game_id for game_id in window_ids if game_id in allowed[team_id][position]]
                complete = bool(window_ids) and len(valid_ids) == len(window_ids)
                for stat in STATS:
                    row[f"{stat}_games_{window}"] = len(valid_ids)
                    if complete:
                        total = sum(allowed[team_id][position][game_id][stat] for game_id in window_ids)
                        row[f"{stat}_allowed_{window}"] = round(total / len(window_ids), 2)
                    else:
                        row[f"{stat}_allowed_{window}"] = None
                row[f"games_{window}"] = len(valid_ids)
                row[f"complete_{window}"] = complete
            row["games_sampled"] = row["valid_games"]
            rows.append(row)

    for position in POSITIONS:
        for window, minimum in MIN_RANK_SAMPLES.items():
            for stat in STATS:
                candidates = [
                    row for row in rows
                    if row["position"] == position
                    and row[f"{stat}_allowed_{window}"] is not None
                    and row[f"{stat}_games_{window}"] >= minimum
                ]
                rank_count = len(candidates)
                ranked = sorted(candidates, key=lambda row: (row[f"{stat}_allowed_{window}"], row["team"]))
                rank_by_team = {row["team_id"]: index + 1 for index, row in enumerate(ranked)} if rank_count == 30 else {}
                for row in rows:
                    if row["position"] != position:
                        continue
                    row[f"{stat}_allowed_rank_{window}"] = rank_by_team.get(row["team_id"])
                    row[f"{stat}_allowed_rank_count_{window}"] = rank_count

    player_positions = build_player_position_map(game_cache)
    schedule_game_count = len(scheduled_games)
    valid_game_count = len(valid_game_ids)
    team_coverage = len(team_ids)
    feed = {
        "source": "ESPN per-game NBA boxscore summaries",
        "updated_at": utc_now().isoformat(),
        "season": f"{season_for_now() - 1}-{str(season_for_now())[-2:]}",
        "rank_scale": "1=fewest allowed (toughest), 30=most allowed (softest)",
        "rank_policy": "Ranks publish only when all 30 NBA teams have complete game coverage for the window and meet the stat-specific minimum sample.",
        "position_source": "Exact ESPN athlete position in the game box score; exact ESPN Core athlete primary position is used only when the game summary supplies broad G/F labels.",
        "position_granularity": "PG/SG/SF/PF/C listed positions; exact ESPN Core primary-position fallback for broad box-score slots",
        "note": "Includes every player who logged minutes, including starters and bench players. A game is excluded from position DvP if any played player has a missing or ambiguous position. These are listed-position splits, not live on-court defender assignments.",
        "coverage": {
            "league_team_coverage": team_coverage,
            "scheduled_final_games": schedule_game_count,
            "valid_position_games": valid_game_count,
            "boxscore_coverage_pct": round(valid_game_count / schedule_game_count * 100, 1) if schedule_game_count else 0,
            "schedule_errors": len(schedule_errors),
        },
        "player_positions": player_positions,
        "teams": rows,
    }
    feed["ok"] = team_coverage == 30 and schedule_game_count > 0 and valid_game_count / max(schedule_game_count, 1) >= 0.95 and not schedule_errors
    return feed


def main():
    today = utc_now().date()
    season_year = season_for_now(today)
    season_start = date(season_year - 1, 10, 1)
    snapshot = read_json(DATA_PATH, {})
    cache = read_json(CACHE_PATH, {})
    athlete_positions = cache.get("athlete_positions", {}) if isinstance(cache.get("athlete_positions"), dict) else {}
    if int(cache.get("collector_version") or 0) < 3:
        game_cache = {}
    else:
        game_cache = cache.get("games", {}) if isinstance(cache.get("games"), dict) else {}

    roster_players = snapshot.get("feeds", {}).get("rosters", {}).get("players", []) or []
    allowed_team_ids = {str(player.get("team_id")) for player in roster_players if player.get("team_id")}
    schedule_errors = []
    if len(allowed_team_ids) != 30:
        schedule_errors.append(f"Expected 30 NBA roster team IDs, found {len(allowed_team_ids)}.")
    scheduled_games, schedule_fetch_errors = fetch_season_schedule(season_start, today, allowed_team_ids)
    schedule_errors.extend(schedule_fetch_errors)
    if not scheduled_games:
        schedule_errors.append("No completed regular-season ESPN NBA scoreboard events were returned.")
    refresh_cutoff = (today - timedelta(days=7)).isoformat()
    todo = [
        game for game in scheduled_games
        if game["game_id"] not in game_cache or game["date"] >= refresh_cutoff
    ]
    fetch_errors = []
    if todo:
        print(f"ESPN DvP: fetching {len(todo)} of {len(scheduled_games)} completed game summaries.")
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = {
                pool.submit(fetch_json, f"{BASE}/summary?event={game['game_id']}", 2): game
                for game in todo
            }
            for index, future in enumerate(as_completed(futures), 1):
                game = futures[future]
                try:
                    payload = future.result()
                    game_cache[game["game_id"]] = normalize_summary(payload, game)
                except Exception as exc:
                    fetch_errors.append(f"{game['game_id']}: {str(exc)[:180]}")
                if index % 25 == 0 or index == len(futures):
                    print(f"ESPN DvP: processed {index}/{len(futures)} summaries; errors={len(fetch_errors)}")

    # Keep only this season's completed NBA games, so the cache cannot mix seasons.
    season_game_ids = {game["game_id"] for game in scheduled_games}
    game_cache = {game_id: row for game_id, row in game_cache.items() if game_id in season_game_ids}

    player_ids = sorted({
        str(player.get("player_id"))
        for game in game_cache.values()
        for player in (game.get("players") or [])
        if player.get("player_id")
    })
    missing_position_ids = [player_id for player_id in player_ids if player_id not in athlete_positions]
    position_errors = []
    if missing_position_ids:
        print(f"ESPN DvP: resolving exact positions for {len(missing_position_ids)} player profiles.")
        with ThreadPoolExecutor(max_workers=8) as pool:
            futures = {pool.submit(fetch_athlete_position, player_id): player_id for player_id in missing_position_ids}
            for index, future in enumerate(as_completed(futures), 1):
                player_id = futures[future]
                try:
                    position = future.result()
                    if position in POSITIONS:
                        athlete_positions[player_id] = position
                except Exception as exc:
                    position_errors.append(f"{player_id}: {str(exc)[:160]}")
                if index % 100 == 0 or index == len(futures):
                    print(f"ESPN DvP: resolved {index}/{len(futures)} player profiles; errors={len(position_errors)}")
    positions_resolved = resolve_cached_game_positions(game_cache, athlete_positions)
    cache_out = {
        "collector_version": 4,
        "season": f"{season_year - 1}-{str(season_year)[-2:]}",
        "updated_at": utc_now().isoformat(),
        "games": game_cache,
        "athlete_positions": athlete_positions,
    }
    write_json(CACHE_PATH, cache_out)

    feed = build_position_defense(game_cache, scheduled_games, schedule_errors)
    feed["fetch_errors"] = fetch_errors[-40:]
    feed["position_lookup_errors"] = position_errors[-40:]
    feed["position_lookup_coverage"] = {"players_with_exact_position": len(athlete_positions), "players_seen": len(player_ids), "game_positions_resolved": positions_resolved}
    snapshot.setdefault("feeds", {})
    snapshot["feeds"]["position_defense"] = feed
    snapshot["feeds"]["position_defense_source"] = {
        "ok": feed["ok"],
        "source": feed["source"],
        "updated_at": feed["updated_at"],
        "league_team_coverage": feed["coverage"]["league_team_coverage"],
        "scheduled_final_games": feed["coverage"]["scheduled_final_games"],
        "valid_position_games": feed["coverage"]["valid_position_games"],
        "boxscore_coverage_pct": feed["coverage"]["boxscore_coverage_pct"],
        "schedule_errors": feed["coverage"]["schedule_errors"],
        "fetch_errors": len(fetch_errors),
        "position_lookup_errors": len(position_errors),
        "position_lookup_players": len(athlete_positions),
    }
    write_json(DATA_PATH, snapshot)
    print(
        "ESPN DvP refresh:",
        f"schedule_games={len(scheduled_games)}",
        f"cached_boxscores={len(game_cache)}",
        f"valid_position_games={feed['coverage']['valid_position_games']}",
        f"teams={feed['coverage']['league_team_coverage']}/30",
        f"rows={len(feed['teams'])}",
        f"player_positions={len(feed['player_positions'])}",
        f"fetch_errors={len(fetch_errors)}",
        f"schedule_errors={len(schedule_errors)}",
        f"ok={feed['ok']}",
    )


if __name__ == "__main__":
    main()
