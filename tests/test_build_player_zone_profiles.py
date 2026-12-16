import unittest
from scripts.build_player_zone_profiles import build_player_zone_profiles

class PlayerZoneProfileTests(unittest.TestCase):
    def test_profiles_aggregate_attempts_makes_and_efficiency(self):
        shots = [
            {"PLAYER_ID":"1","PLAYER_NAME":"Test Player","TEAM":"BOS","GAME_ID":"g1","GAME_DATE":"2026-12-15","SHOT_ZONE_BASIC":"Restricted Area","SHOT_MADE_FLAG":1,"POINTS_ATTEMPTED":2},
            {"PLAYER_ID":"1","PLAYER_NAME":"Test Player","TEAM":"BOS","GAME_ID":"g1","GAME_DATE":"2026-12-15","SHOT_ZONE_BASIC":"Restricted Area","SHOT_MADE_FLAG":0,"POINTS_ATTEMPTED":2},
            {"PLAYER_ID":"1","PLAYER_NAME":"Test Player","TEAM":"BOS","GAME_ID":"g2","GAME_DATE":"2026-12-16","SHOT_ZONE_BASIC":"Above the Break 3","SHOT_MADE_FLAG":1,"POINTS_ATTEMPTED":3},
        ]
        result = build_player_zone_profiles(shots)
        player = result["players"]["1"]
        self.assertEqual(player["fga"], 3)
        self.assertEqual(player["game_count"], 2)
        self.assertEqual(player["zones"]["Restricted Area"]["fg_pct"], 50.0)
        self.assertEqual(player["zones"]["Above the Break 3"]["points_per_shot"], 3.0)
        self.assertAlmostEqual(player["zones"]["Restricted Area"]["shot_share_pct"], 66.7, places=1)

    def test_empty_input_does_not_invent_players(self):
        result = build_player_zone_profiles([])
        self.assertEqual(result["player_count"], 0)
        self.assertEqual(result["players"], {})

    def test_last20_window_excludes_oldest_game_and_keeps_season_total(self):
        shots = []
        for i in range(21):
            shots.append({
                "PLAYER_ID":"42","PLAYER_NAME":"Window Test","TEAM":"BOS",
                "GAME_ID":f"g{i:02d}","GAME_DATE":f"2026-11-{i+1:02d}",
                "SHOT_ZONE_BASIC":"Restricted Area","SHOT_MADE_FLAG":1 if i else 0,
                "POINTS_ATTEMPTED":2
            })
        player = build_player_zone_profiles(shots)["players"]["42"]
        self.assertEqual(player["game_count"], 21)
        self.assertEqual(player["fga"], 21)
        self.assertEqual(player["windows"]["season"]["fga"], 21)
        self.assertEqual(player["windows"]["last20"]["game_count"], 20)
        self.assertEqual(player["windows"]["last20"]["fga"], 20)
        self.assertEqual(player["windows"]["last20"]["zones"]["Restricted Area"]["fgm"], 20)

if __name__ == "__main__":
    unittest.main()
