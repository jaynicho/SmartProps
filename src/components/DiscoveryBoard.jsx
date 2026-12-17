import { useMemo, useState } from "react";
import { Activity, ChevronRight } from "lucide-react";
import { buildDiscoveryBoard, buildBestBets } from "../lib/discovery";
import AIAnalysis from "./AIAnalysis.jsx";

const safe = v => v === null || v === undefined || v === "" ? "—" : v;
const oddsLabel = v => Number(v) > 0 ? "+" + v : String(v);

export default function DiscoveryBoard({ odds, roster, season, positionDefense, playerPositions = {}, shotcharts, selectedTeams, selectedLabel, onSelectPlayer, onShowAll }) {
 const board = useMemo(() => buildDiscoveryBoard({ odds, roster, seasonPlayers: season, positionDefense, playerPositions, shotcharts, selectedTeams }), [odds, roster, season, positionDefense, playerPositions, shotcharts, selectedTeams]);
 const [filter, setFilter] = useState("All");
 const visible = board.filter(row => filter === "All" || row.market === filter).slice(0, 60);
 const qualified = board.filter(row => row.assessment.qualified);
 const bestBets = useMemo(() => buildBestBets(board, 5), [board]);
 const counts = { points: board.filter(x => x.market === "points").length, rebounds: board.filter(x => x.market === "rebounds").length, assists: board.filter(x => x.market === "assists").length };
 return <div className="pm-home">
  <div className="pm-page-head"><div><div className="eyebrow">AUTOMATIC MATCHUP-TO-PROP DISCOVERY</div><h2>{selectedLabel || "Today’s strongest player advantages"}</h2><p>Defense weakness first · player advantage second · actual FanDuel line third. Only verified over lines are included.</p>{selectedTeams && <button className="btn ghost" style={{marginTop:9}} onClick={onShowAll}>← Show all matchups</button>}</div><div className="pm-data-state"><i className="live-dot"/><b>{board.length} MATCHED PROPS</b><small>Actual FanDuel lines · {odds?.updated_at ? new Date(odds.updated_at).toLocaleTimeString("en-CA",{hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}) : "—"}</small></div></div>
  <div className="pm-market-coverage" style={{marginBottom:14}}><b>{qualified.length ? qualified.length+" qualified opportunities found" : "No qualified bets identified"}</b><span>{qualified.length ? "Only A/B/C grades pass both the defensive-soft-spot and player-evidence gates. Other available props remain visible below as research candidates, not recommendations." : "SmartProp found no prop that currently passes both the defensive weakness and player-evidence gates. Available lines remain visible for research, but none are promoted as a best bet."}</span></div>
  <section className="pm-market-coverage" style={{marginBottom:14}}>
   <b>BEST BETS ENGINE · ONLY QUALIFIED MATCHUPS</b>
   <span>Each market shows up to five different players, not five forced picks. A player appears once per market. The mismatch list only includes verified top-five defensive soft spots with supporting player evidence.</span>
  </section>
  {[[ "POINTS", bestBets.points ],[ "REBOUNDS", bestBets.rebounds ],[ "ASSISTS", bestBets.assists ],[ "BIGGEST DEFENSIVE MISMATCHES", bestBets.mismatches ]].map(([title, rows]) =>
   <section className="pm-panel" style={{marginBottom:14}} key={title}>
    <div className="pm-panel-head"><div><span className="eyebrow">SMARTPROP SHORTLIST</span><h3>{title}</h3></div><span className="pm-panel-meta">{rows.length} OF 5 QUALIFIED</span></div>
    {rows.length ? <div className="pm-player-grid">{rows.map((row,i) =>
     <button className="pm-player-card" key={row.key} onClick={() => onSelectPlayer(row)}>
      <div className="pm-card-top"><span className="pm-team-pill">#{i+1} · GRADE {row.assessment.grade}</span><span className="pm-team-pill">EVIDENCE {row.assessment.score}/100</span><span className="pm-card-match">{row.matchup}</span><ChevronRight size={13}/></div>
      <b className="pm-player-name">{row.player}</b><span className="pm-player-role">{row.team} vs {row.opponent} · {row.market.toUpperCase()}</span>
      <div className="pm-line-price"><div><small>FANDUEL OVER</small><b>{row.line}</b></div><div><small>FANDUEL PRICE</small><b className="pm-odds">{oddsLabel(row.odds)}</b></div><div><small>DEFENSE</small><b>{row.defense ? (row.defense.rank==null?"RANK PENDING · "+(row.defense.rankCount??0)+"/30 · "+row.defense.allowed.toFixed(1)+" allowed":"#"+row.defense.rank+"/30 · "+row.defense.allowed.toFixed(1)+" allowed") : "UNVERIFIED"}</b></div></div>
      <div className="pm-research-explanation" style={{marginTop:9,textAlign:"left"}}><b>PRICE VS HISTORICAL RESULTS</b><p>{row.historicalRate === null ? "Not enough decided L10 games to compare price." : "L10 cleared this line "+row.historicalRate+"% of the time; odds imply "+row.impliedProbability+"% break-even. Historical gap: "+(row.priceGap > 0 ? "+" : "")+row.priceGap+" percentage points. This is descriptive, not a predictive edge."}</p></div>
      <AIAnalysis row={row}/><div className="pm-card-open">OPEN MATCHUP RESEARCH <ChevronRight size={12}/></div>
     </button>)}</div> : <div className="pm-data-empty compact">No opportunities currently pass the defensive and player-evidence gates. SmartProp will not fill this list with weaker props.</div>}
   </section>
  )}
  <div className="pm-board-head"><div><span className="eyebrow">RANKED OPPORTUNITIES</span><h3>Best supported matchup opportunities</h3><p>Grades measure evidence quality, not a guaranteed hit probability.</p></div><div className="pm-market-tabs">{[["All","ALL"],["points","PTS"],["rebounds","REB"],["assists","AST"]].map(([v,label])=><button key={v} className={filter===v?"active":""} onClick={()=>setFilter(v)}>{label}{v==="All"?"":" "+counts[v]}</button>)}</div></div>
  <div className="pm-market-coverage" style={{marginBottom:14}}><b>How SmartProp grades opportunities</b><span>A/B/C require a verified full 30-team soft DvP rank (#21–#30), at least 8 stat samples in the opponent's L10 DvP window, 5 decided player L10 and 8 decided L20 games, both the L10 and season averages above the exact FanDuel line, and an L10 hit rate at least 5 percentage points above the actual odds' break-even rate. Prices shorter than -200 do not qualify. A soft matchup by itself never creates an OVER. D means one or more betting gates failed; N/A means data is insufficient. Grades are evidence labels, not win probabilities.</span></div>
  {visible.length ? <div className="pm-player-grid">{visible.map((row,index)=><button className="pm-player-card" key={row.key} onClick={() => onSelectPlayer(row)}>
   <div className="pm-card-top"><span className="pm-team-pill">#{index+1} · {row.position}</span><span className="pm-team-pill">{row.assessment.qualified ? "QUALIFIED" : "NOT QUALIFIED"} · GRADE {row.assessment.grade} · {row.assessment.score}/100</span><span className="pm-card-match">{row.matchup}</span><ChevronRight size={13}/></div>
   <b className="pm-player-name">{row.player}</b><span className="pm-player-role">{row.team} vs {row.opponent} · {row.market.toUpperCase()}</span>
   <div className="pm-line-price"><div><small>FANDUEL OVER</small><b>{row.line}</b></div><div><small>AMERICAN ODDS</small><b className="pm-odds">{oddsLabel(row.odds)}</b></div><div><small>DEFENSE</small><b>{row.defense ? (row.defense.rank==null?"RANK PENDING · "+(row.defense.rankCount??0)+"/30": "#"+row.defense.rank+"/30 · "+row.weaknessLabel) : row.weaknessLabel}</b></div></div>
   <div className="pm-card-stats"><div><small>SEASON AVG</small><b>{safe(row.seasonAverage)}</b></div><div><small>L5 AVG</small><b>{safe(row.l5)}</b></div><div><small>L10 AVG</small><b>{safe(row.l10)}</b></div><div><small>L15 AVG</small><b>{safe(row.l15)}</b></div><div><small>L20 AVG</small><b>{safe(row.l20)}</b></div><div><small>L10 HIT</small><b>{row.windows[10].pct === null ? "—" : row.windows[10].pct+"%"}</b><small>{row.windows[10].hits}/{row.windows[10].count} decided</small></div></div>
   <div className="pm-research-explanation" style={{marginTop:10,textAlign:"left"}}><b>{row.assessment.label.toUpperCase()}</b><p>{row.assessment.reasons.join(" ")}</p><b style={{display:"block",marginTop:8}}>MATCHUP DETAILS</b><p>{row.reasons.slice(row.assessment.reasons.length).join(" ")}</p></div><AIAnalysis row={row}/><div className="pm-card-open">OPEN PLAYER RESEARCH <ChevronRight size={12}/></div>
  </button>)}</div> : <div className="pm-no-lines"><Activity size={22}/><b>No matched props available</b><p>No joinable FanDuel over lines were found for these matchups, or the player/defensive data has not refreshed. No synthetic lines are created.</p></div>}
  <div className="court-data-note">Grades are deterministic evidence classifications, not projected probabilities or betting guarantees. Defensive ranks use a fixed 30-team scale: #1–10 tough, #11–20 neutral, #21–30 soft. Partial league coverage is shown as pending and cannot be a soft spot. DvP uses official NBA starting slots (PG/SG/SF/PF/C) only. A player receives a DvP grade only when the official box-score slot is consistent across at least three of their last five games played; bench players receive no inferred DvP grade. Hit rates exclude pushes. Lines and odds come from the supplied FanDuel feed. Missing or thin data lowers the grade instead of being estimated.</div>
 </div>;
}