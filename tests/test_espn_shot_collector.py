import unittest

from scripts.espn_shot_collector import (
    classify_shot_zone, espn_to_nba_coords, parse_game_shots
)


class EspnCollectorTests(unittest.TestCase):
    def test_coordinates_center_hoop_without_full_court_fold(self):
        self.assertEqual(espn_to_nba_coords(25, 1), (0.0, 0.0))
        self.assertEqual(espn_to_nba_coords(20, 11), (-50.0, 100.0))

    def test_six_prop_finder_zones(self):
        self.assertEqual(classify_shot_zone(0, 20, False), "Restricted Area")
        self.assertEqual(classify_shot_zone(0, 100, False), "In The Paint (Non-RA)")
        self.assertEqual(classify_shot_zone(150, 200, False), "Mid-Range")
        self.assertEqual(classify_shot_zone(-220, 50, True), "Left Corner 3")
        self.assertEqual(classify_shot_zone(220, 50, True), "Right Corner 3")
        self.assertEqual(classify_shot_zone(0, 250, True), "Above the Break 3")

    def test_parse_game_shots_uses_participant_id_and_boxscore_name(self):
        summary = {
            "header": {"id": "game1", "competitions": [{
                "date": "2026-12-15T00:00:00Z",
                "competitors": [
                    {"team": {"id": "1", "abbreviation": "BOS"}},
                    {"team": {"id": "2", "abbreviation": "NYK"}},
                ],
            }]},
            "boxscore": {"players": [{
                "statistics": [{"athletes": [{
                    "athlete": {"id": "123", "displayName": "Jayson Tatum"}
                }]}]
            }]},
            "plays": [{
                "shootingPlay": True, "scoringPlay": False,
                "points_attempted": 2, "coordinate_x": 25, "coordinate_y": 1,
                "participants": '[{"athlete":{"id":"123"}}]',
                "team": {"id": "1"}, "type": {"text": "Jump Shot"},
            }, {
                "shootingPlay": True, "scoringPlay": True,
                "points_attempted": 1, "coordinate_x": -214748340,
                "coordinate_y": -214748365,
                "participants": '[{"athlete":{"id":"123"}}]',
                "team": {"id": "1"}, "type": {"text": "Free Throw"},
            }],
        }
        rows = parse_game_shots(summary, game_date_override="2026-12-15")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["PLAYER_ID"], "123")
        self.assertEqual(rows[0]["GAME_DATE"], "2026-12-15")
        self.assertEqual(rows[0]["PLAYER_NAME"], "Jayson Tatum")
        self.assertEqual(rows[0]["OPP_TEAM"], "NYK")
        self.assertEqual(rows[0]["LOC_X"], 0.0)
        self.assertEqual(rows[0]["LOC_Y"], 0.0)
        self.assertEqual(rows[0]["SHOT_MADE_FLAG"], 0)


if __name__ == "__main__":
    unittest.main()
