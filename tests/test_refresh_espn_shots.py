import unittest

from scripts.refresh_espn_shots import (
    EspnShotError, build_player_chart, extract_player_shots, zone_for_shot
)


class EspnShotTests(unittest.TestCase):
    def setUp(self):
        self.player = {"name": "Jayson Tatum", "player_id": "4065648", "team": "Boston Celtics"}

    def test_extracts_made_and_missed_shots_and_drops_free_throws(self):
        summary = {"plays": [
            {"shooting_play": True, "text": "Jayson Tatum makes 2-foot layup",
             "coordinate_x": 25, "coordinate_y": 3, "points_attempted": 2,
             "scoring_play": True},
            {"shooting_play": True, "text": "Jayson Tatum misses 24-foot three point jumper",
             "coordinate_x": 4, "coordinate_y": 24, "points_attempted": 3,
             "scoring_play": False},
            {"shooting_play": True, "text": "Jayson Tatum makes free throw",
             "coordinate_x": -214748340, "coordinate_y": -214748365,
             "points_attempted": 1, "scoring_play": True},
            {"shooting_play": True, "text": "Jaylen Brown makes 2-foot layup",
             "coordinate_x": 25, "coordinate_y": 3, "points_attempted": 2,
             "scoring_play": True},
        ]}
        shots = extract_player_shots(summary, self.player, "game1")
        self.assertEqual(len(shots), 2)
        self.assertEqual(shots[0]["y"], 7.25)
        self.assertTrue(shots[0]["made"])
        self.assertFalse(shots[1]["made"])


    def test_accepts_raw_espn_camel_case_fields_and_nested_coordinates(self):
        summary = {"plays": [
            {"shootingPlay": True, "text": "Jayson Tatum makes 2-foot layup",
             "coordinate": {"x": 25, "y": 3}, "pointsAttempted": 2,
             "scoringPlay": True},
            {"shootingPlay": True, "text": "Jayson Tatum misses 24-foot three point jumper",
             "coordinate": {"x": 4, "y": 24}, "pointsAttempted": 3,
             "scoringPlay": False},
        ]}
        shots = extract_player_shots(summary, self.player, "raw-game")
        self.assertEqual(len(shots), 2)
        self.assertEqual(shots[0]["y"], 7.25)
        self.assertTrue(shots[0]["made"])
        self.assertFalse(shots[1]["made"])

    def test_uses_participant_id_when_present(self):
        summary = {"plays": [{
            "shooting_play": True, "text": "Tatum makes driving layup",
            "participants": [{"athlete": {"id": "4065648"}}],
            "coordinate_x": 25, "coordinate_y": 3, "points_attempted": 2,
            "scoring_play": True,
        }]}
        self.assertEqual(len(extract_player_shots(summary, self.player, "g")), 1)

    def test_maps_zones(self):
        self.assertEqual(zone_for_shot(25, 7, 2), "restricted_area")
        self.assertEqual(zone_for_shot(25, 14, 2), "paint")
        self.assertEqual(zone_for_shot(25, 22, 2), "midrange")
        self.assertEqual(zone_for_shot(2, 27, 3), "corner_three")
        self.assertEqual(zone_for_shot(25, 29, 3), "above_break_three")

    def test_requires_minimum_sample_and_never_invents_expected_points(self):
        shots = [{"x": 25, "y": 7.25, "made": i % 2 == 0, "pts": 2, "game_id": str(i // 5)}
                 for i in range(20)]
        chart = build_player_chart(self.player, shots, 2026)
        self.assertEqual(chart["field_goal_attempts"], 20)
        self.assertEqual(chart["games_sampled"], 4)
        self.assertIsNone(chart["zones"][0]["expected_points_per_shot"])
        with self.assertRaises(EspnShotError):
            build_player_chart(self.player, shots[:19], 2026)


if __name__ == "__main__":
    unittest.main()
