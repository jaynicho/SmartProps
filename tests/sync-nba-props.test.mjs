import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSnapshot } from "../scripts/sync-nba-props.mjs";

function fixture() {
  const players = Array.from({length:30}, (_,i)=>({id:String(i+1),team:"Team "+i,team_abbreviation:"T"+i}));
  return {
    updated_at:"2026-12-16T12:00:00.000Z",
    feeds:{
      rosters:{players:[{id:"1",name:"Player One",team:"Team 0",team_abbreviation:"T0",position:"G"},{id:"2",name:"Player Two",team:"Team 1",team_abbreviation:"T1",position:"F"}]},
      scoreboard:{events:[{id:"g1",date:"2026-12-17T00:00:00Z",competitions:[{competitors:[{team:"Team 0",home_away:"home"},{team:"Team 1",home_away:"away"}]}]}]},
      season_gamelogs:{ok:true,season:2027,players:[
        {player_id:"1",player:"Player One",position:"G",games:[{game_id:"a",date:"2026-12-15T00:00:00Z",opponent:"Team X",points:20,rebounds:4,assists:5}]},
        {player_id:"2",player:"Player Two",position:"F",games:[{game_id:"b",date:"2026-12-15T00:00:00Z",opponent:"Team X",points:12,rebounds:6,assists:2}]}
      ]},
      position_defense:{ok:true,teams:[{team:"Team 1",position:"G",games_sampled:8,points_allowed_l10:30,points_games_l10:8,points_allowed_rank_l10:30,points_allowed_rank_count_l10:30}]}
    }
  };
}
test("normalizes real logs, uses #30 as soft, and does not fabricate sportsbook props",()=>{
  const out=normalizeSnapshot(fixture(),Date.parse("2026-12-16T13:00:00Z"));
  assert.equal(out.players.length,2);
  assert.equal(out.players[0].props.length,0);
  assert.equal(out.meta.propLinesStatus,"separate_verified_fanduel_feed");
  assert.equal(out.dvp.G["Team 1"].metrics.points.rank,30);
  assert.equal(out.dvp.G["Team 1"].metrics.points.tier,"SOFT");
  assert.equal(out.players.find(p=>p.playerId==="1").nextGame.opponent,"T1");
});
test("rejects stale snapshots",()=>{
  const data=fixture(); data.updated_at="2026-12-10T00:00:00Z";
  assert.throws(()=>normalizeSnapshot(data,Date.parse("2026-12-16T13:00:00Z")),/stale/);
});
test("does not assign an invented position or a neutral rank",()=>{
  const data=fixture(); data.feeds.rosters.players[0].position=""; data.feeds.season_gamelogs.players[0].position="";
  const out=normalizeSnapshot(data,Date.parse("2026-12-16T13:00:00Z"));
  assert.equal(out.players.some(p=>p.playerId==="1"),false);
  assert.equal(out.dvp.G["Team 1"].metrics.points.rank,30);
});
