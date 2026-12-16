import unittest

from scripts.matchup_engine import build_propfinder_payload, compute_prop_hit_rates


class MatchupEngineTests(unittest.TestCase):
    def test_weighted_zone_advantage_and_sample_gates(self):
        rows = []
        for i in range(20):
            rows.append({
                "GAME_ID": f"g{i//4}", "GAME_DATE": f"2026-12-{i//4+1:02d}",
                "PLAYER_NAME": "Player A", "OPP_TEAM": "MIA",
                "SHOT_ZONE_BASIC": "Restricted Area", "SHOT_MADE_FLAG": 1 if i < 12 else 0,
                "LOC_X": 0, "LOC_Y": 20,
            })
        for team, made_count in (("BOS", 18), ("NYK", 8), ("MIA", 10)):
            for i in range(20):
                rows.append({
                    "GAME_ID": f"{team}{i//4}", "GAME_DATE": f"2026-12-{i//4+1:02d}",
                    "PLAYER_NAME": f"Other {team}", "OPP_TEAM": team,
                    "SHOT_ZONE_BASIC": "Restricted Area", "SHOT_MADE_FLAG": 1 if i < made_count else 0,
                    "LOC_X": 0, "LOC_Y": 20,
                })
        payload = build_propfinder_payload(rows, "Player A", "BOS", min_defense_attempts=15)
        restricted = next(z for z in payload["zones"] if z["zone"] == "Restricted Area")
        self.assertEqual(restricted["opp_fga_allowed"], 20)
        self.assertEqual(restricted["opp_fg_allowed_pct"], 90.0)
        self.assertEqual(restricted["matchup_tag"], "advantage")
        self.assertIsNotNone(payload["weighted_zone_edge_pct"])

    def test_hit_rates_exclude_pushes_and_keep_windows(self):
        logs = [{"PTS": v} for v in [10, 12, 8, 15, 10, 20]]
        rates = compute_prop_hit_rates(logs, "PTS", 10)
        self.assertEqual(rates["L5"]["pushes"], 1)
        self.assertEqual(rates["L5"]["total"], 4)
        self.assertEqual(rates["L5"]["hits"], 3)
        self.assertEqual(rates["Season"]["total"], 4)
        self.assertEqual(rates["Season"]["pushes"], 2)


if __name__ == "__main__":
    unittest.main()
