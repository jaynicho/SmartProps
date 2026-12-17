"""LEGACY diagnostic only: broad G/F/C roster-position DvP.

This module is not used by the active SmartProps feed. Active DvP is built by
refresh_nba_dvp.py from ESPN per-game box-score positions (PG/SG/SF/PF/C).
Do not use this broad-position output for current player recommendations.
"""
from collections import defaultdict

POSITIONS = ("G", "F", "C")
POSITION_MAP = {"PG":"G","SG":"G","G":"G","GUARD":"G","SF":"F","PF":"F","F":"F","FORWARD":"F","C":"C","CENTER":"C"}
NBA_TEAMS = (
    "Atlanta Hawks", "Boston Celtics", "Brooklyn Nets", "Charlotte Hornets",
    "Chicago Bulls", "Cleveland Cavaliers", "Dallas Mavericks", "Denver Nuggets",
    "Detroit Pistons", "Golden State Warriors", "Houston Rockets", "Indiana Pacers",
    "Los Angeles Clippers", "Los Angeles Lakers", "Memphis Grizzlies", "Miami Heat",
    "Milwaukee Bucks", "Minnesota Timberwolves", "New Orleans Pelicans", "New York Knicks",
    "Oklahoma City Thunder", "Orlando Magic", "Philadelphia 76ers", "Phoenix Suns",
    "Portland Trail Blazers", "Sacramento Kings", "San Antonio Spurs", "Toronto Raptors",
    "Utah Jazz", "Washington Wizards",
)
TEAM_ALIASES = {name.casefold(): name for name in NBA_TEAMS}
for alias, canonical in {
    "la clippers":"Los Angeles Clippers", "la lakers":"Los Angeles Lakers",
    "gs warriors":"Golden State Warriors", "new york":"New York Knicks",
    "golden state":"Golden State Warriors", "oklahoma city":"Oklahoma City Thunder",
    "phoenix":"Phoenix Suns", "portland":"Portland Trail Blazers",
    "san antonio":"San Antonio Spurs", "new orleans":"New Orleans Pelicans",
    "atl":"Atlanta Hawks", "atlanta":"Atlanta Hawks", "bos":"Boston Celtics", "boston":"Boston Celtics", "bkn":"Brooklyn Nets", "brooklyn":"Brooklyn Nets",
    "cha":"Charlotte Hornets", "charlotte":"Charlotte Hornets", "chi":"Chicago Bulls", "chicago":"Chicago Bulls", "cle":"Cleveland Cavaliers", "cleveland":"Cleveland Cavaliers",
    "dal":"Dallas Mavericks", "dallas":"Dallas Mavericks", "den":"Denver Nuggets", "denver":"Denver Nuggets", "det":"Detroit Pistons", "detroit":"Detroit Pistons",
    "gs":"Golden State Warriors", "gsw":"Golden State Warriors", "hou":"Houston Rockets", "houston":"Houston Rockets", "ind":"Indiana Pacers", "indiana":"Indiana Pacers",
    "lac":"Los Angeles Clippers", "lal":"Los Angeles Lakers", "mem":"Memphis Grizzlies",
    "mia":"Miami Heat", "mil":"Milwaukee Bucks", "min":"Minnesota Timberwolves",
    "no":"New Orleans Pelicans", "nop":"New Orleans Pelicans", "nyk":"New York Knicks", "okc":"Oklahoma City Thunder",
    "orl":"Orlando Magic", "orlando":"Orlando Magic", "phi":"Philadelphia 76ers", "phx":"Phoenix Suns",
    "por":"Portland Trail Blazers", "sac":"Sacramento Kings", "sas":"San Antonio Spurs",
    "tor":"Toronto Raptors", "toronto":"Toronto Raptors", "uta":"Utah Jazz", "utah":"Utah Jazz", "was":"Washington Wizards", "washington":"Washington Wizards",
}.items():
    TEAM_ALIASES[alias] = canonical
STATS = ("points", "rebounds", "assists", "steals", "blocks", "turnovers")
NBA_TEAM_COUNT = 30
RANK_WINDOWS = {
    "l10": 8,       # at least 8 of the most recent 10 opponent games
    "l20": 15,      # at least 15 of the most recent 20 opponent games
    "season": 20,   # at least 20 completed opponent games in the season
}


def _canonical_team(value):
    return TEAM_ALIASES.get(str(value or "").strip().casefold())


