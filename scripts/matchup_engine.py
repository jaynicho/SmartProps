#!/usr/bin/env python3
"""Build zone matchup payloads from normalized ESPN game shot files."""
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

ZONES = (
    "Restricted Area",
    "In The Paint (Non-RA)",
    "Mid-Range",
    "Left Corner 3",
    "Right Corner 3",
    "Above the Break 3",
)


def load_all_shots(cache_dir: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for path in sorted(cache_dir.glob("game_*.json")):
        payload = json.loads(path.read_text(encoding="utf-8"))
        for row in payload.get("rows", []):
            if isinstance(row, dict) and row.get("SHOT_ZONE_BASIC") in ZONES:
                rows.append(row)
    return rows


def _rate(games: list[dict[str, Any]], stat_key: str, line: float) -> dict[str, Any]:
    values = []
    for game in games:
        value = game.get(stat_key)
        try:
            values.append(float(value))
        except (TypeError, ValueError):
            continue
    decided = [value for value in values if value != line]
    hits = sum(value > line for value in decided)
    return {
        "hits": hits, "total": len(decided),
        "pushes": len(values) - len(decided),
        "pct": round(hits / len(decided) * 100, 1) if decided else None,
        "avg": round(sum(values) / len(values), 1) if values else None,
    }


def compute_prop_hit_rates(game_logs: list[dict[str, Any]], stat_key: str,
                           line: float) -> dict[str, Any]:
    """Compute L5/L10/L20/Season; caller should pass logs oldest to newest."""
    return {
        "line": line,
        "stat": stat_key,
        "L5": _rate(game_logs[-5:], stat_key, line),
        "L10": _rate(game_logs[-10:], stat_key, line),
        "L20": _rate(game_logs[-20:], stat_key, line),
        "Season": _rate(game_logs, stat_key, line),
    }


def build_propfinder_payload(shots: list[dict[str, Any]], player_name: str,
                             opp_team: str, last_n_games: int | None = None,
                             min_defense_attempts: int = 15) -> dict[str, Any]:
    league_attempts: dict[str, int] = defaultdict(int)
    league_makes: dict[str, int] = defaultdict(int)
    defense_attempts: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    defense_makes: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))

    for shot in shots:
        zone, opponent = shot["SHOT_ZONE_BASIC"], shot.get("OPP_TEAM", "")
        made = int(shot["SHOT_MADE_FLAG"])
        league_attempts[zone] += 1
        league_makes[zone] += made
        if opponent:
            defense_attempts[opponent][zone] += 1
            defense_makes[opponent][zone] += made

    player_rows = [s for s in shots if str(s.get("PLAYER_NAME", "")).casefold() == player_name.casefold()]
    # Sort by actual game date and game id before selecting recent games.
    game_dates = {}
    for shot in player_rows:
        game_dates[str(shot.get("GAME_ID", ""))] = str(shot.get("GAME_DATE", ""))
    ordered_games = sorted(game_dates, key=lambda gid: (game_dates[gid], gid))
    if last_n_games is not None:
        keep = set(ordered_games[-last_n_games:])
        player_rows = [s for s in player_rows if str(s.get("GAME_ID", "")) in keep]

    player_attempts: dict[str, int] = defaultdict(int)
    player_makes: dict[str, int] = defaultdict(int)
    for shot in player_rows:
        zone = shot["SHOT_ZONE_BASIC"]
        player_attempts[zone] += 1
        player_makes[zone] += int(shot["SHOT_MADE_FLAG"])
    total_player = len(player_rows)
    zone_cards = []
    weighted_numerator = 0.0
    weighted_coverage = 0.0

    # Team FG% rank: 1 is toughest (lowest allowed FG%), 30 is softest.
    team_zone_rates: dict[str, list[tuple[str, float]]] = defaultdict(list)
    for team, zones in defense_attempts.items():
        for zone in ZONES:
            attempts = zones.get(zone, 0)
            if attempts >= min_defense_attempts:
                team_zone_rates[zone].append((team, defense_makes[team][zone] / attempts))

    for zone in ZONES:
        p_att = player_attempts.get(zone, 0)
        d_att = defense_attempts[opp_team].get(zone, 0)
        l_att = league_attempts.get(zone, 0)
        league_fg = league_makes[zone] / l_att if l_att else None
        opp_fg = defense_makes[opp_team][zone] / d_att if d_att else None
        eligible = d_att >= min_defense_attempts and league_fg is not None and opp_fg is not None
        diff = (opp_fg - league_fg) if eligible else None
        rank = None
        if eligible:
            rates = sorted(rate for _, rate in team_zone_rates[zone])
            rank = 1 + sum(rate < opp_fg for rate in rates)
        share = p_att / total_player if total_player else 0.0
        if diff is not None and p_att:
            weighted_numerator += share * diff
            weighted_coverage += share
        player_fg = player_makes[zone] / p_att if p_att else None
        zone_cards.append({
            "zone": zone,
            "player_fga": p_att,
            "player_fgm": player_makes.get(zone, 0),
            "player_share_pct": round(share * 100, 1),
            "player_fg_pct": round(player_fg * 100, 1) if player_fg is not None else None,
            "opp_fga_allowed": d_att,
            "opp_fgm_allowed": defense_makes[opp_team].get(zone, 0),
            "opp_fg_allowed_pct": round(opp_fg * 100, 1) if opp_fg is not None else None,
            "league_fga": l_att,
            "league_fg_pct": round(league_fg * 100, 1) if league_fg is not None else None,
            "opp_diff_pct": round(diff * 100, 1) if diff is not None else None,
            "opp_def_rank": rank,
            "matchup_tag": (
                "advantage" if diff is not None and diff >= 0.025
                else "disadvantage" if diff is not None and diff <= -0.025
                else "neutral" if diff is not None else "insufficient_sample"
            ),
        })

    weighted_edge = (weighted_numerator / weighted_coverage * 100) if weighted_coverage else None
    return {
        "player": player_name,
        "opponent": opp_team,
        "sample_games": len(ordered_games),
        "player_fga": total_player,
        "weighted_zone_edge_pct": round(weighted_edge, 2) if weighted_edge is not None else None,
        "weighted_zone_coverage_pct": round(weighted_coverage * 100, 1),
        "zones": zone_cards,
        "shots": [{
            "x": round(float(s["LOC_X"]) / 10.0, 2),
            "y": round(float(s["LOC_Y"]) / 10.0, 2),
            "made": int(s["SHOT_MADE_FLAG"]),
            "zone": s["SHOT_ZONE_BASIC"],
        } for s in player_rows],
        "source": "ESPN NBA Site API v2",
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache-dir", type=Path, default=Path("data/nba_shots_v2/games"))
    parser.add_argument("--player", required=True)
    parser.add_argument("--opponent", required=True, help="ESPN team abbreviation, e.g. BOS")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    payload = build_propfinder_payload(load_all_shots(args.cache_dir), args.player, args.opponent)
    serialized = json.dumps(payload, indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(serialized, encoding="utf-8")
    else:
        print(serialized)


if __name__ == "__main__":
    main()
