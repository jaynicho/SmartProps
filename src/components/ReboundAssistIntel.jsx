import React, { useMemo, useState } from "react";
import "./ReboundAssistIntel.css";
import ShotZoneCourt from "./ShotZoneCourt";

const ZONES=["Restricted Area","In The Paint (Non-RA)","Mid-Range","Left Corner 3","Right Corner 3","Above the Break 3","Unknown"];
const COURT_ZONE_IDS={
 "Restricted Area":"RA",
 "In The Paint (Non-RA)":"Paint",
 "Mid-Range":"Mid",
 "Left Corner 3":"LC3",
 "Right Corner 3":"RC3",
 "Above the Break 3":"AB3"
};
const zoneLabel=z=>z==="Paint"?"In The Paint (Non-RA)":z||"Unknown";
export default function ReboundAssistIntel({events,playerId,playerName,mode="assists"}){
 const [windowKey,setWindowKey]=useState("season");
 const rows=events?.rows||[];
 const normalizePlayerName=value=>String(value||"").normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
 const selected=useMemo(()=>rows.filter(e=>e.event_type===mode.slice(0,-1)&&((playerId&&String(e.player_id)===String(playerId))||(normalizePlayerName(e.player_name)===normalizePlayerName(playerName)))),[rows,playerId,playerName,mode]);
 const dates=[...new Set(selected.map(e=>e.game_date).filter(Boolean))].sort().reverse();
 const cutoff=windowKey==="last20"?new Set(dates.slice(0,20)):null;
 const filtered=selected.filter(e=>!cutoff||cutoff.has(e.game_date));
 const zones=ZONES.map(zone=>({zone,count:filtered.filter(e=>mode==="assists"?zoneLabel(e.context_zone)===zone:(zoneLabel(e.missed_shot_context?.shot_zone)===zone)).length})).sort((a,b)=>b.count-a.count);
 const total=filtered.length;
 const peak=Math.max(1,...zones.filter(z=>COURT_ZONE_IDS[z.zone]).map(z=>z.count));
 const courtZones=zones.filter(z=>COURT_ZONE_IDS[z.zone]).map(z=>({
  id:COURT_ZONE_IDS[z.zone],label:z.zone,fga:z.count,fgPct:total?z.count/total*100:null,
  difficulty:mode==="assists"?"ASSISTED SHOTS":"MISSED-SHOT CONTEXT",color:z.count===0?"#cbd5e1":z.count/peak>=0.67?"#45c995":z.count/peak>=0.34?"#e9c65d":"#b91c3c"
 }));
 const teammates=mode==="assists"?Object.values(filtered.reduce((acc,e)=>{const n=e.teammate_name||"Unknown teammate";acc[n]??={name:n,count:0,zones:{}};acc[n].count++;const z=zoneLabel(e.context_zone);acc[n].zones[z]=(acc[n].zones[z]||0)+1;return acc;},{})).sort((a,b)=>b.count-a.count):[];
 const offensive=filtered.filter(e=>e.rebound_type==="offensive").length;
 const defensive=filtered.filter(e=>e.rebound_type==="defensive").length;
 return <section className="rai-panel">
  <div className="rai-head"><div><span className="rai-eyebrow">{mode==="assists"?"ASSISTED SHOT LOCATIONS":"REBOUND SHOT CONTEXT"}</span><h3>{playerName||"Player"} · {mode==="assists"?"Assist connections":"Rebound activity"}</h3><p>{mode==="assists"?"Where this player's teammates finished assisted baskets.":"Locations of missed shots immediately before this player's recorded rebounds."}</p></div><div className="rai-window"><button className={windowKey==="season"?"active":""} onClick={()=>setWindowKey("season")}>SEASON</button><button className={windowKey==="last20"?"active":""} onClick={()=>setWindowKey("last20")}>LAST 20</button></div></div>
  <div className="rai-metrics"><div><small>{mode==="assists"?"ASSISTS":"REBOUNDS"}</small><b>{total.toLocaleString()}</b></div><div><small>GAMES</small><b>{new Set(filtered.map(e=>e.game_id)).size}</b></div>{mode==="rebounds"?<><div><small>OFFENSIVE</small><b>{offensive}</b></div><div><small>DEFENSIVE</small><b>{defensive}</b></div></>:<div><small>TEAMMATES FOUND</small><b>{teammates.length}</b></div>}</div>
  {total===0?<div className="rai-empty">No verified {mode} events found for this player in the selected window.</div>:<>
   <div className="rai-section-title">{mode==="assists"?"ASSISTED SHOT ZONES":"PRECEDING MISSED-SHOT ZONES"}</div>
   <ShotZoneCourt zones={courtZones} title={mode==="assists"?"ASSISTED SHOT LOCATIONS":"REBOUND SHOT CONTEXT"} subtitle={total.toLocaleString()+" events across "+new Set(filtered.map(e=>e.game_id)).size+" games"} metricLabel={mode==="assists"?"AST":"EVENTS"} showRank={false} showLegend={false}/>
   <div className="rai-note">Green: most frequent · Yellow: moderate · Red: less frequent · Gray: no recorded events</div>
   <div className="rai-zone-list">{zones.map(z=><div className="rai-zone" key={z.zone}><span>{zoneLabel(z.zone)}</span><div className="rai-bar"><i style={{width:(z.count/total*100)+"%"}}/></div><b>{z.count}</b><small>{(z.count/total*100).toFixed(1)}%</small></div>)}</div>
   {mode==="assists"&&<><div className="rai-section-title">TEAMMATES THIS PLAYER SET UP</div><div className="rai-teammates">{teammates.slice(0,12).map(t=><div className="rai-teammate" key={t.name}><b>{t.name}</b><strong>{t.count} AST</strong><small>{Object.entries(t.zones).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([z,n])=>zoneLabel(z)+" "+n).join(" · ")}</small></div>)}</div></>}
  </>}
  <p className="rai-note">{mode==="assists"?"Court zones mark the teammate's made-shot location, not the passer's location.":"Court zones mark the missed shot before the rebound, not the rebounder's exact position. Rebound location tracking is not included in this ESPN feed."} · ESPN play-by-play · {events?.generated_at?new Date(events.generated_at).toLocaleDateString():"Date unavailable"}</p>
 </section>;
}
