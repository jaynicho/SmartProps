import unittest

from scripts.position_defense import build_position_defense


class PositionDefenseTests(unittest.TestCase):
    def test_sums_players_in_same_position_and_game(self):
        feed = build_position_defense([
            {"position": "G", "games": [{"game_id": "g1", "date": "2026-12-15", "opponent": "Alpha", "points": 20, "rebounds": 3}]},
            {"position": "G", "games": [{"game_id": "g1", "date": "2026-12-15", "opponent": "Alpha", "points": 10, "rebounds": 2}]},
            {"position": "C", "games": [{"game_id": "g1", "date": "2026-12-15", "opponent": "Alpha", "points": 8}]},
        ])
        guard = next(row for row in feed["teams"] if row["position"] == "G")
        center = next(row for row in feed["teams"] if row["position"] == "C")
        self.assertEqual(guard["points_allowed_l10"], 30)
        self.assertEqual(guard["rebounds_allowed_l10"], 5)
        self.assertEqual(center["points_allowed_l10"], 8)
        self.assertEqual(guard["games_sampled"], 1)

    def test_averages_by_game_and_ranks_toughest_defense_first(self):
        feed = build_position_defense([
            {"position": "G", "games": [
                {"game_id": "a1", "date": "2026-12-15", "opponent": "Soft", "points": 30},
                {"game_id": "a2", "date": "2026-12-14", "opponent": "Soft", "points": 20},
                {"game_id": "b1", "date": "2026-12-15", "opponent": "Tough", "points": 10},
            ]},
        ])
        soft = next(row for row in feed["teams"] if row["team"] == "Soft")
        tough = next(row for row in feed["teams"] if row["team"] == "Tough")
        self.assertEqual(soft["points_allowed_l10"], 25)
        self.assertEqual(tough["points_allowed_rank_l10"], 1)
        self.assertEqual(soft["points_allowed_rank_l10"], 2)
        self.assertEqual(soft["points_allowed_rank_count_l10"], 2)

    def test_ignores_unknown_positions_and_missing_stats(self):
        feed = build_position_defense([
            {"position": "PG", "games": [{"game_id": "x", "date": "2026-12-15", "opponent": "Alpha", "points": 99}]},
            {"position": "G", "games": [{"game_id": "y", "date": "2026-12-15", "opponent": "Beta", "points": None, "rebounds": ""}]},
        ])
        self.assertEqual(feed["position_granularity"], "G/F/C")
        self.assertEqual(len(feed["teams"]), 0)


if __name__ == "__main__":
    unittest.main()
