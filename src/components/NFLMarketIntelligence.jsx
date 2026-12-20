import { useMemo } from "react";
import { Activity, Cloud, TrendingUp, Shield, Users, Clock3, Target, AlertTriangle } from "lucide-react";

const norm = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const pct = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : (Math.abs(Number(value)) <= 1 ? Number(value) * 100 : Number(value));
const implied = odds => {
  const n = Number(odds);
  if (!Number.isFinite(n) || n === 0) return null;
  return n > 0 ? 100 / (n + 100) : Math.abs(n) / (Math.abs(n) + 100);
};
const fmtPct = value => value == null ? "—" : value.toFixed(1) + "%";
const fmt = value => value == null || !Number.isFinite(Number(value)) ? "—" : Number(value).toFixed(1);
const pill = (label, color) => <span style={{fontSize:9,fontWeight:800,letterSpacing:".08em",padding:"5px 7px",borderRadius:5,border:"1px solid "+color+"55",color,background:color+"12",whiteSpace:"nowrap"}}>{label}</span>;

function Stat({label,value,note}) {
  return <div style={{background:"#0a111b",border:"1px solid #253448",borderRadius:8,padding:"11px 12px",minWidth:0}}>
    <div style={{fontSize:9,color:"#8293a8",letterSpacing:".12em",fontWeight:800}}>{label}</div>
    <div style={{fontSize:21,fontWeight:850,color:"#e8eef7",marginTop:5}}>{value}</div>
    <div style={{fontSize:9,color:"#8293a8",marginTop:4,lineHeight:1.5}}>{note}</div>
  </div>;
}

