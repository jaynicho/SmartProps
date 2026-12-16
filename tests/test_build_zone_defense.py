import unittest

from scripts.build_zone_defense import build_zone_defense
from scripts.matchup_engine import ZONES


class ZoneDefenseTests(unittest.TestCase):
    def test_ranks_only_teams_with_minimum_zone_sample(self):
        shots = []
        for team, made_count, total in (("BOS", 18, 30), ("NY", 9, 30), ("MIA", 2, 5)):
            for i in range(total):
                shots.append({
                    "OPP_TEAM": team,
                    "SHOT_ZONE_BASIC": ZONES[0],
                    "SHOT_MADE_FLAG": 1 if i < made_count else 0,
                    "GAME_ID": f"{team}-{i // 10}",
                    "GAME_DATE": "2026-12-15",
                })
        payload = build_zone_defense(shots, min_attempts=10)
        self.assertEqual(payload["shot_count"], 65)
        self.assertEqual(payload["teams"]["NY"][ZONES[0]]["defensive_rank"], 1)
        self.assertEqual(payload["teams"]["BOS"][ZONES[0]]["defensive_rank"], 2)
        self.assertEqual(payload["teams"]["NY"][ZONES[0]]["sample_status"], "qualified")
        self.assertIsNone(payload["teams"]["MIA"][ZONES[0]]["defensive_rank"])
        self.assertEqual(payload["teams"]["MIA"][ZONES[0]]["sample_status"], "insufficient_sample")
        self.assertEqual(payload["teams"]["BOS"][ZONES[0]]["qualified_teams"], 2)

    def test_empty_data_does_not_invent_rank(self):
        payload = build_zone_defense([], min_attempts=30)
        self.assertEqual(payload["teams"], {})
        self.assertIsNone(payload["league"][ZONES[0]]["fg_pct"])


if __name__ == "__main__":
    unittest.main()
