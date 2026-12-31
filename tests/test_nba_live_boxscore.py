import unittest
from scripts.nba_live_boxscore import find_nba_game, confirmed_starters_by_tricode, canonical_tricode, confirmed_starters_from_espn_summary

class NbaLiveBoxscoreTests(unittest.TestCase):
    def setUp(self):
        self.event = {"competitions": [{"competitors": [
            {"team": {"abbreviation": "WAS"}}, {"team": {"abbreviation": "TOR"}}
        ]}]}
        self.game = {"gameId": "0022600472", "homeTeam": {"teamTricode": "TOR"}, "awayTeam": {"teamTricode": "WAS"}}

    def test_matches_game_using_both_team_codes_not_order(self):
        self.assertEqual(find_nba_game({"scoreboard": {"games": [self.game]}}, self.event)["gameId"], "0022600472")

    def test_does_not_match_wrong_game(self):
        wrong = {"gameId": "wrong", "homeTeam": {"teamTricode": "BOS"}, "awayTeam": {"teamTricode": "WAS"}}
        self.assertIsNone(find_nba_game({"scoreboard": {"games": [wrong]}}, self.event))

    def test_normalizes_espn_wsh_to_nba_was(self):
        event = {"competitions": [{"competitors": [
            {"team": {"abbreviation": "TOR"}}, {"team": {"abbreviation": "WSH"}}
        ]}]}
        self.assertEqual(canonical_tricode("WSH"), "WAS")
        self.assertEqual(find_nba_game({"scoreboard": {"games": [self.game]}}, event)["gameId"], "0022600472")

    def test_matches_utc_rollover_to_eastern_game_date(self):
        event = {**self.event, "date": "2026-12-31T00:30:00Z"}
        game = {**self.game, "gameDateEst": "2026-12-30"}
        self.assertEqual(find_nba_game({"scoreboard": {"games": [game]}}, event)["gameId"], "0022600472")

    def test_rejects_same_teams_on_a_different_eastern_date(self):
        event = {**self.event, "date": "2026-12-31T00:30:00Z"}
        game = {**self.game, "gameDateEst": "2026-12-31"}
        self.assertIsNone(find_nba_game({"scoreboard": {"games": [game]}}, event))

    def test_extracts_only_five_explicit_starters(self):
        players = [{"personId": str(i), "name": f"Player {i}", "position": "G", "starter": "1"} for i in range(5)]
        players.append({"personId": "6", "name": "Bench", "starter": "0"})
        result = confirmed_starters_by_tricode({"game": {"homeTeam": {"teamTricode": "TOR", "players": players},
            "awayTeam": {"teamTricode": "WAS", "players": []}}})
        self.assertEqual(len(result["TOR"]), 5)
        self.assertNotIn("WAS", result)

    def test_incomplete_starters_are_not_confirmed(self):
        players = [{"personId": str(i), "name": f"Player {i}", "starter": True} for i in range(4)]
        self.assertEqual(confirmed_starters_by_tricode({"game": {"homeTeam": {"teamTricode": "TOR", "players": players}}}), {})

    def test_espn_starter_flag_counts_even_if_player_later_inactive(self):
        athletes = [
            {"athlete": {"id": str(i), "displayName": f"Starter {i}", "position": {"abbreviation": "G"}},
             "starter": True, "active": i != 4}
            for i in range(5)
        ]
        payload = {"boxscore": {"players": [{
            "team": {"id": "28", "displayName": "Toronto Raptors"},
            "statistics": [{"athletes": athletes}],
        }]}}
        result = confirmed_starters_from_espn_summary(payload)
        self.assertEqual(len(result["28"]), 5)
        self.assertEqual(result["28"][4]["name"], "Starter 4")

    def test_espn_rejects_more_than_five_starter_flags(self):
        athletes = [
            {"athlete": {"id": str(i), "displayName": f"Starter {i}"},
             "starter": True}
            for i in range(6)
        ]
        payload = {"boxscore": {"players": [{
            "team": {"id": "28"},
            "statistics": [{"athletes": athletes}],
        }]}}
        self.assertEqual(confirmed_starters_from_espn_summary(payload), {})

    def test_espn_rejects_duplicate_starter_ids(self):
        athletes = [
            {"athlete": {"id": str(i), "displayName": f"Starter {i}"},
             "starter": True}
            for i in range(4)
        ]
        athletes.append({"athlete": {"id": "0", "displayName": "Duplicate"}, "starter": True})
        payload = {"boxscore": {"players": [{
            "team": {"id": "28"},
            "statistics": [{"athletes": athletes}],
        }]}}
        self.assertEqual(confirmed_starters_from_espn_summary(payload), {})

    def test_six_starters_are_not_confirmed(self):
        players = [{"personId": str(i), "name": f"Player {i}", "starter": True} for i in range(6)]
        self.assertEqual(confirmed_starters_by_tricode({"game": {"homeTeam": {"teamTricode": "TOR", "players": players}}}), {})

    def test_duplicate_player_ids_do_not_count_as_five(self):
        players = [{"personId": str(i), "name": f"Player {i}", "starter": True} for i in range(4)]
        players.append({"personId": "0", "name": "Duplicate", "starter": True})
        self.assertEqual(confirmed_starters_by_tricode({"game": {"homeTeam": {"teamTricode": "TOR", "players": players}}}), {})

if __name__ == "__main__":
    unittest.main()
