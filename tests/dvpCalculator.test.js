import test from "node:test";
import assert from "node:assert/strict";
import { dvpTier } from "../src/lib/dvpCalculator.js";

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
