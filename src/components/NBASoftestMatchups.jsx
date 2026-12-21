import React from "react";
import {normalizeDvpTeam,dvpTier} from "../lib/dvpCalculator";
const stats=["points","rebounds","assists","fg3m"];
const names={points:"Points",rebounds:"Rebounds",assists:"Assists",fg3m:"Threes"};
const positions={G:"Guards",F:"Forwards",C:"Centers"};
export default function NBASoftestMatchups({games=[],rows=[],ready=false}){
 const [window,setWindow]=React.useState("l10");
 const pick=(team)=>{
  if(!ready)return null;
  const candidates=[];
  for(const r of rows.filter(x=>normalizeDvpTeam(x.team)===normalizeDvpTeam(team))){
   if(!positions[r.position])continue;
   for(const stat of stats){
    const rank=r[stat+"_allowed_rank_"+window], count=r[stat+"_allowed_rank_count_"+window], allowed=r[stat+"_allowed_"+window];
    if(dvpTier(rank,count)!=="soft"||allowed==null)continue;
    candidates.push({position:r.position,stat,rank,allowed,sample:r[stat+"_games_"+window]});
   }
  }
  return candidates.sort((a,b)=>b.rank-a.rank||stats.indexOf(a.stat)-stats.indexOf(b.stat)||a.position.localeCompare(b.position))[0]||null;
 };
 const name=c=>typeof c?.team==="string"?c.team:c?.team?.displayName||c?.team?.name||"";
 const abbr=c=>c?.team_abbreviation||c?.abbreviation||c?.team?.abbreviation||name(c);
 return <section className="pm-panel" style={{margin:"14px 0"}}>
  <div className="pm-panel-head"><div><h3>Tonight’s Softest Matchups</h3><p>Worst defensive rank by position and stat. ESPN broad G/F/C groups; not opponent-adjusted.</p></div>
  <select aria-label="Defensive sample window" value={window} onChange={e=>setWindow(e.target.value)}><option value="l10">Last 10</option><option value="l20">Last 20</option><option value="season">Season</option></select></div>
  {!ready?<p>Positional defense data unavailable. Rankings are not verified.</p>:games.length?games.map(g=>{
   const cs=g.competitions?.[0]?.competitors||[], a=cs.find(c=>c.home_away==="away")||cs[0], h=cs.find(c=>c.home_away==="home")||cs[1];
   if(!a||!h)return null;
   const time=g.date?new Date(g.date).toLocaleTimeString("en-CA",{hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}):"TBA";
   return <div key={g.id} style={{padding:"10px 0",borderBottom:"1px solid #82909b55"}}>
    <b>{abbr(a)} @ {abbr(h)} · {time} ET</b>
    {[[a,h],[h,a]].map(([off,def])=>{const s=pick(name(def));return <div key={name(off)} style={{marginTop:5}}>
     {abbr(off)} vs {abbr(def)}: {s?<><strong>{positions[s.position]} · {names[s.stat]} · #{s.rank}/30</strong><small> · {Number(s.allowed).toFixed(1)} allowed/game</small></>:"No verified soft rank"}
    </div>})}
   </div>
  }):<p>No games in the current scoreboard.</p>}
  <small>Higher rank = softer defense. Only complete 30-team rankings are shown. Positions are G/F/C, not PG/SG/SF/PF/C. Ties use points, rebounds, assists, then threes.</small>
 </section>;
}