export default function NFLMarketIntelligence({ data, propData, injuryData, games = [], weatherByGame = {}, player = null }) {
  const players = data?.players || [];
  const propEvents = propData?.events || [];
  const injuryPlayers = injuryData?.players || [];
  const fresh = (stamp, hours) => Boolean(stamp && Number.isFinite(Date.parse(stamp)) && Date.now() - Date.parse(stamp) <= hours * 3600000);
  const rosterFresh = fresh(data?.meta?.currentRosterUpdatedAt || data?.meta?.generatedAt, 48);
  const injuryFresh = fresh(injuryData?.meta?.updatedAt, 6);
  const fdEvents = propEvents.filter(event => event.bookmaker === "FanDuel" && event.outcomes?.length);
  const pairedMarkets = useMemo(() => {
    const rows = [];
    for (const event of propEvents) {
      const groups = new Map();
      for (const outcome of event.outcomes || []) {
        if (!["Over","Under"].includes(String(outcome.side || "").trim())) continue;
        const key = [norm(outcome.player), outcome.market, Number(outcome.line)].join("|");
        if (!groups.has(key)) groups.set(key, {});
        groups.get(key)[String(outcome.side).toLowerCase()] = outcome;
      }
      for (const pair of groups.values()) {
        if (!pair.over || !pair.under) continue;
        const overP = implied(pair.over.odds), underP = implied(pair.under.odds);
        if (overP == null || underP == null || overP + underP <= 0) continue;
        rows.push({
          player:pair.over.player, market:pair.over.market, line:pair.over.line,
          overOdds:pair.over.odds, underOdds:pair.under.odds,
          fairOver:overP/(overP+underP)*100, fairUnder:underP/(overP+underP)*100,
          bookmaker:event.bookmaker || "Unknown", game:event.awayTeam + " @ " + event.homeTeam
        });
      }
    }
    return rows;
  }, [propEvents]);
  const selectedName = player?.player || "";
  const visibleMarkets = selectedName ? pairedMarkets.filter(row => norm(row.player) === norm(selectedName)) : pairedMarkets;
  const visiblePropEvents = selectedName ? propEvents.filter(event => (event.outcomes || []).some(outcome => norm(outcome.player) === norm(selectedName))) : propEvents;
  const opportunityRows = useMemo(() => players.filter(item => !selectedName || norm(item.player) === norm(selectedName)).map(player => {
    const l3 = player.windows?.L3 || {};
    const l5 = player.windows?.L5 || {};
    const isBack = ["RB","FB"].includes(String(player.position).toUpperCase());
    const share = pct(isBack ? l3.touchShare : l3.targetShare);
    const volume = isBack ? l5.rushingAttempts : l5.targets;
    return { player:player.player, position:player.position, team:player.team, share, shareLabel:isBack?"L3 touch share":"L3 target share", volume, volumeLabel:isBack?"L5 carries / game":"L5 targets / game" };
  }).filter(row => row.share != null || row.volume != null)
    .sort((a,b) => (b.share ?? -1) - (a.share ?? -1)).slice(0,8), [players, selectedName]);
  const sharpBookCount = new Set(visiblePropEvents.flatMap(event => (event.bookmakers || []).map(book => book.title || book.key).filter(Boolean))).size;
  const hasMultiBook = sharpBookCount > 1;
  const routeCount = players.filter(p => p.windows?.L3?.routeParticipation != null && Number.isFinite(Number(p.windows.L3.routeParticipation))).length;
  const snapCount = players.filter(p => p.windows?.L3?.snapShare != null && Number.isFinite(Number(p.windows.L3.snapShare))).length;
  const spreadGames = games.filter(game => Number.isFinite(Number(game.odds?.homeSpread)) || Number.isFinite(Number(game.odds?.awaySpread)));
  const weatherCount = games.filter(game => weatherByGame[String(game.id)] && !weatherByGame[String(game.id)].error).length;
  const cards = [
    {n:"01",title:"No-vig fair probability",state:visibleMarkets.length?"CALCULATED":"NO TWO-SIDED QUOTES",color:visibleMarkets.length?"#55d6a4":"#e5ad55",detail:visibleMarkets.length?visibleMarkets.length+" matched Over/Under prices at identical player, market and line.":"Requires both Over and Under prices at the same line. No probability is invented."},
    {n:"02",title:"Sharp-book line comparison",state:hasMultiBook?"MULTI-BOOK DATA":"FANDUEL ONLY",color:hasMultiBook?"#55d6a4":"#e5ad55",detail:hasMultiBook?"Multiple bookmakers appear in the current prop snapshot.":"Current NFL player-prop collector stores FanDuel only; Pinnacle / Circa comparison is not connected."},
    {n:"03",title:"Injury / on-off usage",state:injuryFresh?"INJURY FEED FRESH":"INJURY FEED STALE",color:injuryFresh?"#55d6a4":"#ef7373",detail:injuryPlayers.length+" player injury records. Player-level teammate-absence on/off splits are not yet collected."},
    {n:"04",title:"Snap / route participation",state:(snapCount+routeCount)?"PARTIAL COVERAGE":"NOT IN FEED",color:(snapCount+routeCount)?"#e5ad55":"#e5ad55",detail:"Snap share: "+snapCount+" players · Route participation: "+routeCount+" players. Box-score-derived shares are not substitutes for snap/route tracking."},
    {n:"05",title:"Line movement / steam",state:"HISTORY NOT STORED",color:"#e5ad55",detail:"The current snapshot records latest prices, not timestamped multi-book price history. Steam detection is therefore disabled."},
    {n:"06",title:"Matching-line juice comparison",state:hasMultiBook?"CHECK DATA COVERAGE":"FANDUEL ONLY",color:"#e5ad55",detail:"Requires the same player, market and line across multiple books. A single-book price cannot prove a juice edge."},
    {n:"07",title:"Underlying opportunity",state:opportunityRows.length?"PARTIAL DATA":"NO ROLE DATA",color:opportunityRows.length?"#55d6a4":"#e5ad55",detail:"L3 target/touch share and L5 target/carry volume are available where ESPN box-score data supports them. Red-zone / first-read / air-yard data is not connected."},
    {n:"08",title:"Spread / game-script risk",state:spreadGames.length?"SPREAD AVAILABLE":"NO VERIFIED SPREAD",color:spreadGames.length?"#55d6a4":"#e5ad55",detail:spreadGames.length+" of "+games.length+" visible games have a spread. Player-level script sensitivity is not yet modeled."},
    {n:"09",title:"Opponent defense / pace",state:(data?.defenses||[]).length?"DVP AVAILABLE":"NO DEFENSE DATA",color:(data?.defenses||[]).length?"#55d6a4":"#e5ad55",detail:"Position-based defensive allowances are available. Opponent pace / play-volume and EPA matchup adjustments are not yet connected."},
    {n:"10",title:"Fatigue / weather",state:weatherCount?"WEATHER PARTIAL":"WEATHER UNAVAILABLE",color:weatherCount?"#e5ad55":"#e5ad55",detail:weatherCount+" visible games have a forecast. Rest-day / travel fatigue adjustments are not yet modeled."}
  ];
  return <section className="nfl-section" style={{border:"1px solid #29405a",background:"linear-gradient(145deg,#0d1928,#0b121d)"}}>
    <div className="nfl-section-head">
      <div><div className="eyebrow">PLAYER PROP VALUE · DATA AUDIT</div><h3>{selectedName ? selectedName + " · Market & opportunity intelligence" : "Market & opportunity intelligence"}</h3></div>
      {pill("10 EDGE CHECKS", "#7dd3fc")}
    </div>
    <p className="nfl-intro">This panel separates live evidence from missing feeds. A metric marked unavailable is excluded from edge grading; SmartProps will not fill gaps with estimated odds or invented participation.</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:9,margin:"13px 0"}}>
      <Stat label="FANDUEL PROP GAMES" value={(player ? visiblePropEvents.filter(event => event.bookmaker === "FanDuel").length : fdEvents.length)+"/"+(player ? visiblePropEvents.length : propEvents.length)} note="Events with captured FanDuel player prices"/>
      <Stat label="NO-VIG PAIRS" value={pairedMarkets.length} note="Matched Over + Under at the exact same line"/>
      <Stat label="INJURY RECORDS" value={injuryPlayers.length} note={injuryFresh?"Feed updated within 6 hours":"Feed is stale or timestamp missing"}/>
      <Stat label="ROSTER SNAPSHOT" value={rosterFresh?"FRESH":"UNVERIFIED"} note={data?.meta?.currentRosterUpdatedAt ? "Updated "+new Date(data.meta.currentRosterUpdatedAt).toLocaleString("en-CA",{timeZone:"America/Toronto"}) : "No dedicated roster timestamp"}/>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8}}>
      {cards.map(card=><div key={card.n} style={{display:"grid",gridTemplateColumns:"27px minmax(0,1fr) auto",gap:8,alignItems:"start",padding:"11px 10px",border:"1px solid #233448",borderRadius:7,background:"#0a111b"}}>
        <span style={{font:"10px 'DM Mono',monospace",color:"#6f8299",paddingTop:2}}>{card.n}</span>
        <div style={{minWidth:0}}><div style={{fontSize:11,fontWeight:800,color:"#e5edf7"}}>{card.title}</div><div style={{fontSize:9,color:"#8192a8",lineHeight:1.5,marginTop:4}}>{card.detail}</div></div>
        {pill(card.state,card.color)}
      </div>)}
    </div>
    {visibleMarkets.length>0&&<div style={{marginTop:13,border:"1px solid #25364a",borderRadius:7,overflow:"hidden"}}>
      <div style={{padding:"10px 12px",background:"#101c2a",fontSize:10,fontWeight:900,letterSpacing:".1em",color:"#a9bacd"}}>MATCHED NO-VIG PRICES · {visibleMarkets.length} AVAILABLE</div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",minWidth:560,borderCollapse:"collapse",fontSize:10}}><thead><tr>{["PLAYER / MARKET","LINE","OVER ODDS","UNDER ODDS","FAIR OVER","FAIR UNDER"].map(label=><th key={label} style={{textAlign:"left",padding:9,color:"#8496ab",fontSize:8,letterSpacing:".08em"}}>{label}</th>)}</tr></thead><tbody>{visibleMarkets.slice(0,12).map((row,i)=><tr key={row.player+row.market+row.line+i}><td style={{padding:9,borderTop:"1px solid #1d2a3a",color:"#e6edf6"}}>{row.player}<div style={{color:"#8192a8",fontSize:9}}>{row.market}</div></td><td style={{padding:9,borderTop:"1px solid #1d2a3a"}}>{row.line}</td><td style={{padding:9,borderTop:"1px solid #1d2a3a"}}>{row.overOdds>0?"+"+row.overOdds:row.overOdds}</td><td style={{padding:9,borderTop:"1px solid #1d2a3a"}}>{row.underOdds>0?"+"+row.underOdds:row.underOdds}</td><td style={{padding:9,borderTop:"1px solid #1d2a3a",color:"#55d6a4",fontWeight:800}}>{fmtPct(row.fairOver)}</td><td style={{padding:9,borderTop:"1px solid #1d2a3a",color:"#55d6a4",fontWeight:800}}>{fmtPct(row.fairUnder)}</td></tr>)}</tbody></table></div>
      <div style={{padding:"8px 12px",fontSize:9,color:"#8192a8"}}>These are de-vigged FanDuel prices, not sharp-market probabilities and not +EV by themselves. +EV requires an independently calibrated projection probability and the actual entry payout.</div>
    </div>}
    {opportunityRows.length>0&&<div style={{marginTop:13,border:"1px solid #25364a",borderRadius:7,overflow:"hidden"}}>
      <div style={{padding:"10px 12px",background:"#101c2a",fontSize:10,fontWeight:900,letterSpacing:".1em",color:"#a9bacd"}}>PLAYER OPPORTUNITY SNAPSHOT · AVAILABLE SAMPLE</div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",minWidth:440,borderCollapse:"collapse",fontSize:10}}><thead><tr>{["PLAYER","POS","TEAM","L3 SHARE","L5 VOLUME"].map(label=><th key={label} style={{textAlign:"left",padding:9,color:"#8496ab",fontSize:8,letterSpacing:".08em"}}>{label}</th>)}</tr></thead><tbody>{opportunityRows.map(row=><tr key={row.player}><td style={{padding:9,borderTop:"1px solid #1d2a3a",color:"#e6edf6",fontWeight:700}}>{row.player}</td><td style={{padding:9,borderTop:"1px solid #1d2a3a"}}>{row.position}</td><td style={{padding:9,borderTop:"1px solid #1d2a3a"}}>{row.team}</td><td style={{padding:9,borderTop:"1px solid #1d2a3a"}}>{row.share==null?"—":fmt(row.share)+"%"}<div style={{color:"#8192a8",fontSize:8}}>{row.shareLabel}</div></td><td style={{padding:9,borderTop:"1px solid #1d2a3a"}}>{fmt(row.volume)}<div style={{color:"#8192a8",fontSize:8}}>{row.volumeLabel}</div></td></tr>)}</tbody></table></div>
    </div>}
  </section>;
}
