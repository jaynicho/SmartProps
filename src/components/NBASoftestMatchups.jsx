import React from "react";
import {normalizeDvpTeam,dvpTier} from "../lib/dvpCalculator";
const stats=["points","rebounds","assists","fg3m"];
const names={points:"Points",rebounds:"Rebounds",assists:"Assists",fg3m:"3-pointers"};
const positions={G:"Guards",F:"Forwards",C:"Centers"};
const logoCode=abbr=>({BRK:"bkn",GSW:"gs",GS:"gs",NOP:"no",NO:"no",NYK:"ny",NY:"ny",SAS:"sa",SA:"sa",UTA:"utah",UTAH:"utah",WAS:"wsh",WSH:"wsh",PHO:"phx",PHX:"phx"})[String(abbr||"").toUpperCase()]||String(abbr||"").toLowerCase();
const logo=abbr=>`https://a.espncdn.com/i/teamlogos/nba/500/${logoCode(abbr)}.png`;
const teamName=c=>typeof c?.team==="string"?c.team:c?.team?.displayName||c?.team?.name||"";
const teamAbbr=c=>c?.team_abbreviation||c?.abbreviation||c?.team?.abbreviation||teamName(c);
const ordinal=n=>n===1?"st":n===2?"nd":n===3?"rd":"th";
export function getTeamSoftSpot(rows=[],team,window="l10"){
 const candidates=[];
 for(const r of rows.filter(x=>normalizeDvpTeam(x.team)===normalizeDvpTeam(team))){
  if(!positions[r.position])continue;
  for(const stat of stats){
   const rank=r[stat+"_allowed_rank_"+window],count=r[stat+"_allowed_rank_count_"+window],allowed=r[stat+"_allowed_"+window];
   if(dvpTier(rank,count)!=="soft"||allowed==null)continue;
   candidates.push({team:r.team,position:r.position,stat,rank,allowed,window,sample:window.toUpperCase()});
  }
 }
 return candidates.sort((a,b)=>b.rank-a.rank||stats.indexOf(a.stat)-stats.indexOf(b.stat)||a.position.localeCompare(b.position))[0]||null;
}
export default function NBASoftestMatchups({games=[],rows=[],ready=false,awaySoftSpot=null,homeSoftSpot=null,window="l10",onWindowChange=()=>{}}){
 const game=games[0]||null;
 const competitors=game?.competitions?.[0]?.competitors||[];
 const away=competitors.find(c=>c.home_away==="away")||competitors[0];
 const home=competitors.find(c=>c.home_away==="home")||competitors[1];
 const time=game?.date?new Date(game.date).toLocaleTimeString("en-CA",{hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}):"Time TBA";
 if(!game||!away||!home)return null;
 const renderSide=(offense,defense)=>{
  const signal=teamName(offense)===teamName(away)?awaySoftSpot:homeSoftSpot;
  return <div key={teamName(offense)} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:12,alignItems:"center",padding:"11px 0",borderTop:"1px solid #e8edf2"}}>
   <div style={{minWidth:0}}>
    <div style={{fontSize:11,fontWeight:800,letterSpacing:".04em",color:"#526579"}}>{teamAbbr(offense)} OFFENSE <span style={{fontWeight:500,color:"#94a3b8"}}>vs</span> {teamAbbr(defense)} DEFENSE</div>
    <div style={{marginTop:4,fontSize:14,fontWeight:750,color:"#172b42"}}>{signal?positions[signal.position]+" · "+names[signal.stat]:"No verified soft matchup"}</div>
    <div style={{marginTop:3,fontSize:11,color:"#64748b"}}>{signal?Number(signal.allowed).toFixed(1)+" allowed per game · TEAM DvP · "+window.toUpperCase()+" sample":"No complete 30-team rank for this position/stat."}</div>
   </div>
   {signal?<div style={{padding:"7px 10px",borderRadius:10,border:"1px solid #a7f3d0",background:"#ecfdf5",color:"#047857",textAlign:"center",minWidth:64}}>
    <div style={{fontSize:9,fontWeight:800,letterSpacing:".06em"}}>SOFT</div><div style={{fontSize:18,fontWeight:900,lineHeight:1.2}}>#{signal.rank}</div><div style={{fontSize:9,fontWeight:700}}>/ 30</div>
   </div>:<div style={{padding:"7px 9px",borderRadius:10,background:"#f1f5f9",color:"#64748b",fontSize:10,fontWeight:700}}>UNRANKED</div>}
  </div>;
 };
 return <section aria-label="Selected game defensive matchup" className="pm-panel" style={{margin:"14px 0",padding:"16px",background:"#fff",color:"#172b42",border:"1px solid #dce4ec",borderRadius:16,boxShadow:"0 2px 8px rgba(15,23,42,.04)"}}>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:12,flexWrap:"wrap",marginBottom:12}}>
   <div style={{minWidth:0}}>
    <div style={{fontSize:10,fontWeight:800,letterSpacing:".09em",color:"#0f9b70"}}>GAME-SPECIFIC DEFENSIVE MATCHUP · TEAM DvP</div>
    <h3 style={{margin:"4px 0 0",fontSize:20,fontWeight:850,color:"#172b42"}}>Tonight’s Softest Matchups</h3>
    <div style={{display:"flex",alignItems:"center",gap:7,marginTop:8,fontSize:13,fontWeight:800,color:"#334155"}}>
     <img src={logo(teamAbbr(away))} alt="" onError={e=>{e.currentTarget.style.visibility="hidden";}} style={{width:25,height:25,objectFit:"contain"}}/>
     <span>{teamAbbr(away)}</span><span style={{color:"#94a3b8",fontWeight:500}}>@</span>
     <img src={logo(teamAbbr(home))} alt="" onError={e=>{e.currentTarget.style.visibility="hidden";}} style={{width:25,height:25,objectFit:"contain"}}/>
     <span>{teamAbbr(home)}</span><span style={{fontSize:11,fontWeight:600,color:"#64748b"}}>· {time} ET</span>
    </div>
   </div>
   <select aria-label="Defensive sample window" value={window} onChange={e=>onWindowChange(e.target.value)} style={{flex:"0 0 auto",padding:"8px 10px",border:"1px solid #cbd5e1",borderRadius:9,background:"#fff",color:"#334155",fontSize:12,fontWeight:700}}>
    <option value="l10">Last 10</option><option value="l20">Last 20</option><option value="season">Season</option>
   </select>
  </div>
  {!ready?<div style={{padding:12,borderRadius:10,background:"#f8fafc",color:"#64748b",fontSize:12}}>Verified positional defense data is unavailable. No matchup ranks are estimated.</div>:<div>{renderSide(away,home)}{renderSide(home,away)}</div>}
  <div style={{marginTop:11,paddingTop:10,borderTop:"1px solid #edf1f5",fontSize:10,lineHeight:1.5,color:"#718096"}}>TEAM DvP is a team-level, position/stat allowance sample—not an individual player's prop projection. Higher rank = softer defense. Only complete 30-team rankings are shown. Position groups are ESPN’s broad G/F/C classifications, not guessed individual positions. This card changes with the selected game tab.</div>
 </section>;
}
