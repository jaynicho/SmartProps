import React from "react";
import {normalizeDvpTeam,dvpTier} from "../lib/dvpCalculator";
const stats=["points","rebounds","assists","fg3m"];
const names={points:"Points",rebounds:"Rebounds",assists:"Assists",fg3m:"Threes"};
const positions={G:"Guards",F:"Forwards",C:"Centers"};
export default function NBASoftestMatchups({games=[],rows=[],ready=false}){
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
 return <section className="pm-panel" style={{margin:"14px 0",padding:"14px"}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:10}}>
   <div style={{minWidth:0}}><h3 style={{margin:0}}>Tonight’s Softest Matchups</h3><p style={{margin:"4px 0 0",fontSize:11,lineHeight:1.4}}>Worst defensive rank by position and stat. ESPN broad G/F/C groups; not opponent-adjusted.</p></div>
   <select aria-label="Defensive sample window" value={window} onChange={e=>setWindow(e.target.value)} style={{flex:"0 0 auto"}}><option value="l10">Last 10</option><option value="l20">Last 20</option><option value="season">Season</option></select>
  </div>
  {!ready?<p>Positional defense data unavailable. Rankings are not verified.</p>:games.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,360px),1fr))",gap:7}}>
   {games.map(g=>{
    const cs=g.competitions?.[0]?.competitors||[],a=cs.find(c=>c.home_away==="away")||cs[0],h=cs.find(c=>c.home_away==="home")||cs[1];if(!a||!h)return null;
    const time=g.date?new Date(g.date).toLocaleTimeString("en-CA",{hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}):"TBA";
    return <div key={g.id} style={{padding:"9px 10px",border:"1px solid #cbd5e1",borderRadius:9,background:"#fff",color:"#24384d",minWidth:0}}>
     <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",fontSize:11,fontWeight:800,marginBottom:5}}><span>{abbr(a)} @ {abbr(h)}</span><span style={{fontSize:10,color:"#64748b",fontWeight:600,whiteSpace:"nowrap"}}>{time} ET</span></div>
     {[[a,h],[h,a]].map(([off,def],i)=>{const s=pick(name(def));return <div key={name(off)} style={{display:"flex",alignItems:"center",gap:6,minWidth:0,padding:"5px 0",borderTop:"1px solid #edf1f5",fontSize:11,lineHeight:1.25,whiteSpace:"nowrap"}}>
      <strong style={{flex:"0 0 38px",color:"#334b64"}}>{abbr(off)}</strong><span style={{color:"#94a3b8"}}>vs</span><span style={{flex:"0 0 auto",color:"#64748b"}}>{abbr(def)}</span><span style={{color:"#cbd5e1"}}>·</span>
      {s?<><span style={{overflow:"hidden",textOverflow:"ellipsis",color:"#475569"}}>{positions[s.position]} · {names[s.stat]}</span><strong style={{marginLeft:"auto",color:"#15803d",fontVariantNumeric:"tabular-nums"}}>#{s.rank}/30</strong><small style={{color:"#64748b",flex:"0 0 auto"}}>{Number(s.allowed).toFixed(1)}</small></>:<span style={{marginLeft:"auto",color:"#94a3b8"}}>No verified soft rank</span>}
     </div>})}
    </div>
   })}
  </div>:<p>No games in the current scoreboard.</p>}
  <small style={{display:"block",marginTop:9,fontSize:10,lineHeight:1.45,color:"#718096"}}>Higher rank = softer defense. Only complete 30-team rankings are shown. Positions are G/F/C, not PG/SG/SF/PF/C. Ties use points, rebounds, assists, then threes.</small>
 </section>;
}
