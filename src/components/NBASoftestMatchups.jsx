import React from "react";
import {normalizeDvpTeam,dvpTier} from "../lib/dvpCalculator";
const stats=["points","rebounds","assists","fg3m"];
const names={points:"Points",rebounds:"Rebounds",assists:"Assists",fg3m:"Threes"};
const positions={G:"Guards",F:"Forwards",C:"Centers"};
const logoCode=abbr=>({BRK:"bkn",GSW:"gs",GS:"gs",NOP:"no",NO:"no",NYK:"ny",NY:"ny",SAS:"sa",SA:"sa",UTA:"utah",UTAH:"utah",WAS:"wsh",WSH:"wsh",PHO:"phx",PHX:"phx"})[String(abbr||"").toUpperCase()]||String(abbr||"").toLowerCase();
const logo=abbr=>`https://a.espncdn.com/i/teamlogos/nba/500/${logoCode(abbr)}.png`;
export default function NBASoftestMatchups({games=[],rows=[],ready=false,onSelectGame}){
 const [window,setWindow]=React.useState("l10");
 const pick=team=>{
  if(!ready)return null;
  const candidates=[];
  for(const r of rows.filter(x=>normalizeDvpTeam(x.team)===normalizeDvpTeam(team))){
   if(!positions[r.position])continue;
   for(const stat of stats){
    const rank=r[stat+"_allowed_rank_"+window],count=r[stat+"_allowed_rank_count_"+window],allowed=r[stat+"_allowed_"+window];
    if(dvpTier(rank,count)!=="soft"||allowed==null)continue;
    candidates.push({position:r.position,stat,rank,allowed});
   }
  }
  return candidates.sort((a,b)=>b.rank-a.rank||stats.indexOf(a.stat)-stats.indexOf(b.stat)||a.position.localeCompare(b.position))[0]||null;
 };
 const name=c=>typeof c?.team==="string"?c.team:c?.team?.displayName||c?.team?.name||"";
 const abbr=c=>c?.team_abbreviation||c?.abbreviation||c?.team?.abbreviation||name(c);
 return <section className="pm-panel" style={{margin:"14px 0",padding:"16px",background:"#fff",color:"#172b42",border:"1px solid #dce4ec",borderRadius:16}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:12}}>
   <div style={{minWidth:0}}><h3 style={{margin:0,fontSize:20,fontWeight:800,color:"#172b42"}}>Tonight’s Softest Matchups</h3><p style={{margin:"5px 0 0",fontSize:12,lineHeight:1.45,color:"#64748b"}}>The weakest verified defensive position-and-stat matchups on tonight’s slate.</p></div>
   <select aria-label="Defensive sample window" value={window} onChange={e=>setWindow(e.target.value)} style={{flex:"0 0 auto"}}><option value="l10">Last 10</option><option value="l20">Last 20</option><option value="season">Season</option></select>
  </div>
  {!ready?<p style={{color:"#64748b"}}>Positional defense data unavailable. Rankings are not verified.</p>:games.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,320px),1fr))",gap:10}}>
   {games.map(g=>{
    const cs=g.competitions?.[0]?.competitors||[],a=cs.find(c=>c.home_away==="away")||cs[0],h=cs.find(c=>c.home_away==="home")||cs[1];if(!a||!h)return null;
    const time=g.date?new Date(g.date).toLocaleTimeString("en-CA",{hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}):"Time TBA";
    return <button type="button" key={g.id} onClick={()=>onSelectGame?.(g)} style={{textAlign:"left",cursor:onSelectGame?"pointer":"default",padding:"12px 13px",border:"1px solid #dce3eb",borderRadius:15,background:"#fff",color:"#24384d",minWidth:0,boxShadow:"0 1px 2px rgba(0,0,0,.035)"}}>
     <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",fontSize:13,fontWeight:800,marginBottom:8}}>
      <div style={{display:"flex",alignItems:"center",gap:6,minWidth:0}}><img src={logo(abbr(a))} alt="" onError={e=>{e.currentTarget.style.visibility="hidden";}} style={{width:24,height:24,objectFit:"contain"}}/><span>{abbr(a)}</span><span style={{fontWeight:500,color:"#94a3b8"}}>@</span><img src={logo(abbr(h))} alt="" onError={e=>{e.currentTarget.style.visibility="hidden";}} style={{width:24,height:24,objectFit:"contain"}}/><span>{abbr(h)}</span></div>
      <span style={{fontSize:11,color:"#64748b",fontWeight:600,whiteSpace:"nowrap"}}>{time} ET</span>
     </div>
     {[[a,h],[h,a]].map(([off,def])=>{const s=pick(name(def));return <div key={name(off)} style={{padding:"6px 0 2px",borderTop:"1px solid #edf1f5",fontSize:12,lineHeight:1.4,color:"#475569"}}>
      <strong style={{color:"#172b42"}}>{abbr(off)}</strong> {positions[s?.position]||"Position"} vs {abbr(def)}: {s?<><strong style={{color:"#047857"}}>{names[s.stat]}, {s.rank}{s.rank===1?"st":s.rank===2?"nd":s.rank===3?"rd":"th"}</strong><span style={{marginLeft:6,color:"#64748b"}}>({Number(s.allowed).toFixed(1)} allowed/game)</span></>:<span style={{color:"#94a3b8"}}>No verified soft rank</span>}
     </div>})}
    </button>
   })}
  </div>:<p style={{color:"#64748b"}}>No games in the current scoreboard.</p>}
  <small style={{display:"block",marginTop:10,fontSize:10,lineHeight:1.45,color:"#718096"}}>Higher rank = softer defense. Only complete 30-team rankings are shown. ESPN position groups are broad G/F/C, not individual PG/SG/SF/PF/C positions. Green highlights identify the softest verified stat.</small>
 </section>;
}
