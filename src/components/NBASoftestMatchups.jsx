import React from "react";
import {normalizeDvpTeam,dvpTier} from "../lib/dvpCalculator";
import {Clock3,ShieldAlert} from "lucide-react";
const stats=["points","rebounds","assists","fg3m"];
const names={points:"Points",rebounds:"Rebounds",assists:"Assists",fg3m:"3-pointers"};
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
    candidates.push({position:r.position,stat,rank,allowed,sample:r[stat+"_games_"+window]});
   }
  }
  return candidates.sort((a,b)=>b.rank-a.rank||stats.indexOf(a.stat)-stats.indexOf(b.stat)||a.position.localeCompare(b.position))[0]||null;
 };
 const name=c=>typeof c?.team==="string"?c.team:c?.team?.displayName||c?.team?.name||"";
 const abbr=c=>c?.team_abbreviation||c?.abbreviation||c?.team?.abbreviation||name(c);
 const logoCode=c=>{const v=String(abbr(c)).toUpperCase();return ({GS:"gsw",NO:"no",NY:"ny",SA:"sa",UTAH:"utah",WSH:"wsh",BRK:"bkn",PHO:"phx"})[v]||v.toLowerCase();};
 const rankLabel=s=>s?"#"+s.rank+"/30":"—";
 return <section className="pm-panel" style={{margin:"16px 0",padding:"16px",borderRadius:14,border:"1px solid #cbd5e1",background:"#fff",color:"#172b40",boxShadow:"0 2px 8px rgba(15,23,42,.05)"}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,flexWrap:"wrap",marginBottom:14}}>
   <div style={{minWidth:220,flex:"1 1 260px"}}>
    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4}}><ShieldAlert size={17} color="#2563eb"/><h3 style={{margin:0,fontSize:17,fontWeight:800,color:"#142b43"}}>Tonight’s Softest Matchups</h3></div>
    <p style={{margin:0,fontSize:12,lineHeight:1.5,color:"#64748b"}}>The softest verified defensive weakness for each team’s opponent, ranked by position and stat.</p>
   </div>
   <div style={{display:"flex",alignItems:"center",gap:3,padding:3,borderRadius:9,background:"#eef2f7",border:"1px solid #dbe2ea"}}>
    {[["l10","L10"],["l20","L20"],["season","Season"]].map(([v,label])=><button key={v} type="button" onClick={()=>setWindow(v)} aria-pressed={window===v} style={{padding:"7px 10px",border:0,borderRadius:7,background:window===v?"#fff":"transparent",color:window===v?"#1d4ed8":"#526477",fontWeight:700,fontSize:11,boxShadow:window===v?"0 1px 3px #0f172a1c":"none",cursor:"pointer"}}>{label}</button>)}
   </div>
  </div>
  {!ready?<div style={{padding:14,borderRadius:9,background:"#f1f5f9",fontSize:13,color:"#526477"}}>Positional defense data unavailable. Rankings are not verified.</div>:games.length?<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,300px),1fr))",gap:10}}>
   {games.map(g=>{
    const cs=g.competitions?.[0]?.competitors||[],a=cs.find(c=>c.home_away==="away")||cs[0],h=cs.find(c=>c.home_away==="home")||cs[1];
    if(!a||!h)return null;
    const time=g.date?new Date(g.date).toLocaleTimeString("en-CA",{hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}):"TBA";
    return <article key={g.id} style={{border:"1px solid #dbe3ec",borderRadius:11,overflow:"hidden",background:"#fff",minWidth:0}}>
     <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"10px 12px",background:"#f5f8fc",borderBottom:"1px solid #e2e8f0"}}>
      <strong style={{fontSize:12,color:"#263d56"}}>{abbr(a)} <span style={{color:"#94a3b8"}}>@</span> {abbr(h)}</strong>
      <span style={{display:"flex",alignItems:"center",gap:4,fontSize:10,fontWeight:700,color:"#64748b",whiteSpace:"nowrap"}}><Clock3 size={12}/>{time} ET</span>
     </div>
     <div style={{padding:"4px 12px 8px"}}>
      {[[a,h],[h,a]].map(([off,def],i)=>{const s=pick(name(def));return <div key={name(off)} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",alignItems:"center",gap:8,padding:"10px 0",borderBottom:i===0?"1px solid #edf1f5":"none"}}>
       <div style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>
        <img src={"https://a.espncdn.com/i/teamlogos/nba/500/"+logoCode(off)+".png"} alt="" onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src="https://a.espncdn.com/i/teamlogos/leagues/500/nba.png";}} style={{width:27,height:27,objectFit:"contain",flex:"0 0 27px"}}/>
        <div style={{minWidth:0}}><div style={{fontSize:12,fontWeight:800,color:"#263d56"}}>{abbr(off)} <span style={{fontWeight:500,color:"#94a3b8"}}>vs {abbr(def)}</span></div><div style={{fontSize:10,color:"#64748b",marginTop:2}}>{s?positions[s.position]+" · "+names[s.stat]:"No verified soft rank"}</div></div>
       </div>
       {s?<div style={{textAlign:"right",whiteSpace:"nowrap"}}><div style={{fontSize:15,fontWeight:800,color:"#15803d",fontVariantNumeric:"tabular-nums"}}>{rankLabel(s)}</div><div style={{fontSize:10,color:"#64748b",marginTop:2}}>{Number(s.allowed).toFixed(1)} allowed/game</div></div>:<span style={{fontSize:11,color:"#94a3b8",fontWeight:600}}>—</span>}
      </div>})}
     </div>
    </article>
   })}
  </div>:<p style={{color:"#64748b",fontSize:13}}>No games in the current scoreboard.</p>}
  <div style={{marginTop:12,paddingTop:10,borderTop:"1px solid #e2e8f0",fontSize:10,lineHeight:1.55,color:"#718096"}}>Higher rank = softer defense. Only complete 30-team rankings are shown. ESPN uses broad G/F/C groups (not PG/SG/SF/PF/C); rankings are not opponent-adjusted. Ties prioritize points, rebounds, assists, then 3-pointers.</div>
 </section>;
}
