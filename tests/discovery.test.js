import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryBoard, buildBestBets } from "../src/lib/discovery.js";

function makePositionDefense(position, targetTeam, targetRank, sample=10) {
  return Array.from({length:30},(_,index)=>{
    const rank=index+1;
    const team=rank===targetRank?targetTeam:`Defensive Team ${position} ${rank}`;
    return {team,position,games_sampled:20,
      points_allowed_l10:20+rank,points_allowed_rank_l10:rank,points_allowed_rank_count_l10:30,points_games_l10:sample,
      rebounds_allowed_l10:8+rank/10,rebounds_allowed_rank_l10:rank,rebounds_allowed_rank_count_l10:30,rebounds_games_l10:sample,
      assists_allowed_l10:4+rank/20,assists_allowed_rank_l10:rank,assists_allowed_rank_count_l10:30,assists_games_l10:sample};
  });
}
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
const defense = [...makePositionDefense("PG","Team B",28),...makePositionDefense("PF","Team A",23)];
const playerPositions = {
  "1": {name:"Alpha Guard",team:"Team A",position:"PG",position_games_last5:5},
  "2": {name:"Beta Forward",team:"Team B",position:"PF",position_games_last5:4},
};

test("joins only available over props to player, opponent defense and game logs", () => {
  const board = buildDiscoveryBoard({odds,roster,seasonPlayers,positionDefense:defense,playerPositions});
  assert.equal(board.length,2);
  assert.equal(board[0].player,"Alpha Guard");
  assert.equal(board[0].defense.rank,28);
  assert.equal(board[0].windows[5].pct,100);
  assert.equal(board[1].player,"Beta Forward");
});
test("keeps ungraded defensive matchups visible but does not invent a grade", () => {
  const board = buildDiscoveryBoard({odds,roster,seasonPlayers,positionDefense:[]});
  assert.equal(board[0].defense,null);
  assert.equal(board[0].weaknessLabel,"DVP RANK UNVERIFIED");
});


test("grades a genuine defensive soft spot only when player evidence supports it", () => {
  const games = Array.from({length:20},(_,i)=>({date:`2026-12-${String(20-i).padStart(2,"0")}`,points:i<15?28:18}));
  const season = [{player_id:"1",player:"Alpha Guard",team:"Team A",games,season_averages:{points:24},points_l5:28,points_l10:28,points_l15:26,points_l20:25}];
  const lines = {updated_at:"2026-12-16T00:00:00Z",events:[{id:"g",home_team:"Team B",away_team:"Team A",outcomes:[{player:"Alpha Guard",market:"player_points_alternate",line:22.5,odds:105,side:"Over"}]}]};
  const softDefense = makePositionDefense("PG","Team B",28);
  const row = buildDiscoveryBoard({odds:lines,roster,seasonPlayers:season,positionDefense:softDefense,playerPositions})[0];
  assert.equal(row.assessment.grade,"A");
  assert.equal(row.assessment.exploitConfirmed,true);
  assert.ok(row.assessment.score>=75);
});

test("does not qualify a strong player against a tough defense", () => {
  const games = Array.from({length:20},(_,i)=>({date:`2026-12-${String(20-i).padStart(2,"0")}`,points:i<15?28:18}));
  const season = [{player_id:"1",player:"Alpha Guard",team:"Team A",games,season_averages:{points:24},points_l5:28,points_l10:28,points_l15:26,points_l20:25}];
  const lines = {events:[{id:"g",home_team:"Team B",away_team:"Team A",outcomes:[{player:"Alpha Guard",market:"player_points_alternate",line:22.5,odds:105,side:"Over"}]}]};
  const toughDefense = makePositionDefense("PG","Team B",3);
  const row = buildDiscoveryBoard({odds:lines,roster,seasonPlayers:season,positionDefense:toughDefense,playerPositions})[0];
  assert.equal(row.assessment.qualified,false);
  assert.equal(row.assessment.exploitConfirmed,false);
  assert.match(row.assessment.label,/No verified defensive soft spot/);
});

