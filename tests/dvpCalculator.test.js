import test from "node:test";
import assert from "node:assert/strict";
import { dvpTier, normalizeDvpTeam, selectDvpMatchupSignals } from "../src/lib/dvpCalculator.js";

test("uses the fixed 30-team DvP bands", () => {
  for (let rank = 1; rank <= 10; rank++) assert.equal(dvpTier(rank, 30), "tough");
  for (let rank = 11; rank <= 20; rank++) assert.equal(dvpTier(rank, 30), "neutral");
  for (let rank = 21; rank <= 30; rank++) assert.equal(dvpTier(rank, 30), "soft");
});

test("never stretches partial-league ranks into soft or tough bands", () => {
  assert.equal(dvpTier(9, 18), "unranked");
  assert.equal(dvpTier(18, 18), "unranked");
  assert.equal(dvpTier(21, 29), "unranked");
  assert.equal(dvpTier(null, 30), "unranked");
  assert.equal(dvpTier(31, 30), "unranked");
});

test("normalizes common NBA team aliases to one DvP identity", () => {
  assert.equal(normalizeDvpTeam("LA Clippers"), "los angeles clippers");
  assert.equal(normalizeDvpTeam("LAC"), "los angeles clippers");
  assert.equal(normalizeDvpTeam("Golden State"), "golden state warriors");
  assert.equal(normalizeDvpTeam("Indiana Pacers"), "indiana pacers");
});

test("never promotes a tough matchup to best when all available ranks are tough", () => {
  const result = selectDvpMatchupSignals([
    { stat: "points", rank: 9, count: 30 },
    { stat: "rebounds", rank: 8, count: 30 },
    { stat: "assists", rank: 10, count: 30 }
  ]);
  assert.equal(result.bestAvailableKind, "all-tough");
  assert.equal(result.allRankedTough, true);
  assert.equal(result.bestAvailable.stat, "assists");
  assert.equal(result.bestAvailable.tier, "tough");
  assert.equal(result.soft, null);
  assert.equal(result.neutral, null);
});

test("selects the best neutral matchup instead of a tougher rank when no soft spot exists", () => {
  const result = selectDvpMatchupSignals([
    { stat: "points", rank: 9, count: 30 },
    { stat: "rebounds", rank: 17, count: 30 },
    { stat: "assists", rank: 13, count: 30 }
  ]);
  assert.equal(result.bestAvailableKind, "neutral");
  assert.equal(result.bestAvailable.stat, "rebounds");
  assert.equal(result.bestAvailable.tier, "neutral");
  assert.equal(result.toughest.rank, 9);
});

test("selects a soft spot ahead of neutral and tough ranks", () => {
  const result = selectDvpMatchupSignals([
    { stat: "points", rank: 9, count: 30 },
    { stat: "rebounds", rank: 17, count: 30 },
    { stat: "assists", rank: 26, count: 30 }
  ]);
  assert.equal(result.bestAvailableKind, "soft");
  assert.equal(result.bestAvailable.stat, "assists");
  assert.equal(result.bestAvailable.tier, "soft");
});

test("does not classify incomplete league coverage as an available matchup", () => {
  const result = selectDvpMatchupSignals([{ stat: "points", rank: 9, count: 29 }]);
  assert.equal(result.bestAvailable, null);
  assert.equal(result.bestAvailableKind, null);
  assert.equal(result.allRankedTough, false);
});
