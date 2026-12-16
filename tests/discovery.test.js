import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryBoard } from "../src/lib/discovery.js";

const roster = [
  { id: "1", name: "Alpha Guard", team: "Team A", position: "G" },
  { id: "2", name: "Beta Forward", team: "Team B", position: "F" },
];
const seasonPlayers = [
  { player_id: "1", player: "Alpha Guard", team: "Team A", games: [{date:"2026-12-15",points:28},{date:"2026-12-14",points:25}], season_averages:{points:22}, points_l5:25, points_l10:24 },
  { player_id: "2", player: "Beta Forward", team: "Team B", games: [{date:"2026-12-15",rebounds:10},{date:"2026-12-14",rebounds:9}], season_averages:{rebounds:8}, rebounds_l5:9, rebounds_l10:8.5 },
];
const odds = { updated_at:"2026-12-16T00:00:00Z", events:[
  {id:"a",home_team:"Team B",away_team:"Team A",bookmaker_link:"https://example.com",outcomes:[
    {player:"Alpha Guard",market:"player_points_alternate",line:24.5,odds:110,side:"Over"},
    {player:"Beta Forward",market:"player_rebounds_alternate",line:8.5,odds:-110,side:"Over"},
    {player:"Alpha Guard",market:"player_points_alternate",line:25.5,odds:120,side:"Under"},
  ]}
]};
const defense = [
  {team:"Team B",position:"G",points_allowed_rank_l10:3,points_allowed_l10:27.1,games_sampled:10},
  {team:"Team A",position:"F",rebounds_allowed_rank_l10:8,rebounds_allowed_l10:11.2,games_sampled:10},
];

test("joins only available over props to player, opponent defense and game logs", () => {
  const board = buildDiscoveryBoard({odds,roster,seasonPlayers,positionDefense:defense});
  assert.equal(board.length,2);
  assert.equal(board[0].player,"Alpha Guard");
  assert.equal(board[0].defense.rank,3);
  assert.equal(board[0].windows[5].pct,100);
  assert.equal(board[1].player,"Beta Forward");
});
test("keeps ungraded defensive matchups visible but does not invent a grade", () => {
  const board = buildDiscoveryBoard({odds,roster,seasonPlayers,positionDefense:[]});
  assert.equal(board[0].defense,null);
  assert.equal(board[0].weaknessLabel,"DEFENSE DATA MISSING");
});
