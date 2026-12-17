import test from "node:test";
import assert from "node:assert/strict";
import { resolveAskEntities } from "../src/lib/entityResolver.js";

const roster = [
 {name:"Anthony Edwards",team:"Minnesota Timberwolves",team_abbreviation:"MIN",player_id:1},
 {name:"Nikola Jokic",team:"Denver Nuggets",team_abbreviation:"DEN",player_id:2},
 {name:"Stephen Curry",team:"Golden State Warriors",team_abbreviation:"GSW",player_id:3},
 {name:"Kevin Durant",team:"Phoenix Suns",team_abbreviation:"PHX",player_id:4},
 {name:"Jayson Tatum",team:"Boston Celtics",team_abbreviation:"BOS",player_id:5},
 {name:"Jaylen Brown",team:"Boston Celtics",team_abbreviation:"BOS",player_id:6}
];

test("resolves common player nicknames and abbreviations",()=>{
 assert.equal(resolveAskEntities("Can Ant attack Denver?",{roster}).primaryPlayer.name,"Anthony Edwards");
 assert.equal(resolveAskEntities("What does the Joker exploit?",{roster}).primaryPlayer.name,"Nikola Jokic");
 assert.equal(resolveAskEntities("KD against Boston",{roster}).primaryPlayer.name,"Kevin Durant");
});
test("resolves multiple players without merging them",()=>{
 const result=resolveAskEntities("Compare Steph and KD vs Boston",{roster});
 assert.deepEqual(result.players.map(p=>p.name),["Stephen Curry","Kevin Durant"]);
 assert.equal(result.teams[0],"Boston Celtics");
 assert.equal(result.hasMultiplePlayers,true);
});
test("resolves team city, nickname and abbreviation",()=>{
 assert.equal(resolveAskEntities("Denver defensive weaknesses",{roster}).teams[0],"Denver Nuggets");
 assert.equal(resolveAskEntities("GSW defense",{roster}).teams[0],"Golden State Warriors");
});
test("does not invent unknown entities and preserves selected-player context",()=>{
 assert.equal(resolveAskEntities("What is his matchup?",{roster,contextPlayer:roster[0]}).primaryPlayer.name,"Anthony Edwards");
 assert.equal(resolveAskEntities("What can a mystery player do?",{roster}).primaryPlayer,null);
});
