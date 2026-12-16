import test from "node:test";
import assert from "node:assert/strict";
import { hitRate } from "../src/lib/analytics.js";

test("excludes pushes from the hit-rate denominator", () => {
  const games = [
    { date: "2026-12-15", points: 25 },
    { date: "2026-12-14", points: 20 },
    { date: "2026-12-13", points: 18 },
    { date: "2026-12-12", points: 22 },
  ];
  assert.deepEqual(hitRate(games, "points", 20, 4), {
    hits: 2, misses: 1, pushes: 1, count: 3, sample: 4, pct: 67,
  });
});

test("uses the newest games even when input is out of order", () => {
  const games = [
    { date: "2026-12-10", points: 5 },
    { date: "2026-12-15", points: 30 },
    { date: "2026-12-12", points: 10 },
  ];
  const result = hitRate(games, "points", 15, 2);
  assert.equal(result.sample, 2);
  assert.equal(result.hits, 1);
  assert.equal(result.misses, 1);
  assert.equal(result.pct, 50);
});

test("does not treat missing or blank stats as zero", () => {
  const games = [
    { date: "2026-12-15", points: null },
    { date: "2026-12-14", points: "" },
    { date: "2026-12-13", points: 0 },
  ];
  const result = hitRate(games, "points", 0, 5);
  assert.equal(result.sample, 1);
  assert.equal(result.pushes, 1);
  assert.equal(result.count, 0);
  assert.equal(result.pct, null);
});

test("returns a safe empty result for invalid lines or empty samples", () => {
  assert.equal(hitRate([], "points", 20).pct, null);
  assert.equal(hitRate([{ points: 22 }], "points", "").sample, 0);
  assert.equal(hitRate([{ points: 22 }], "points", "not-a-line").sample, 0);
});
