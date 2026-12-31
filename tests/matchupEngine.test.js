import test from "node:test";
import assert from "node:assert/strict";
import { buildMatchupZoneRows, summarizeMatchupZones } from "../src/lib/matchupEngine.js";

const playerChart = {
  share: { restricted_area: 0.24, paint: 0.2, midrange: 0.1, above_break_3: 0.3 },
  zones: [
    { zone: "restricted_area", attempts: 80, pct: 0.7, points_per_shot: 1.4, expected_points_per_shot: 1.3 },
    { zone: "paint", attempts: 40, pct: 0.5, points_per_shot: 1, expected_points_per_shot: 0.9 },
    { zone: "midrange", attempts: 30, pct: 0.4, points_per_shot: 0.8, expected_points_per_shot: 0.9 },
    { zone: "above_break_3", attempts: 100, pct: 0.36, points_per_shot: 1.08, expected_points_per_shot: 1.05 },
  ],
};
const defenseChart = {
  zones: [
    { zone: "restricted_area", attempts: 500, pct: 0.66, points_per_shot: 1.32, expected_points_per_shot: 1.35 },
    { zone: "paint", attempts: 400, pct: 0.42, points_per_shot: 0.84, expected_points_per_shot: 0.9 },
    { zone: "midrange", attempts: 200, pct: 0.38, points_per_shot: 0.76, expected_points_per_shot: 0.86 },
    { zone: "above_break_3", attempts: 700, pct: 0.34, points_per_shot: 1.02, expected_points_per_shot: 1.06 },
  ],
};
const leagueDefense = { zones: {
  restricted_area: [{ team: "ABC", rank: 28 }],
  paint: [{ team: "ABC", rank: 5 }],
  midrange: [{ team: "ABC", rank: 17 }],
  above_break_3: [{ team: "ABC", rank: 8 }],
}};

test("ranks zone fit using actual player volume and league defensive rank", () => {
  const rows = buildMatchupZoneRows({ playerChart, defenseChart, leagueDefense, opponentCode: "ABC" });
  const summary = summarizeMatchupZones(rows);
  assert.equal(rows.length, 4);
  assert.equal(summary.best.key, "restricted_area");
  assert.equal(summary.danger.key, "paint");
  assert.match(summary.best.defenseWhy, /#28\/30/);
  assert.match(summary.best.playerWhy, /80 attempts/);
});

test("missing percentages and ranks remain unavailable, not zero", () => {
  const rows = buildMatchupZoneRows({
    playerChart: { zones: [{ zone: "paint", attempts: 12, pct: null, points_per_shot: null }] },
    defenseChart: { zones: [{ zone: "paint", attempts: 50, pct: null, points_per_shot: null }] },
    leagueDefense: { zones: {} },
    opponentCode: "ABC",
  });
  assert.equal(rows[0].playerPct, null);
  assert.equal(rows[0].allowedPct, null);
  assert.equal(rows[0].rank, null);
  assert.match(rows[0].defenseWhy, /rank is not available/);
});

test("small player samples cannot be promoted to a matchup advantage", () => {
  const rows = buildMatchupZoneRows({
    playerChart: { zones: [{ zone: "restricted_area", attempts: 4, pct: 0.8, points_per_shot: 1.6, expected_points_per_shot: 1.2 }] },
    defenseChart: { zones: [{ zone: "restricted_area", attempts: 100, pct: 0.7, points_per_shot: 1.4, expected_points_per_shot: 1.3 }] },
    leagueDefense: { zones: { restricted_area: [{ team: "ABC", rank: 29 }] } },
    opponentCode: "ABC",
  });
  assert.equal(summarizeMatchupZones(rows).best, null);
});
