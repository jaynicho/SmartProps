import json
import tempfile
import unittest
from pathlib import Path

from scripts.refresh_nba_shots import (
    ShotCacheValidationError,
    atomic_write_json,
    build_smartprop_player_chart,
    refresh_one,
    validate_shot_payload,
)


def sample_payload():
    headers = ["LOC_X", "LOC_Y", "SHOT_MADE_FLAG", "SHOT_ZONE_BASIC", "SHOT_TYPE"]
    rows = [
        {"LOC_X": 0, "LOC_Y": 40, "SHOT_MADE_FLAG": 1,
         "SHOT_ZONE_BASIC": "Restricted Area", "SHOT_TYPE": "2PT Field Goal"},
        {"LOC_X": -220, "LOC_Y": 80, "SHOT_MADE_FLAG": 0,
         "SHOT_ZONE_BASIC": "Left Corner 3", "SHOT_TYPE": "3PT Field Goal"},
        {"LOC_X": 120, "LOC_Y": 150, "SHOT_MADE_FLAG": 1,
         "SHOT_ZONE_BASIC": "Mid-Range", "SHOT_TYPE": "2PT Field Goal"},
    ]
    return {"headers": headers, "rows": rows}


class NbaShotsShadowTests(unittest.TestCase):
    def test_validates_required_schema_and_shot_flags(self):
        self.assertEqual(len(validate_shot_payload(sample_payload())["rows"]), 3)
        bad = sample_payload()
        bad["rows"][0]["SHOT_MADE_FLAG"] = 2
        with self.assertRaises(ShotCacheValidationError):
            validate_shot_payload(bad)

    def test_rejects_empty_payload_by_default(self):
        with self.assertRaises(ShotCacheValidationError):
            validate_shot_payload({"headers": list(sample_payload()["headers"]), "rows": []})

    def test_converts_to_existing_smartprop_court_schema(self):
        chart = build_smartprop_player_chart(
            "Test Player", "123", "Test Team", 2026, sample_payload()
        )
        self.assertEqual(chart["player_id"], "123")
        self.assertEqual(chart["field_goal_attempts"], 3)
        self.assertEqual(set(chart), {
            "player_id", "name", "team", "season", "source", "chart_updated_at",
            "zones", "field_goal_attempts", "share", "shots", "shots_note",
        })
        zones = {row["zone"]: row for row in chart["zones"]}
        self.assertEqual(zones["restricted_area"]["attempts"], 1)
        self.assertEqual(zones["restricted_area"]["made"], 1)
        self.assertEqual(zones["corner_three"]["attempts"], 1)
        self.assertEqual(zones["corner_three"]["points_per_shot"], 0)
        self.assertIsNone(zones["midrange"]["expected_points_per_shot"])
        self.assertEqual(chart["shots"][0], {"x": 25.0, "y": 4.0, "made": True, "pts": 2})
        self.assertEqual(chart["shots"][1]["x"], 3.0)

    def test_atomic_write_replaces_valid_json(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "cache.json"
            atomic_write_json(path, {"version": 1})
            atomic_write_json(path, {"version": 2})
            self.assertEqual(json.loads(path.read_text()), {"version": 2})
            self.assertEqual(list(Path(directory).glob("*.tmp")), [])

    def test_failed_fetch_preserves_existing_player_cache(self):
        import scripts.refresh_nba_shots as collector

        with tempfile.TemporaryDirectory() as directory:
            original_out = collector.OUT_DIR
            original_raw = collector.RAW_DIR
            collector.OUT_DIR = Path(directory)
            collector.RAW_DIR = Path(directory) / "raw"
            try:
                player = {"name": "Test Player", "player_id": "123", "team": "Test Team"}
                target = collector.OUT_DIR / "players" / "123.json"
                atomic_write_json(target, {"name": "old valid chart"})
                original_fetch = collector.fetch_nba_payload
                collector.fetch_nba_payload = lambda *_args, **_kwargs: {
                    "headers": [], "rows": []
                }
                try:
                    result = refresh_one(player, 2026, max_retries=1)
                finally:
                    collector.fetch_nba_payload = original_fetch
                self.assertEqual(result["status"], "preserved_cache")
                self.assertEqual(json.loads(target.read_text()), {"name": "old valid chart"})
            finally:
                collector.OUT_DIR = original_out
                collector.RAW_DIR = original_raw


if __name__ == "__main__":
    unittest.main()