test("a partial 18-team ranking is never treated as a soft spot", () => {
  const games = Array.from({length:20},(_,i)=>({date:`2026-12-${String(20-i).padStart(2,"0")}`,points:28}));
  const season = [{player_id:"1",player:"Alpha Guard",team:"Team A",games,season_averages:{points:28},points_l5:28,points_l10:28,points_l15:28,points_l20:28}];
  const lines = {events:[{id:"g",home_team:"Team B",away_team:"Team A",outcomes:[{player:"Alpha Guard",market:"player_points_alternate",line:22.5,odds:105,side:"Over"}]}]};
  const partial = [{team:"Team B",position:"PG",points_allowed_rank_l10:18,points_allowed_rank_count_l10:18,points_allowed_l10:29,points_games_l10:10,games_sampled:20}];
  const row = buildDiscoveryBoard({odds:lines,roster,seasonPlayers:season,positionDefense:partial,playerPositions})[0];
  assert.equal(row.assessment.exploitConfirmed,false);
  assert.equal(row.assessment.qualified,false);
  assert.equal(row.weaknessLabel,"DVP RANK UNVERIFIED");
});

test("a soft DvP spot alone cannot qualify an OVER when recent production is below the line", () => {
  const games = Array.from({length:20},(_,i)=>({date:`2026-12-${String(20-i).padStart(2,"0")}`,points:i<10?19:20}));
  const season = [{player_id:"1",player:"Alpha Guard",team:"Team A",games,season_averages:{points:20},points_l5:19,points_l10:19.5,points_l15:19.7,points_l20:19.5}];
  const lines = {events:[{id:"g",home_team:"Team B",away_team:"Team A",outcomes:[{player:"Alpha Guard",market:"player_points_alternate",line:22.5,odds:105,side:"Over"}]}]};
  const softDefense = makePositionDefense("PG","Team B",28);
  const row = buildDiscoveryBoard({odds:lines,roster,seasonPlayers:season,positionDefense:softDefense,playerPositions})[0];
  assert.equal(row.assessment.exploitConfirmed,true);
  assert.equal(row.assessment.qualified,false);
  assert.match(row.assessment.label,/production does not clear line/);
});

test("a soft DvP spot and strong player production still fail when FanDuel price has no value gap", () => {
  const games = Array.from({length:20},(_,i)=>({date:`2026-12-${String(20-i).padStart(2,"0")}`,points:i<15?28:18}));
  const season = [{player_id:"1",player:"Alpha Guard",team:"Team A",games,season_averages:{points:24},points_l5:28,points_l10:28,points_l15:26,points_l20:25}];
  const lines = {events:[{id:"g",home_team:"Team B",away_team:"Team A",outcomes:[{player:"Alpha Guard",market:"player_points_alternate",line:22.5,odds:-250,side:"Over"}]}]};
  const softDefense = makePositionDefense("PG","Team B",28);
  const row = buildDiscoveryBoard({odds:lines,roster,seasonPlayers:season,positionDefense:softDefense,playerPositions})[0];
  assert.equal(row.assessment.exploitConfirmed,true);
  assert.equal(row.assessment.qualified,false);
  assert.match(row.assessment.label,/FanDuel price does not clear/);
});


test("best bets returns only qualified unique players and never fills empty slots", () => {
  const make = (player, market, score, rank=28) => ({
    key: player + market, player, market, assessment:{qualified:true,exploitConfirmed:true,score,grade:"A"},
    defense:{rank,rankCount:30,allowed:25,sample:20}, priceGap:5, line:20.5, odds:110,
    matchup:"Team A @ Team B", team:"Team A", opponent:"Team B", historicalRate:70, impliedProbability:47.6
  });
  const board = [
    make("Alpha","points",90), make("Alpha","points",85),
    make("Beta","points",80), make("Gamma","rebounds",75),
    make("Delta","assists",70), make("Epsilon","assists",68,23)
  ];
  const result = buildBestBets(board,5);
  assert.equal(result.points.length,2);
  assert.equal(result.points[0].player,"Alpha");
  assert.equal(result.rebounds.length,1);
  assert.equal(result.assists.length,2);
  assert.equal(result.mismatches.length,4);
  assert.equal(result.qualifiedCount,5);
});

