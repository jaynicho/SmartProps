import React, {useMemo, useState} from "react";
import { normalizeDvpTeam, dvpTier } from "../lib/dvpCalculator.js";

const num=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);
const fmt=v=>v===null?"—":Number(v).toFixed(1);
const teamCodes={ATL:"atl",BOS:"bos",BKN:"bkn",CHA:"cha",CHI:"chi",CLE:"cle",DAL:"dal",DEN:"den",DET:"det",GSW:"gs",GS:"gs",HOU:"hou",IND:"ind",LAC:"lac",LAL:"lal",MEM:"mem",MIA:"mia",MIL:"mil",MIN:"min",NOP:"no",NO:"no",NYK:"ny",NY:"ny",OKC:"okc",ORL:"orl",PHI:"phi",PHX:"phx",POR:"por",SAC:"sac",SAS:"sa",SA:"sa",TOR:"tor",UTA:"utah",UTAH:"utah",WAS:"wsh",WSH:"wsh"};
const teamNames={"atlanta hawks":"atl","boston celtics":"bos","brooklyn nets":"bkn","charlotte hornets":"cha","chicago bulls":"chi","cleveland cavaliers":"cle","dallas mavericks":"dal","denver nuggets":"den","detroit pistons":"det","golden state warriors":"gs","houston rockets":"hou","indiana pacers":"ind","los angeles clippers":"lac","la clippers":"lac","los angeles lakers":"lal","la lakers":"lal","memphis grizzlies":"mem","miami heat":"mia","milwaukee bucks":"mil","minnesota timberwolves":"min","new orleans pelicans":"no","new york knicks":"ny","oklahoma city thunder":"okc","orlando magic":"orl","philadelphia 76ers":"phi","phoenix suns":"phx","portland trail blazers":"por","sacramento kings":"sac","san antonio spurs":"sa","toronto raptors":"tor","utah jazz":"utah","washington wizards":"wsh"};
const logoCode=value=>teamCodes[String(value||"").trim().toUpperCase()]||teamNames[String(value||"").trim().toLowerCase()]||teamCodes[String(value||"").trim().slice(0,3).toUpperCase()]||null;

