import unittest
from datetime import date, timedelta

from scripts.refresh_nba_dvp import (
    POSITIONS,
    build_player_position_map,
    build_position_defense,
    normalize_position,
    normalize_summary,
    parse_minutes,
    parse_scoreboard,
    filter_nba_schedule,
    resolve_cached_game_positions,
)


class ESPNBoxscoreDvPTests(unittest.TestCase):
    def test_exact_five_positions_only(self):
        self.assertEqual(normalize_position({"abbreviation": "PG"}), "PG")
        self.assertEqual(normalize_position("Point Guard"), "PG")
        self.assertEqual(normalize_position("Shooting Guard"), "SG")
        self.assertEqual(normalize_position("Small Forward"), "SF")
        self.assertEqual(normalize_position("Power Forward"), "PF")
        self.assertEqual(normalize_position("Center"), "C")
        self.assertIsNone(normalize_position("G"))
        self.assertIsNone(normalize_position("F"))
        self.assertIsNone(normalize_position("G-F"))
        self.assertIsNone(normalize_position(None))

    def test_parse_minutes(self):
        self.assertAlmostEqual(parse_minutes("32:30"), 32.5)
        self.assertEqual(parse_minutes("18"), 18)
        self.assertIsNone(parse_minutes("DNP"))

    def test_scoreboard_keeps_only_completed_games_in_season_window(self):
        payload = {
            "events": [
                {
                    "id": "401700001",
                    "date": "2026-12-16T00:00:00Z",
                    "status": {"type": {"completed": True}},
                    "competitions": [{"competitors": [
                        {"id": "1", "team": {"displayName": "Atlanta Hawks"}},
                        {"id": "2", "team": {"displayName": "Boston Celtics"}},
                    ]}],
                },
                {
                    "id": "401700002",
                    "date": "2026-12-17T23:00:00Z",
                    "status": {"type": {"completed": False}},
                    "competitions": [{"competitors": [
                        {"id": "1", "team": {"displayName": "Atlanta Hawks"}},
                        {"id": "2", "team": {"displayName": "Boston Celtics"}},
                    ]}],
                },
                {
                    "id": "401700003",
                    "date": "2026-09-20T00:00:00Z",
                    "status": {"type": {"completed": True}},
                    "competitions": [{"competitors": [
                        {"id": "1", "team": {"displayName": "Atlanta Hawks"}},
                        {"id": "2", "team": {"displayName": "Boston Celtics"}},
                    ]}],
                },
            ]
        }
        games = parse_scoreboard(payload, date(2026, 10, 1), date(2026, 12, 17))
        self.assertEqual([game["game_id"] for game in games], ["401700001"])

    def test_summary_uses_per_game_position_and_includes_bench_minutes(self):
        payload = {
            "boxscore": {
                "players": [
                    {
                        "team": {"id": "1", "displayName": "Atlanta Hawks"},
                        "statistics": [{
                            "labels": ["MIN", "PTS", "REB", "AST", "STL", "BLK", "TO"],
                            "athletes": [
                                {"athlete": {"id": "101", "displayName": "Starting Guard", "position": {"abbreviation": "PG"}},
                                 "starter": True, "stats": ["30:00", "20", "5", "7", "1", "0", "2"]},
                                {"athlete": {"id": "102", "displayName": "Bench Guard", "position": {"abbreviation": "PG"}},
                                 "starter": False, "stats": ["12:00", "5", "2", "1", "0", "0", "1"]},
                                {"athlete": {"id": "103", "displayName": "Unclassified Player", "position": {"abbreviation": "G"}},
                                 "starter": False, "stats": ["10:00", "2", "1", "0", "0", "0", "0"]},
                                {"athlete": {"id": "104", "displayName": "Did Not Play", "position": {"abbreviation": "SG"}},
                                 "starter": False, "stats": ["0:00", "0", "0", "0", "0", "0", "0"]},
                            ],
                        }],
                    },
                    {
                        "team": {"id": "2", "displayName": "Boston Celtics"},
                        "statistics": [{
                            "labels": ["MIN", "PTS", "REB", "AST", "STL", "BLK", "TO"],
                            "athletes": [
                                {"athlete": {"id": "201", "displayName": "Center", "position": {"abbreviation": "C"}},
                                 "starter": True, "stats": ["32:00", "18", "10", "2", "1", "2", "1"]},
                            ],
                        }],
                    },
                ]
            }
        }
        game = {"game_id": "401700001", "date": "2026-12-16"}
        result = normalize_summary(payload, game, {"103": "SF"})
        self.assertEqual(len(result["players"]), 4)
        self.assertTrue(result["position_complete"])
        bench = next(player for player in result["players"] if player["player_id"] == "102")
        self.assertEqual(bench["position"], "PG")
        self.assertFalse(bench["starter"])
        self.assertEqual(bench["stats"]["points"], 5)
        resolved = next(player for player in result["players"] if player["player_id"] == "103")
        self.assertEqual(resolved["position"], "SF")

    def test_schedule_excludes_non_nba_opponents(self):
        games = [
            {"game_id": "nba", "teams": [{"team_id": "1"}, {"team_id": "2"}]},
            {"game_id": "exhibition", "teams": [{"team_id": "29"}, {"team_id": "999"}]},
        ]
        filtered = filter_nba_schedule(games, {str(value) for value in range(1, 31)})
        self.assertEqual([game["game_id"] for game in filtered], ["nba"])

    def test_exact_athlete_positions_resolve_broad_boxscore_slots(self):
        cache = {
            "g1": {"players": [
                {"player_id": "101", "position": None, "minutes": 20},
                {"player_id": "102", "position": "C", "minutes": 20},
            ]}
        }
        resolved = resolve_cached_game_positions(cache, {"101": "PG"})
        self.assertEqual(resolved, 1)
        self.assertTrue(cache["g1"]["position_complete"])
        self.assertEqual(cache["g1"]["players"][0]["position"], "PG")

    def test_unknown_athlete_position_keeps_game_incomplete(self):
        cache = {"g1": {"players": [{"player_id": "101", "position": None, "minutes": 20}]}}
        resolve_cached_game_positions(cache, {})
        self.assertFalse(cache["g1"]["position_complete"])

    def test_player_position_map_uses_per_game_position_for_starters_and_bench(self):
        today = date(2026, 12, 17)
        cache = {}
        for index in range(5):
            game_date = (today - timedelta(days=4 - index)).isoformat()
            cache[f"g{index}"] = {
                "game_id": f"g{index}",
                "date": game_date,
                "players": [
                    {"player_id": "101", "name": "Starter", "team_id": "1", "team": "Atlanta Hawks",
                     "position": "PG" if index < 4 else "SG", "minutes": 25},
                    {"player_id": "102", "name": "Bench", "team_id": "1", "team": "Atlanta Hawks",
                     "position": "SG", "minutes": 12},
                    {"player_id": "103", "name": "Position Switcher", "team_id": "1", "team": "Atlanta Hawks",
                     "position": "PG" if index < 2 else "SG" if index < 4 else None, "minutes": 10},
                ],
            }
        result = build_player_position_map(cache, today=today)
        self.assertEqual(result["101"]["position"], "PG")
        self.assertEqual(result["101"]["position_games_last5"], 4)
        self.assertEqual(result["102"]["position"], "SG")
        self.assertEqual(result["102"]["position_games_last5"], 5)
        self.assertNotIn("103", result)

    def test_player_position_map_does_not_carry_old_team_position_after_trade(self):
        today = date(2026, 12, 17)
        cache = {}
        for index in range(5):
            team_id = "1" if index < 3 else "2"
            team_name = "Atlanta Hawks" if index < 3 else "Boston Celtics"
            cache[f"g{index}"] = {
                "game_id": f"g{index}",
                "date": (today - timedelta(days=4 - index)).isoformat(),
                "players": [{
                    "player_id": "traded",
                    "name": "Traded Player",
                    "team_id": team_id,
                    "team": team_name,
                    "position": "PG" if index < 3 else "SG",
                    "minutes": 20,
                }],
            }
        self.assertNotIn("traded", build_player_position_map(cache, today=today))

    def make_league_schedule(self):
        teams = list(range(30))
        schedule = []
        cache = {}
        start = date(2026, 10, 21)
        for round_index in range(10):
            for pair_index in range(15):
                home = teams[pair_index]
                away = teams[29 - pair_index]
                game_id = f"g{round_index:02d}-{pair_index:02d}"
                game_date = (start + timedelta(days=round_index * 2)).isoformat()
                home_name = f"Team {home}"
                away_name = f"Team {away}"
                schedule.append({
                    "game_id": game_id,
                    "date": game_date,
                    "teams": [
                        {"team_id": str(home), "team": home_name},
                        {"team_id": str(away), "team": away_name},
                    ],
                })
                players = []
                for position in POSITIONS:
                    players.append({
                        "player_id": f"{home}-{position}",
                        "name": f"{home_name} {position}",
                        "team_id": str(home),
                        "team": home_name,
                        "position": position,
                        "minutes": 30,
                        "stats": {"points": 10 + away, "rebounds": 4, "assists": 3, "steals": 1, "blocks": 1, "turnovers": 2},
                    })
                    players.append({
                        "player_id": f"{away}-{position}",
                        "name": f"{away_name} {position}",
                        "team_id": str(away),
                        "team": away_name,
                        "position": position,
                        "minutes": 30,
                        "stats": {"points": 10 + home, "rebounds": 4, "assists": 3, "steals": 1, "blocks": 1, "turnovers": 2},
                    })
                cache[game_id] = {
                    "game_id": game_id,
                    "date": game_date,
                    "teams": [
                        {"team_id": str(home), "team": home_name},
                        {"team_id": str(away), "team": away_name},
                    ],
                    "players": players,
                    "position_complete": True,
                }
            teams = [teams[0], teams[-1], *teams[1:-1]]
        return schedule, cache

    def test_full_30_team_coverage_publishes_l10_rankings_only(self):
        schedule, cache = self.make_league_schedule()
        feed = build_position_defense(cache, schedule)
        self.assertTrue(feed["ok"])
        self.assertEqual(feed["coverage"]["league_team_coverage"], 30)
        self.assertEqual(len(feed["teams"]), 150)
        team0 = next(row for row in feed["teams"] if row["team_id"] == "0" and row["position"] == "PG")
        team29 = next(row for row in feed["teams"] if row["team_id"] == "29" and row["position"] == "PG")
        self.assertEqual(team0["points_allowed_rank_l10"], 1)
        self.assertEqual(team29["points_allowed_rank_l10"], 30)
        self.assertEqual(team0["points_allowed_rank_count_l10"], 30)
        self.assertIsNone(team0["points_allowed_rank_l20"])
        self.assertIsNone(team0["points_allowed_rank_season"])

    def test_missing_boxscore_withholds_full_league_rank(self):
        schedule, cache = self.make_league_schedule()
        missing_game = next(
            game["game_id"] for game in reversed(schedule)
            if any(team["team_id"] == "0" for team in game["teams"])
        )
        cache.pop(missing_game)
        feed = build_position_defense(cache, schedule)
        team0 = next(row for row in feed["teams"] if row["team_id"] == "0" and row["position"] == "PG")
        self.assertIsNone(team0["points_allowed_l10"])
        self.assertIsNone(team0["points_allowed_rank_l10"])
        self.assertLess(team0["points_allowed_rank_count_l10"], 30)


if __name__ == "__main__":
    unittest.main()