test("best bets excludes non-qualified research candidates", () => {
  const board = [{player:"Hot scorer",market:"points",assessment:{qualified:false,exploitConfirmed:false,score:99},defense:{rank:1}}];
  const result = buildBestBets(board,5);
  assert.equal(result.points.length,0);
  assert.equal(result.mismatches.length,0);
  assert.equal(result.qualifiedCount,0);
});


test("excludes players with OUT, doubtful, or questionable injury statuses", () => {
  const games = Array.from({length:20},(_,i)=>({date:`2026-12-${String(20-i).padStart(2,"0")}`,points:i<15?28:18}));
  const season = [{player_id:"1",player:"Alpha Guard",team:"Team A",games,season_averages:{points:24},points_l5:28,points_l10:28,points_l15:26,points_l20:25}];
  const lines = {events:[{id:"g",home_team:"Team B",away_team:"Team A",outcomes:[{player:"Alpha Guard",market:"player_points",line:22.5,odds:105,side:"Over"}]}]};
  for (const status of ["Out","Doubtful","Questionable","Day-To-Day"]) {
    const injuries = [{injuries:[{athlete:{id:"1",displayName:"Alpha Guard"},status}]}];
    const board = buildDiscoveryBoard({odds:lines,roster,seasonPlayers:season,positionDefense:makePositionDefense("PG","Team B",28),playerPositions,injuries});
    assert.equal(board.length,0,status+" player must be excluded");
  }
});

test("ignores alternate lines when a main market line is supplied", () => {
  const lines = {events:[{id:"g",home_team:"Team B",away_team:"Team A",outcomes:[
    {player:"Alpha Guard",market:"player_points",line:21.5,odds:-110,side:"Over",line_type:"main"},
    {player:"Alpha Guard",market:"player_points_alternate",line:25.5,odds:120,side:"Over",line_type:"alternate"}
  ]}]};
  const board = buildDiscoveryBoard({odds:lines,roster,seasonPlayers,positionDefense:defense,playerPositions});
  assert.equal(board.length,1);
  assert.equal(board[0].line,21.5);
});


test("live discovery board preserves #1 tough versus #30 soft DvP direction and ordering", () => {
  const lines = {
    events: [{
      id: "rank-direction",
      home_team: "Team B",
      away_team: "Team A",
      outcomes: [
        { player: "Alpha Guard", market: "player_points", line: 22.5, odds: -110, side: "Over" },
        { player: "Beta Forward", market: "player_rebounds", line: 8.5, odds: -110, side: "Over" },
      ],
    }],
  };
  // Keep defensive samples below the qualification threshold so both rows
  // reach the board's final rank sort; this isolates rank direction itself.
  const rankRows = [
    ...makePositionDefense("PG", "Team B", 1, 0),
    ...makePositionDefense("PF", "Team A", 30, 0),
  ];
  const balancedSeasonPlayers = seasonPlayers.map(player =>
    player.player === "Beta Forward" ? { ...player, rebounds_l10: 10 } : player
  );
  const board = buildDiscoveryBoard({
    odds: lines,
    roster,
    seasonPlayers: balancedSeasonPlayers,
    positionDefense: rankRows,
    playerPositions,
  });

  const tough = board.find(row => row.player === "Alpha Guard");
  const soft = board.find(row => row.player === "Beta Forward");
  assert.equal(tough.defense.rank, 1);
  assert.equal(tough.weaknessLabel, "DVP RANK UNVERIFIED");
  assert.equal(soft.defense.rank, 30);
  assert.equal(soft.weaknessLabel, "DVP RANK UNVERIFIED");
  assert.equal(board[0].player, "Beta Forward");
  assert.equal(board[1].player, "Alpha Guard");
});
