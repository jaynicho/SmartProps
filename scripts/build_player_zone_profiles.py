#!/usr/bin/env python3
"""Build season and last-20-game player shot-zone profiles from verified ESPN game files."""
from __future__ import annotations
import argparse, json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
try:
    from .matchup_engine import ZONES, load_all_shots
except ImportError:
    from matchup_engine import ZONES, load_all_shots

def _profile(shots: list[dict[str, Any]], player_id: str, base: dict[str, Any]) -> dict[str, Any]:
    player_shots=[s for s in shots if str(s.get("PLAYER_ID") or "")==player_id and s.get("SHOT_ZONE_BASIC") in ZONES]
    counts={z:{"fga":0,"fgm":0,"points":0} for z in ZONES}
    games=set(); dates=set()
    for s in player_shots:
        z=s["SHOT_ZONE_BASIC"]
        try: made=int(s["SHOT_MADE_FLAG"]); pts=int(s["POINTS_ATTEMPTED"])
        except (TypeError,ValueError): continue
        if made not in (0,1) or pts not in (2,3): continue
        counts[z]["fga"]+=1; counts[z]["fgm"]+=made; counts[z]["points"]+=made*pts
        if s.get("GAME_ID"): games.add(str(s["GAME_ID"]))
        if s.get("GAME_DATE"): dates.add(str(s["GAME_DATE"]))
    total=sum(v["fga"] for v in counts.values()); points=sum(v["points"] for v in counts.values())
    zones={}
    for z,v in counts.items():
        n=v["fga"]
        zones[z]={"fga":n,"fgm":v["fgm"],"fg_pct":round(v["fgm"]/n*100,1) if n else None,
                  "shot_share_pct":round(n/total*100,1) if total else 0.0,
                  "points_per_shot":round(v["points"]/n,3) if n else None}
    return {**base,"game_count":len(games),"date_range":{"start":min(dates) if dates else None,"end":max(dates) if dates else None},
            "fga":total,"points_per_shot":round(points/total,3) if total else None,"zones":zones}

def build_player_zone_profiles(shots: list[dict[str, Any]]) -> dict[str, Any]:
    valid=[s for s in shots if str(s.get("PLAYER_ID") or "") and s.get("SHOT_ZONE_BASIC") in ZONES]
    player_ids=sorted({str(s["PLAYER_ID"]) for s in valid})
    players={}
    for pid in player_ids:
        rows=[s for s in valid if str(s.get("PLAYER_ID"))==pid]
        games={}
        for s in rows:
            gid=str(s.get("GAME_ID") or "")
            if gid: games[gid]=str(s.get("GAME_DATE") or "")
        ordered=sorted(games,key=lambda gid:(games[gid],gid))
        keep=set(ordered[-20:])
        recent=[s for s in rows if str(s.get("GAME_ID") or "") in keep]
        base={"player_id":pid,"name":str(rows[-1].get("PLAYER_NAME") or pid),"team":str(rows[-1].get("TEAM") or "")}
        season=_profile(rows,pid,base); last20=_profile(recent,pid,base)
        # Top-level values remain season-compatible with the existing UI.
        season["windows"]={"season":{k:v for k,v in season.items() if k!="windows"},
                           "last20":last20}
        players[pid]=season
    all_games={str(s.get("GAME_ID")) for s in valid if s.get("GAME_ID")}
    all_dates=[str(s.get("GAME_DATE")) for s in valid if s.get("GAME_DATE")]
    return {"source":"ESPN NBA Site API v2","generated_at":datetime.now(timezone.utc).isoformat(),
            "window_definitions":{"season":"All cached regular-season games in the current season","last20":"Most recent 20 games with located shots per player"},
            "game_count":len(all_games),"date_range":{"start":min(all_dates) if all_dates else None,"end":max(all_dates) if all_dates else None},
            "player_count":len(players),"players":players}

def main() -> None:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input",type=Path,default=Path("data/nba_shots_v2/games"))
    parser.add_argument("--output",type=Path,default=Path("data/player_zone_profiles.json"))
    args=parser.parse_args()
    payload=build_player_zone_profiles(load_all_shots(args.input))
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(payload,indent=2),encoding="utf-8")
    print(json.dumps({"output":str(args.output),"games":payload["game_count"],"players":payload["player_count"],
      "player_shots":sum(p["fga"] for p in payload["players"].values()),
      "players_with_20_games":sum(p["windows"]["last20"]["game_count"]>=20 for p in payload["players"].values())},indent=2))
if __name__=="__main__": main()
