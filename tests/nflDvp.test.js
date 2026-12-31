import test from "node:test";
import assert from "node:assert/strict";
import { nflDvpTier } from "../src/lib/nflDvp.js";

test("NFL defensive rank labels use #1-10 tough, #11-20 neutral and #21-32 soft", () => {
  for (let rank = 1; rank <= 10; rank++) assert.equal(nflDvpTier(rank, 32), "TOUGH");
  for (let rank = 11; rank <= 20; rank++) assert.equal(nflDvpTier(rank, 32), "NEUTRAL");
  for (let rank = 21; rank <= 32; rank++) assert.equal(nflDvpTier(rank, 32), "SOFT");
});

test("NFL defensive labels require complete 32-team coverage", () => {
  assert.equal(nflDvpTier(32, 31), "UNRANKED");
  assert.equal(nflDvpTier(0, 32), "UNRANKED");
  assert.equal(nflDvpTier(33, 32), "UNRANKED");
});