def _number(value):
    if value is None or str(value).strip() == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def build_position_defense(season_players):
    """Aggregate opponent production by position and publish only full-league ranks.

    Each opponent game is counted once per broad position group. The allowed
    figure is the combined production of all logged players in that group,
    divided by games with a recorded value for that stat. Missing values are
    omitted, never changed to zero. A rank is suppressed unless all 30 NBA
    teams have the minimum stat sample for that window.
    """
    by_game = defaultdict(lambda: {"opponent": None, "players": []})
    for player in season_players or []:
        position = POSITION_MAP.get(str(player.get("position") or "").strip().upper())
        if position not in POSITIONS:
            continue
        for game in player.get("games", []) or []:
            game_id = str(game.get("game_id") or "")
            opponent = _canonical_team(game.get("opponent"))
            if not game_id or not opponent:
                continue
            bucket = by_game[(game_id, opponent.casefold(), position)]
            bucket["opponent"] = opponent
            bucket["players"].append(game)

    grouped = defaultdict(list)
    for (_, _, position), bucket in by_game.items():
        totals = {}
        for stat in STATS:
            values = [_number(game.get(stat)) for game in bucket["players"]]
            values = [value for value in values if value is not None]
            if values:
                totals[stat] = round(sum(values), 2)
        if not totals:
            continue
        first = bucket["players"][0]
        grouped[(bucket["opponent"].casefold(), position)].append({
            "opponent": bucket["opponent"],
            "position": position,
            "game_id": str(first.get("game_id") or ""),
            "date": first.get("date"),
            **totals,
        })

    rows = []
    for (_, position), records in grouped.items():
        records.sort(key=lambda row: str(row.get("date") or ""), reverse=True)
        row = {
            "team": records[0]["opponent"],
            "position": position,
            "games_sampled": len(records),
        }
        for window in (5, 10, 20):
            sample = records[:window]
            row[f"games_l{window}"] = len(sample)
            for stat in STATS:
                values = [game[stat] for game in sample if game.get(stat) is not None]
                row[f"{stat}_allowed_l{window}"] = round(sum(values) / len(values), 2) if values else None
                row[f"{stat}_games_l{window}"] = len(values)
        for stat in STATS:
            values = [game[stat] for game in records if game.get(stat) is not None]
            row[f"{stat}_allowed_season"] = round(sum(values) / len(values), 2) if values else None
            row[f"{stat}_games_season"] = len(values)
        row["recent_games"] = records[:10]
        rows.append(row)

    # Never create a misleading rank out of a partial league. The published
    # rank scale is always the same 30-team scale used by the UI.
    for position in POSITIONS:
        for stat in STATS:
            for window, minimum in RANK_WINDOWS.items():
                allowed_key = f"{stat}_allowed_{window}"
                sample_key = f"{stat}_games_{window}"
                rank_key = f"{stat}_allowed_rank_{window}"
                count_key = f"{stat}_allowed_rank_count_{window}"
                candidates = [
                    row for row in rows
                    if row["position"] == position
                    and row.get(allowed_key) is not None
                    and int(row.get(sample_key) or 0) >= minimum
                ]
                complete = len(candidates) == NBA_TEAM_COUNT and len({row["team"] for row in candidates}) == NBA_TEAM_COUNT
                for row in rows:
                    if row["position"] != position:
                        continue
                    row[rank_key] = None
                    row[count_key] = len(candidates)
                    row[f"{stat}_rank_status_{window}"] = (
                        "complete" if complete else "incomplete_league_coverage"
                    )
                if not complete:
                    continue
                ranked = sorted(candidates, key=lambda row: row[allowed_key])
                for row in ranked:
                    value = row[allowed_key]
                    row[rank_key] = 1 + sum(
                        other[allowed_key] < value for other in ranked
                    )
                    row[count_key] = NBA_TEAM_COUNT
                    row[f"{stat}_rank_status_{window}"] = "complete"

    rows.sort(key=lambda row: (row["team"], row["position"]))
    coverage = {}
    for position in POSITIONS:
        coverage[position] = {}
        for stat in STATS:
            coverage[position][stat] = {
                window: sum(
                    1 for row in rows
                    if row["position"] == position
                    and row.get(f"{stat}_games_{window}") is not None
                    and int(row.get(f"{stat}_games_{window}") or 0) >= minimum
                )
                for window, minimum in RANK_WINDOWS.items()
            }
    return {
        "ok": bool(rows),
        "source": "ESPN public season player game logs + current roster positions (free; unofficial)",
        "position_granularity": "G/F/C",
        "league_team_coverage": NBA_TEAM_COUNT,
        "team_identity_policy": "Opponent names and abbreviations are normalized to the canonical 30 NBA teams; non-NBA/unknown teams are excluded from rankings.",
        "rank_scale": "Fixed 30-team league ranks: #1–#10 tough, #11–#20 neutral, #21–#30 soft.",
        "minimum_rank_samples": RANK_WINDOWS,
        "rank_policy": "Ranks are withheld unless all 30 NBA teams meet the minimum sample for that position, stat and window.",
        "count": len(rows),
        "coverage": coverage,
        "note": "Opponent stats are combined production allowed to broad G/F/C roster groups, not five-position PG/SG/SF/PF/C DvP. L10/L20/season samples and league coverage are reported separately. Incomplete rankings remain unranked; no partial rank is stretched onto a 30-team scale.",
        "teams": rows,
    }
