import React,{useMemo,useState} from "react";
import {buildDiscoveryBoard} from "../lib/discovery.js";

const valid=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v));
const fmt=o=>o>0?"+"+o:String(o);
const fair=p=>p<=0||p>=1?"—":p>=.5?String(Math.round(-100*p/(1-p))):"+"+Math.round(100*(1-p)/p);
// Weighted empirical bootstrap: resample observed game outcomes, not a full game model.
// Recent games get extra weight. Pushes are excluded from the conditional probability.
export function simulate(games,market,line,odds){
 const values=(games||[]).filter(g=>valid(g[market])).slice().sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0)).slice(0,30).map(g=>Number(g[market]));
 if(values.length<10||!valid(line)||!valid(odds)||Number(odds)===0)return null;
 const weights=values.map((_,i)=>i<5?3:i<10?2:1);
 const total=weights.reduce((a,b)=>a+b,0);
 let hits=0,misses=0,pushes=0;
 // Deterministic seed makes the same snapshot reproducible.
 let seed=2166136261;for(const c of values.join(",")+market+line)seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<10000;i++){let r=rand()*total,j=0;while(j<weights.length-1&&r>=weights[j]){r-=weights[j];j++;}const v=values[j];if(v>line)hits++;else if(v<line)misses++;else pushes++;}
 if(!hits&&!misses)return null;
 const p=hits/(hits+misses),o=Number(odds),implied=o>0?100/(o+100):Math.abs(o)/(Math.abs(o)+100);
 return {p,implied,edge:(p-implied)*100,fair:fair(p),hits,misses,pushes,sample:values.length};
}
export default function Simulator({odds,roster,season,positionDefense,playerPositions,shotcharts,injuries,onSelectPlayer}){
 const [market,setMarket]=useState("All"),[search,setSearch]=useState(""),[team,setTeam]=useState("All teams"),[collapsed,setCollapsed]=useState({});
 const rows=useMemo(()=>{
  const board=buildDiscoveryBoard({odds,roster,seasonPlayers:season,positionDefense,playerPositions,shotcharts,injuries});
  const byId=new Map((season||[]).map(p=>[String(p.player_id),p]));
  const byRoster=new Map((roster||[]).map(p=>[String(p.id),p]));
  return board.map(r=>{const p=byId.get(String(r.playerId))||byId.get(String(byRoster.get(String(r.playerId))?.player_id));return {...r,sim:simulate(p?.games,r.market,r.line,r.odds)};}).filter(r=>r.sim).sort((a,b)=>b.sim.edge-a.sim.edge);
 },[odds,roster,season,positionDefense,playerPositions,shotcharts,injuries]);
 const teams=[...new Set(rows.map(r=>r.team))].sort();
 const filtered=rows.filter(r=>(team==="All teams"||r.team===team)&&(market==="All"||r.market===market)&&r.player.toLowerCase().includes(search.toLowerCase()));
 const groups=[...new Set(filtered.map(r=>r.team))].sort().map(name=>({name,rows:filtered.filter(r=>r.team===name)}));
 const pct=x=>(x*100).toFixed(1)+"%";
 return <section className="panel" style={{padding:16}}>
  <div className="panel-title"><div><span className="eyebrow">NBA · RESEARCH LAB</span><h2>SmartProps Simulator</h2></div></div>
  <p className="subtle">10,000 weighted resamples of up to 30 recorded games per prop. Recent games receive more weight. This is a historical bootstrap, not a full game simulation or a calibrated prediction.</p>
  <div className="note-box">NBA only · Main FanDuel over lines · Pushes excluded from conditional probability. Injuries and DvP are shown as context, not numerical model adjustments. No guarantee of profit.</div>
  <div style={{display:"flex",gap:8,flexWrap:"wrap",margin:"14px 0"}}>{["All","points","rebounds","assists"].map(m=><button key={m} className={"btn "+(market===m?"primary":"ghost")} onClick={()=>setMarket(m)}>{m}</button>)}<select className="input" aria-label="Filter by team" value={team} onChange={e=>setTeam(e.target.value)}><option>All teams</option>{teams.map(t=><option key={t}>{t}</option>)}</select><input className="input" placeholder="Find player" value={search} onChange={e=>setSearch(e.target.value)}/></div>
  <p className="subtle">Odds snapshot: {odds?.updated_at||"unavailable"} · {filtered.length} modeled props</p>
  {!filtered.length&&<div className="empty">No matching props with a verified price and at least 10 recorded games.</div>}
  {groups.map(group=><section key={group.name} style={{marginTop:18}}><button className="btn ghost" style={{width:"100%",display:"flex",justifyContent:"space-between",textAlign:"left",fontWeight:800}} aria-expanded={!collapsed[group.name]} onClick={()=>setCollapsed(old=>({...old,[group.name]:!old[group.name]}))}><span>{group.name} · {group.rows[0]?.matchup}</span><span>{group.rows.length} props {collapsed[group.name]?"▸":"▾"}</span></button>{!collapsed[group.name]&&group.rows.map(r=><article key={r.key} style={{border:"1px solid var(--border,#475569)",borderRadius:12,padding:14,marginTop:10}}>
   <div style={{display:"flex",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}><button className="btn ghost" onClick={()=>onSelectPlayer?.(r.playerId)}>{r.player} ↗</button><b>OVER {r.line} {r.market} · FD {fmt(r.odds)}</b></div>
   <p className="subtle">{r.matchup} · {r.weaknessLabel}</p>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(105px,1fr))",gap:10}}>
    {[["SIM OVER",pct(r.sim.p)],["BREAK-EVEN",pct(r.sim.implied)],["MODEL GAP",r.sim.edge.toFixed(1)+" pp"],["FAIR ODDS",r.sim.fair],["L10 HIT",r.windows?.[10]?.pct==null?"—":r.windows[10].pct+"%"],["SAMPLE",r.sim.sample+" games"]].map(([k,v])=><div key={k}><small className="subtle">{k}</small><div style={{fontWeight:800}}>{v}</div></div>)}
   </div>
   <p className="subtle">DvP: {r.defense?.rank?"#"+r.defense.rank+"/30 · "+r.defense.position:"unverified"} · L10 avg {r.l10Average?.toFixed(1)??"—"} · Season avg {r.seasonAverage?.toFixed(1)??"—"}</p>
   <small className="subtle">10,000 draws · {r.sim.pushes} pushes · {r.sim.hits} overs · {r.sim.misses} unders. Gap is model probability minus price break-even, not proven value.</small>
  </article>)}</section>)}
 </section>;
}
