import test from "node:test";
import assert from "node:assert/strict";
import { parseNFLBoxscore, buildNFLAnalytics } from "../scripts/sync-nfl-analytics.mjs";

test("parses ESPN passing, rushing and receiving categories", () => {
  const summary = { boxscore: { players: [{ team: { id:"1", displayName:"Test Team", abbreviation:"TST" }, statistics: [
    { name:"passing", labels:["C/ATT","YDS","TD","INT"], athletes:[{ athlete:{id:"10",displayName:"Quarterback",position:{abbreviation:"QB"}}, stats:["20/30","250","2","1"] }] },
    { name:"rushing", labels:["CAR","YDS","AVG","TD"], athletes:[{ athlete:{id:"11",displayName:"Runner",position:{abbreviation:"RB"}}, stats:["15","80","5.3","1"] }] },
    { name:"receiving", labels:["REC","YDS","AVG","TD","TGTS"], athletes:[{ athlete:{id:"12",displayName:"Receiver",position:{abbreviation:"WR"}}, stats:["6","90","15.0","1","9"] }] }
  ] }] } };
  const game = { id:"g1", date:"2026-12-01T00:00:00Z", competitors:[{team:{id:"1",displayName:"Test Team",abbreviation:"TST"},opponent:{id:"2",displayName:"Other"}}] };
  const rows = parseNFLBoxscore(summary, game);
  assert.equal(rows.length,3);
  assert.equal(rows.find(x=>x.position==="QB").passingYards,250);
  assert.equal(rows.find(x=>x.position==="RB").rushingYards,80);
  assert.equal(rows.find(x=>x.position==="WR").receptions,6);
  assert.equal(rows.find(x=>x.position==="WR").targets,9);
  assert.equal(rows.find(x=>x.position==="WR").opponent,"Other");
  assert.equal(rows.find(x=>x.position==="WR").opponentId,"2");
});

test("builds separate L5/L10/L15/L20 and season summaries", () => {
  const rows = Array.from({length:12},(_,i)=>({
    playerId:"1",player:"Test RB",position:"RB",team:"A",teamAbbreviation:"A",opponent:"B",opponentId:"2",
    gameId:"g"+i,gameDate:new Date(Date.UTC(2026,0,i+1)).toISOString(),
    rushingYards:i+10,receivingYards:20,receptions:2,targets:3,rushingAttempts:4,
    passingYards:null,passingTD:null,interceptions:null,completions:null,attempts:null,rushingTD:0,receivingTD:0
  }));
  const result = buildNFLAnalytics(rows,{season:2026});
  const player = result.players[0];
  assert.equal(player.windows.L5.gamesPlayed,5);
  assert.equal(player.windows.L10.gamesPlayed,10);
  assert.equal(player.windows.L15.gamesPlayed,12);
  assert.equal(player.season.gamesPlayed,12);
  assert.equal(player.windows.L5.rushingYards,19);
  assert.equal(result.defenses[0].team,"B");
  assert.equal(result.defenses[0].gamesPlayed,12);
});


test("derives L3 target share and touch share from team game box scores", () => {
  const rows = [];
  for (let i = 0; i < 3; i++) {
    const date = new Date(Date.UTC(2026, 0, i + 1)).toISOString();
    rows.push({ playerId:"wr1",player:"Receiver One",position:"WR",team:"A",teamId:"1",opponent:"B",opponentId:"2",gameId:"g"+i,gameDate:date,targets:6,receptions:4,receivingYards:50,rushingAttempts:null });
    rows.push({ playerId:"wr2",player:"Receiver Two",position:"WR",team:"A",teamId:"1",opponent:"B",opponentId:"2",gameId:"g"+i,gameDate:date,targets:4,receptions:2,receivingYards:20,rushingAttempts:null });
    rows.push({ playerId:"rb1",player:"Runner",position:"RB",team:"A",teamId:"1",opponent:"B",opponentId:"2",gameId:"g"+i,targets:2,receptions:2,rushingAttempts:8,rushingYards:40,receivingYards:10 });
  }
  const result = buildNFLAnalytics(rows,{season:2026});
  const receiver = result.players.find(p=>p.playerId==="wr1");
  const runner = result.players.find(p=>p.playerId==="rb1");
  assert.equal(receiver.windows.L3.gamesPlayed,3);
  assert.ok(Math.abs(receiver.windows.L3.targetShare - 0.6) < 0.0001);
  assert.ok(Math.abs(runner.windows.L3.touchShare - (10/16)) < 0.0001);
});
