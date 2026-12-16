import test from "node:test";
import assert from "node:assert/strict";
import { buildRankedPropBoard } from "../src/lib/propBoardEngine.js";

const games = Array.from({ length: 10 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 11, 15 - i)).toISOString(),
  points: i < 8 ? 15 : 8,
  rebounds: i < 7 ? 9 : 4,
  assists: i < 6 ? 7 : 2,
}));
const feeds = {
  rosters: { players: [
    { id: "101", name: "Player One", team: "Home Team", team_abbreviation: "HOM", position: "G" },
    { id: "102", name: "Player Two", team: "Away Team", team_abbreviation: "AWY", position: "C" },
    { id: "103", name: "Player Out", team: "Home Team", team_abbreviation: "HOM", position: "F" },
  ]},
  season_gamelogs: { players: [
    { player_id: "101", player: "Player One", games, season_averages: { points: 13 }, points_l5: 15, points_l10: 13.6 },
    { player_id: "102", player: "Player Two", games, season_averages: { points: 13 }, points_l5: 15, points_l10: 13.6 },
    { player_id: "103", player: "Player Out", games, season_averages: { points: 13 }, points_l5: 15, points_l10: 13.6 },
  ]},
  position_defense: { teams: [
    { team: "Away Team", position: "G", points_allowed_rank_l10: 4, points_allowed_l10: 25, games_sampled: 10 },
    { team: "Home Team", position: "C", points_allowed_rank_l10: 28, points_allowed_l10: 17, games_sampled: 10 },
    { team: "Away Team", position: "F", points_allowed_rank_l10: 5, points_allowed_l10: 24, games_sampled: 10 },
  ]},
  injuries: { items: [{ injuries: [
    { athlete: { displayName: "Player Out" }, status: "Out" },
  ]}]},
};
const odds = { events: [{
  id: "game-1", home_team: "Home Team", away_team: "Away Team",
  outcomes: [
    { player: "Player One", provider_market: "player_points", market: "player_points_alternate", line: 10.5, odds: -115, side: "Over", line_type: "main" },
    { player: "Player Two", provider_market: "player_points", market: "player_points_alternate", line: 10.5, odds: -115, side: "Over", line_type: "main" },
    { player: "Player Out", provider_market: "player_points", market: "player_points_alternate", line: 10.5, odds: -115, side: "Over", line_type: "main" },
    { player: "Player One", provider_market: "player_points", market: "player_points_alternate", line: 10.5, odds: -115, side: "Under", line_type: "main" },
    { player: "Player One", provider_market: "player_points_rebounds_assists", market: "player_points_rebounds_assists_alternate", line: 20.5, odds: 105, side: "Over", line_type: "main" },
    { player: "Player One", provider_market: "player_threes", market: "player_threes_alternate", line: 2.5, odds: 105, side: "Over", line_type: "main" },
    { player: "Player One", provider_market: "player_points", market: "player_points_alternate", line: 10.5, odds: -190, side: "Over", line_type: "main" },
  ],
}]};

test("ranks only actual over lines and connects player trend to positional weakness", () => {
  const rows = buildRankedPropBoard({ odds, feeds, selectedTeams: ["Home Team", "Away Team"], market: "points" });
  assert.equal(rows.length, 4);
  const best = rows.find(row => row.player === "Player One" && row.odds === -115);
  assert.equal(best.defense.rank, 4);
  assert.equal(best.windows.l10.pct, 80);
  assert.equal(best.strongFit, true);
  assert.match(best.defenseWhy, /top-10 positional weakness/);
  assert.match(best.playerWhy, /8\/10/);
});

test("does not recommend confirmed-out players, unders, threes or combined PRA", () => {
  const rows = buildRankedPropBoard({ odds, feeds, selectedTeams: ["Home Team", "Away Team"], market: "points" });
  assert.equal(rows.find(row => row.player === "Player Out").isOut, true);
  assert.equal(rows.some(row => row.market === "pts_reb_ast"), false);
  assert.equal(rows.some(row => row.player === "Player One" && row.odds === -115 && row.side === "Under"), false);
});

test("flags tough defenses and excludes prices shorter than -180 from strong fits", () => {
  const rows = buildRankedPropBoard({ odds, feeds, selectedTeams: ["Home Team", "Away Team"], market: "points" });
  const tough = rows.find(row => row.player === "Player Two");
  assert.equal(tough.defense.rank, 28);
  assert.equal(tough.strongFit, false);
  const expensive = rows.find(row => row.player === "Player One" && row.odds === -190);
  assert.equal(expensive.priceEligible, false);
  assert.equal(expensive.strongFit, false);
});

test("selected matchup filters out all other FanDuel games", () => {
  const expanded = { events: [...odds.events, {
    id: "other-game", home_team: "Other Home", away_team: "Other Away",
    outcomes: [{ player: "Player One", provider_market: "player_points", line: 10.5, odds: 100, side: "Over" }],
  }]};
  const rows = buildRankedPropBoard({ odds: expanded, feeds, selectedTeams: ["Home Team", "Away Team"], market: "points" });
  assert.equal(rows.some(row => row.matchup === "Other Away @ Other Home"), false);
});
