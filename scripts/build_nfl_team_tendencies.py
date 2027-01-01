#!/usr/bin/env python3
"""Build verified NFL team tendencies from nflverse PBP and FTN charting.

Sources:
- nflverse play-by-play (CC-BY 4.0)
- FTN charting via nflverse (CC-BY-SA 4.0; attribution retained in output)
Personnel groupings are deliberately not inferred: participation data is released
after the postseason, so the UI reports that source limitation explicitly.
"""
import gzip
import json
import os
import tempfile
import urllib.request
from pathlib import Path

import pandas as pd

SEASON = int(os.getenv("NFL_SEASON", "2026"))
OUT = Path("public/data/nfl-team-tendencies.json")
PBP_URL = f"https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{SEASON}.csv.gz"
FTN_URL = f"https://github.com/nflverse/nflverse-data/releases/download/ftn_charting/ftn_charting_{SEASON}.csv"

def download(url, suffix):
    fd, name = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "SmartProps-open-data-refresh/1.0"})
        with urllib.request.urlopen(request, timeout=120) as response, open(name, "wb") as target:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                target.write(chunk)
        return name
    except Exception:
        Path(name).unlink(missing_ok=True)
        raise

def main():
    pbp_file = download(PBP_URL, ".csv.gz")
    ftn_file = download(FTN_URL, ".csv")
    try:
        pbp_cols = ["season", "season_type", "week", "game_id", "play_id", "posteam",
                    "play_type", "qb_dropback", "rush_attempt", "rush", "epa", "no_play", "qb_kneel",
                    "qb_spike", "two_point_attempt", "play_deleted"]
        pbp = pd.read_csv(pbp_file, compression="gzip", usecols=lambda c: c in pbp_cols, low_memory=False)
        required = {"season", "game_id", "play_id", "posteam", "qb_dropback", "epa"}
        if not required.issubset(pbp.columns):
            raise RuntimeError(f"PBP feed missing required columns: {sorted(required - set(pbp.columns))}")
        pbp = pbp[(pbp.season == SEASON) & pbp.posteam.notna()].copy()
        if "season_type" in pbp:
            pbp = pbp[pbp.season_type.isin(["REG", "POST", 2, 3])]
        for col in ["no_play", "qb_kneel", "qb_spike", "two_point_attempt", "play_deleted"]:
            if col in pbp:
                pbp = pbp[pbp[col].fillna(0).astype(int) == 0]
        pbp["qb_dropback"] = pd.to_numeric(pbp.qb_dropback, errors="coerce").fillna(0)
        rush_column = "rush_attempt" if "rush_attempt" in pbp.columns else "rush"
        if rush_column not in pbp.columns:
            raise RuntimeError("PBP feed missing rush_attempt/rush field")
        pbp["rush_value"] = pd.to_numeric(pbp[rush_column], errors="coerce").fillna(0)
        pbp["epa"] = pd.to_numeric(pbp.epa, errors="coerce")
        pbp["offense_play"] = ((pbp.qb_dropback > 0) | (pbp.rush_value > 0)).astype(int)
        pbp["pass_play"] = (pbp.qb_dropback > 0).astype(int)
        pbp["rush_play"] = (pbp.rush_value > 0).astype(int)
        pbp["epa_eligible"] = pbp.offense_play & pbp.epa.notna()
        base = pbp.groupby("posteam").agg(
            plays=("offense_play", "sum"),
            dropbacks=("pass_play", "sum"),
            rushes=("rush_play", "sum"),
            epa_sum=("epa", lambda s: s[pbp.loc[s.index, "epa_eligible"]].sum()),
            epa_plays=("epa_eligible", "sum"),
            games=("game_id", "nunique"),
        )

        ftn_cols = ["nflverse_game_id", "nflverse_play_id", "is_motion"]
        ftn = pd.read_csv(ftn_file, usecols=lambda c: c in ftn_cols, low_memory=False)
        if not set(ftn_cols).issubset(ftn.columns):
            raise RuntimeError("FTN charting feed missing game/play/motion columns")
        ftn = ftn.dropna(subset=["nflverse_game_id", "nflverse_play_id", "is_motion"])
        pbp_keyed = pbp[pbp.offense_play == 1][["game_id", "play_id", "posteam"]].copy()
        pbp_keyed["game_id"] = pbp_keyed.game_id.astype(str)
        pbp_keyed["play_id"] = pd.to_numeric(pbp_keyed.play_id, errors="coerce")
        ftn["nflverse_game_id"] = ftn.nflverse_game_id.astype(str)
        ftn["nflverse_play_id"] = pd.to_numeric(ftn.nflverse_play_id, errors="coerce")
        joined = pbp_keyed.merge(ftn, left_on=["game_id", "play_id"],
                                 right_on=["nflverse_game_id", "nflverse_play_id"], how="inner")
        joined["is_motion"] = joined.is_motion.astype(str).str.lower().isin(["true", "1", "t"])
        motion = joined.groupby("posteam").agg(
            motion_plays=("is_motion", "sum"), charted_plays=("is_motion", "count"))

        result = {}
        for team, row in base.iterrows():
            dropbacks = int(row.dropbacks)
            rushes = int(row.rushes)
            scrimmage = dropbacks + rushes
            motion_row = motion.loc[team] if team in motion.index else None
            motion_n = int(motion_row.charted_plays) if motion_row is not None else 0
            motion_rate = (100 * float(motion_row.motion_plays) / motion_n) if motion_n else None
            result[str(team)] = {
                "calledPassRate": round(100 * dropbacks / scrimmage, 1) if scrimmage else None,
                "calledPassRateSample": scrimmage,
                "motionRate": round(motion_rate, 1) if motion_rate is not None else None,
                "motionSample": motion_n,
                "epaPerPlay": round(float(row.epa_sum) / int(row.epa_plays), 3) if row.epa_plays else None,
                "epaSample": int(row.epa_plays),
                "games": int(row.games),
                "personnelSplit": None,
            }
        payload = {
            "schemaVersion": 1,
            "meta": {
                "season": SEASON,
                "generatedAt": pd.Timestamp.now(tz="UTC").isoformat(),
                "pbpSource": "nflverse play-by-play",
                "pbpLicense": "CC-BY 4.0",
                "motionSource": "FTN charting via nflverse",
                "motionLicense": "CC-BY-SA 4.0; attribute FTN Data via nflverse",
                "personnelStatus": "Pending postseason participation release",
                "definitions": {
                    "calledPassRate": "QB dropbacks divided by QB dropbacks plus designed rush attempts.",
                    "motionRate": "FTN-charted offensive scrimmage plays with pre-snap/at-snap motion divided by all matched FTN-charted offensive plays.",
                    "epaPerPlay": "Mean nflfastR expected points added over offensive dropback and rush plays.",
                },
            },
            "teams": result,
        }
        OUT.parent.mkdir(parents=True, exist_ok=True)
        temp = OUT.with_suffix(".json.tmp")
        temp.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        temp.replace(OUT)
        if len(result) < 25:
            raise RuntimeError(f"Only {len(result)} teams found; refusing incomplete team tendency output")
        print(f"Saved verified team tendencies for {len(result)} teams; {len(joined)} matched FTN charted plays.")
    finally:
        Path(pbp_file).unlink(missing_ok=True)
        Path(ftn_file).unlink(missing_ok=True)

if __name__ == "__main__":
    main()
