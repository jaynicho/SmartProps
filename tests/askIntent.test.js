import test from "node:test";
import assert from "node:assert/strict";
import { routeAskIntent } from "../src/lib/askIntent.js";

test("routes injury and prop questions as multiple intents",()=>{
 const result=routeAskIntent("Is Player X's Over worth it with Teammate Y out?");
 assert.equal(result.intents.includes("injury_impact"),true);
 assert.equal(result.intents.includes("prop_analysis"),true);
 assert.equal(result.multiIntent,true);
});
test("routes team defensive weakness questions",()=>{
 assert.equal(routeAskIntent("Denver defensive weaknesses").intents.includes("team_weakness"),true);
});
