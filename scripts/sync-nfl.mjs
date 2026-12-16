import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
const API="https://site.api.espn.com/apis/site/v2/sports/football/nfl";
const OUTPUT=path.join(process.cwd(),"public","data","nfl-props.json");
const DAYS=Math.max(1,Math.min(14,Number(process.env.NFL_SCHEDULE_DAYS||7)));
async function get(url){const r=await fetch(url,{headers:{accept:"application/json","user-agent":"SmartProps-free-data/1.0"}});if(!r.ok)throw Error("ESPN NFL feed failed: HTTP "+r.status);return r.json()}
const team=t=>({id:String(t?.id||""),name:t?.displayName||t?.name||"",abbreviation:t?.abbreviation||""});
export async function syncNFL(now=new Date()){
 const dates=Array.from({length:DAYS},(_,i)=>{const d=new Date(now);d.setUTCDate(d.getUTCDate()+i);return d.toISOString().slice(0,10).replaceAll("-","")});
 const boards=await Promise.all(dates.map(d=>get(API+"/scoreboard?dates="+d)));
 const events=[...new Map(boards.flatMap(x=>x.events||[]).map(x=>[String(x.id),x])).values()];
 const games=events.map(e=>{const cs=e.competitions?.[0],competitors=(cs?.competitors||[]).map(c=>({team:team(c.team),homeAway:c.homeAway||null,score:c.score??null,records:c.records||[]}));return{id:String(e.id),name:e.name||"",date:e.date||null,status:e.status?.type?.detail||e.status?.type?.description||"Scheduled",completed:Boolean(e.status?.type?.completed),competitors}}).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 const byTeam=new Map();for(const g of games)if(g.competitors.length===2)for(const c of g.competitors){const o=g.competitors.find(x=>x.team.id!==c.team.id);byTeam.set(c.team.id,{team:c.team,opponent:o?.team||null,gameId:g.id,gameDate:g.date,homeAway:c.homeAway,status:g.status})}
 const data={schemaVersion:1,meta:{sport:"NFL",source:"ESPN public scoreboard",syncedAt:now.toISOString(),daysRequested:DAYS,gameCount:games.length,teamCount:byTeam.size,propLinesStatus:"unavailable",note:"Schedule/opponent data only. No verified NFL player prop or sportsbook odds feed is connected; no lines are generated."},games,teams:[...byTeam.values()]};
 data.meta.contentHash=crypto.createHash("sha256").update(JSON.stringify(data)).digest("hex");
 await fs.mkdir(path.dirname(OUTPUT),{recursive:true});const next=JSON.stringify(data,null,2)+"\n";let old="";try{old=await fs.readFile(OUTPUT,"utf8")}catch{}if(old===next){console.log("NFL schedule unchanged");return{changed:false,games:games.length}}await fs.writeFile(OUTPUT,next);console.log("NFL schedule synced: "+games.length+" games");return{changed:true,games:games.length};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve(new URL(import.meta.url).pathname))syncNFL().catch(e=>{console.error(e);process.exitCode=1});
