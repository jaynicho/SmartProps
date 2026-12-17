import unittest

from scripts.position_defense import NBA_TEAMS, build_position_defense


def make_feed(team_count=30, games_per_team=20):
    players = []
    for team_index in range(team_count):
        games = []
        for game_index in range(games_per_team):
            games.append({
                "game_id": f"{team_index}-{game_index}",
                "date": f"2026-12-{20-game_index:02d}",
                "opponent": NBA_TEAMS[team_index],
                "points": 10 + team_index,
                "rebounds": 5 + team_index,
                "assists": 2 + team_index,
            })
        players.append({"position": "G", "games": games})
    return players


class PositionDefenseTests(unittest.TestCase):
    def test_sums_players_in_same_position_and_game(self):
        feed = build_position_defense([
            {"position": "G", "games": [{"game_id": "g1", "date": "2026-12-15", "opponent": "Atlanta Hawks", "points": 20, "rebounds": 3}]},
            {"position": "G", "games": [{"game_id": "g1", "date": "2026-12-15", "opponent": "Atlanta Hawks", "points": 10, "rebounds": 2}]},
            {"position": "C", "games": [{"game_id": "g1", "date": "2026-12-15", "opponent": "Atlanta Hawks", "points": 8}]},
        ])
        guard = next(row for row in feed["teams"] if row["position"] == "G")
        center = next(row for row in feed["teams"] if row["position"] == "C")
        self.assertEqual(guard["points_allowed_l10"], 30)
        self.assertEqual(guard["rebounds_allowed_l10"], 5)
        self.assertEqual(center["points_allowed_l10"], 8)
        self.assertEqual(guard["games_sampled"], 1)
        self.assertIsNone(guard["points_allowed_rank_l10"])
        self.assertEqual(guard["points_allowed_rank_count_l10"], 0)

    def test_full_30_team_sample_uses_fixed_rank_bands(self):
        feed = build_position_defense(make_feed(30, 20))
        rows = {row["team"]: row for row in feed["teams"]}
        self.assertEqual(rows[NBA_TEAMS[0]]["points_allowed_rank_l10"], 1)
        self.assertEqual(rows[NBA_TEAMS[9]]["points_allowed_rank_l10"], 10)
        self.assertEqual(rows[NBA_TEAMS[10]]["points_allowed_rank_l10"], 11)
        self.assertEqual(rows[NBA_TEAMS[19]]["points_allowed_rank_l10"], 20)
        self.assertEqual(rows[NBA_TEAMS[20]]["points_allowed_rank_l10"], 21)
        self.assertEqual(rows[NBA_TEAMS[29]]["points_allowed_rank_l10"], 30)
        self.assertEqual(rows[NBA_TEAMS[29]]["points_allowed_rank_count_l10"], 30)
        self.assertEqual(rows[NBA_TEAMS[29]]["points_allowed_rank_l20"], 30)
        self.assertEqual(rows[NBA_TEAMS[29]]["points_allowed_rank_season"], 30)

    def test_incomplete_league_coverage_never_publishes_partial_ranks(self):
        feed = build_position_defense(make_feed(29, 20))
        self.assertTrue(all(row["points_allowed_rank_l10"] is None for row in feed["teams"]))
        self.assertTrue(all(row["points_allowed_rank_count_l10"] == 29 for row in feed["teams"]))
        self.assertTrue(all(row["points_rank_status_l10"] == "incomplete_league_coverage" for row in feed["teams"]))

    def test_insufficient_recent_sample_withholds_ranks(self):
        feed = build_position_defense(make_feed(30, 7))
        self.assertTrue(all(row["points_allowed_rank_l10"] is None for row in feed["teams"]))
        self.assertTrue(all(row["points_allowed_rank_count_l10"] == 0 for row in feed["teams"]))

    def test_canonical_team_aliases_are_combined(self):
        feed = build_position_defense([
            {"position": "G", "games": [{"game_id": "clipper-game", "date": "2026-12-15", "opponent": "LA Clippers", "points": 10}]},
            {"position": "G", "games": [{"game_id": "clipper-game", "date": "2026-12-15", "opponent": "Los Angeles Clippers", "points": 20}]},
        ])
        self.assertEqual(len(feed["teams"]), 1)
        self.assertEqual(feed["teams"][0]["team"], "Los Angeles Clippers")
        self.assertEqual(feed["teams"][0]["points_allowed_l10"], 30)

    def test_normalizes_fine_positions_and_ignores_unknown_positions(self):
        feed = build_position_defense([
            {"position": "PG", "games": [{"game_id": "x", "date": "2026-12-15", "opponent": "Atlanta Hawks", "points": 99}]},
            {"position": "G", "games": [{"game_id": "y", "date": "2026-12-15", "opponent": "Boston Celtics", "points": None, "rebounds": ""}]},
            {"position": "Unknown", "games": [{"game_id": "z", "date": "2026-12-15", "opponent": "G League Ignite", "points": 50}]},
        ])
        self.assertEqual(feed["position_granularity"], "G/F/C")
        self.assertEqual(len(feed["teams"]), 1)
        self.assertEqual(feed["teams"][0]["position"], "G")
        self.assertEqual(feed["teams"][0]["points_allowed_l10"], 99)


if __name__ == "__main__":
    unittest.main()
