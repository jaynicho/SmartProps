import React, {useEffect, useState} from "react";
import AskAnything from "./AskAnything.jsx";
import { dvpTier, normalizeDvpTeam } from "../lib/dvpCalculator.js";
const num=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);
const fmt=v=>v===null||v===undefined?"—":Number(v).toFixed(1);
const broad=p=>String(p||"").toUpperCase();
const normalize=s=>String(s||"").trim().toLowerCase();
function tier(rank,count){const value=dvpTier(rank,count);return value==="neutral"?"middle":value==="tough"?"toughest":value;}
export default function UnifiedPlayerResearch({chartRange:chartRangeProp,onChartRangeChange,historicalGames=[],player,opponent,market,markets,onMarketChange,marketValue,marketRows,games:gameRows=[],line,odds,quotes=[],injury,positionDefenseRows=[],dvpPosition="",roster=[],seasonProfiles=[],oddsFeed,teamDefenseRows=[],playerPositions={},slateGames=[],injuries=[],dataUpdatedAt="",onSelectPlayer}){
 const [manualLine,setManualLine]=useState(line==null?"":String(line));
 const [localChartRange,setLocalChartRange]=useState("L10");
 const chartRange=chartRangeProp??localChartRange;
 const setChartRange=onChartRangeChange??setLocalChartRange;
 const [selectedGame,setSelectedGame]=useState(null);
 useEffect(()=>setManualLine(line==null?"":String(line)),[market,line]);
 const allGames=gameRows.filter(g=>marketValue(g)!==null);
 const recentBaseline=allGames.slice(0,10);
 const autoReferenceLine=recentBaseline.length?Math.round((recentBaseline.reduce((sum,g)=>sum+Number(marketValue(g)),0)/recentBaseline.length)*2)/2:null;
 const activeLine=manualLine.trim()===""?(num(line)??autoReferenceLine):num(manualLine);
 const lineSource=manualLine.trim()!==""?"CUSTOM LINE":num(line)!==null?"FANDUEL LINE":"L10 AVG REFERENCE";
 const teamAliases={"atl":"atlanta hawks","atlanta":"atlanta hawks","bos":"boston celtics","bkn":"brooklyn nets","bk":"brooklyn nets","cha":"charlotte hornets","chi":"chicago bulls","cle":"cleveland cavaliers","dal":"dallas mavericks","den":"denver nuggets","det":"detroit pistons","gs":"golden state warriors","gsw":"golden state warriors","hou":"houston rockets","ind":"indiana pacers","lac":"los angeles clippers","lal":"los angeles lakers","mem":"memphis grizzlies","mia":"miami heat","mil":"milwaukee bucks","min":"minnesota timberwolves","no":"new orleans pelicans","nop":"new orleans pelicans","ny":"new york knicks","nyk":"new york knicks","okc":"oklahoma city thunder","orl":"orlando magic","phi":"philadelphia 76ers","phx":"phoenix suns","por":"portland trail blazers","sac":"sacramento kings","sa":"san antonio spurs","sas":"san antonio spurs","tor":"toronto raptors","utah":"utah jazz","uta":"utah jazz","wsh":"washington wizards","was":"washington wizards"};
 const opponentValue=g=>{const raw=g.opponent??g.opponent_name??g.opponent_team_name??g.opponent_abbreviation??g.opponent_team_abbreviation??g.opponent_abbr??g.opponent_team??g.opponentTeam??g.opponent_data; if(raw&&typeof raw==="object")return raw.displayName||raw.display_name||raw.name||raw.abbreviation||raw.abbr||raw.team?.displayName||raw.team?.name||raw.team?.abbreviation||"";return raw??"";};
 const canonicalTeam=value=>{const raw=typeof value==="string"?value:value&&typeof value==="object"?(value.displayName||value.display_name||value.name||value.abbreviation||value.abbr||""):"";const key=normalize(raw).replace(/^(vs\\.?|at|@)\\s*/i,"").replace(/[^a-z]/g,"");return teamAliases[key]||key;};
 const targetOpponent=canonicalTeam(opponent);
 const historicalRows=historicalGames.filter(g=>marketValue(g)!==null);
  const h2hGames=[...allGames,...historicalRows].filter(g=>targetOpponent&&canonicalTeam(opponentValue(g))===targetOpponent).filter((g,i,a)=>a.findIndex(x=>String(x.game_id||x.date)===String(g.game_id||g.date))===i).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
 const games=chartRange==="H2H"?h2hGames:allGames;
 const rangeGames=chartRange==="L5"?games.slice(0,5):chartRange==="L10"?games.slice(0,10):games;
 useEffect(()=>setSelectedGame(null),[market,chartRange]);
 const avg=rows=>rows.length?rows.reduce((s,g)=>s+(num(marketValue(g))||0),0)/rows.length:null;
 const mins=(rows)=>{const a=rows.map(g=>num(g.minutes)).filter(v=>v!==null);return a.length? a.reduce((s,v)=>s+v,0)/a.length:null;};
 const selected=markets.find(m=>m.key===market)||markets[0];
 const hit=rows=>{if(activeLine===null)return null;const decided=rows.map(marketValue).filter(v=>num(v)!==null&&Number(v)!==activeLine);const wins=decided.filter(v=>Number(v)>activeLine).length;return{wins,total:decided.length,pct:decided.length?Math.round(wins/decided.length*100):null};};
 const h5=hit(allGames.slice(0,5)),h10=hit(allGames.slice(0,10)),h20=hit(allGames.slice(0,20)),season=hit(allGames),h2hHit=hit(h2hGames);
 const position=broad(dvpPosition);
 const dvpRows=positionDefenseRows.filter(r=>String(r.position||"").toUpperCase()===position);
 const current=dvpRows.find(r=>normalizeDvpTeam(r.team)===normalizeDvpTeam(opponent));
 const stat=({points:"points",rebounds:"rebounds",assists:"assists",steals:"steals",blocks:"blocks",turnovers:"turnovers",pts_ast:"points",pts_reb:"points",reb_ast:"rebounds",pts_reb_ast:"points"})[market]||"points";
 const key=stat+"_allowed_l10",rankKey=stat+"_allowed_rank_l10";
 const sample=rangeGames.slice(0,10);
 const teamCodes={ATL:"atl",BOS:"bos",BKN:"bkn",CHA:"cha",CHI:"chi",CLE:"cle",DAL:"dal",DEN:"den",DET:"det",GSW:"gs",GS:"gs",HOU:"hou",IND:"ind",LAC:"lac",LAL:"lal",MEM:"mem",MIA:"mia",MIL:"mil",MIN:"min",NOP:"no",NO:"no",NYK:"ny",NY:"ny",OKC:"okc",ORL:"orl",PHI:"phi",PHX:"phx",POR:"por",SAC:"sac",SAS:"sa",SA:"sa",TOR:"tor",UTA:"utah",UTAH:"utah",WAS:"wsh",WSH:"wsh"};
 const teamNames={"atlanta hawks":"atl","boston celtics":"bos","brooklyn nets":"bkn","charlotte hornets":"cha","chicago bulls":"chi","cleveland cavaliers":"cle","dallas mavericks":"dal","denver nuggets":"den","detroit pistons":"det","golden state warriors":"gs","houston rockets":"hou","indiana pacers":"ind","los angeles clippers":"lac","la clippers":"lac","los angeles lakers":"lal","la lakers":"lal","memphis grizzlies":"mem","miami heat":"mia","milwaukee bucks":"mil","minnesota timberwolves":"min","new orleans pelicans":"no","new york knicks":"ny","oklahoma city thunder":"okc","orlando magic":"orl","philadelphia 76ers":"phi","phoenix suns":"phx","portland trail blazers":"por","sacramento kings":"sac","san antonio spurs":"sa","toronto raptors":"tor","utah jazz":"utah","washington wizards":"wsh"};
 const logoCode=value=>teamCodes[String(value||"").trim().toUpperCase()]||teamNames[normalize(value)]||teamCodes[String(value||"").trim().slice(0,3).toUpperCase()]||null;
 return <section className="pm-panel pm-unified-research">
  <div className="pm-panel-head"><div><span className="eyebrow">UNIFIED PLAYER RESEARCH</span><h3>{player.player} · Game log & matchup</h3></div><span className="pm-panel-meta">{player.team} · {player.position||"POSITION N/A"}</span></div>
  {String(player.sport||"").toUpperCase()!=="NFL" && <div className="pm-unified-dvp" style={{marginBottom:12,background:"#f1f5f9",color:"#172b4d",border:"1px solid #cbd5e1",borderRadius:12,padding:12}}>
   <div style={{fontSize:11,fontWeight:700,color:"#2459a6",letterSpacing:1}}>NBA SCOUTING REPORT</div>
   <div style={{fontSize:20,fontWeight:800,margin:"4px 0"}}>{player.player}</div>
   <div style={{fontSize:13,marginBottom:10}}>{player.team} · {player.position||"Position unavailable"} · {opponent?"vs "+opponent:"Opponent unavailable"}</div>
   <div className="pm-unified-hitrow">
    <div className="pm-chart-sample-card"><small>FANDUEL LINE</small><b>{num(line)===null?"—":line}</b><span>{selected.label}</span></div>
    <div className="pm-chart-sample-card"><small>OVER PRICE</small><b>{odds==null||odds===""?"—":String(odds)}</b><span>FanDuel</span></div>
    <div className="pm-chart-sample-card"><small>L10 AVG</small><b>{fmt(avg(allGames.slice(0,10)))}</b><span>Recent form</span></div>
    <div className="pm-chart-sample-card"><small>L10 OVER</small><b>{num(line)!==null&&h10?.pct!=null?h10.pct+"%":"—"}</b><span>At selected line</span></div>
   </div>
   {num(line)!==null && avg(allGames.slice(0,10))!==null && <p style={{fontSize:13,marginBottom:0}}>Recent average is {Math.abs(avg(allGames.slice(0,10))-num(line)).toFixed(1)} {avg(allGames.slice(0,10))>=num(line)?"above":"below"} the FanDuel line.</p>}
  </div>}
  <div className="pm-unified-dvp" style={{marginBottom:12}}>
   <div className="pm-dvp-head"><div><b>RECENT FORM</b><span>{selected.label} · per game</span></div></div>
   <div className="pm-unified-hitrow">
    {[["L3",3],["L5",5],["L10",10],["SEASON",allGames.length]].map(([label,n])=>{
      const rows=allGames.slice(0,n), value=label==="SEASON"?(num(player.season_averages?.[market])??avg(rows)):avg(rows);
      return <div className="pm-chart-sample-card" key={label}><small>{label} AVG</small><b>{fmt(value)}</b><span>{rows.length} games</span></div>;
    })}
   </div>
   {(()=>{const values=allGames.slice(0,10).map(g=>num(marketValue(g))).filter(v=>v!==null).sort((a,b)=>a-b);if(!values.length)return null;const mid=Math.floor(values.length/2),median=values.length%2?values[mid]:(values[mid-1]+values[mid])/2;return <div className="pm-unified-kpis"><div><small>L10 MEDIAN</small><b>{fmt(median)}</b></div><div><small>L10 LOW</small><b>{values[0]}</b></div><div><small>L10 HIGH</small><b>{values[values.length-1]}</b></div><div><small>L10 SAMPLE</small><b>{values.length}</b></div></div>;})()}
  </div>
  {String(player.sport||"").toUpperCase()!=="NFL" && (["points","rebounds","assists"].includes(market)) && (()=>{
   const statLabel=market.charAt(0).toUpperCase()+market.slice(1);
   const seasonAvg=num(player.season_averages?.[market])??avg(allGames);
   const l5=avg(allGames.slice(0,5)),l10=avg(allGames.slice(0,10));
   const rank=current?.[market+"_allowed_rank_l10"], count=current?.[market+"_allowed_rank_count_l10"];
   const allowed=num(current?.[market+"_allowed_l10"]);
   const rankValid=dvpTier(rank,count)!=="unranked";
   const fd=num(line), price=odds===null||odds===undefined||odds===""?null:odds;
   const diff=fd!==null&&seasonAvg!==null?seasonAvg-fd:null;
   return <div className="pm-unified-dvp" style={{marginBottom:12}}>
    <div className="pm-dvp-head"><div><b>MATCHUP SUMMARY</b><span>{statLabel} · {position||"Position unverified"} · {opponent||"Opponent unavailable"}</span></div></div>
    <p>{seasonAvg!==null?`${player.player} averages ${fmt(seasonAvg)} ${market} per game${allGames.length?` across ${allGames.length} available game logs`:" this season"}.`:"Season average unavailable."} {l5!==null?`Recent form: ${fmt(l5)} over the last ${Math.min(5,allGames.length)} games.`:""} {l10!==null?`Last ${Math.min(10,allGames.length)}: ${fmt(l10)} per game.`:""}</p>
    <p>{allowed!==null?`${opponent} allowed ${fmt(allowed)} ${market} per game to ${position}s over its last ${current?.games_sampled?Math.min(10,current.games_sampled):10} games.`:"No verified opponent position allowance is available."} {rankValid?`Defense vs position: #${rank}/30 (1 = toughest, 30 = softest).`:"Full-league DvP rank unavailable."}</p>
    <p>{fd!==null?`FanDuel line: OVER ${fd}${price!==null?` · ${Number(price)>0?"+":""}${price}`:" · price unavailable"}.`:"No verified FanDuel line available."} {diff!==null?`Season average is ${Math.abs(diff).toFixed(1)} ${diff>=0?"above":"below"} the line.`:""}</p>
   </div>;
  })()}
  <div className="pm-unified-kpis">
   <div><small>SEASON AVG</small><b>{fmt(player.season_averages?.[market]??avg(games))}</b></div><div><small>L5 AVG MIN</small><b>{fmt(mins(games.slice(0,5)))}</b></div><div><small>L10 AVG MIN</small><b>{fmt(mins(games.slice(0,10)))}</b></div><div><small>SEASON MPG</small><b>{fmt(player.season_averages?.minutes??mins(games))}</b></div>
  </div>

  <div className="pm-unified-chart">
   <div className="pm-unified-loghead"><b>PERFORMANCE CHART</b><span>{selected.label} · date, minutes & DvP</span></div><div className="pm-chart-market-tabs" role="tablist" aria-label="Performance stat category">{[...markets].sort((a,b)=>{const order=["points","rebounds","assists","threes","pts_reb_ast","pts_ast","pts_reb","reb_ast"];const ai=order.indexOf(a.key),bi=order.indexOf(b.key);return (ai<0?100+markets.indexOf(a):ai)-(bi<0?100+markets.indexOf(b):bi);}).map(m=><button type="button" role="tab" aria-selected={market===m.key} className={market===m.key?"active":""} key={m.key} onClick={()=>onMarketChange(m.key)}>{m.unit||m.label}</button>)}</div><div className="pm-chart-range-label">SHOWING <b>{chartRange==="H2H"?"HEAD TO HEAD · "+(opponent||"OPPONENT"):chartRange==="SEASON"?"FULL SEASON":chartRange==="L20"?"LAST 20":chartRange==="L10"?"LAST 10":"LAST 5"}</b></div>
  <div className="pm-unified-hitrow">{[["SEASON",season,"SEASON"],["L5",h5,"L5"],["L10",h10,"L10"],["L20",h20,"L20"],["H2H",h2hHit,"H2H"]].map(([label,h,value])=><button type="button" className={"pm-chart-sample-card"+(chartRange===value?" active":"")} key={label} onClick={()=>setChartRange(value)} aria-pressed={chartRange===value}><small>{label}</small><b>{h?.pct==null?"—":h.pct+"%"}</b><span>{h?h.wins+"/"+h.total:"—"}</span></button>)}</div>
   {sample.length?<><div className="pm-unified-chart-scroll"><svg viewBox="0 0 390 226" role="img" aria-label={selected.label+" performance by game with minutes"} className="pm-unified-chart-svg">
    {(()=>{const vals=sample.map(g=>num(marketValue(g))).filter(v=>v!==null);const peak=Math.max(0,...vals,...(activeLine!==null?[activeLine]:[]));const rawStep=Math.max(1,peak/4);const magnitude=10**Math.floor(Math.log10(rawStep));const step=([1,2,2.5,5,10].map(n=>n*magnitude).find(n=>n>=rawStep)||10*magnitude);const top=step*4;const maxMin=Math.max(10,...sample.map(g=>num(g.minutes)||0));const minTop=Math.ceil(maxMin/10)*10||10;const y=v=>190-(v/top)*160;const my=v=>190-(v/minTop)*160;const pts=sample.map((g,i)=>({x:34+i*33,y:my(num(g.minutes)),v:num(g.minutes)})).filter(p=>p.v!==null);const threshold=activeLine;return <g>
     <text x="7" y="108" transform="rotate(-90 7 108)" textAnchor="middle" fontSize="9" fontWeight="800" fill="#e7edf5">{selected.unit||selected.label}</text>
     <text x="385" y="108" transform="rotate(90 385 108)" textAnchor="middle" fontSize="9" fontWeight="800" fill="#4388ff">MINUTES</text>
     {Array.from({length:5},(_,i)=>Number((i*step).toFixed(2))).map(v=><g key={"p"+v}><line x1="24" x2="362" y1={y(v)} y2={y(v)} stroke="#f4f8ff" opacity=".14" strokeWidth=".7"/><text x="20" y={y(v)+3} textAnchor="end" fontSize="9" fontWeight="700" fill="#aeb8c7">{v}</text></g>)}
     {Array.from({length:Math.floor(minTop/10)+1},(_,i)=>i*10).map(v=><text key={"m"+v} x="367" y={my(v)+3} textAnchor="start" fontSize="9" fontWeight="700" fill="#4388ff">{v}</text>)}
     {threshold!==null?<g><line x1="24" x2="362" y1={y(threshold)} y2={y(threshold)} stroke="#c9a0f5" strokeWidth="1.7" strokeDasharray="5 4"/><text x="360" y={Math.max(10,y(threshold)-5)} textAnchor="end" fontSize="8" fontWeight="800" fill="#c9a0f5">LINE {threshold}</text></g>:null}
     {sample.map((g,i)=>{const v=num(marketValue(g));const x=26+i*33;const barY=v===null?190:y(v);const h=v===null?0:190-barY;const won=threshold!==null&&v!==null&&v>threshold;const active=selectedGame===(g.game_id||g.date||i);return <g key={g.game_id||g.date||i} onClick={()=>setSelectedGame(active?null:(g.game_id||g.date||i))} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setSelectedGame(active?null:(g.game_id||g.date||i));}}} role="button" tabIndex="0" aria-label={"Show game summary vs "+(g.opponent||"opponent")+" on "+(g.date||"unknown date")} style={{cursor:"pointer"}}><title>Tap for game summary · {g.opponent||"Opponent unavailable"} · {v===null?"No stat":v} · {num(g.minutes)===null?"Minutes unavailable":Math.round(num(g.minutes))+" minutes"}</title><rect x={x} y={barY} width="23" height={h} rx="4" fill={v===null?"#64748b":threshold===null?"#38bdf8":won?"#22c58b":"#ef4444"} opacity=".92" stroke={active?"#f8fbff":"none"} strokeWidth="2"/>{v!==null&&h>=15?<text x={x+11.5} y={190-7} textAnchor="middle" fontSize="9" fontWeight="900" fill="#ffffff" stroke="#0b1720" strokeWidth=".35" paintOrder="stroke">{v}</text>:null}{active?<rect x={x-3} y="20" width="29" height="174" rx="7" fill="none" stroke="#4388ff" strokeWidth="1.5" opacity=".8"/>:null}{(()=>{const code=logoCode(g.opponent),date=g.date?new Date(g.date).toLocaleDateString("en-CA",{month:"numeric",day:"numeric",timeZone:"America/Toronto"}):"";return <g><image href={code?"https://a.espncdn.com/i/teamlogos/nba/500/"+code+".png":""} x={x+3.5} y="194" width="16" height="16" preserveAspectRatio="xMidYMid meet"/><text x={x+11.5} y="222" textAnchor="middle" fontSize="7" fontWeight="700" fill="#aeb8c7">{date}</text></g>})()}</g>;})}
     {pts.length>1?<polyline points={pts.map(p=>p.x+","+p.y).join(" ")} fill="none" stroke="#4388ff" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>:null}
     {pts.map((p,i)=><g key={"minute"+i}><circle cx={p.x} cy={p.y} r="5" fill="#080d14" stroke="#4388ff" strokeWidth="2.5"/><text x={p.x} y={Math.max(12,p.y-10)} textAnchor="middle" fontSize="9" fontWeight="800" fill="#4388ff">{Math.round(p.v)}</text></g>)}
    </g>})()}
   </svg></div>
    {selectedGame!==null?(()=>{const idx=sample.findIndex((g,i)=>(g.game_id||g.date||i)===selectedGame),g=sample[idx];if(!g)return null;const value=num(marketValue(g)),date=g.date?new Date(g.date).toLocaleDateString("en-CA",{month:"long",day:"numeric",year:"numeric",timeZone:"America/Toronto"}):"Date unavailable";const score=g.score??g.game_score??g.team_score??null;const oppScore=g.opponent_score??g.opponentScore??null;const result=g.result??g.game_result??(score!==null&&oppScore!==null?(Number(score)>Number(oppScore)?"W":"L"):null);return <div className="pm-chart-game-summary"><div className="pm-chart-game-summary-head"><div><small>GAME SUMMARY</small><b>{date} · vs {g.opponent||"Opponent unavailable"}</b></div><button type="button" onClick={()=>setSelectedGame(null)} aria-label="Close game summary">×</button></div><div className="pm-chart-game-summary-result">{result||"GAME LOG"}{score!==null&&oppScore!==null?<b>{score}–{oppScore}</b>:null}</div><div className="pm-chart-game-summary-stats"><div><small>{selected.label.toUpperCase()}</small><b>{fmt(value)}</b></div><div><small>MINUTES</small><b>{fmt(num(g.minutes))}</b></div><div><small>POINTS</small><b>{fmt(num(g.points??g.pts))}</b></div><div><small>REBOUNDS</small><b>{fmt(num(g.rebounds??g.reb))}</b></div><div><small>ASSISTS</small><b>{fmt(num(g.assists??g.ast))}</b></div><div><small>STEALS / BLOCKS</small><b>{fmt(num(g.steals??g.stl))} / {fmt(num(g.blocks??g.blk))}</b></div></div><div className="pm-chart-game-summary-foot">{lineSource} {activeLine===null?"not set":activeLine} · {value===null||activeLine===null?"Result not graded":value>activeLine?"OVER HIT":value===activeLine?"PUSH":"UNDER"}</div></div>;})():null}
   </>:<div className="pm-data-empty compact">{chartRange==="H2H"&&allGames.length?`No previous ${opponent||"opponent"} games are available in the historical feed. Current-season form remains separate.`:allGames.length===0?`No verified ${selected.label} game-log values are available for ${player.player}.`:`No verified ${selected.label} values are available in this sample.`}</div>}
   <div className="pm-unified-chart-legend"><span><i style={{background:"#22c58b"}}/>Over</span><span><i style={{background:"#ef4444"}}/>Under</span><span><i className="pm-chart-legend-line" style={{background:"#c9a0f5"}}/>Line ({activeLine===null?"—":activeLine})</span><span><i className="pm-chart-legend-minute"/>Minutes</span></div>
  </div>
  <div className="pm-unified-controls">
   <div className="pm-unified-line"><small>FANDUEL MARKET</small>{num(line)===null?<><b>Not listed in live odds feed</b><span>FanDuel has not supplied a current quote for this market. Hit rates use the L10 average reference until a line is entered.</span></>:<><b>{Number(line).toFixed(1)+" OVER"}</b><span>{odds===undefined||odds===null||odds===""?"Price not supplied":Number(odds)>0?"+"+odds:String(odds)}</span></>}</div>
   <label className="pm-unified-custom-line">YOUR LINE<input className="input" type="number" inputMode="decimal" step="0.5" min="0" value={manualLine} placeholder="Set comparison line" onChange={e=>setManualLine(e.target.value)}/><button type="button" className="pm-unified-reset" onClick={()=>setManualLine(line==null?"":String(line))} disabled={line==null||String(line)===manualLine}>Use FanDuel line</button></label>
  </div>
  <AskAnything key={String(player.player_id)} roster={roster} season={seasonProfiles} odds={oddsFeed} positionDefenseRows={positionDefenseRows} teamDefenseRows={teamDefenseRows} playerPositions={playerPositions} games={slateGames} injuries={injuries} dataUpdatedAt={dataUpdatedAt} contextPlayer={{name:player.player,team:player.team,id:player.player_id}} compact onSelectPlayer={onSelectPlayer}/>
  <div className="pm-unified-dvp"><div className="pm-dvp-head"><div><b>{opponent||"Upcoming opponent"} · {position} defense vs position</b><span>#1–10 tough · #11–20 neutral · #21–30 soft · full 30-team rank only</span></div><span className="pm-panel-meta">{current?.games_sampled?current.games_sampled+" GAMES":"NO DVP ROW"}</span></div>
   {current?<div className="pm-unified-dvpgrid">{["points","rebounds","assists"].map(k=><div key={k}><small>{k.toUpperCase()} ALLOWED / GAME</small><b>{fmt(current[k+"_allowed_l10"])}</b><span className={"pm-dvp-rank "+tier(current[k+"_allowed_rank_l10"],current[k+"_allowed_rank_count_l10"])}>{dvpTier(current[k+"_allowed_rank_l10"],current[k+"_allowed_rank_count_l10"])==="unranked"?"L10 pending · "+(current[k+"_allowed_rank_count_l10"]||0)+"/30":"L10 #"+current[k+"_allowed_rank_l10"]+"/30 · "+dvpTier(current[k+"_allowed_rank_l10"],current[k+"_allowed_rank_count_l10"]).toUpperCase()}</span><small>L20: {dvpTier(current[k+"_allowed_rank_l20"],current[k+"_allowed_rank_count_l20"])==="unranked"?"pending":"#"+current[k+"_allowed_rank_l20"]+"/30 "+dvpTier(current[k+"_allowed_rank_l20"],current[k+"_allowed_rank_count_l20"])} · Season: {dvpTier(current[k+"_allowed_rank_season"],current[k+"_allowed_rank_count_season"])==="unranked"?"pending":"#"+current[k+"_allowed_rank_season"]+"/30 "+dvpTier(current[k+"_allowed_rank_season"],current[k+"_allowed_rank_count_season"])}</small></div>)}</div>:<p className="court-data-note">No verified {position||"per-game"} position DvP row for {opponent||"this opponent"}. A current-roster position is not substituted when the box-score position history is incomplete.</p>}
  </div>

 </section>;
}