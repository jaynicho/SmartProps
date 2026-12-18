import test from "node:test";
import assert from "node:assert/strict";
import {buildDailySlate} from "../src/lib/dailySlate.js";
const NOW=Date.parse("2026-12-18T15:00:00Z");
function fixture({price=-110,injury=null,injuryType=null,minutes=28,updated="2026-12-18T14:30:00Z",nbaUpdated="2026-12-18T14:35:00Z",line=19.5}={}){
 const games=Array.from({length:12},(_,i)=>({date:new Date(NOW-i*86400000).toISOString(),points:i<5?25:22,rebounds:7,assists:5,minutes:i<2?28:minutes}));
 const injuryItems=injury||injuryType?[{injuries:[{athlete:{displayName:"Test Player"},status:injury||"Active",type:injuryType?{abbreviation:injuryType,name:"INJURY_STATUS_OUT"}:undefined,details:injuryType?{fantasyStatus:{abbreviation:"OUT",description:"OUT"}}:undefined}]}]:[];
 const nba={updated_at:nbaUpdated,feeds:{
  teams:{teams:[{abbreviation:"AAA",displayName:"Alpha Team"},{abbreviation:"BBB",displayName:"Beta Team"}]},
  rosters:{players:[{id:"101",name:"Test Player",team:"Alpha Team",team_abbreviation:"AAA",position:"G"}]},
  season_gamelogs:{players:[{player_id:"101",player:"Test Player",games_played:12,games,season_averages:{points:23}}]},
  injuries:{ok:true,items:injuryItems},
  scoreboard:{events:[{date:"2026-12-18T23:00:00Z",status:{type:{name:"STATUS_SCHEDULED"}},competitions:[{competitors:[{team:{displayName:"Alpha Team"}},{team:{displayName:"Beta Team"}}]}]}]},
  position_defense:{teams:[{team:"Beta Team",position:"G",points_allowed_rank_l10:25,points_games_l10:10,points_allowed_l10:27}]}
 }};
 const odds={ok:true,updated_at:updated,events:[{home_team:"Beta Team",away_team:"Alpha Team",commence_time:"2026-12-18T23:00:00Z",outcomes:[{player:"Test Player",provider_market:"player_points",line,odds:price,side:"Over",line_type:"main",last_update:updated}]}]};
 return [nba,odds];
}
test("strict eligibility maps current FanDuel line to ESPN player logs and ranks the prop",()=>{
 const[nba,odds]=fixture();const slate=buildDailySlate(nba,odds,{now:NOW,minOdds:-180,maxOdds:150});
 assert.equal(slate.qualifyingProps.length,1);const p=slate.qualifyingProps[0];
 assert.equal(p.playerName,"Test Player");assert.equal(p.metric,"points");assert.equal(p.opponent,"BBB");assert.equal(p.l10HitRate,100);assert.equal(p.minutesL5,28);assert.equal(p.dvpRank,25);assert.equal(p.score>0,true);
});
test("no verified live price means no qualifying prop",()=>{
 const[nba,odds]=fixture({updated:"2026-12-18T10:00:00Z"});const slate=buildDailySlate(nba,odds,{now:NOW});
 assert.deepEqual(slate.qualifyingProps,[]);assert.equal(slate.status,"live_lines_stale_or_unavailable");
});
test("injury flags block otherwise eligible players",()=>{
 const[nba,odds]=fixture({injury:"Questionable"});const slate=buildDailySlate(nba,odds,{now:NOW});
 assert.deepEqual(slate.qualifyingProps,[]);
});
test("low recent minutes block otherwise eligible players",()=>{
 const[nba,odds]=fixture({minutes:12});const slate=buildDailySlate(nba,odds,{now:NOW});
 assert.deepEqual(slate.qualifyingProps,[]);
});
test("price outside configured bounds is excluded",()=>{
 const[nba,odds]=fixture({price:-220});const slate=buildDailySlate(nba,odds,{now:NOW,minOdds:-180,maxOdds:150});
 assert.deepEqual(slate.qualifyingProps,[]);
});

test("stale ESPN snapshot blocks all props even if FanDuel odds are fresh",()=>{const[nba,odds]=fixture({nbaUpdated:"2026-12-18T10:00:00Z"});const slate=buildDailySlate(nba,odds,{now:NOW});assert.deepEqual(slate.qualifyingProps,[]);assert.equal(slate.sourceChecks.nbaFresh,false);});
test("ESPN injury type OUT blocks player even when outer status says Active",()=>{const[nba,odds]=fixture({injuryType:"O"});const slate=buildDailySlate(nba,odds,{now:NOW});assert.deepEqual(slate.qualifyingProps,[]);});
test("missing injury feed blocks props rather than assuming players are available",()=>{const[nba,odds]=fixture();delete nba.feeds.injuries;const slate=buildDailySlate(nba,odds,{now:NOW});assert.deepEqual(slate.qualifyingProps,[]);assert.equal(slate.sourceChecks.injuryFeedPresent,false);});
