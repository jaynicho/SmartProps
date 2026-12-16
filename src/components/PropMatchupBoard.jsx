import React from "react";
import { buildSplitSummary } from "../lib/propAnalytics";

const STAT_LABELS = [
  ["points", "PTS"], ["rebounds", "REB"], ["assists", "AST"],
  ["steals", "STL"], ["blocks", "BLK"], ["turnovers", "TOV"]
];
const normalize = value => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");

function tier(rank, count = 30) {
  if (rank === null || rank === undefined || rank === "" || !Number.isFinite(Number(rank))) return "unranked";
  const n = Number(rank), softStart = Math.max(1, count - 9);
  if (n >= softStart) return "soft";
  if (n >= Math.max(1, softStart - 10)) return "middle";
  if (n >= Math.max(1, softStart - 15)) return "tough";
  return "toughest";
}

export default function PropMatchupBoard({ playerName, position, opponent, marketKey, marketLabel, line, games = [], positionDefenseRows = [], valueForGame }) {
  const statKey = ({ points:"points", rebounds:"rebounds", assists:"assists", steals:"steals", blocks:"blocks", turnovers:"turnovers" })[marketKey];
  const splits = statKey ? buildSplitSummary(games, statKey, line, opponent) : null;
  const positionKey = String(position || "").toUpperCase();
  const dvp = positionDefenseRows.find(row => normalize(row.team) === normalize(opponent) && String(row.position || "").toUpperCase() === positionKey) || null;
  const chartGames = games.slice(0, 10).slice().reverse();
  const values = chartGames.map(game => valueForGame(game)).filter(value => Number.isFinite(value));
  const max = Math.max(1, Number(line) || 0, ...values) * 1.2;
  const splitItems = splits ? Object.entries(splits) : [];
  const fmt = value => value === null || value === undefined ? "—" : Number(value).toFixed(1);
  const rankClass = rank => "pm-dvp-rank " + tier(Number(rank), Number(dvp?.[marketKey + "_allowed_rank_count_l10"] || 30));
  const metricRows = STAT_LABELS.map(([key,label]) => ({key,label,value:dvp?.[key + "_allowed_l10"],rank:dvp?.[key + "_allowed_rank_l10"],count:dvp?.[key + "_allowed_rank_count_l10"]})).filter(row => row.value !== undefined || row.rank !== undefined);

  return <section className="pm-panel pm-matchup-board">
    <div className="pm-panel-head"><div><span className="eyebrow">GAME LOG + DEFENSE VS POSITION</span><h3>{playerName} · {marketLabel}</h3></div><span className="pm-panel-meta">{position || "POSITION N/A"} · {opponent || "OPPONENT N/A"}</span></div>
    <div className="pm-matchup-chart">
      {chartGames.length ? chartGames.map((game,index) => {
        const value = valueForGame(game), hit = Number.isFinite(Number(line)) && value > Number(line);
        const opponentRow = positionDefenseRows.find(row => normalize(row.team) === normalize(game.opponent) && String(row.position || "").toUpperCase() === positionKey);
        const rank = statKey ? opponentRow?.[statKey + "_allowed_rank_l10"] : null;
        return <div className="pm-matchup-bar-col" key={game.game_id || game.date || index}>
          <span className={"pm-matchup-rbadge " + tier(Number(rank), Number(opponentRow?.[statKey + "_allowed_rank_count_l10"] || 30))}>{rank == null ? "R:—" : "R:" + rank}</span>
          <b className="pm-matchup-value">{fmt(value)}</b>
          <div className="pm-matchup-bar-track"><i className={line == null ? "neutral" : hit ? "hit" : "miss"} style={{height:Math.max(4, value / max * 100) + "%"}}/></div>
          <small>{game.opponent || "—"}</small>
          <span>{game.date ? new Date(game.date).toLocaleDateString("en-CA",{month:"numeric",day:"numeric",timeZone:"America/Toronto"}) : "—"}</span>
        </div>;
      }) : <div className="pm-data-empty compact">No completed game logs for this market.</div>}
    </div>
    {splits ? <div className="pm-matchup-splits">{splitItems.map(([name,split]) => <div className="pm-matchup-split" key={name}><small>{name}</small><b>{split.total ? split.hits + "/" + split.total : "—"}</b><span>{split.pct === null ? "No sample" : split.pct + "%"}</span></div>)}</div> : <div className="pm-data-empty compact">Hit-rate splits are not calculated for this market from the current position-defense view.</div>}
    <div className="pm-dvp-head"><div><b>{opponent || "Opponent"} defense allowed vs {positionKey || "position"}</b><span>Recent sample · rank #1 toughest → #30 softest</span></div><span className="pm-panel-meta">{dvp?.games_sampled ? dvp.games_sampled + " GAMES" : "NO MATCHUP ROW"}</span></div>
    {metricRows.length ? <div className="pm-dvp-grid">{metricRows.map(row => <div className="pm-dvp-cell" key={row.key}><small>{row.label}</small><b>{fmt(row.value)}</b><span className={"pm-dvp-rank " + tier(Number(row.rank),Number(row.count||30))}>{row.rank == null ? "Rank unavailable" : "#" + row.rank + " / " + (row.count || 30)}</span></div>)}</div> : <div className="pm-data-empty compact">No verified DvP row for this opponent and roster position. The current ESPN feed supplies broad G/F/C groups, not PG/SG/SF/PF/C.</div>}
    <p className="court-data-note">Green = softest ranks, yellow = middle, orange = tough, red = toughest. The current ESPN positional feed is grouped as G/F/C and is not a five-position DvP table. Per-game values and ranks are shown only when the source has a valid sample. No unverified FGM/FG%/three-point or combo values are filled in.</p>
  </section>;
}
