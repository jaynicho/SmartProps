import json
import os
from datetime import datetime, timezone
from pathlib import Path

import nflreadpy as nfl
import polars as pl

# Use the current NFL season (the season begins in September); rerun this builder after logic updates.
now = datetime.now(timezone.utc)
SEASON = int(os.getenv("NFL_SEASON") or (now.year if now.month >= 9 else now.year - 1))
OUT_PATH = Path("public/data/similar_players_nfl.json")

STATS_MAP = {
    "rush_yds": "rushing_yards",
    "rec_yds": "receiving_yards",
    "receptions": "receptions",
    "pass_yds": "passing_yards",
}
POSITIONS = ["QB", "RB", "WR", "TE"]


def main():
    stats = nfl.load_player_stats([SEASON], summary_level="week")
    schedules = nfl.load_schedules([SEASON])

    required_stats = [
        "player_id", "player_name", "position", "season", "week",
        "season_type", "team", "opponent_team", *STATS_MAP.values(),
    ]
    missing = [column for column in required_stats if column not in stats.columns]
    if missing:
        raise RuntimeError(f"nflverse player stats are missing expected columns: {missing}")

    schedule_columns = ["season", "week", "home_team", "away_team", "gameday"]
    missing_schedule = [column for column in schedule_columns if column not in schedules.columns]
    if missing_schedule:
        raise RuntimeError(f"nflverse schedules are missing expected columns: {missing_schedule}")

    player_games = (
        stats.filter(
            (pl.col("season_type") == "REG")
            & pl.col("position").is_in(POSITIONS)
            & pl.col("player_id").is_not_null()
            & pl.col("opponent_team").is_not_null()
        )
        .select(required_stats)
    )

    # Build a team/week -> game date lookup from the official nflverse schedule.
    home_dates = schedules.select(
        ["season", "week", pl.col("home_team").alias("team"), "gameday"]
    )
    away_dates = schedules.select(
        ["season", "week", pl.col("away_team").alias("team"), "gameday"]
    )
    team_dates = pl.concat([home_dates, away_dates]).unique(
        ["season", "week", "team"], keep="first"
    )
    player_games = (
        player_games.join(team_dates, on=["season", "week", "team"], how="left")
        .filter(pl.col("gameday").is_not_null())
        .sort(["player_id", "week"])
    )

    output = {}
    # Keep only the two highest-volume players from each team in each game,
    # within the same position/stat group. Rank on the entering season average.
    candidates = {}
    minimum_entering_avg = {
        ("WR", "rec_yds"): 25.0,
        ("RB", "rush_yds"): 20.0,
        ("WR", "receptions"): 2.5,
        ("RB", "receptions"): 2.5,
        ("TE", "rec_yds"): 15.0,
        ("TE", "receptions"): 2.5,
        ("QB", "pass_yds"): 100.0,
    }

    for stat_key, column in STATS_MAP.items():
        # A player's baseline for a game uses only their earlier weekly results.
        # Null stat values for a recorded game count as zero; absent games do not.
        prepared = (
            player_games
            .with_columns(pl.col(column).fill_null(0).cast(pl.Float64).alias("value"))
            .sort(["player_id", "week"])
            .with_columns(
                pl.col("value").shift(1).over("player_id").alias("prior_value")
            )
            .with_columns(
                pl.col("prior_value").fill_null(0).cum_sum().over("player_id").alias("prior_sum"),
                pl.col("prior_value").is_not_null().cast(pl.Int32).cum_sum().over("player_id").alias("prior_games"),
            )
            .with_columns(
                pl.when(pl.col("prior_games") > 0)
                .then(pl.col("prior_sum") / pl.col("prior_games"))
                .otherwise(None)
                .alias("avg_season"),
                pl.col("prior_value").rolling_mean(window_size=10, min_samples=1).over("player_id").alias("avg_l10"),
                pl.col("prior_value").rolling_mean(window_size=5, min_samples=1).over("player_id").alias("avg_l5"),
            )
            .with_columns(pl.col("avg_season").alias("entering_avg"))
            .filter((pl.col("prior_games") >= 1) & (pl.col("entering_avg") > 0))
        )

        for row in prepared.iter_rows(named=True):
            opponent = str(row["opponent_team"]).upper()
            position = str(row["position"]).upper()
            team = str(row["team"]).upper()
            floor = minimum_entering_avg.get((position, stat_key), 0.0)
            baseline = float(row["entering_avg"])
            if baseline < floor:
                continue

            # One game/team/position/stat bucket; depth players beyond the top two
            # cannot inflate the defense's comparison sample.
            group_key = (opponent, position, stat_key, team, int(row["week"]))
            candidates.setdefault(group_key, []).append(row)

    for (opponent, position, stat_key, team, week), group_rows in candidates.items():
        top_rows = sorted(
            group_rows,
            key=lambda row: (float(row["entering_avg"]), str(row["player_name"])),
            reverse=True,
        )[:2]
        for row in top_rows:
            baseline = float(row["entering_avg"])
            result = float(row["value"])
            diff = result - baseline
            diff_pct = (diff / baseline) * 100 if baseline else None

            output.setdefault(opponent, {}).setdefault(position, {}).setdefault(stat_key, []).append({
                "date": str(row["gameday"]),
                "week": week,
                "team": team,
                "player": str(row["player_name"]),
                "baseline": round(baseline, 1),
                "avg_season": round(float(row["avg_season"]), 1) if row["avg_season"] is not None else None,
                "avg_l10": round(float(row["avg_l10"]), 1) if row["avg_l10"] is not None else None,
                "avg_l5": round(float(row["avg_l5"]), 1) if row["avg_l5"] is not None else None,
                "result": round(result, 1),
                "diff": round(diff, 2),
                "diff_pct": round(diff_pct, 1) if diff_pct is not None else None,
            })

    for opponent in output.values():
        for position in opponent.values():
            for rows in position.values():
                rows.sort(key=lambda item: (item["week"], item["date"]), reverse=True)

    payload = {
        "meta": {
            "season": SEASON,
            "source": "nflverse via nflreadpy",
            "baseline": "player season average entering each game; prior games only",
            "generatedAt": now.isoformat(),
            "games": sum(len(rows) for opponent in output.values() for position in opponent.values() for rows in position.values()),
        },
        "matchups": output,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(f"Saved {OUT_PATH} for {SEASON}; {payload['meta']['games']} player-game comparisons across {len(output)} opponents.")


if __name__ == "__main__":
    main()
