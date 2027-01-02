import test from "node:test";
import assert from "node:assert/strict";
import {aggregateWrDefense,buildWeeklyRosterPositionLookup,resolveNflSeason} from "../scripts/sync-nfl-field-zones.mjs";

test("NFL season defaults to prior season in January through August and supports override",()=>{
  assert.equal(resolveNflSeason(new Date("2027-01-01T00:00:00Z"), undefined),2026);
  assert.equal(resolveNflSeason(new Date("2027-08-31T23:59:59Z"), undefined),2026);
  assert.equal(resolveNflSeason(new Date("2027-09-01T00:00:00Z"), undefined),2027);
  assert.equal(resolveNflSeason(new Date("2027-01-01T00:00:00Z"), "2025"),2025);
});

function target({team,week,id,game,position,airYards=5,lane="left"}) {
  return {
    season:"2026",week:String(week),game_id:game,game_date:"2026-10-01",season_type:"REG",
    play_type:"pass",two_point_attempt:"0",pass_attempt:"1",sack:"0",qb_spike:"0",
    receiver_player_id:id,defteam:team,air_yards:String(airYards),pass_location:lane,
    complete_pass:"0",receiving_yards:"0",position
  };
}

test("weekly roster join creates WR-only zone ranks and preserves the eight-game guard",()=>{
  const rows=[],roster=[];
  for(let week=1;week<=8;week++){
    for(const [team,wrTargets] of [["AAA",1],["BBB",2]]){
      const game=team+"_"+week;
      const teId=team+"TE"+week;
      rows.push(target({team,week,id:teId,game,position:"TE"}));
      roster.push({season:"2026",week:String(week),gsis_id:teId,position:"TE"});
      for(let n=0;n<wrTargets;n++){
        const id=team+"WR"+week+"_"+n;
        rows.push(target({team,week,id,game,position:"WR"}));
        roster.push({season:"2026",week:String(week),gsis_id:id,position:"WR"});
      }
    }
  }
  for(let week=1;week<=7;week++){
    const id="CCCWR"+week;
    rows.push(target({team:"CCC",week,id,game:"CCC_"+week}));
    roster.push({season:"2026",week:String(week),gsis_id:id,position:"WR"});
  }
  const lookup=buildWeeklyRosterPositionLookup(roster);
  const result=aggregateWrDefense(rows,lookup,8);
  assert.equal(result.teams.AAA.short_left.targets,8);
  assert.equal(result.teams.AAA.short_left.rank,1);
  assert.equal(result.teams.BBB.short_left.targets,16);
  assert.equal(result.teams.BBB.short_left.rank,2);
  assert.equal(result.teams.CCC.short_left.games,7);
  assert.equal(result.teams.CCC.short_left.rank,null);
  assert.equal(Object.keys(result.teams.AAA).length,12);
  assert.equal(result.matchedTargets,result.passTargets);
});

test("unmatched receiver positions are excluded rather than guessed",()=>{
  const rows=[target({team:"AAA",week:1,id:"unknown",game:"AAA_1"})];
  const result=aggregateWrDefense(rows,new Map(),8);
  assert.equal(result.matchRate,0);
  assert.equal(result.teams.AAA.short_left.targets,0);
  assert.equal(result.teams.AAA.short_left.rank,null);
});
