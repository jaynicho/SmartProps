"""Position-group opponent production derived from recorded player game logs."""
from collections import defaultdict

POSITIONS = ("G", "F", "C")
STATS = ("points", "rebounds", "assists", "steals", "blocks", "turnovers")


def build_position_defense(season_players):
    """Return opponent allowed averages by broad ESPN position group.

    A game is counted once per opponent/position. Missing stat values are
    omitted rather than converted to zero. The returned ranks are relative to
    teams with sufficient recorded data, not fabricated 30-team rankings.
    """
    by_game = defaultdict(lambda: {"opponent": None, "players": []})
    for player in season_players or []:
        position = str(player.get("position") or "").upper()
        if position not in POSITIONS:
            continue
        for game in player.get("games", []) or []:
            game_id = str(game.get("game_id") or "")
            opponent = str(game.get("opponent") or "").strip()
            if not game_id or not opponent:
                continue
            bucket = by_game[(game_id, opponent.casefold(), position)]
            bucket["opponent"] = opponent
            bucket["players"].append(game)

    grouped = defaultdict(list)
    for (_, _, position), bucket in by_game.items():
        totals = {}
        for stat in STATS:
            values = []
            for game in bucket["players"]:
                value = game.get(stat)
                if value is None or str(value).strip() == "":
                    continue
                try:
                    values.append(float(value))
                except (TypeError, ValueError):
                    continue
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
            for stat in STATS:
                values = [game[stat] for game in sample if game.get(stat) is not None]
                row[f"{stat}_allowed_l{window}"] = round(sum(values) / len(values), 2) if values else None
                row[f"{stat}_games_l{window}"] = len(values)
        row["recent_games"] = records[:10]
        rows.append(row)

    for position in POSITIONS:
        for stat in STATS:
            ranked = sorted(
                [row for row in rows if row["position"] == position and row.get(f"{stat}_allowed_l10") is not None],
                key=lambda row: row[f"{stat}_allowed_l10"],
            )
            for rank, row in enumerate(ranked, 1):
                row[f"{stat}_allowed_rank_l10"] = rank
                row[f"{stat}_allowed_rank_count_l10"] = len(ranked)

    rows.sort(key=lambda row: (row["team"], row["position"]))
    return {
        "ok": bool(rows),
        "source": "ESPN public season player game logs + current roster positions",
        "position_granularity": "G/F/C",
        "count": len(rows),
        "note": "Rank 1 = least opponent production allowed (toughest); highest rank = most production allowed (weakest). Opponent stats are grouped by broad ESPN roster position, not five-position PG/SG/SF/PF/C DvP. Samples reflect available player logs and can be incomplete.",
        "teams": rows,
    }
