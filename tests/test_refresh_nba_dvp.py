import unittest

from scripts.refresh_nba_dvp import (
    NBA_TEAMS, build_player_position_map, build_position_defense, normalize_boxscore,
    parse_schedule, position_bucket, resolve_proxy_url,
)


def make_schedule_and_cache(team_count=30, games_per_team=20):
    tricodes = list(NBA_TEAMS)
    teams = [(str(1000 + i), NBA_TEAMS[code], code) for i, code in enumerate(tricodes[:team_count])]
    schedule = []
    cache = {}
    for round_index in range(games_per_team):
        for pair_index in range(team_count // 2):
            home = teams[pair_index]
            away = teams[pair_index + team_count // 2]
            game_id = f"002{round_index:03d}{pair_index:04d}"
            game = {
                "game_id": game_id, "date": f"2026-11-{round_index + 1:02d}",
                "home_team_id": home[0], "home_team": home[1], "home_tricode": home[2],
                "away_team_id": away[0], "away_team": away[1], "away_tricode": away[2],
            }
            schedule.append(game)
            cache[game_id] = {
                "game_id": game_id, "date": game["date"],
                "home": {
                    "team_id": home[0], "team": home[1],
                    "positions": {
                        "PG": {"points": 10 + pair_index, "rebounds": 4, "assists": 3, "steals": 1, "blocks": 1, "turnovers": 2},
                        "SG": {"points": 11 + pair_index, "rebounds": 4, "assists": 3, "steals": 1, "blocks": 1, "turnovers": 2},
                        "SF": {"points": 20 + pair_index, "rebounds": 6, "assists": 2, "steals": 1, "blocks": 1, "turnovers": 2},
                        "PF": {"points": 21 + pair_index, "rebounds": 6, "assists": 2, "steals": 1, "blocks": 1, "turnovers": 2},
                        "C": {"points": 30 + pair_index, "rebounds": 10, "assists": 1, "steals": 1, "blocks": 2, "turnovers": 2},
                    },
                },
                "away": {
                    "team_id": away[0], "team": away[1],
                    "positions": {
                        "PG": {"points": 10 + pair_index + 15, "rebounds": 4, "assists": 3, "steals": 1, "blocks": 1, "turnovers": 2},
                        "SG": {"points": 11 + pair_index + 15, "rebounds": 4, "assists": 3, "steals": 1, "blocks": 1, "turnovers": 2},
                        "SF": {"points": 20 + pair_index + 15, "rebounds": 6, "assists": 2, "steals": 1, "blocks": 1, "turnovers": 2},
                        "PF": {"points": 21 + pair_index + 15, "rebounds": 6, "assists": 2, "steals": 1, "blocks": 1, "turnovers": 2},
                        "C": {"points": 30 + pair_index + 15, "rebounds": 10, "assists": 1, "steals": 1, "blocks": 2, "turnovers": 2},
                    },
                },
            }
    return schedule, cache


class OfficialDvpTests(unittest.TestCase):
    def test_fixed_nba_cdn_urls_use_worker_proxy(self):
        base = "https://smartprop-shotcharts.example.workers.dev"
        self.assertEqual(
            resolve_proxy_url("https://cdn.nba.com/static/json/staticData/scheduleLeagueV2.json", base),
            base + "/api/nba-schedule",
        )
        self.assertEqual(
            resolve_proxy_url("https://cdn.nba.com/static/json/liveData/boxscore/boxscore_0022600001.json", base),
            base + "/api/nba-boxscore?game_id=0022600001",
        )
        self.assertEqual(resolve_proxy_url("https://example.com/other.json", base), "https://example.com/other.json")

    def test_maps_only_unambiguous_game_positions(self):
        self.assertEqual(position_bucket("PG"), "PG")
        self.assertEqual(position_bucket("SG"), "SG")
        self.assertEqual(position_bucket("SF"), "SF")
        self.assertEqual(position_bucket("PF"), "PF")
        self.assertEqual(position_bucket("C"), "C")
        self.assertIsNone(position_bucket("G"))
        self.assertIsNone(position_bucket("F"))
        self.assertIsNone(position_bucket("G-F"))
        self.assertIsNone(position_bucket("F/C"))
        self.assertIsNone(position_bucket(""))

    def test_schedule_only_accepts_final_regular_season_games(self):
        payload = {"leagueSchedule": {"gameDates": [{
            "games": [
                {"gameId": "0022600001", "gameStatus": 3, "gameDateEst": "2026-10-20",
                 "homeTeam": {"teamId": 1, "teamTricode": "ATL"},
                 "awayTeam": {"teamId": 2, "teamTricode": "BOS"}},
                {"gameId": "0022600002", "gameStatus": 1, "gameDateEst": "2026-10-21",
                 "homeTeam": {"teamId": 1, "teamTricode": "ATL"},
                 "awayTeam": {"teamId": 2, "teamTricode": "BOS"}},
                {"gameId": "0012600001", "gameStatus": 3, "gameDateEst": "2026-10-10",
                 "homeTeam": {"teamId": 1, "teamTricode": "ATL"},
                 "awayTeam": {"teamId": 2, "teamTricode": "BOS"}},
            ]
        }]}}
        games = parse_schedule(payload)
        self.assertEqual([game["game_id"] for game in games], ["0022600001"])

    def test_normalizes_official_boxscore_and_excludes_hybrid_positions(self):
        scheduled = {
            "game_id": "0022600001", "date": "2026-10-20",
            "home_team_id": "1", "home_team": "Atlanta Hawks",
            "away_team_id": "2", "away_team": "Boston Celtics",
        }
        payload = {"game": {
            "gameId": "0022600001", "gameStatus": 3,
            "homeTeam": {"teamId": 1, "teamTricode": "ATL", "players": [
                {"personId": 101, "starter": "1", "played": True, "minutes": "PT30M", "position": "PG",
                 "statistics": {"points": 12, "reboundsTotal": 3, "assists": 5, "steals": 1, "blocks": 0, "turnovers": 2}},
                {"personId": 102, "starter": "1", "played": "1", "minutes": "PT20M", "position": "SG",
                 "statistics": {"points": 9, "reboundsTotal": 4, "assists": 2}},
                {"personId": 103, "starter": "0", "played": True, "minutes": "PT15M", "position": None,
                 "statistics": {"points": 8, "reboundsTotal": 3, "assists": 2}},
                {"personId": 104, "starter": "0", "played": False, "minutes": "PT00M", "position": None,
                 "statistics": {"points": 0, "reboundsTotal": 0, "assists": 0}},
            ]},
            "awayTeam": {"teamId": 2, "teamTricode": "BOS", "players": [
                {"personId": 201, "starter": "1", "played": True, "minutes": "PT30M", "position": "C",
                 "statistics": {"points": 18, "reboundsTotal": 11, "assists": 1, "steals": 0, "blocks": 2, "turnovers": 1}},
            ]},
        }}
        result = normalize_boxscore(payload, scheduled)
        self.assertEqual(result["home"]["positions"]["PG"]["points"], 12)
        self.assertEqual(result["home"]["positions"]["SG"]["points"], 9)
        self.assertNotIn("SF", result["home"]["positions"])
        self.assertEqual(result["away"]["positions"]["C"]["rebounds"], 11)

    def test_player_position_map_uses_actual_last_five_starter_slots(self):
        schedule = []
        cache = {}
        for i in range(5):
            game_id = f"0022601{i:04d}"
            schedule.append({"game_id": game_id, "date": f"2026-12-{i + 13:02d}"})
            cache[game_id] = {
                "home": {"team": "Atlanta Hawks", "players": [
                    {"player_id": "101", "name": "Starter", "played": True,
                     "starter": i < 4, "position": "PG" if i < 4 else None},
                    {"player_id": "102", "name": "Bench", "played": True,
                     "starter": False, "position": None},
                    {"player_id": "103", "name": "Position switcher", "played": True,
                     "starter": i < 2, "position": "PG" if i < 2 else None},
                ]},
                "away": {"team": "Boston Celtics", "players": []},
            }
        result = build_player_position_map(cache, schedule)
        self.assertEqual(result["101"]["position"], "PG")
        self.assertEqual(result["101"]["starts_last5"], 4)
        self.assertNotIn("102", result)
        self.assertNotIn("103", result)

    def test_player_slot_map_does_not_carry_position_across_trade(self):
        schedule = []
        cache = {}
        for i in range(5):
            game_id = f"0022602{i:04d}"
            team = "Atlanta Hawks" if i < 3 else "Boston Celtics"
            schedule.append({"game_id": game_id, "date": f"2026-12-{i + 13:02d}"})
            cache[game_id] = {
                "home": {"team": team, "players": [
                    {"player_id": "traded", "name": "Traded Player", "played": True,
                     "starter": True, "position": "PG" if i < 3 else "SG"},
                ]},
                "away": {"team": "Opponent", "players": []},
            }
        result = build_player_position_map(cache, schedule)
        self.assertNotIn("traded", result)

    def test_full_30_team_coverage_produces_fixed_30_team_ranks(self):
        schedule, cache = make_schedule_and_cache()
        feed = build_position_defense(cache, schedule)
        self.assertTrue(feed["ok"])
        self.assertEqual(feed["league_team_coverage"], 30)
        self.assertEqual(feed["boxscore_coverage_pct"], 100)
        guards = [row for row in feed["teams"] if row["position"] == "PG"]
        self.assertEqual(len(guards), 30)
        self.assertTrue(all(row["points_allowed_rank_l10"] is not None for row in guards))
        self.assertTrue(all(row["points_allowed_rank_count_l10"] == 30 for row in guards))
        self.assertTrue(all(row["points_allowed_rank_season"] is not None for row in guards))

    def test_missing_scheduled_game_suppresses_rank_instead_of_shifting_window(self):
        schedule, cache = make_schedule_and_cache()
        missing = schedule[-1]["game_id"]
        del cache[missing]
        feed = build_position_defense(cache, schedule)
        guards = [row for row in feed["teams"] if row["position"] == "PG"]
        self.assertTrue(all(row["points_allowed_rank_l10"] is None for row in guards))
        self.assertTrue(all(row["points_allowed_rank_count_l10"] < 30 for row in guards))
        affected = {schedule[-1]["home_team_id"], schedule[-1]["away_team_id"]}
        for row in guards:
            if row["team_id"] in affected:
                self.assertIsNone(row["points_allowed_l10"])
                self.assertEqual(row["points_games_l10"], 0)

    def test_incomplete_league_does_not_create_soft_rank(self):
        schedule, cache = make_schedule_and_cache()
        missing = schedule[-1]["game_id"]
        cache.pop(missing, None)
        feed = build_position_defense(cache, schedule)
        self.assertTrue(all(row["points_allowed_rank_l10"] is None for row in feed["teams"] if row["position"] == "PG"))


if __name__ == "__main__":
    unittest.main()
