import test from "node:test";
import assert from "node:assert/strict";
import { dvpTier, normalizeDvpTeam } from "../src/lib/dvpCalculator.js";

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
