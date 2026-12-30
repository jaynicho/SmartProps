import test from "node:test";
import assert from "node:assert/strict";
import { getStatValue, calcHitRate } from "../src/lib/propAnalytics.js";

test("missing stats are not counted as zero", () => {
  assert.equal(getStatValue({}, "points"), null);
  assert.equal(getStatValue({points: 10}, "pra"), null);
  assert.equal(getStatValue({points: 10, rebounds: 2, assists: 3}, "pra"), 15);
  assert.equal(getStatValue({points: 0}, "points"), 0);
  assert.deepEqual(calcHitRate([{points: 0}, {}, {points: 12}], "points", 5),
    {hits: 1, misses: 1, pushes: 0, total: 2, pct: 50});
});
