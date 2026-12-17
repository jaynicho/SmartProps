import React from "react";
import { buildSplitSummary } from "../lib/propAnalytics";
import { dvpTier, normalizeDvpTeam } from "../lib/dvpCalculator.js";

const STAT_LABELS = [
  ["points", "PTS"], ["rebounds", "REB"], ["assists", "AST"],
  ["steals", "STL"], ["blocks", "BLK"], ["turnovers", "TOV"]
];
const normalize = value => String(value || "").trim().toLowerCase().replace(/\s+/g, " ");

function tier(rank, count) {
  const value = dvpTier(rank, count);
  return value === "neutral" ? "middle" : value === "tough" ? "toughest" : value;
}

export default function PropMatchupBoard({ playerName, position, opponent, marketKey, marketLabel, line, games = [], positionDefenseRows = [], valueForGame }) {
  const statKey = ({ points:"points", rebounds:"rebounds", assists:"assists", steals:"steals", blocks:"blocks", turnovers:"turnovers" })[marketKey];
  const splits = statKey ? buildSplitSummary(games, statKey, line, opponent) : null;
  const rawPosition = String(position || "").toUpperCase();
  const positionKey = rawPosition;
  const dvp = positionDefenseRows.find(row => normalizeDvpTeam(row.team) === normalizeDvpTeam(opponent) && String(row.position || "").toUpperCase() === positionKey) || null;
  const chartGames = games.slice(0, 10).slice().reverse();
  const values = chartGames.map(game => valueForGame(game)).filter(value => Number.isFinite(value));
  const max = Math.max(1, Number(line) || 0, ...values) * 1.2;
  const splitItems = splits ? Object.entries(splits) : [];
  const fmt = value => value === null || value === undefined ? "—" : Number(value).toFixed(1);
  const rankClass = rank => "pm-dvp-rank " + tier(rank, dvp?.[marketKey + "_allowed_rank_count_l10"]);
  const metricRows = STAT_LABELS.map(([key,label]) => ({key,label,value:dvp?.[key + "_allowed_l10"],rank:dvp?.[key + "_allowed_rank_l10"],count:dvp?.[key + "_allowed_rank_count_l10"]})).filter(row => row.value !== undefined || row.rank !== undefined);

  return <section className="pm-panel pm-matchup-board">
    <div className="pm-panel-head"><div><span className="eyebrow">GAME LOG + DEFENSE VS POSITION</span><h3>{playerName} · {marketLabel}</h3></div><span className="pm-panel-meta">{position || "POSITION N/A"} · {opponent || "OPPONENT N/A"}</span></div>
    <div className="pm-matchup-chart">
      {chartGames.length ? chartGames.map((game,index) => {
        const value = valueForGame(game), hit = Number.isFinite(Number(line)) && value > Number(line);
        const opponentRow = positionDefenseRows.find(row => normalizeDvpTeam(row.team) === normalizeDvpTeam(game.opponent) && String(row.position || "").toUpperCase() === positionKey);
        const rank = statKey ? opponentRow?.[statKey + "_allowed_rank_l10"] : null;
        return <div className="pm-matchup-bar-col" key={game.game_id || game.date || index}>
          <span className={"pm-matchup-rbadge " + tier(Number(rank), Number(opponentRow?.[statKey + "_allowed_rank_count_l10"] || 30))}>{dvpTier(rank, opponentRow?.[statKey + "_allowed_rank_count_l10"])==="unranked" ? "R:PENDING" : "R:" + rank}</span>
          <b className="pm-matchup-value">{fmt(value)}</b>
          <div className="pm-matchup-bar-track"><i className={line == null ? "neutral" : hit ? "hit" : "miss"} style={{height:Math.max(4, value / max * 100) + "%"}}/></div>
          <small>{game.opponent || "—"}</small>
          <span>{game.date ? new Date(game.date).toLocaleDateString("en-CA",{month:"numeric",day:"numeric",timeZone:"America/Toronto"}) : "—"}</span>
        </div>;
      }) : <div className="pm-data-empty compact">No completed game logs for this market.</div>}
    </div>
    {splits ? <div className="pm-matchup-splits">{splitItems.map(([name,split]) => <div className="pm-matchup-split" key={name}><small>{name}</small><b>{split.total ? split.hits + "/" + split.total : "—"}</b><span>{split.pct === null ? "No sample" : split.pct + "%"}</span></div>)}</div> : <div className="pm-data-empty compact">Hit-rate splits are not calculated for this market from the current position-defense view.</div>}
    <div className="pm-dvp-head"><div><b>{opponent || "Opponent"} defense allowed vs {positionKey || "position"}</b><span>#1–10 tough · #11–20 neutral · #21–30 soft · complete 30-team rank only</span></div><span className="pm-panel-meta">{dvp?.games_sampled ? dvp.games_sampled + " GAMES" : "NO MATCHUP ROW"}</span></div>
    {metricRows.length ? <div className="pm-dvp-grid">{metricRows.map(row => <div className="pm-dvp-cell" key={row.key}><small>{row.label}</small><b>{fmt(row.value)}</b><span className={"pm-dvp-rank " + tier(Number(row.rank),Number(row.count||30))}>{dvpTier(row.rank,row.count)==="unranked" ? "Rank pending · "+(row.count||0)+"/30" : "#"+row.rank+"/30 · "+dvpTier(row.rank,row.count).toUpperCase()}</span></div>)}</div> : <div className="pm-data-empty compact">No verified per-game box-score DvP row for this opponent and position. No current-roster position is substituted.</div>}
    <p className="court-data-note">Soft = #21–30, neutral = #11–20, tough = #1–10. Partial coverage is pending, never a soft spot. ESPN per-game box scores supply listed Guard/Forward/Center groups for all players who logged minutes; PG/SG and SF/PF are not reliably separated in the free feed, so no subposition is inferred. Per-game values and ranks are shown only when the source has a valid sample. No unverified FGM/FG%/three-point or combo values are filled in.</p>
  </section>;
}
