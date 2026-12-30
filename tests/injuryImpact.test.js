import test from "node:test";
import assert from "node:assert/strict";
import { buildInjuryImpact } from "../src/lib/injuryImpact.js";

test("injury impact only lists same-position teammates and reports actual minutes evidence", () => {
  const result = buildInjuryImpact({
    player: {name:"Player A",team:"Boston Celtics"},
    roster: [
      {id:"1",name:"Player A",team:"Boston Celtics",position:"G"},
      {id:"2",name:"Absent Guard",team:"Boston Celtics",position:"G"},
      {id:"3",name:"Reserve Guard",team:"Boston Celtics",position:"G",starts_last5:1},
      {id:"4",name:"Center",team:"Boston Celtics",position:"C",starts_last5:5}
    ],
    season: [{player:"Reserve Guard",games:[{minutes:18},{minutes:20},{minutes:22},{minutes:16},{minutes:19}]}],
    injuries: [{team:"Boston Celtics",injuries:[{status:"Out",athlete:{displayName:"Absent Guard"}}]}]
  });
  assert.equal(result.teammateAbsences.length,1);
  assert.equal(result.teammateAbsences[0].candidates.some(p=>p.name==="Reserve Guard"),true);
  assert.equal(result.teammateAbsences[0].candidates.some(p=>p.name==="Center"),false);
  assert.equal(result.teammateAbsences[0].candidates[0].avgMinutesL5,19);
});

test("missing logs do not manufacture a minutes projection", () => {
  const result = buildInjuryImpact({
    player:{name:"Player A",team:"Boston Celtics"},
    roster:[{id:"1",name:"Absent Guard",team:"Boston Celtics",position:"G"},{id:"2",name:"Player A",team:"Boston Celtics",position:"G"}],
    injuries:[{team:"Boston Celtics",injuries:[{status:"Questionable",athlete:{displayName:"Absent Guard"}}]}]
  });
  assert.equal(result.teammateAbsences[0].candidates[0].avgMinutesL5,null);
  assert.equal(result.teammateAbsences[0].candidates[0].evidence,"limited_or_missing_game_logs");
});

test("injury status is scoped to the player's team and risky peers are excluded", () => {
  const result = buildInjuryImpact({
    player: {name:"Player A",team:"Boston Celtics"},
    roster: [
      {id:"1",name:"Player A",team:"Boston Celtics",position:"G"},
      {id:"2",name:"Absent Guard",team:"Boston Celtics",position:"G"},
      {id:"3",name:"Risky Guard",team:"Boston Celtics",position:"G"},
      {id:"4",name:"Healthy Guard",team:"Boston Celtics",position:"G"}
    ],
    injuries: [
      {team:"New York Knicks",injuries:[{status:"Out",athlete:{displayName:"Player A"}}]},
      {team:"Boston Celtics",injuries:[
        {status:"Out",athlete:{displayName:"Absent Guard"}},
        {status:"Questionable",athlete:{displayName:"Risky Guard"}}
      ]}
    ]
  });
  assert.equal(result.ownInjury,null);
  const candidates = result.teammateAbsences.find(row=>row.absent==="Absent Guard").candidates;
  assert.equal(candidates.some(p=>p.name==="Risky Guard"),false);
  assert.equal(candidates.some(p=>p.name==="Healthy Guard"),true);
});
