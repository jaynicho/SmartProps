#!/usr/bin/env python3
"""Build per-player shot-zone profiles from normalized ESPN game files."""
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

def build_player_zone_profiles(shots: list[dict[str, Any]]) -> dict[str, Any]:
    players: dict[str, dict[str, Any]] = {}
    games: dict[str, set[str]] = defaultdict(set)
    dates: dict[str, set[str]] = defaultdict(set)
    counts: dict[str, dict[str, dict[str, int]]] = defaultdict(
        lambda: defaultdict(lambda: {"fga": 0, "fgm": 0, "points": 0})
    )
    for shot in shots:
        pid = str(shot.get("PLAYER_ID") or "")
        zone = shot.get("SHOT_ZONE_BASIC")
        if not pid or zone not in ZONES:
            continue
        try:
            made = int(shot.get("SHOT_MADE_FLAG"))
            points = int(shot.get("POINTS_ATTEMPTED"))
        except (TypeError, ValueError):
            continue
        if made not in (0, 1) or points not in (2, 3):
            continue
        name = str(shot.get("PLAYER_NAME") or pid)
        team = str(shot.get("TEAM") or "")
        if pid not in players:
            players[pid] = {"player_id": pid, "name": name, "team": team}
        elif not players[pid].get("team") and team:
            players[pid]["team"] = team
        gid = str(shot.get("GAME_ID") or "")
        if gid:
            games[pid].add(gid)
        date = str(shot.get("GAME_DATE") or "")
        if date:
            dates[pid].add(date)
        row = counts[pid][zone]
        row["fga"] += 1
        row["fgm"] += made
        row["points"] += made * points

    for pid, player in players.items():
        total_fga = sum(v["fga"] for v in counts[pid].values())
        total_points = sum(v["points"] for v in counts[pid].values())
        zones = {}
        for zone in ZONES:
            row = counts[pid][zone]
            fga, fgm = row["fga"], row["fgm"]
            zones[zone] = {
                "fga": fga,
                "fgm": fgm,
                "fg_pct": round(fgm / fga * 100, 1) if fga else None,
                "shot_share_pct": round(fga / total_fga * 100, 1) if total_fga else None,
                "points_per_shot": round(row["points"] / fga, 3) if fga else None,
            }
        player.update({
            "game_count": len(games[pid]),
            "date_range": {"start": min(dates[pid]) if dates[pid] else None,
                           "end": max(dates[pid]) if dates[pid] else None},
            "fga": total_fga,
            "points_per_shot": round(total_points / total_fga, 3) if total_fga else None,
            "zones": zones,
        })
    return {
        "source": "ESPN NBA Site API v2",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "game_count": len({str(s.get("GAME_ID")) for s in shots if s.get("GAME_ID")}),
        "player_count": len(players),
        "players": players,
    }

def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=Path("data/nba_shots_v2/games"))
    parser.add_argument("--output", type=Path, default=Path("data/player_zone_profiles.json"))
    args = parser.parse_args()
    payload = build_player_zone_profiles(load_all_shots(args.input))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(json.dumps({"output": str(args.output), "games": payload["game_count"],
                      "players": payload["player_count"],
                      "player_shots": sum(p["fga"] for p in payload["players"].values())}, indent=2))

if __name__ == "__main__":
    main()
