import test from "node:test";
import assert from "node:assert/strict";
import { buildDailySlate } from "../src/lib/dailySlate.js";

const games=Array.from({length:20},(_,i)=>({stats:{points:i<10?25:20,rebounds:8,assists:5}}));
const nba={meta:{propLinesStatus:"unavailable"},dvp:{G:{DEF:{gamesSampled:10,metrics:{points:{rank:30,allowedPerGame:28,sampleGames:10},rebounds:{rank:18,allowedPerGame:10,sampleGames:10}}}}},players:[{playerId:"p1",name:"Test Player",team:"OFF",position:"G",nextGame:{opponentName:"DEF",gameDate:"2026-12-17T00:00:00Z"},matchup:{opponent:"DEF",dvp:{metrics:{points:{rank:30,allowedPerGame:28,sampleGames:10}}}},games}]};

test("buildDailySlate ranks soft spots and maps the player advantage from nested game stats",()=>{
 const slate=buildDailySlate(nba,{maxSoftRank:10,minGames:5});
 assert.equal(slate.softSpots.length,1);
 assert.equal(slate.softSpots[0].rank,30);
 assert.equal(slate.playerAdvantages.length,1);
 assert.equal(slate.playerAdvantages[0].opponent,"DEF");
 assert.equal(slate.playerAdvantages[0].advantages[0].l10,25);
 assert.equal(slate.playerAdvantages[0].advantages[0].l20,22.5);
});

test("buildDailySlate never invents props when no verified lines exist",()=>{
 const slate=buildDailySlate(nba);
 assert.deepEqual(slate.qualifyingProps,[]);
 assert.equal(slate.status,"matchups_only_no_qualifying_verified_lines");
});

test("verified prop filter excludes unders, 3PM and prices shorter than -200",()=>{
 const data={...nba,props:[
  {id:"ok",playerId:"p1",metric:"points",line:19.5,odds:-110,side:"over"},
  {id:"under",playerId:"p1",metric:"points",line:19.5,odds:+100,side:"under"},
  {id:"three",playerId:"p1",metric:"3pm",line:1.5,odds:+100,side:"over"},
  {id:"short",playerId:"p1",metric:"points",line:19.5,odds:-250,side:"over"}
 ]};
 const slate=buildDailySlate(data,{minHitRateL10:60,minOdds:-200});
 assert.deepEqual(slate.qualifyingProps.map(p=>p.id),["ok"]);
});
