import React, {useEffect, useState} from "react";
const num=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);
const fmt=v=>v===null||v===undefined?"—":Number(v).toFixed(1);
const broad=p=>({PG:"G",SG:"G",SF:"F",PF:"F",C:"C"}[String(p||"").toUpperCase()]||String(p||"").toUpperCase());
const normalize=s=>String(s||"").trim().toLowerCase();
function tier(rank,count=30){if(rank==null||!Number.isFinite(Number(rank)))return"unranked";const n=Number(rank),soft=Math.max(1,count-9);return n>=soft?"soft":n>=soft-10?"middle":n>=soft-15?"tough":"toughest";}
export default function UnifiedPlayerResearch({player,opponent,market,markets,onMarketChange,marketValue,marketRows,games:gameRows=[],line,odds,positionDefenseRows=[]}){
 const [manualLine,setManualLine]=useState(line==null?"":String(line));
 const [chartRange,setChartRange]=useState("L10");
 useEffect(()=>setManualLine(line==null?"":String(line)),[market,line]);
 const activeLine=manualLine.trim()===""?null:num(manualLine);
 const allGames=gameRows.filter(g=>marketValue(g)!==null);
 const games=allGames.filter(g=>chartRange!=="H2H"||normalize(g.opponent)===normalize(opponent));
 const rangeGames=chartRange==="L5"?games.slice(0,5):chartRange==="L10"||chartRange==="H2H"?games.slice(0,10):games;
 const avg=rows=>rows.length?rows.reduce((s,g)=>s+(num(marketValue(g))||0),0)/rows.length:null;
 const mins=(rows)=>{const a=rows.map(g=>num(g.minutes)).filter(v=>v!==null);return a.length? a.reduce((s,v)=>s+v,0)/a.length:null;};
 const selected=markets.find(m=>m.key===market)||markets[0];
 const hit=rows=>{if(activeLine===null)return null;const decided=rows.map(marketValue).filter(v=>num(v)!==null&&Number(v)!==activeLine);const wins=decided.filter(v=>Number(v)>activeLine).length;return{wins,total:decided.length,pct:decided.length?Math.round(wins/decided.length*100):null};};
 const h5=hit(allGames.slice(0,5)),h10=hit(allGames.slice(0,10)),h20=hit(allGames.slice(0,20)),season=hit(allGames);
 const position=broad(player.position);
 const dvpRows=positionDefenseRows.filter(r=>String(r.position||"").toUpperCase()===position);
 const current=dvpRows.find(r=>normalize(r.team)===normalize(opponent));
 const stat=({points:"points",rebounds:"rebounds",assists:"assists",steals:"steals",blocks:"blocks",turnovers:"turnovers",pts_ast:"points",pts_reb:"points",reb_ast:"rebounds",pts_reb_ast:"points"})[market]||"points";
 const key=stat+"_allowed_l10",rankKey=stat+"_allowed_rank_l10";
 const faced=rangeGames.slice(0,10).map(g=>{const d=dvpRows.find(r=>normalize(r.team)===normalize(g.opponent));return{...g,dvp:d};});
 const sample=rangeGames.slice(0,10);
 const teamCodes={ATL:"atl",BOS:"bos",BKN:"bkn",CHA:"cha",CHI:"chi",CLE:"cle",DAL:"dal",DEN:"den",DET:"det",GSW:"gs",GS:"gs",HOU:"hou",IND:"ind",LAC:"lac",LAL:"lal",MEM:"mem",MIA:"mia",MIL:"mil",MIN:"min",NOP:"no",NO:"no",NYK:"ny",NY:"ny",OKC:"okc",ORL:"orl",PHI:"phi",PHX:"phx",POR:"por",SAC:"sac",SAS:"sa",SA:"sa",TOR:"tor",UTA:"utah",UTAH:"utah",WAS:"wsh",WSH:"wsh"};
 const teamNames={"atlanta hawks":"atl","boston celtics":"bos","brooklyn nets":"bkn","charlotte hornets":"cha","chicago bulls":"chi","cleveland cavaliers":"cle","dallas mavericks":"dal","denver nuggets":"den","detroit pistons":"det","golden state warriors":"gs","houston rockets":"hou","indiana pacers":"ind","los angeles clippers":"lac","la clippers":"lac","los angeles lakers":"lal","la lakers":"lal","memphis grizzlies":"mem","miami heat":"mia","milwaukee bucks":"mil","minnesota timberwolves":"min","new orleans pelicans":"no","new york knicks":"ny","oklahoma city thunder":"okc","orlando magic":"orl","philadelphia 76ers":"phi","phoenix suns":"phx","portland trail blazers":"por","sacramento kings":"sac","san antonio spurs":"sa","toronto raptors":"tor","utah jazz":"utah","washington wizards":"wsh"};
 const logoCode=value=>teamCodes[String(value||"").trim().toUpperCase()]||teamNames[normalize(value)]||teamCodes[String(value||"").trim().slice(0,3).toUpperCase()]||null;
 return <section className="pm-panel pm-unified-research">
  <div className="pm-panel-head"><div><span className="eyebrow">UNIFIED PLAYER RESEARCH</span><h3>{player.player} · Game log & matchup</h3></div><span className="pm-panel-meta">{player.team} · {player.position||"POSITION N/A"}</span></div>
  <div className="pm-unified-kpis">
   <div><small>SEASON AVG</small><b>{fmt(player.season_averages?.[market]??avg(games))}</b></div><div><small>L5 AVG MIN</small><b>{fmt(mins(games.slice(0,5)))}</b></div><div><small>L10 AVG MIN</small><b>{fmt(mins(games.slice(0,10)))}</b></div><div><small>SEASON MPG</small><b>{fmt(player.season_averages?.minutes??mins(games))}</b></div>
  </div>
  <div className="pm-unified-hitrow">{[["L5",h5],["L10",h10],["L20",h20],["SEASON",season]].map(([label,h])=><div key={label}><small>{label} OVER HIT RATE</small><b>{h?.pct==null?"—":h.pct+"%"}</b><span>{h?h.wins+"/"+h.total+" decided": "No line / sample"}</span></div>)}</div>
  <div className="pm-unified-chart">
   <div className="pm-unified-loghead"><b>PERFORMANCE CHART</b><span>{selected.label} · date, minutes & DvP</span></div><div className="pm-unified-chart-filters"><label>Sample<select className="select" value={chartRange} onChange={e=>setChartRange(e.target.value)}><option value="H2H">H2H · {opponent||"Upcoming opponent"}</option><option value="L5">Last 5</option><option value="L10">Last 10</option><option value="SEASON">Season</option></select></label></div>
   {sample.length?<><div className="pm-unified-chart-scroll"><svg viewBox="0 0 520 146" role="img" aria-label={selected.label+" results over the last ten games compared with your selected line"} className="pm-unified-chart-svg">
    {(()=>{const vals=sample.map(g=>num(marketValue(g))).filter(v=>v!==null);const top=Math.ceil(Math.max(10,...vals,...(activeLine!==null?[activeLine]:[]))/10)*10;const y=v=>132-(v/top)*112;const threshold=activeLine;return <g>
     {Array.from({length:Math.floor(top/10)+1},(_,i)=>i*10).map(v=><g key={v}><line x1="22" x2="510" y1={132-(v/top)*112} y2={132-(v/top)*112} stroke="#f4f8ff" opacity=".48" strokeWidth=".65"/><text x="18" y={134.5-(v/top)*112} textAnchor="end" fontSize="7" fontWeight="700" fill="#ffffff">{v}</text></g>)}
     {threshold!==null?<g><line x1="22" x2="350" y1={y(threshold)} y2={y(threshold)} stroke="#f0b84b" strokeWidth="1.5" strokeDasharray="5 4"/><text x="348" y={Math.max(8,y(threshold)-4)} textAnchor="end" fontSize="7" fontWeight="800" fill="#f0b84b">YOUR LINE {threshold}</text></g>:null}
     {sample.map((g,i)=>{const v=num(marketValue(g));const x=29+i*32.8;const barY=v===null?132:y(v);const h=v===null?0:132-barY;const won=threshold!==null&&v!==null&&v>threshold;return <g key={g.game_id||g.date||i}><title>{g.opponent||"Opponent unavailable"} · {v===null?"No stat":v} · {num(g.minutes)===null?"Minutes unavailable":Math.round(num(g.minutes))+" minutes"}</title><rect x={x} y={barY} width="19" height={h} rx="3" fill={v===null?"#64748b":won?"#22c55e":"#38bdf8"} opacity=".9"/>{v!==null?<text x={x+9.5} y={Math.max(8,barY-4)} textAnchor="middle" fontSize="7" fontWeight="800" fill="currentColor">{v}</text>:null}</g>;})}
    </g>})()}
   </svg><div className="pm-unified-game-meta">{sample.map((g,i)=>{const code=logoCode(g.opponent),d=dvpRows.find(r=>normalize(r.team)===normalize(g.opponent)),date=g.date?new Date(g.date).toLocaleDateString("en-CA",{month:"short",day:"numeric",timeZone:"America/Toronto"}):"—";return <div key={g.game_id||g.date||i} title={(g.opponent||"Opponent unavailable")+" · "+date+" · DvP "+fmt(d?.[key])+" allowed · rank "+(d?.[rankKey]??"unavailable")}>{code?<img src={"https://a.espncdn.com/i/teamlogos/nba/500/"+code+".png"} alt={g.opponent||"NBA team"} loading="lazy"/>:<span className="pm-unified-logo-fallback">{String(g.opponent||"?").slice(0,2).toUpperCase()}</span>}<small className="pm-chart-date">{date}</small><small>{num(g.minutes)===null?"—":Math.round(num(g.minutes))+"m"}</small><small className="pm-chart-dvp">{d?.[rankKey]==null?"DvP —":"DvP #"+d[rankKey]}</small></div>;})}</div></div></>:<div className="pm-data-empty compact">No verified game-log values are available to chart.</div>}
   <div className="pm-unified-chart-legend"><span><i style={{background:"#38bdf8"}}/>Below / equal to line</span><span><i style={{background:"#22c55e"}}/>Over hit</span><span><i style={{background:"#f0b84b"}}/>Your line</span></div>
  </div>
  <div className="pm-unified-controls">
   <label>Market<select className="select" value={market} onChange={e=>onMarketChange(e.target.value)}>{markets.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
   <div className="pm-unified-line"><small>FANDUEL REFERENCE</small><b>{line===null?"Not available":line+" OVER"}</b><span>{odds===undefined?"Odds unavailable":Number(odds)>0?"+"+odds:odds}</span></div>
   <label className="pm-unified-custom-line">YOUR LINE<input className="input" type="number" inputMode="decimal" step="0.5" min="0" value={manualLine} placeholder="Enter line" onChange={e=>setManualLine(e.target.value)}/><button type="button" className="pm-unified-reset" onClick={()=>setManualLine(line==null?"":String(line))} disabled={line==null||String(line)===manualLine}>Use FD line</button></label>
  </div>
  <div className="pm-unified-dvp"><div className="pm-dvp-head"><div><b>{opponent||"Upcoming opponent"} · {position} defense vs position</b><span>Rank #1 toughest → highest rank softest · sample-based</span></div><span className="pm-panel-meta">{current?.games_sampled?current.games_sampled+" GAMES":"NO DVP ROW"}</span></div>
   {current?<div className="pm-unified-dvpgrid">{["points","rebounds","assists"].map(k=><div key={k}><small>{k.toUpperCase()} ALLOWED / GAME</small><b>{fmt(current[k+"_allowed_l10"])}</b><span className={"pm-dvp-rank "+tier(current[k+"_allowed_rank_l10"],current[k+"_allowed_rank_count_l10"])}>{current[k+"_allowed_rank_l10"]==null?"Rank unavailable":"#"+current[k+"_allowed_rank_l10"]+" / "+(current[k+"_allowed_rank_count_l10"]||"—")}</span></div>)}</div>:<p className="court-data-note">No verified {position} DvP row for {opponent||"this opponent"}. The feed may provide only broad G/F/C groups; no five-position split is estimated.</p>}
  </div>
  <div className="pm-unified-loghead"><b>LAST 10 GAMES · PLAYER FACED & OPPONENT DvP</b><span>Minutes, selected market and defensive rank</span></div>
  <div className="table-wrap"><table><thead><tr><th>DATE</th><th>OPPONENT FACED</th><th>MIN</th><th>{selected.unit||selected.label.toUpperCase()}</th><th>OPP DvP ALLOWED</th><th>RANK</th></tr></thead><tbody>{faced.length?faced.map((g,i)=><tr key={g.game_id||g.date||i}><td>{g.date?new Date(g.date).toLocaleDateString("en-CA",{month:"short",day:"numeric",timeZone:"America/Toronto"}):"—"}</td><td>{g.opponent||"—"}</td><td>{fmt(num(g.minutes))}</td><td>{fmt(num(marketValue(g)))}</td><td>{fmt(g.dvp?.[key])}</td><td><span className={"pm-dvp-rank "+tier(g.dvp?.[rankKey],g.dvp?.[stat+"_allowed_rank_count_l10"])}>{g.dvp?.[rankKey]==null?"—":"#"+g.dvp[rankKey]}</span></td></tr>):<tr><td colSpan="6">No verified completed game logs for this market.</td></tr>}</tbody></table></div>
  <p className="court-data-note">Game logs and minutes use the ESPN player feed. DvP is based on the opponent's allowed production to the player's broad position group where available. Missing values remain blank; ranks are not inferred. Over hit rates exclude pushes.</p>
 </section>;
}