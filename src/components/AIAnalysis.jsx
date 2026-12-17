import React from "react";
import { dvpTier, normalizeDvpTeam } from "../lib/dvpCalculator.js";

const n = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const pct = v => v === null ? "—" : v + "%";
const americanImplied = odds => odds > 0 ? 100 / (odds + 100) * 100 : 10000 / (Math.abs(odds) + 100);
const normalize = s => String(s || "").trim().toLowerCase();
const broad = p => String(p || "").toUpperCase();

function summarize(rows, valueOf, line, side, count) {
  const sample = rows.slice(0, count).map(g => n(valueOf(g))).filter(v => v !== null);
  const decided = sample.filter(v => v !== line);
  const wins = decided.filter(v => side === "over" ? v > line : v < line).length;
  return {wins, count:decided.length, pushes:sample.length-decided.length, rate:decided.length ? Math.round(wins/decided.length*100) : null, average:sample.length ? sample.reduce((a,b)=>a+b,0)/sample.length : null};
}

export default function AIAnalysis({ player, opponent, market, marketRows = [], marketValue, quotes = [], positionDefenseRows = [], injury, row, dvpPosition = "" }) {
  const fmtOdds = odds => Number(odds)>0 ? "+"+odds : String(odds);
  if (row) {
    const priceGap = n(row.priceGap);
    const rowTier = dvpTier(row.defense?.rank, row.defense?.rankCount);
    const qualified = !!row.assessment?.qualified && rowTier === "soft";
    const decision = qualified && priceGap !== null && priceGap >= 5 ? "PLAY" : "PASS";
    const dvpReason = rowTier === "unranked"
      ? "DvP rank pending · "+(row.defense?.rankCount ?? 0)+"/30 teams qualified"
      : "DvP #"+row.defense.rank+"/30 · "+rowTier.toUpperCase();
    const reasons = [
      row.windows?.[10]?.count >= 5 ? "L10 "+row.windows[10].hits+"/"+row.windows[10].count+" ("+row.windows[10].pct+"%)" : "L10 sample limited",
      row.windows?.[20]?.count >= 8 ? "L20 "+row.windows[20].hits+"/"+row.windows[20].count+" ("+row.windows[20].pct+"%)" : "L20 sample limited",
      row.l10Average !== null && row.l10Average !== undefined ? "L10 avg "+Number(row.l10Average).toFixed(1)+" vs "+row.line : "L10 average unavailable",
      row.seasonAverage !== null && row.seasonAverage !== undefined ? "Season avg "+Number(row.seasonAverage).toFixed(1) : "Season average unavailable",
      row.odds !== null && row.odds !== undefined ? "FanDuel "+fmtOdds(row.odds)+" · break-even "+(row.impliedProbability ?? "—")+"% · hit-rate gap "+(priceGap===null?"—":(priceGap>0?"+":"")+priceGap+" pts") : "FanDuel price unavailable",
      dvpReason
    ];
    return <section className="sp-ai-card" style={{marginTop:10}}>
      <header className="sp-ai-head"><div><span className="sp-ai-kicker">SMARTPROPS <i/> ANALYSIS</span><h3>AI Analysis</h3></div><span className={"sp-ai-verdict "+(decision==="PLAY"?"play":"pass")}>{decision}</span></header>
      <div className="sp-ai-summary"><b>{decision==="PLAY"?"Evidence checks passed":"No qualifying edge"}</b><span>{decision==="PLAY"?"This prop clears the current matchup, sample, production and price requirements.":"This prop does not clear every required evidence check. No play is forced."}</span></div>
      <div className="sp-ai-reasons">{reasons.map((item,i)=><span key={i}><b>{["TREND","FORM","L10 AVG","SEASON","PRICE","MATCHUP"][i]}</b>{item}</span>)}</div>
    </section>;
  }

  const usableQuotes = (quotes || []).filter(q => n(q.line) !== null && n(q.odds) !== null && n(q.odds) !== 0 && ["over","under"].includes(normalize(q.side)));
  const dvpPositionKey = broad(dvpPosition);
  const dvpStat = ({points:"points",rebounds:"rebounds",assists:"assists",threes:"points",pts_ast:"points",pts_reb:"points",reb_ast:"rebounds",pts_reb_ast:"points",steals:"steals",blocks:"blocks",turnovers:"turnovers"})[market] || market;
  const dvp = positionDefenseRows.find(r => normalizeDvpTeam(r.team) === normalizeDvpTeam(opponent) && String(r.position || "").toUpperCase() === dvpPositionKey);
  const rawRank = n(dvp?.[dvpStat + "_allowed_rank_l10"]);
  const rankCount = n(dvp?.[dvpStat + "_allowed_rank_count_l10"]);
  const rank = dvpTier(rawRank, rankCount) === "unranked" ? null : rawRank;
  const dvpBand = dvpTier(rank, rankCount);
  const evaluated = usableQuotes.map(q => {
    const side = normalize(q.side), line = Number(q.line);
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
  const directionText = best ? best.side.toUpperCase()+" "+best.line+" · FD "+fmtOdds(best.odds) : "No verified FanDuel quote";
  const rankText=(value,count)=>dvpTier(value,count)==="unranked"?"Pending ("+(count??0)+"/30)":"#"+value+"/30 "+dvpTier(value,count);
  const dvpText = rank === null
    ? "DvP pending · "+(rankCount ?? 0)+"/30 teams meet the minimum sample"
    : "DvP "+dvpBand.toUpperCase()+" · #"+rank+"/30";
  const hasUnder = usableQuotes.some(q => normalize(q.side) === "under");
  const breakEven = best ? best.implied : null;
  const barStyle = value => ({width: Math.max(0,Math.min(100,value ?? 0))+"%"});
  const avgDiff = best?.season.average === null || !best ? null : best.side==="over" ? best.season.average-best.line : best.line-best.season.average;
  const edgeText = best?.gap === null || !best ? "—" : (best.gap>0?"+":"")+best.gap.toFixed(1)+"%";
  const injuryText = injury ? "INJURY · "+(injury.status || "Status available") : "INJURY · No flag";
  return <section className="sp-ai-card">
    <header className="sp-ai-head">
      <div><span className="sp-ai-kicker">SMARTPROPS <i/> ANALYSIS</span><h3>AI Analysis</h3></div>
      <span className={"sp-ai-verdict "+(decision==="PASS"?"pass": "play")}>{decision}</span>
    </header>
    <div className={"sp-ai-summary "+(decision==="PASS"?"is-pass":"is-play")}>
      <div><b>{decision==="PASS"?"No qualifying edge":"Evidence checks passed"}</b><span>{directionText}</span></div>
      <p>{best?.supported ? "The available history, matchup and FanDuel price meet the current evidence requirements." : "No available quote clears every required sample, hit-rate, average-versus-line and matchup check. No play is forced."}</p>
    </div>
    {best ? <>
      <div className="sp-ai-section">
        <div className="sp-ai-section-title"><b>HISTORICAL HIT RATE</b><span>Break-even {best.implied.toFixed(1)}%</span></div>
        {[["L10",best.l10],["L20",best.l20]].map(([label,data])=><div className="sp-ai-rate" key={label}>
          <div><b>{label} {best.side.toUpperCase()}</b><span>{data.wins}/{data.count} decided</span><strong>{pct(data.rate)}</strong></div>
          <div className="sp-ai-track"><i style={barStyle(data.rate)} className={(data.rate??0)>=best.implied?"positive": "negative"}/><em style={{left:best.implied+"%"}}/></div>
        </div>)}
      </div>
      <div className="sp-ai-metrics">
        <div><small>SEASON AVG</small><b>{best.season.average===null?"—":best.season.average.toFixed(1)}</b><span className={avgDiff!==null&&avgDiff>0?"good":"bad"}>{avgDiff===null?"vs line unavailable":(avgDiff>0?"+":"")+avgDiff.toFixed(1)+" vs line"}</span></div>
        <div><small>FD IMPLIED</small><b>{best.implied.toFixed(1)}%</b><span>At {fmtOdds(best.odds)}</span></div>
        <div><small>L10 EDGE</small><b className={best.gap!==null&&best.gap>=0?"good":"bad"}>{edgeText}</b><span>vs break-even</span></div>
      </div>
    </> : <p className="sp-ai-empty">No verified FanDuel quote with enough game-log history is available for this market.</p>}
    <div className="sp-ai-tags">
      <span className={"sp-ai-tag "+(dvpBand==="soft"?"good":dvpBand==="tough"?"bad":"neutral")}>{dvpText}</span>
      <span className="sp-ai-tag neutral">{injuryText}</span>
      {best&&<span className="sp-ai-tag neutral">FD {fmtOdds(best.odds)}</span>}
    </div>
    <div className="sp-ai-takeaway">
      <b>AI TAKEAWAY</b>
      {best ? <ul>
        <li><strong>Trend</strong> L10 {best.l10.wins}/{best.l10.count}; L20 {best.l20.wins}/{best.l20.count} decided games.</li>
        <li><strong>Production</strong> Season average {best.season.average===null?"—":best.season.average.toFixed(1)} against the {best.line} line.</li>
        <li><strong>Matchup</strong> {dvpText}. {rank===null?"No verified 30-team rank; no soft-spot credit is given.":"DvP is context, not a projection."}</li>
        {injury&&<li><strong>Availability</strong> {injury.status}. {injury.note||""}</li>}
      </ul> : <p>{usableQuotes.length===0?"FanDuel has no usable quote for this market.":"The available sample or price does not support a recommendation."} {dvpText}.</p>}
    </div>
  </section>;
}
