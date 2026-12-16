import React from "react";
const num=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);
const fmt=v=>v===null||v===undefined?"—":Number(v).toFixed(1);
const broad=p=>({PG:"G",SG:"G",SF:"F",PF:"F",C:"C"}[String(p||"").toUpperCase()]||String(p||"").toUpperCase());
const normalize=s=>String(s||"").trim().toLowerCase();
function tier(rank,count=30){if(rank==null||!Number.isFinite(Number(rank)))return"unranked";const n=Number(rank),soft=Math.max(1,count-9);return n>=soft?"soft":n>=soft-10?"middle":n>=soft-15?"tough":"toughest";}
export default function UnifiedPlayerResearch({player,opponent,market,markets,onMarketChange,marketValue,marketRows,line,odds,positionDefenseRows=[]}){
 const games=(player.games||[]).filter(g=>marketValue(g)!==null);
 const avg=rows=>rows.length?rows.reduce((s,g)=>s+(num(marketValue(g))||0),0)/rows.length:null;
 const mins=(rows)=>{const a=rows.map(g=>num(g.minutes)).filter(v=>v!==null);return a.length? a.reduce((s,v)=>s+v,0)/a.length:null;};
 const selected=markets.find(m=>m.key===market)||markets[0];
 const hit=rows=>{if(line===null||line===undefined)return null;const decided=rows.map(marketValue).filter(v=>num(v)!==null&&Number(v)!==Number(line));const wins=decided.filter(v=>Number(v)>Number(line)).length;return{wins,total:decided.length,pct:decided.length?Math.round(wins/decided.length*100):null};};
 const h5=hit(games.slice(0,5)),h10=hit(games.slice(0,10)),h20=hit(games.slice(0,20)),season=hit(games);
 const position=broad(player.position);
 const dvpRows=positionDefenseRows.filter(r=>String(r.position||"").toUpperCase()===position);
 const current=dvpRows.find(r=>normalize(r.team)===normalize(opponent));
 const stat=({points:"points",rebounds:"rebounds",assists:"assists",steals:"steals",blocks:"blocks",turnovers:"turnovers",pts_ast:"points",pts_reb:"points",reb_ast:"rebounds",pts_reb_ast:"points"})[market]||"points";
 const key=stat+"_allowed_l10",rankKey=stat+"_allowed_rank_l10";
 const faced=games.slice(0,10).map(g=>{const d=dvpRows.find(r=>normalize(r.team)===normalize(g.opponent));return{...g,dvp:d};});
 const sample=games.slice(0,10);
 return <section className="pm-panel pm-unified-research">
  <div className="pm-panel-head"><div><span className="eyebrow">UNIFIED PLAYER RESEARCH</span><h3>{player.player} · Game log & matchup</h3></div><span className="pm-panel-meta">{player.team} · {player.position||"POSITION N/A"}</span></div>
  <div className="pm-unified-controls"><label>Market<select className="select" value={market} onChange={e=>onMarketChange(e.target.value)}>{markets.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></label><div className="pm-unified-line"><small>FANDUEL LINE</small><b>{line===null?"Not available":line+" OVER"}</b><span>{odds===undefined?"Odds unavailable":Number(odds)>0?"+"+odds:odds}</span></div></div>
  <div className="pm-unified-kpis">
   <div><small>SEASON AVG</small><b>{fmt(player.season_averages?.[market]??avg(games))}</b></div><div><small>L5 AVG MIN</small><b>{fmt(mins(games.slice(0,5)))}</b></div><div><small>L10 AVG MIN</small><b>{fmt(mins(games.slice(0,10)))}</b></div><div><small>SEASON MPG</small><b>{fmt(player.season_averages?.minutes??mins(games))}</b></div>
  </div>
  <div className="pm-unified-hitrow">{[["L5",h5],["L10",h10],["L20",h20],["SEASON",season]].map(([label,h])=><div key={label}><small>{label} OVER HIT RATE</small><b>{h?.pct==null?"—":h.pct+"%"}</b><span>{h?h.wins+"/"+h.total+" decided": "No line / sample"}</span></div>)}</div>
  <div className="pm-unified-dvp"><div className="pm-dvp-head"><div><b>{opponent||"Upcoming opponent"} · {position} defense vs position</b><span>Rank #1 toughest → highest rank softest · sample-based</span></div><span className="pm-panel-meta">{current?.games_sampled?current.games_sampled+" GAMES":"NO DVP ROW"}</span></div>
   {current?<div className="pm-unified-dvpgrid">{["points","rebounds","assists"].map(k=><div key={k}><small>{k.toUpperCase()} ALLOWED / GAME</small><b>{fmt(current[k+"_allowed_l10"])}</b><span className={"pm-dvp-rank "+tier(current[k+"_allowed_rank_l10"],current[k+"_allowed_rank_count_l10"])}>{current[k+"_allowed_rank_l10"]==null?"Rank unavailable":"#"+current[k+"_allowed_rank_l10"]+" / "+(current[k+"_allowed_rank_count_l10"]||"—")}</span></div>)}</div>:<p className="court-data-note">No verified {position} DvP row for {opponent||"this opponent"}. The feed may provide only broad G/F/C groups; no five-position split is estimated.</p>}
  </div>
  <div className="pm-unified-loghead"><b>LAST 10 GAMES · PLAYER FACED & OPPONENT DvP</b><span>Minutes, selected market and defensive rank</span></div>
  <div className="table-wrap"><table><thead><tr><th>DATE</th><th>OPPONENT FACED</th><th>MIN</th><th>{selected.unit||selected.label.toUpperCase()}</th><th>OPP DvP ALLOWED</th><th>RANK</th></tr></thead><tbody>{faced.length?faced.map((g,i)=><tr key={g.game_id||g.date||i}><td>{g.date?new Date(g.date).toLocaleDateString("en-CA",{month:"short",day:"numeric",timeZone:"America/Toronto"}):"—"}</td><td>{g.opponent||"—"}</td><td>{fmt(num(g.minutes))}</td><td>{fmt(num(marketValue(g)))}</td><td>{fmt(g.dvp?.[key])}</td><td><span className={"pm-dvp-rank "+tier(g.dvp?.[rankKey],g.dvp?.[stat+"_allowed_rank_count_l10"])}>{g.dvp?.[rankKey]==null?"—":"#"+g.dvp[rankKey]}</span></td></tr>):<tr><td colSpan="6">No verified completed game logs for this market.</td></tr>}</tbody></table></div>
  <p className="court-data-note">Game logs and minutes use the ESPN player feed. DvP is based on the opponent's allowed production to the player's broad position group where available. Missing values remain blank; ranks are not inferred. Over hit rates exclude pushes.</p>
 </section>;
}