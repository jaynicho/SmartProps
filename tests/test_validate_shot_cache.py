import json
import tempfile
import time
import unittest
from pathlib import Path

from scripts.validate_shot_cache import (
    CacheAuditError,
    audit_cache_directory,
    validate_file,
)


def raw_payload():
    return {
        "headers": ["LOC_X", "LOC_Y", "SHOT_MADE_FLAG", "SHOT_ZONE_BASIC"],
        "rows": [{
            "LOC_X": 0, "LOC_Y": 40, "SHOT_MADE_FLAG": 1,
            "SHOT_ZONE_BASIC": "Restricted Area",
        }],
    }


def player_chart():
    return {
        "player_id": "123", "name": "Test Player", "team": "ABC", "season": 2026,
        "source": "NBA Stats ShotChartDetail",
        "chart_updated_at": "2026-12-16T00:00:00+00:00",
        "zones": [{
            "zone": "restricted_area", "attempts": 1, "made": 1, "pct": 1.0,
            "points_per_shot": 2.0, "expected_points_per_shot": None,
            "expected_points_per_shot_point_in_time": None,
        }],
        "field_goal_attempts": 1, "share": {"restricted_area": 1.0},
        "shots": [{"x": 25.0, "y": 4.0, "made": True, "pts": 2}],
        "shots_note": "test",
    }


class ValidateShotCacheTests(unittest.TestCase):
    def write(self, path, payload):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(payload), encoding="utf-8")
        return path

    def test_validates_raw_payload(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.write(Path(directory) / "raw" / "player.json", raw_payload())
            self.assertEqual(validate_file(path)["kind"], "raw shots")

    def test_validates_player_chart(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.write(Path(directory) / "players" / "123.json", player_chart())
            self.assertEqual(validate_file(path)["rows"], 1)

    def test_validates_aggregate_index(self):
        with tempfile.TemporaryDirectory() as directory:
            chart = player_chart()
            payload = {
                "source": "NBA Stats shadow cache",
                "updated_at": "2026-12-16T00:00:00+00:00",
                "players": {"123": chart}, "teams": {}, "schema_version": 1,
            }
            path = self.write(Path(directory) / "shotcharts.json", payload)
            self.assertEqual(validate_file(path)["kind"], "aggregate player charts")

    def test_rejects_invalid_made_flag(self):
        with tempfile.TemporaryDirectory() as directory:
            payload = raw_payload()
            payload["rows"][0]["SHOT_MADE_FLAG"] = 3
            path = self.write(Path(directory) / "bad.json", payload)
            with self.assertRaises(CacheAuditError):
                validate_file(path)

    def test_rejects_stale_file(self):
        with tempfile.TemporaryDirectory() as directory:
            path = self.write(Path(directory) / "raw.json", raw_payload())
            old = time.time() - 10 * 3600
            import os
            os.utime(path, (old, old))
            with self.assertRaises(CacheAuditError):
                validate_file(path, max_age_hours=1)

    def test_audits_nested_cache_and_fails_on_corrupt_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.write(root / "raw" / "good.json", raw_payload())
            (root / "players").mkdir()
            (root / "players" / "bad.json").write_text("{broken", encoding="utf-8")
            ok, messages = audit_cache_directory(root, max_age_hours=0)
            self.assertFalse(ok)
            self.assertTrue(any("[FAIL] players/bad.json" in line for line in messages))


if __name__ == "__main__":
    unittest.main()
