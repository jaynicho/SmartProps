import CustomLine from "./CustomLine";
import React,{useMemo,useState} from "react";
import {buildDiscoveryBoard} from "../lib/discovery.js";

const valid=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v));
const fmt=o=>o>0?"+"+o:String(o);
const fair=p=>p<=0||p>=1?"—":p>=.5?String(Math.round(-100*p/(1-p))):"+"+Math.round(100*(1-p)/p);
// Weighted empirical bootstrap: resample observed game outcomes, not a full game model.
// Recent games get extra weight. Pushes are excluded from the conditional probability.
export function simulate(games,market,line,odds){
 const values=(games||[]).filter(g=>valid(g[market])).slice().sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0)).slice(0,30).map(g=>Number(g[market]));
 if(values.length<3||!valid(line)||!valid(odds)||Number(odds)===0)return null;
 const weights=values.map((_,i)=>i<5?3:i<10?2:1);
 const total=weights.reduce((a,b)=>a+b,0);
 let hits=0,misses=0,pushes=0;
 // Deterministic seed makes the same snapshot reproducible.
 let seed=2166136261;for(const c of values.join(",")+market+line)seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<50000;i++){let r=rand()*total,j=0;while(j<weights.length-1&&r>=weights[j]){r-=weights[j];j++;}const v=values[j];if(v>line)hits++;else if(v<line)misses++;else pushes++;}
 if(!hits&&!misses)return null;
 const p=hits/(hits+misses),o=Number(odds),implied=o>0?100/(o+100):Math.abs(o)/(Math.abs(o)+100);
 return {p,implied,edge:(p-implied)*100,fair:fair(p),hits,misses,pushes,sample:values.length};
}
const logoCode=abbr=>({BRK:"bkn",GSW:"gs",GS:"gs",NOP:"no",NO:"no",NYK:"ny",NY:"ny",SAS:"sa",SA:"sa",UTA:"utah",UTAH:"utah",WAS:"wsh",WSH:"wsh",PHO:"phx",PHX:"phx"})[String(abbr||"").toUpperCase()]||String(abbr||"").toLowerCase();
const teamKey=value=>String(value||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
const teamLogo=(abbr)=>`https://a.espncdn.com/i/teamlogos/nba/500/${logoCode(abbr)}.png`;
export default function Simulator({odds,games=[],roster,season,positionDefense,playerPositions,shotcharts,injuries,onSelectPlayer}){
 const [openGames,setOpenGames]=useState({}),[activeTeams,setActiveTeams]=useState({}),[activeMarkets,setActiveMarkets]=useState({});
 const [search,setSearch]=useState("");
 const result=useMemo(()=>{
  // The scoreboard feed is already the app's selected daily slate. Use it
  // as the authoritative date boundary and match odds by team pair. Odds
  // providers can timestamp the same scheduled game on an adjacent UTC date,
  // so requiring both provider timestamps to have the same local date can
  // incorrectly remove every valid market.
  const scheduled=new Set((games||[]).map(game=>{
   const competitors=game.competitions?.[0]?.competitors||[];
   const away=competitors.find(c=>c.homeAway==="away"||c.home_away==="away")||competitors[0];
   const home=competitors.find(c=>c.homeAway==="home"||c.home_away==="home")||competitors[1];
   const name=c=>c?.team?.displayName||c?.team?.name||c?.displayName||c?.name||"";
   const pair=[teamKey(name(away)),teamKey(name(home))].sort().join("|");
   return pair&&pair!=="|" ? pair : "";
  }).filter(Boolean));
  const todaysOdds={...odds,events:(odds?.events||[]).filter(event=>{
   const pair=[teamKey(event.away_team),teamKey(event.home_team)].sort().join("|");
   return !!pair&&scheduled.has(pair);
  })};
  const board=buildDiscoveryBoard({odds:todaysOdds,roster,seasonPlayers:season,positionDefense,playerPositions,shotcharts,injuries});
  const byId=new Map((season||[]).map(p=>[String(p.player_id),p]));
  const byRoster=new Map((roster||[]).map(p=>[String(p.id),p]));
  const normalizeName=value=>String(value||"").toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-z0-9]/g,"");
  let matchedPlayers=0, usableLogs=0;
  const simulated=board.map(r=>{
   const rosterPlayer=byRoster.get(String(r.playerId));
   // Discovery can resolve a player by name + team when roster and season
   // feed IDs differ. In that case row.playerId is the roster ID, not the
   // season-log ID, so resolve the actual game-log record by name + team.
   const p=byId.get(String(r.playerId))
    ||byId.get(String(rosterPlayer?.player_id||""))
    ||(season||[]).find(x=>normalizeName(x.player)===normalizeName(r.player)&&normalizeName(x.team)===normalizeName(r.team));
   if(p)matchedPlayers++;
   if((p?.games||[]).filter(g=>valid(g?.[r.market])).length>=3)usableLogs++;
   return {...r,customGames:p?.games||[],sim:simulate(p?.games,r.market,r.line,r.odds)};
  });
  const rows=simulated.filter(r=>r.sim).sort((a,b)=>b.sim.edge-a.sim.edge);
  return {rows,diagnostic:{scheduleGames:scheduled.size,oddsEvents:(odds?.events||[]).length,matchedEvents:todaysOdds.events.length,boardRows:board.length,matchedPlayers,usableLogs,simulatedRows:rows.length}};
 },[odds,games,roster,season,positionDefense,playerPositions,shotcharts,injuries]);
 const {rows,diagnostic}=result;
 const matchups=[...new Set((games||[]).map(game=>{
  const c=game.competitions?.[0]?.competitors||[];
  const a=c.find(x=>x.homeAway==="away"||x.home_away==="away")||c[0];
  const h=c.find(x=>x.homeAway==="home"||x.home_away==="home")||c[1];
  const name=x=>x?.team?.displayName||x?.team?.name||x?.displayName||x?.name||"";
  return name(a)&&name(h)?name(a)+" @ "+name(h):"";
 }).filter(Boolean))];
 const filtered=rows.filter(r=>!search.trim()||String(r.player||"").toLowerCase().includes(search.trim().toLowerCase()));
 const groups=matchups.map(name=>{
  const matchupRows=filtered.filter(r=>teamKey(r.matchup)===teamKey(name));
  const teams=[...new Set(filtered.filter(r=>r.matchup===name).map(r=>r.team).filter(Boolean))];
  const parts=name.split(" @ ");
  const away=parts[0]||teams[0]||"Away",home=parts[1]||teams[1]||"Home";
  const abbr=team=>roster?.find(p=>p.team===team)?.team_abbreviation||"";
  const game=(games||[]).find(g=>{const c=g.competitions?.[0]?.competitors||[];const n=x=>x?.team?.displayName||x?.team?.name||x?.displayName||x?.name||"";return [n(c[0]),n(c[1])].sort().join(" @ ")===[away,home].sort().join(" @ ");});
  const date=game?.date||game?.competitions?.[0]?.date;
  const time=date&&!Number.isNaN(Date.parse(date))?new Date(date).toLocaleTimeString("en-US",{timeZone:"America/Toronto",hour:"numeric",minute:"2-digit",timeZoneName:"short"}):"Time TBD";
  return {name,rows:matchupRows,teams:[away,home],away,home,awayAbbr:abbr(away),homeAbbr:abbr(home),time};
 });
 const pct=x=>(x*100).toFixed(1)+"%";
 return <><div className="hero simulator-hero"><div><div className="eyebrow">NBA · DATA-DRIVEN RESEARCH</div><h2>Player Prop Simulator</h2></div></div><section className="panel" style={{padding:16}}><label style={{display:"block",marginBottom:12}}>Search player<input type="search" placeholder="Search player..." value={search} onChange={e=>setSearch(e.target.value)} style={{display:"block",width:"100%",padding:10,marginTop:5,border:"1px solid #cbd5e1",borderRadius:8,background:"#fff",color:"#172b4d"}}/></label>
  {!groups.length&&<div className="empty">No qualifying simulations are available yet.<div style={{marginTop:10,fontSize:12,lineHeight:1.7,textAlign:"left"}}>Today’s scheduled games: {diagnostic.scheduleGames}<br/>FanDuel events loaded: {diagnostic.oddsEvents}<br/>Events matching today’s games: {diagnostic.matchedEvents}<br/>Verified prop rows found: {diagnostic.boardRows}<br/>Players matched to game logs: {diagnostic.matchedPlayers}<br/>Players with 3+ market games: {diagnostic.usableLogs}<br/>Completed simulations: {diagnostic.simulatedRows}</div></div>}
  {groups.filter(g=>!search.trim()||g.rows.length>0).map(group=>{
   const selected=activeTeams[group.name]||group.teams[0];
   const teamRows=group.rows.filter(r=>r.team===selected&&((activeMarkets[group.name]||"All")==="All"||r.market===(activeMarkets[group.name]||"All")));
   return <section key={group.name} style={{marginTop:16,border:"1px solid #dbe3ed",borderRadius:14,overflow:"hidden"}}>
    <button className="btn ghost sim-matchup-header" style={{width:"100%",display:"flex",flexWrap:"wrap",justifyContent:"center",alignItems:"center",gap:14,padding:13,borderRadius:0,background:"#f1f5f9",color:"#172b4d"}} aria-expanded={!!openGames[group.name]} onClick={()=>setOpenGames(v=>({...v,[group.name]:!v[group.name]}))}>
     <span style={{display:"flex",alignItems:"center",gap:7,fontWeight:900}}>
      <img src={teamLogo(group.awayAbbr)} alt={group.away+" logo"} style={{width:38,height:38,objectFit:"contain"}} onError={e=>{e.currentTarget.style.visibility="hidden"}}/>
      <span>{group.awayAbbr||group.away}</span>
     </span>
     <b style={{fontSize:12,letterSpacing:".08em"}}>VS</b>
     <span style={{display:"flex",alignItems:"center",gap:7,fontWeight:900}}>
      <span>{group.homeAbbr||group.home}</span>
      <img src={teamLogo(group.homeAbbr)} alt={group.home+" logo"} style={{width:38,height:38,objectFit:"contain"}} onError={e=>{e.currentTarget.style.visibility="hidden"}}/>
     </span>
     <span className="subtle" style={{marginLeft:6}}>{openGames[group.name]?"CLOSE":"OPEN"}</span><span style={{flexBasis:"100%",textAlign:"center",fontSize:13,fontWeight:600}}>{group.time}</span>
    </button>

    {openGames[group.name]&&<>
     <div role="tablist" aria-label={group.name+" team props"} style={{display:"flex",gap:8,padding:12,borderTop:"1px solid var(--border,#475569)"}}>
      {group.teams.map(team=>{
       const active=selected===team,abbr=roster?.find(p=>p.team===team)?.team_abbreviation||"";
       return <button key={team} role="tab" aria-selected={active} className={"btn sim-team-tab "+(active?"primary":"ghost")} onClick={()=>setActiveTeams(v=>({...v,[group.name]:team}))} style={{display:"flex",alignItems:"center",justifyContent:"center",gap:7,flex:1,minWidth:0}}>
        <img src={teamLogo(abbr)} alt="" style={{width:25,height:25,objectFit:"contain"}} onError={e=>{e.currentTarget.style.visibility="hidden"}}/><span>{team}</span>
       </button>;
      })}
     </div>
     <div style={{padding:"4px 12px 12px"}}>
      <div role="tablist" aria-label={selected+" prop markets"} style={{display:"flex",gap:8,flexWrap:"wrap",margin:"4px 0 12px"}}>{["All","points","rebounds","assists","threes"].map(m=><button key={m} role="tab" aria-selected={(activeMarkets[group.name]||"All")===m} className={"btn "+((activeMarkets[group.name]||"All")===m?"primary":"ghost")} onClick={()=>setActiveMarkets(v=>({...v,[group.name]:m}))}>{m==="All"?"All props":m[0].toUpperCase()+m.slice(1)}</button>)}</div>
      <div style={{fontWeight:900,margin:"4px 0 10px"}}>{selected} player prop simulations <span className="subtle">· {teamRows.length}</span></div>
      {!teamRows.length&&<div className="empty">No qualifying player simulations for this team with the selected filters.</div>}
      {teamRows.map(r=><article className="sim-prop-card" key={r.key} style={{border:"1px solid #dbe3ed",borderRadius:12,padding:14,marginBottom:10}}>
       <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap",alignItems:"center"}}><button className="btn ghost" onClick={()=>onSelectPlayer?.(r.playerId)}>{r.player} ↗</button><b>OVER {r.line} {r.market} · FD {fmt(r.odds)}</b></div>
       <p className="subtle" style={{margin:"5px 0 10px"}}>{r.weaknessLabel||"Matchup context unavailable"}</p>
       <div className="sim-prob-track" aria-label={"Estimated over probability "+pct(r.sim.p)}><span style={{width:Math.max(0,Math.min(100,r.sim.p*100))+"%"}}/></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(105px,1fr))",gap:10}}>
        {[[ "OVER PROB",pct(r.sim.p) ],[ "BREAK-EVEN",pct(r.sim.implied) ],[ "EDGE",r.sim.edge.toFixed(1)+" pp" ],[ "FAIR ODDS",r.sim.fair ],[ "L10 HIT RATE",r.windows?.[10]?.pct==null?"—":r.windows[10].pct+"%" ],[ "L10 RESULTS",r.windows?.[10]?r.windows[10].hits+"/"+r.windows[10].count+" decided":"—" ],[ "HISTORICAL OVER / UNDER",r.sim.hits+" / "+r.sim.misses ],[ "PUSHES",String(r.sim.pushes??0) ],[ "SAMPLE",r.sim.sample+" games" ]].map(([k,v])=><div key={k}><small className="subtle">{k}</small><div style={{fontWeight:800}}>{v}</div></div>)}
       </div>
       <p className="subtle" style={{margin:"9px 0 0"}}>{r.sim.sample<10?"Small sample — lower confidence. ":""}DvP: {r.defense?.rank?"#"+r.defense.rank+"/30 · "+r.defense.position:"unverified"} · L10 avg {r.l10Average?.toFixed(1)??"—"} · Season avg {r.seasonAverage?.toFixed(1)??"—"}</p>
       <CustomLine line={r.line} market={r.market} games={r.customGames} simulate={simulate} odds={r.odds}/>
      </article>)}
     </div>
    </>}
   </section>;
  })}
 </section></>;
}
