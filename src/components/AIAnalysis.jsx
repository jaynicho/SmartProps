import React from "react";
import { dvpTier, normalizeDvpTeam } from "../lib/dvpCalculator.js";

const n = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const pct = v => v === null ? "—" : v + "%";
const americanImplied = odds => odds > 0 ? 100 / (odds + 100) * 100 : 10000 / (Math.abs(odds) + 100);
const normalize = s => String(s || "").trim().toLowerCase();
const broad = p => ({PG:"G",SG:"G",SF:"F",PF:"F",C:"C"}[String(p || "").toUpperCase()] || String(p || "").toUpperCase());

function summarize(rows, valueOf, line, side, count) {
  const sample = rows.slice(0, count).map(g => n(valueOf(g))).filter(v => v !== null);
  const decided = sample.filter(v => v !== line);
  const wins = decided.filter(v => side === "over" ? v > line : v < line).length;
  return {wins, count:decided.length, pushes:sample.length-decided.length, rate:decided.length ? Math.round(wins/decided.length*100) : null, average:sample.length ? sample.reduce((a,b)=>a+b,0)/sample.length : null};
}

export default function AIAnalysis({ player, opponent, market, marketRows = [], marketValue, quotes = [], positionDefenseRows = [], injury, row }) {
  if (row) {
    const priceGap = n(row.priceGap);
    const rowTier = dvpTier(row.defense?.rank, row.defense?.rankCount);
    const qualified = !!row.assessment?.qualified && rowTier === "soft";
    const decision = qualified && priceGap !== null && priceGap >= 5 ? "OVER" : "PASS";
    const trendLabel=(rank,count,tier)=>tier==="unranked"?"pending ("+(count??0)+"/30)":"#"+rank+"/30 "+tier;
    const dvpReason = rowTier === "unranked"
      ? `DvP rank pending: opponent sample ${row.defense?.sample ?? 0}/10; league coverage ${row.defense?.rankCount ?? 0}/30. No soft-spot label is assigned.`
      : `Opponent DvP is ${rowTier.toUpperCase()} at #${row.defense.rank}/30 (${row.defense.sample} stat games). L20: ${trendLabel(row.defense.rankL20,row.defense.rankCountL20,row.defense.tierL20)}; season: ${trendLabel(row.defense.rankSeason,row.defense.rankCountSeason,row.defense.tierSeason)}.`;
    const reasons = [
      row.windows?.[10]?.count >= 5 ? `L10: ${row.windows[10].hits}/${row.windows[10].count} decided games (${row.windows[10].pct}%).` : "L10 sample is too small.",
      row.windows?.[20]?.count >= 8 ? `L20: ${row.windows[20].hits}/${row.windows[20].count} decided games (${row.windows[20].pct}%).` : "L20 sample is limited.",
      row.l10Average !== null && row.l10Average !== undefined ? `L10 average is ${Number(row.l10Average).toFixed(1)} versus the ${row.line} FanDuel line.` : "L10 average versus line unavailable.",
      row.seasonAverage !== null && row.seasonAverage !== undefined ? `Season average is ${Number(row.seasonAverage).toFixed(1)} versus the line.` : "Season average unavailable.",
      row.odds !== null && row.odds !== undefined ? `Actual FanDuel price ${Number(row.odds)>0?"+"+row.odds:row.odds}; break-even ${row.impliedProbability ?? "—"}%; historical L10 gap ${priceGap===null?"—":(priceGap>0?"+":"")+priceGap+" points"}.` : "FanDuel price unavailable.",
      dvpReason
    ];
    return <div className="pm-market-coverage" style={{marginTop:10,textAlign:"left",borderColor:decision==="OVER"?"#16845f":"#475569"}}>
      <b>✦ AI ANALYSIS · {decision==="OVER"?"OVER CANDIDATE":"PASS"}</b>
      <span>{decision==="OVER" ? "The soft DvP matchup, recent and season production, sample sizes, and actual FanDuel price all clear the evidence gates." : "This prop does not clear every matchup, production, sample-size, and FanDuel price gate. SmartProps will not force an OVER."}</span>
      <span>{reasons.join(" ")}</span>
      <small style={{display:"block",marginTop:5,opacity:.75}}>This card has an actual FanDuel OVER quote. The current recommendation record does not establish an UNDER price; no under wager is suggested without its actual quote.</small>
    </div>;
  }

  const usableQuotes = (quotes || []).filter(q => n(q.line) !== null && n(q.odds) !== null && n(q.odds) !== 0 && ["over","under"].includes(normalize(q.side)));
  const dvpPosition = broad(player?.position);
  const dvpStat = ({points:"points",rebounds:"rebounds",assists:"assists",threes:"points",pts_ast:"points",pts_reb:"points",reb_ast:"rebounds",pts_reb_ast:"points",steals:"steals",blocks:"blocks",turnovers:"turnovers"})[market] || market;
  const dvp = positionDefenseRows.find(r => normalizeDvpTeam(r.team) === normalizeDvpTeam(opponent) && String(r.position || "").toUpperCase() === dvpPosition);
  const rawRank = n(dvp?.[dvpStat + "_allowed_rank_l10"]);
  const rankCount = n(dvp?.[dvpStat + "_allowed_rank_count_l10"]);
  const rank = dvpTier(rawRank, rankCount) === "unranked" ? null : rawRank;
  const dvpBand = dvpTier(rank, rankCount);
  const evaluated = usableQuotes.map(q => {
    const side = normalize(q.side);
    const line = Number(q.line);
    const l10 = summarize(marketRows, marketValue, line, side, 10);
    const l20 = summarize(marketRows, marketValue, line, side, 20);
    const season = summarize(marketRows, marketValue, line, side, marketRows.length);
    const implied = americanImplied(Number(q.odds));
    const gap = l10.rate === null ? null : Number((l10.rate - implied).toFixed(1));
    const edge = season.average === null ? null : side === "over" ? season.average-line : line-season.average;
    const enough = l10.count >= 5 && l20.count >= 8;
    const dvpGate = side !== "over" || dvpBand === "soft";
    const supported = enough && gap !== null && gap >= 5 && edge !== null && edge > 0 && dvpGate;
    return {...q, side, line, l10, l20, season, implied, gap, edge, supported};
  }).sort((a,b) => Number(b.supported)-Number(a.supported) || (b.gap ?? -999)-(a.gap ?? -999));
  const best = evaluated[0];
  const decision = best?.supported ? best.side.toUpperCase() : "PASS";
  const directionText = best ? `${best.side.toUpperCase()} ${best.line} at ${Number(best.odds)>0?"+"+best.odds:best.odds}` : "No verified FanDuel quote";
  const rankText=(value,count)=>dvpTier(value,count)==="unranked"?"pending ("+(count??0)+"/30)":"#"+value+"/30 "+dvpTier(value,count);
  const dvpText = rank === null
    ? `Opponent DvP rank unverified (opponent L10 sample ${dvp?.[dvpStat+"_games_l10"] ?? 0}/10; league coverage ${rankCount ?? 0}/30); no soft-spot label is assigned.`
    : `Opponent DvP is ${dvpBand.toUpperCase()} at L10 rank #${rank}/30 (${dvp?.[dvpStat+"_games_l10"] ?? "—"} stat games). L20: ${rankText(dvp?.[dvpStat+"_allowed_rank_l20"],dvp?.[dvpStat+"_allowed_rank_count_l20"])}; season: ${rankText(dvp?.[dvpStat+"_allowed_rank_season"],dvp?.[dvpStat+"_allowed_rank_count_season"])}.`;
  const reasons = best ? [
    `L10 ${best.side} rate: ${pct(best.l10.rate)} (${best.l10.wins}/${best.l10.count}; ${best.l10.pushes} pushes excluded).`,
    `L20 ${best.side} rate: ${pct(best.l20.rate)} (${best.l20.wins}/${best.l20.count}).`,
    `Season sample average: ${best.season.average === null ? "—" : best.season.average.toFixed(1)} versus line ${best.line}.`,
    `FanDuel implied break-even: ${best.implied.toFixed(1)}%; historical L10 gap: ${best.gap === null ? "—" : (best.gap>0?"+":"")+best.gap+" points"}.`,
    dvpText
  ] : [dvpText];
  const hasUnder = usableQuotes.some(q => normalize(q.side) === "under");
  return <section className="pm-panel" style={{marginTop:14,borderColor:decision==="PASS"?"#475569":"#16845f"}}>
    <div className="pm-panel-head"><div><span className="eyebrow">✦ SMARTPROPS EVIDENCE ENGINE</span><h3>AI Analysis</h3></div><span className="pm-team-pill"> {decision} </span></div>
    <div className="pm-market-coverage"><b>{directionText}</b><span>{best?.supported ? "Historical evidence and price pass the minimum gates. This is an evidence-based lean, not a guarantee." : "PASS — no available quote currently clears all required sample, historical-rate, and average-versus-line checks."}</span></div>
    {best ? <><div className="pm-unified-hitrow" style={{marginTop:10}}><div><small>L10 {best.side.toUpperCase()}</small><b>{pct(best.l10.rate)}</b><span>{best.l10.wins}/{best.l10.count} decided</span></div><div><small>L20 {best.side.toUpperCase()}</small><b>{pct(best.l20.rate)}</b><span>{best.l20.wins}/{best.l20.count} decided</span></div><div><small>FD BREAK-EVEN</small><b>{best.implied.toFixed(1)}%</b><span>Actual posted odds</span></div><div><small>HISTORICAL GAP</small><b>{best.gap===null?"—":(best.gap>0?"+":"")+best.gap+" pts"}</b><span>Not a forecast</span></div></div>
    <ul style={{margin:"12px 0 0",paddingLeft:18}}>{reasons.map((r,i)=><li key={i}>{r}</li>)}<li>{dvpText}{rank===null?"; matchup confidence reduced.":". DvP is contextual, not a projection."}</li>{injury?<li>Injury feed: {injury.status}. {injury.note||""}</li>:<li>No player-specific injury flag was supplied to this analysis.</li>}</ul></> : <p className="court-data-note">No verified line/odds plus sufficient game-log sample is available. {usableQuotes.length===0?"The current FanDuel feed has no usable quote for this market.": "The available history is too thin or does not support either side at its posted price."}</p>}
    {!hasUnder && <p className="court-data-note" style={{marginTop:8}}>The current FanDuel feed does not provide an UNDER quote for this market. SmartProps will not invent an under price or recommend an under wager without one.</p>}
    <p className="court-data-note" style={{marginTop:8}}>Method: an OVER requires a verified 30-team soft DvP rank (#21–#30), at least 5 decided L10 and 8 decided L20 games, L10 and season averages above the exact line, and a historical L10 hit-rate gap of at least 5 percentage points over actual FanDuel break-even. A partial-league rank never counts as a soft spot. Pushes are excluded. Missing data means PASS. Historical rates are not forecasts.</p>
  </section>;
}
