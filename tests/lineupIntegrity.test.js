import test from "node:test";
import assert from "node:assert/strict";
import { resolveTeamLineup } from "../src/lib/lineupIntegrity.js";

const now = Date.parse("2026-12-30T23:00:00Z");
const roster = ["A One", "B Two", "C Three", "D Four", "E Five"].map((name, index) => ({
  id: String(index + 1), name, team: "Toronto Raptors", team_id: "TOR", team_abbreviation: "TOR"
}));
const lineup = (status, names = roster) => ({
  team_id: "TOR", team: "Toronto Raptors", status,
  confirmed: status === "Confirmed" ? names.map(p => ({ id: p.id, name: p.name })) : [],
  expected: status === "Expected" ? names.map(p => ({ id: p.id, name: p.name })) : []
});
const event = (state, lineups) => ({ status: { type: { state } }, competitions: [{ lineups }] });
const base = {
  team: "Toronto Raptors", teamId: "TOR", roster, injuriesAvailable: true,
  injuryItems: [], snapshotUpdatedAt: new Date(now - 60_000).toISOString(), now
};

test("live confirmed lineup takes precedence over stale scheduled projection", () => {
  const live = lineup("Confirmed");
  const stale = lineup("Expected", roster.map(p => ({ ...p, name: "Wrong " + p.name })));
  const result = resolveTeamLineup({
    ...base, currentEvent: event("in", [live]), scheduledEvent: event("pre", [stale])
  });
  assert.equal(result.status, "Confirmed");
  assert.deepEqual(result.confirmed.map(p => p.name), roster.map(p => p.name));
});

test("live game never falls back to a scheduled expected lineup", () => {
  const result = resolveTeamLineup({
    ...base, currentEvent: event("in", []), scheduledEvent: event("pre", [lineup("Expected")])
  });
  assert.equal(result.status, "Not announced");
  assert.match(result.reason, /live/i);
});

test("cross-team player in a lineup invalidates the entire five", () => {
  const bad = lineup("Confirmed");
  bad.confirmed[4] = { id: "999", name: "Foreign Player" };
  const result = resolveTeamLineup({ ...base, currentEvent: event("in", [bad]) });
  assert.equal(result.status, "Not announced");
  assert.match(result.reason, /current roster/i);
});

test("valid pregame expected lineup is retained as expected, never confirmed", () => {
  const result = resolveTeamLineup({
    ...base, currentEvent: event("pre", []), scheduledEvent: event("pre", [lineup("Expected")])
  });
  assert.equal(result.status, "Expected");
  assert.equal(result.confirmed.length, 0);
  assert.equal(result.expected.length, 5);
});

test("live game uses confirmed ESPN boxscore lineup from scheduled snapshot when live scoreboard omits lineups", () => {
  const result = resolveTeamLineup({
    ...base, currentEvent: event("in", []), scheduledEvent: event("pre", [lineup("Confirmed")])
  });
  assert.equal(result.status, "Confirmed");
  assert.deepEqual(result.confirmed.map(p => p.name), roster.map(p => p.name));
});

test("live boxscore-confirmed starters override stale pregame injury designation", () => {
  const injuryItems = [{ team: { id: "TOR", displayName: "Toronto Raptors" }, injuries: [
    { status: "Out", athlete: { id: "1", displayName: "A One" } }
  ] }];
  const result = resolveTeamLineup({
    ...base, injuryItems, currentEvent: event("in", []), scheduledEvent: event("pre", [lineup("Confirmed")])
  });
  assert.equal(result.status, "Confirmed");
  assert.equal(result.confirmed.length, 5);
});

test("live game still rejects scheduled expected-only projections", () => {
  const result = resolveTeamLineup({
    ...base, currentEvent: event("in", []), scheduledEvent: event("pre", [lineup("Expected")])
  });
  assert.equal(result.status, "Not announced");
  assert.match(result.reason, /confirmed starting five/i);
});