export default function GameLogPerformanceChart({games=[],market="points",marketLabel="POINTS",line="",position="",positionDefenseRows=[]}){
 const [range,setRange]=useState("L10");
 const [selectedGame,setSelectedGame]=useState(null);
 const activeLine=String(line??"").trim()===""?null:num(line);
 const sample=useMemo(()=>games.filter(g=>num(g[market])!==null).slice(0,range==="L3"?3:range==="L5"?5:10),[games,market,range]);
 const stat=({points:"points",rebounds:"rebounds",assists:"assists"})[market]||null;
 const rows=sample.map(g=>{
  const dvp=stat&&position?positionDefenseRows.find(r=>String(r.position||"").toUpperCase()===String(position).toUpperCase()&&normalizeDvpTeam(r.team)===normalizeDvpTeam(g.opponent)):null;
  const rank=dvp?.[stat+"_allowed_rank_l10"],count=dvp?.[stat+"_allowed_rank_count_l10"];
  return {...g,value:num(g[market]),minutes:num(g.minutes),dvpRank:dvpTier(rank,count)==="unranked"?null:Number(rank),dvpTier:dvpTier(rank,count),dvpAllowed:num(dvp?.[stat+"_allowed_l10"])};
 });
 const top=Math.max(10,...rows.map(g=>g.value||0),...(activeLine===null?[]:[activeLine]));
 const statTop=Math.ceil(top/10)*10||10;
 const maxMin=Math.max(10,...rows.map(g=>g.minutes||0));
 const minTop=Math.ceil(maxMin/10)*10||10;
 const y=v=>190-(v/statTop)*150;
 const my=v=>190-(v/minTop)*150;
 const fmtDate=v=>v?new Date(v).toLocaleDateString("en-CA",{month:"numeric",day:"numeric",timeZone:"America/Toronto"}):"—";
 const selected=selectedGame===null?null:rows.find((g,i)=>(g.game_id||g.date||i)===selectedGame);
 return <div className="pm-unified-chart pm-game-log-chart">
  <div className="pm-unified-loghead"><b>GAME LOG</b><span>Results vs {activeLine===null?"your line":activeLine} · {marketLabel} · date, minutes & DvP</span></div>
  <div className="pm-game-log-ranges" role="group" aria-label="Game log range">{["L10","L5","L3"].map(v=><button type="button" key={v} className={range===v?"active":""} onClick={()=>{setRange(v);setSelectedGame(null);}}>{v}</button>)}</div>
  {rows.length?<><div className="pm-unified-chart-scroll"><svg viewBox="0 0 390 258" role="img" aria-label={marketLabel+" game log compared with line, minutes and opponent DvP"} className="pm-unified-chart-svg">
   <text x="7" y="110" transform="rotate(-90 7 110)" textAnchor="middle" fontSize="9" fontWeight="800" fill="#e7edf5">{marketLabel}</text>
   <text x="385" y="110" transform="rotate(90 385 110)" textAnchor="middle" fontSize="9" fontWeight="800" fill="#4388ff">MIN</text>
   {Array.from({length:Math.floor(statTop/10)+1},(_,i)=>i*10).map(v=><g key={"s"+v}><line x1="24" x2="362" y1={y(v)} y2={y(v)} stroke="#f4f8ff" opacity=".14" strokeWidth=".7"/><text x="20" y={y(v)+3} textAnchor="end" fontSize="9" fontWeight="700" fill="#aeb8c7">{v}</text></g>)}
   {Array.from({length:Math.floor(minTop/10)+1},(_,i)=>i*10).map(v=><text key={"m"+v} x="367" y={my(v)+3} textAnchor="start" fontSize="9" fontWeight="700" fill="#4388ff">{v}</text>)}
   {activeLine!==null?<g><line x1="24" x2="362" y1={y(activeLine)} y2={y(activeLine)} stroke="#c9a0f5" strokeWidth="1.7" strokeDasharray="5 4"/><text x="360" y={Math.max(10,y(activeLine)-5)} textAnchor="end" fontSize="8" fontWeight="800" fill="#c9a0f5">LINE {activeLine}</text></g>:null}
   {rows.map((g,i)=>{const x=26+i*33,barY=y(g.value),h=190-barY,won=activeLine!==null&&g.value>activeLine,push=activeLine!==null&&g.value===activeLine,active=selectedGame===(g.game_id||g.date||i),code=logoCode(g.opponent);return <g key={g.game_id||g.date||i} onClick={()=>setSelectedGame(active?null:(g.game_id||g.date||i))} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelectedGame(active?null:(g.game_id||g.date||i));}}} role="button" tabIndex="0" aria-label={"Game vs "+(g.opponent||"opponent")+", "+g.value+" "+marketLabel} style={{cursor:"pointer"}}>
    <title>{g.opponent||"Opponent"} · {fmtDate(g.date)} · {g.value} {marketLabel} · {fmt(g.minutes)} minutes · {g.dvpRank?"DvP #"+g.dvpRank+"/30":"DvP unranked"}</title>
    <rect x={x} y={barY} width="23" height={h} rx="4" fill={activeLine===null?"#38bdf8":push?"#c9a0f5":won?"#22c58b":"#ef4444"} opacity=".94" stroke={active?"#f8fbff":"none"} strokeWidth="2"/>
    <text x={x+11.5} y={h>=18?185:Math.max(13,barY-5)} textAnchor="middle" fontSize="9" fontWeight="900" fill="#ffffff" stroke="#0b1720" strokeWidth=".35" paintOrder="stroke">{g.value}</text>
    {active?<rect x={x-3} y="20" width="29" height="238" rx="7" fill="none" stroke="#4388ff" strokeWidth="1.5" opacity=".8"/>:null}
    {code?<image href={"https://a.espncdn.com/i/teamlogos/nba/500/"+code+".png"} x={x+3.5} y="194" width="16" height="16" preserveAspectRatio="xMidYMid meet"/>:<text x={x+11.5} y="206" textAnchor="middle" fontSize="7" fill="#aeb8c7">{String(g.opponent||"?").slice(0,3).toUpperCase()}</text>}
    <text x={x+11.5} y="222" textAnchor="middle" fontSize="7" fontWeight="700" fill="#aeb8c7">{fmtDate(g.date)}</text>
    <text x={x+11.5} y="238" textAnchor="middle" fontSize="7" fontWeight="800" fill={g.dvpTier==="soft"?"#22c58b":g.dvpTier==="tough"?"#ef7777":g.dvpTier==="neutral"?"#e5c45a":"#7e8da1"}>{g.dvpRank?"#"+g.dvpRank:"DvP —"}</text>
   </g>;})}
   {rows.length>1?<polyline points={rows.map((g,i)=>g.minutes===null?null:(37.5+i*33)+","+my(g.minutes)).filter(Boolean).join(" ")} fill="none" stroke="#4388ff" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>:null}
   {rows.map((g,i)=>g.minutes===null?null:<g key={"min"+i}><circle cx={37.5+i*33} cy={my(g.minutes)} r="4.5" fill="#080d14" stroke="#4388ff" strokeWidth="2.5"/><text x={37.5+i*33} y={Math.max(12,my(g.minutes)-9)} textAnchor="middle" fontSize="8" fontWeight="800" fill="#4388ff">{Math.round(g.minutes)}</text></g>)}
  </svg></div>
  {selected?<div className="pm-chart-game-summary"><div className="pm-chart-game-summary-head"><div><small>GAME SUMMARY</small><b>{selected.date?new Date(selected.date).toLocaleDateString("en-CA",{month:"long",day:"numeric",year:"numeric",timeZone:"America/Toronto"}):"Date unavailable"} · vs {selected.opponent||"Opponent unavailable"}</b></div><button type="button" onClick={()=>setSelectedGame(null)} aria-label="Close game summary">×</button></div><div className="pm-chart-game-summary-stats"><div><small>{marketLabel}</small><b>{fmt(selected.value)}</b></div><div><small>MINUTES</small><b>{fmt(selected.minutes)}</b></div><div><small>OPP DvP</small><b>{selected.dvpRank?"#"+selected.dvpRank+"/30 "+selected.dvpTier:"Unranked"}</b></div><div><small>OPP ALLOWED / G</small><b>{fmt(selected.dvpAllowed)}</b></div></div><div className="pm-chart-game-summary-foot">Line {activeLine===null?"not set":activeLine} · {activeLine===null?"Result not graded":selected.value>activeLine?"OVER HIT":selected.value===activeLine?"PUSH":"UNDER"}</div></div>:null}
  </>:<div className="pm-data-empty compact">No verified game-log values are available to chart.</div>}
  <div className="pm-unified-chart-legend"><span><i style={{background:"#22c58b"}}/>Hit</span><span><i style={{background:"#ef4444"}}/>Miss</span><span><i className="pm-chart-legend-line"/>Line ({activeLine===null?"—":activeLine})</span><span><i className="pm-chart-legend-minute"/>Minutes</span><span><b style={{color:"#aeb8c7"}}>DvP rank below dates</b></span></div>
 </div>;
}
