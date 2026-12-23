import unittest

from scripts.espn_rebound_assist_collector import parse_game_events


class EspnReboundAssistCollectorTests(unittest.TestCase):
    def setUp(self):
        self.summary = {
            "header": {"id": "g1", "competitions": [{
                "date": "2026-12-20T00:00:00Z",
                "competitors": [
                    {"team": {"id": "1", "abbreviation": "BOS"}},
                    {"team": {"id": "2", "abbreviation": "NYK"}},
                ],
            }]},
            "boxscore": {"players": [{
                "statistics": [{"athletes": [
                    {"athlete": {"id": "10", "displayName": "Jaylen Brown"}},
                    {"athlete": {"id": "11", "displayName": "Jayson Tatum"}},
                    {"athlete": {"id": "20", "displayName": "Josh Hart"}},
                ]}]
            }]},
            "plays": [
                {
                    "shootingPlay": True, "scoringPlay": False, "points_attempted": 2,
                    "coordinate_x": 25, "coordinate_y": 5, "team": {"id": "1"},
                    "period": {"number": 1}, "clock": {"displayValue": "10:00"},
                    "participants": '[{"athlete":{"id":"11"}}]', "type": {"text": "Jump Shot"},
                    "text": "Jayson Tatum misses 2-pt jump shot",
                },
                {
                    "team": {"id": "1"}, "period": {"number": 1},
                    "participants": '[{"athlete":{"id":"10"}}]',
                    "type": {"text": "Offensive Rebound"}, "text": "Jaylen Brown offensive rebound",
                },
                {
                    "shootingPlay": True, "scoringPlay": True, "points_attempted": 2,
                    "coordinate_x": 25, "coordinate_y": 3, "team": {"id": "1"},
                    "period": {"number": 1}, "clock": {"displayValue": "09:30"},
                    "participants": '[{"athlete":{"id":"11"}}]', "type": {"text": "Layup"},
                    "text": "Jayson Tatum makes 2-pt layup (Jaylen Brown assist: 1)",
                },
            ],
        }

    def test_rebound_links_missed_shot_context_not_player_location(self):
        rows = parse_game_events(self.summary, "2026-12-20")
        rebound = next(row for row in rows if row["event_type"] == "rebound")
        self.assertEqual(rebound["player_id"], "10")
        self.assertEqual(rebound["missed_shot_context"]["shooter_id"], "11")
        self.assertEqual(rebound["location_semantics"], "missed_shot_context_not_rebounder_location")
        self.assertNotIn("player_location", rebound)

    def test_assist_uses_assisted_shot_location(self):
        rows = parse_game_events(self.summary, "2026-12-20")
        assist = next(row for row in rows if row["event_type"] == "assist")
        self.assertEqual(assist["player_id"], "10")
        self.assertEqual(assist["teammate_id"], "11")
        self.assertEqual(assist["location_semantics"], "assisted_shot_location_not_passer_location")
        self.assertEqual(assist["context_location"], {"x": 0.0, "y": 20.0})


    def test_assist_accepts_espn_assisted_by_format(self):
        summary = dict(self.summary)
        summary["plays"] = [dict(self.summary["plays"][2], text="Jayson Tatum makes 2-pt layup (assisted by Jaylen Brown)")]
        rows = parse_game_events(summary, "2026-12-20")
        assist = next(row for row in rows if row["event_type"] == "assist")
        self.assertEqual(assist["player_id"], "10")

    def test_assist_accepts_assists_colon_format(self):
        summary = dict(self.summary)
        summary["plays"] = [dict(self.summary["plays"][2], text="Jayson Tatum makes 2-pt layup (assists: Jaylen Brown)")]
        rows = parse_game_events(summary, "2026-12-20")
        assist = next(row for row in rows if row["event_type"] == "assist")
        self.assertEqual(assist["player_id"], "10")

    def test_assist_uses_second_structured_participant(self):
        summary = dict(self.summary)
        play = dict(self.summary["plays"][2])
        play["participants"] = '[{"athlete":{"id":"11"}},{"athlete":{"id":"10"}}]'
        play["text"] = "Jayson Tatum makes 2-pt layup"
        summary["plays"] = [play]
        rows = parse_game_events(summary, "2026-12-20")
        assist = next(row for row in rows if row["event_type"] == "assist")
        self.assertEqual(assist["player_id"], "10")
        self.assertEqual(assist["teammate_id"], "11")

    def test_unknown_second_participant_is_not_accepted_as_assist(self):
        summary = dict(self.summary)
        play = dict(self.summary["plays"][2])
        play["participants"] = '[{"athlete":{"id":"11"}},{"athlete":{"id":"999"}}]'
        play["text"] = "Jayson Tatum makes 2-pt layup"
        summary["plays"] = [play]
        self.assertEqual(parse_game_events(summary), [])

    def test_unlabelled_made_shot_does_not_invent_assist(self):
        summary = dict(self.summary)
        summary["plays"] = [dict(self.summary["plays"][2], text="Jayson Tatum makes 2-pt layup")]
        self.assertEqual(parse_game_events(summary), [])


if __name__ == "__main__":
    unittest.main()
