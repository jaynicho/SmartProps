#!/usr/bin/env python3
"""Aggregate ESPN shot files into evidence-gated team defensive zone metrics."""
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    from .matchup_engine import ZONES, load_all_shots
except ImportError:
    from matchup_engine import ZONES, load_all_shots

DEFAULT_INPUT = Path("data/nba_shots_v2/games")
DEFAULT_OUTPUT = Path("data/zone_defense.json")

# ESPN team abbreviations for the 30 NBA franchises. Non-NBA labels are excluded.
NBA_TEAMS = {
    "ATL", "BKN", "BOS", "CHA", "CHI", "CLE", "DAL", "DEN", "DET", "GS",
    "HOU", "IND", "LAC", "LAL", "MEM", "MIA", "MIL", "MIN", "NO", "NY",
    "OKC", "ORL", "PHI", "PHX", "POR", "SA", "SAC", "TOR", "UTAH", "WSH",
}
TEAM_ALIASES = {"NYK": "NY", "GSW": "GS", "SAS": "SA", "NOP": "NO", "WAS": "WSH", "UTA": "UTAH"}


def build_zone_defense(shots: list[dict[str, Any]], min_attempts: int = 30) -> dict[str, Any]:
    if min_attempts < 1:
        raise ValueError("min_attempts must be positive.")
    teams = sorted({
        TEAM_ALIASES.get(str(s.get("OPP_TEAM", "")).upper(), str(s.get("OPP_TEAM", "")).upper())
        for s in shots if s.get("OPP_TEAM")
        and TEAM_ALIASES.get(str(s.get("OPP_TEAM", "")).upper(), str(s.get("OPP_TEAM", "")).upper()) in NBA_TEAMS
    })
    attempts = defaultdict(lambda: defaultdict(int))
    makes = defaultdict(lambda: defaultdict(int))
    league_attempts = defaultdict(int)
    league_makes = defaultdict(int)
    game_ids = set()
    dates = set()

    for shot in shots:
        zone = shot.get("SHOT_ZONE_BASIC")
        raw_team = str(shot.get("OPP_TEAM", "")).upper()
        team = TEAM_ALIASES.get(raw_team, raw_team)
        if zone not in ZONES or team not in NBA_TEAMS:
            continue
        try:
            made = int(shot.get("SHOT_MADE_FLAG"))
        except (TypeError, ValueError):
            continue
        if made not in (0, 1):
            continue
        attempts[team][zone] += 1
        makes[team][zone] += made
        league_attempts[zone] += 1
        league_makes[zone] += made
        if shot.get("GAME_ID"):
            game_ids.add(str(shot["GAME_ID"]))
        if shot.get("GAME_DATE"):
            dates.add(str(shot["GAME_DATE"]))

    output_teams = {}
    for team in teams:
        zone_rows = {}
        for zone in ZONES:
            fga = attempts[team][zone]
            fgm = makes[team][zone]
            league_fga = league_attempts[zone]
            league_pct = league_makes[zone] / league_fga if league_fga else None
            team_pct = fgm / fga if fga else None
            zone_rows[zone] = {
                "fga_allowed": fga,
                "fgm_allowed": fgm,
                "fg_pct_allowed": round(team_pct * 100, 1) if team_pct is not None else None,
                "league_fga": league_fga,
                "league_fg_pct": round(league_pct * 100, 1) if league_pct is not None else None,
                "diff_vs_league_pct": round((team_pct - league_pct) * 100, 1)
                    if fga >= min_attempts and team_pct is not None and league_pct is not None else None,
                "sample_status": "qualified" if fga >= min_attempts else "insufficient_sample",
                "defensive_rank": None,
            }
        output_teams[team] = zone_rows

    for zone in ZONES:
        qualified = [
            (team, attempts[team][zone], makes[team][zone] / attempts[team][zone])
            for team in teams if attempts[team][zone] >= min_attempts
        ]
        for team, fga, pct in qualified:
            output_teams[team][zone]["defensive_rank"] = 1 + sum(
                other_pct < pct for _, _, other_pct in qualified
            )
        for team in teams:
            output_teams[team][zone]["qualified_teams"] = len(qualified)

    return {
        "source": "ESPN NBA Site API v2",
        "ranking_definition": "Rank 1 = lowest opponent FG% allowed (toughest); rank 30 = highest opponent FG% allowed (weakest). Only the 30 NBA franchises are ranked.",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "minimum_attempts_per_team_zone": min_attempts,
        "game_count": len(game_ids),
        "date_range": {"start": min(dates) if dates else None, "end": max(dates) if dates else None},
        "shot_count": sum(league_attempts.values()),
        "league": {
            zone: {
                "fga": league_attempts[zone],
                "fgm": league_makes[zone],
                "fg_pct": round(league_makes[zone] / league_attempts[zone] * 100, 1)
                    if league_attempts[zone] else None,
            } for zone in ZONES
        },
        "teams": output_teams,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--min-attempts", type=int, default=30)
    args = parser.parse_args()
    payload = build_zone_defense(load_all_shots(args.input), args.min_attempts)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(json.dumps({
        "output": str(args.output), "games": payload["game_count"],
        "shots": payload["shot_count"], "teams": len(payload["teams"]),
        "minimum_attempts": args.min_attempts,
    }, indent=2))


if __name__ == "__main__":
    main()
