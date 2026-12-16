import { useMemo, useState } from "react";
import { Activity, ChevronRight } from "lucide-react";
import { buildDiscoveryBoard } from "../lib/discovery";

const safe = v => v === null || v === undefined || v === "" ? "—" : v;
const oddsLabel = v => Number(v) > 0 ? "+" + v : String(v);

export default function DiscoveryBoard({ odds, roster, season, positionDefense, shotcharts, selectedTeams, selectedLabel, onSelectPlayer, onShowAll }) {
 const board = useMemo(() => buildDiscoveryBoard({ odds, roster, seasonPlayers: season, positionDefense, shotcharts, selectedTeams }), [odds, roster, season, positionDefense, shotcharts, selectedTeams]);
 const [filter, setFilter] = useState("All");
 const visible = board.filter(row => filter === "All" || row.market === filter).slice(0, 60);
 const counts = { points: board.filter(x => x.market === "points").length, rebounds: board.filter(x => x.market === "rebounds").length, assists: board.filter(x => x.market === "assists").length };
 return <div className="pm-home">
  <div className="pm-page-head"><div><div className="eyebrow">AUTOMATIC MATCHUP-TO-PROP DISCOVERY</div><h2>{selectedLabel || "Today’s strongest player advantages"}</h2><p>Defense weakness first · player advantage second · actual FanDuel line third. Only verified over lines are included.</p>{selectedTeams && <button className="btn ghost" style={{marginTop:9}} onClick={onShowAll}>← Show all matchups</button>}</div><div className="pm-data-state"><i className="live-dot"/><b>{board.length} MATCHED PROPS</b><small>Actual FanDuel lines · {odds?.updated_at ? new Date(odds.updated_at).toLocaleTimeString("en-CA",{hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}) : "—"}</small></div></div>
  <div className="pm-board-head"><div><span className="eyebrow">RANKED OPPORTUNITIES</span><h3>Defensive weakness → player fit → price</h3></div><div className="pm-market-tabs">{[["All","ALL"],["points","PTS"],["rebounds","REB"],["assists","AST"]].map(([v,label])=><button key={v} className={filter===v?"active":""} onClick={()=>setFilter(v)}>{label}{v==="All"?"":" "+counts[v]}</button>)}</div></div>
  <div className="pm-market-coverage" style={{marginBottom:14}}><b>How SmartProp ranks this board</b><span>First, the opponent’s verified G/F/C defensive rank for this stat (rank 1 = softest). Next, the player’s recent production and points shot efficiency where available. Finally, the actual FanDuel line, L5/L10/L15/L20 hit rates and American odds. Missing defensive evidence stays ungraded and is never filled with an estimate.</span></div>
  {visible.length ? <div className="pm-player-grid">{visible.map((row,index)=><button className="pm-player-card" key={row.key} onClick={() => onSelectPlayer(row)}>
   <div className="pm-card-top"><span className="pm-team-pill">#{index+1} · {row.position}</span><span className="pm-card-match">{row.matchup}</span><ChevronRight size={13}/></div>
   <b className="pm-player-name">{row.player}</b><span className="pm-player-role">{row.team} vs {row.opponent} · {row.market.toUpperCase()}</span>
   <div className="pm-line-price"><div><small>FANDUEL OVER</small><b>{row.line}</b></div><div><small>AMERICAN ODDS</small><b className="pm-odds">{oddsLabel(row.odds)}</b></div><div><small>DEFENSE</small><b>{row.defense ? "#"+row.defense.rank+" · "+row.weaknessLabel : row.weaknessLabel}</b></div></div>
   <div className="pm-card-stats"><div><small>SEASON AVG</small><b>{safe(row.seasonAverage)}</b></div><div><small>L5 AVG</small><b>{safe(row.l5)}</b></div><div><small>L10 AVG</small><b>{safe(row.l10)}</b></div><div><small>L15 AVG</small><b>{safe(row.l15)}</b></div><div><small>L20 AVG</small><b>{safe(row.l20)}</b></div><div><small>L10 HIT</small><b>{row.windows[10].pct === null ? "—" : row.windows[10].pct+"%"}</b><small>{row.windows[10].hits}/{row.windows[10].count} decided</small></div></div>
   <div className="pm-research-explanation" style={{marginTop:10,textAlign:"left"}}><b>WHY IT MATCHES</b><p>{row.reasons.join(" ")}</p></div><div className="pm-card-open">OPEN PLAYER RESEARCH <ChevronRight size={12}/></div>
  </button>)}</div> : <div className="pm-no-lines"><Activity size={22}/><b>No matched props available</b><p>No joinable FanDuel over lines were found for these matchups, or the player/defensive data has not refreshed. No synthetic lines are created.</p></div>}
  <div className="court-data-note">Ranking is deterministic and transparent, not a win-probability model. Defensive ranks are broad ESPN G/F/C splits, not PG/SG/SF/PF/C. Hit rates exclude pushes. Shot-profile efficiency is context, not proof that the opponent is weak in that exact zone.</div>
 </div>;
}