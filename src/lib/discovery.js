import { hitRate } from "./analytics.js";
import { dvpTier, normalizeDvpTeam } from "./dvpCalculator.js";

const CORE = {
  player_points: "points", player_points_alternate: "points",
  player_rebounds: "rebounds", player_rebounds_alternate: "rebounds",
  player_assists: "assists", player_assists_alternate: "assists",
  player_threes: "threes", player_threes_alternate: "threes",
  player_three_pointers: "threes", player_three_pointers_alternate: "threes",
};
const normalize = value => String(value || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const num = value => value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;

function eventTeams(event) {
  return { home: event.home_team || "", away: event.away_team || "" };
}
function findPlayer(name, roster, seasonPlayers) {
  const key = normalize(name);
  const rosterPlayer = (roster || []).find(p => normalize(p.name) === key);
  if (!rosterPlayer) return null;
  const seasonPlayer = (seasonPlayers || []).find(p =>
    String(p.player_id) === String(rosterPlayer.id) ||
    (normalize(p.player) === key && String(p.team || "").toLowerCase() === String(rosterPlayer.team || "").toLowerCase())
  );
  return seasonPlayer ? { ...rosterPlayer, ...seasonPlayer, id: rosterPlayer.id } : null;
}
function matchupDefense(opponent, position, market, defenseRows, positionGamesLast5 = 0) {
  // Require stable per-game ESPN listed-position evidence. Never infer a
  // player's historical position from today's roster record.
  if (num(positionGamesLast5) < 3) return null;
  const exactPosition = String(position || "").toUpperCase();
  const row = (defenseRows || []).find(d =>
    normalizeDvpTeam(d.team) === normalizeDvpTeam(opponent) && String(d.position || "").toUpperCase() === exactPosition
  );
  if (!row) return null;
  const rank = num(row[market + "_allowed_rank_l10"]);
  const allowed = num(row[market + "_allowed_l10"]);
  if (allowed === null) return null;
  const rankCount = num(row[market + "_allowed_rank_count_l10"]);
  const sample = num(row[market + "_games_l10"]) || 0;
  const rankL20 = num(row[market + "_allowed_rank_l20"]);
  const rankCountL20 = num(row[market + "_allowed_rank_count_l20"]);
  const rankSeason = num(row[market + "_allowed_rank_season"]);
  const rankCountSeason = num(row[market + "_allowed_rank_count_season"]);
  return { rank, allowed, sample, rankCount, tier: dvpTier(rank, rankCount), rankL20, rankCountL20, tierL20:dvpTier(rankL20,rankCountL20), rankSeason, rankCountSeason, tierSeason:dvpTier(rankSeason,rankCountSeason), position: row.position };
}
function playerShotStrength(player, opponent, roster, shotcharts) {
  const charts = shotcharts?.players || {};
  const playerChart = charts[String(player.player_id)] || Object.values(charts).find(x => normalize(x.name) === normalize(player.player));
  const opponentRoster = (roster || []).find(p => normalize(p.team) === normalize(opponent));
  const opponentCode = opponentRoster?.team_abbreviation || opponentRoster?.abbreviation || "";
  const defenseChart = shotcharts?.teams?.[opponentCode];
  if (!playerChart?.zones?.length || !defenseChart?.zones?.length) return null;
  const defenseZones = new Map(defenseChart.zones.map(z => [String(z.zone).toLowerCase(), z]));
  const shared = playerChart.zones.map(p => {
    const d = defenseZones.get(String(p.zone).toLowerCase());
    if (!d || p.zone === "free_throw" || num(p.attempts) < 8 || num(d.attempts) < 8) return null;
    const playerPps = num(p.points_per_shot), playerExpected = num(p.expected_points_per_shot);
    const allowedPps = num(d.points_per_shot), allowedExpected = num(d.expected_points_per_shot);
    if ([playerPps,playerExpected,allowedPps,allowedExpected].some(v => v === null)) return null;
    return { zone:p.zone, playerPps, playerExpected, allowedPps, allowedExpected,
      playerEdge:playerPps-playerExpected, opponentEdge:allowedPps-allowedExpected,
      attempts:Number(p.attempts), opponentAttempts:Number(d.attempts) };
  }).filter(Boolean);
  if (!shared.length) return null;
  const best = shared.slice().sort((a,b) => (b.playerEdge+b.opponentEdge)-(a.playerEdge+a.opponentEdge))[0];
  const playerTotal = shared.reduce((s,z)=>s+z.attempts,0);
  const weightedPlayerEdge = shared.reduce((s,z)=>s+z.playerEdge*z.attempts,0)/playerTotal;
  return { ...best, weightedEfficiencyEdge:weightedPlayerEdge, attempts:playerTotal, opponentCode };
}

function averageLast(games, market, count) {
  const rows = (games || []).filter(g => num(g?.[market]) !== null).slice().sort((a,b) => {
    const at=Date.parse(a.date||""), bt=Date.parse(b.date||"");
    return Number.isFinite(at)&&Number.isFinite(bt)?bt-at:0;
  }).slice(0,count);
  return rows.length ? rows.reduce((sum,g)=>sum+Number(g[market]),0)/rows.length : null;
}

function assessOpportunity({ defense, windows, l10Average, l20Average, seasonAverage, line, odds, shot }) {
  const l10=windows[10], l20=windows[20];
  const defensiveSample=defense?.sample||0;
  const rankCount=defense?.rankCount??null;
  const tier=defense?dvpTier(defense.rank,rankCount):"unranked";
  const weakness=tier==="soft"?"SOFT_SPOT":tier==="neutral"?"NEUTRAL":tier==="tough"?"TOUGH":"UNVERIFIED";
  const implied=odds>0?100/(odds+100)*100:10000/(Math.abs(odds)+100);
  const priceGap=l10.pct===null?null:Number((l10.pct-implied).toFixed(1));
  const l10Edge=l10Average===null?null:Number((l10Average-line).toFixed(2));
  const seasonEdge=seasonAverage===null?null:Number((seasonAverage-line).toFixed(2));
  const priceAllowed=Number.isFinite(odds)&&odds>=-200&&odds!==0;
  const defenseVerified=!!defense&&defensiveSample>=8&&tier!=="unranked";
  const exploitConfirmed=defenseVerified&&tier==="soft";
  const samplesPass=l10.count>=5&&l20.count>=8;
  const productionPass=l10Edge!==null&&l10Edge>0&&seasonEdge!==null&&seasonEdge>0;
  const pricePass=priceAllowed&&priceGap!==null&&priceGap>=5;
  const playerSupported=samplesPass&&productionPass&&pricePass;
  const shotPoints=shot&&shot.playerEdge>0&&shot.opponentEdge>0?5:0;
  const score=(exploitConfirmed?25:0)+(defenseVerified?Math.min(10,defensiveSample):0)+
    (l10.pct===null?0:Math.min(20,Math.max(0,l10.pct-40)/2))+
    (l20.pct===null?0:Math.min(15,Math.max(0,l20.pct-40)/2))+
    (l10Edge===null?0:Math.min(10,Math.max(0,l10Edge*2)))+
    (seasonEdge===null?0:Math.min(10,Math.max(0,seasonEdge)))+
    (priceGap===null?0:Math.min(10,Math.max(0,priceGap)))+shotPoints;
  let grade="D",label="No qualifying OVER";
  if(!defenseVerified||l10.count<5||l20.count<8||l10Average===null||seasonAverage===null||!Number.isFinite(odds)) {
    grade="N/A"; label="Insufficient evidence";
  } else if(exploitConfirmed&&playerSupported&&score>=75) {grade="A";label="Strong matchup + player + price evidence";}
  else if(exploitConfirmed&&playerSupported&&score>=60) {grade="B";label="Supported OVER candidate";}
  else if(exploitConfirmed&&playerSupported) {grade="C";label="Marginal qualifying OVER";}
  else if(!exploitConfirmed) {grade="D";label="No verified defensive soft spot";}
  else if(!productionPass) {grade="D";label="Recent/season production does not clear line";}
  else if(!pricePass) {grade="D";label="FanDuel price does not clear value threshold";}
  const reasons=[];
  if(defenseVerified) {
    reasons.push(tier==="soft"
      ? `Opponent is a SOFT DvP matchup (L10 rank #${defense.rank}/30; ${defensiveSample} stat games).`
      : `Opponent DvP is ${weakness.toLowerCase()} (L10 rank #${defense.rank}/30; ${defensiveSample} stat games), not a soft spot.`);
    reasons.push(`DvP trend: L20 ${defense.tierL20==="unranked"?"rank pending ("+(defense.rankCountL20??0)+"/30)": "#"+defense.rankL20+"/30 "+defense.tierL20}; season ${defense.tierSeason==="unranked"?"rank pending ("+(defense.rankCountSeason??0)+"/30)": "#"+defense.rankSeason+"/30 "+defense.tierSeason}.`);
  } else reasons.push(defense
    ? defensiveSample < 8
      ? `Opponent DvP sample is only ${defensiveSample}/10 stat games; at least 8 are required before this team can receive a rank.`
      : `DvP league coverage is ${rankCount??0}/30 teams for this stat. Partial-league ranks are withheld; no tier is assigned.`
    : "DvP data is missing; matchup is unverified.");
  reasons.push(`L10 exact-line OVER rate: ${l10.hits}/${l10.count} (${l10.pct??"—"}%); minimum 5 decided games.`);
  reasons.push(`L20 exact-line OVER rate: ${l20.hits}/${l20.count} (${l20.pct??"—"}%); minimum 8 decided games.`);
  reasons.push(l10Average===null?"L10 average unavailable.":`L10 average ${l10Average.toFixed(1)} vs ${line} line (${l10Edge>=0?"+":""}${l10Edge.toFixed(1)}).`);
  reasons.push(seasonAverage===null?"Season average unavailable.":`Season average ${seasonAverage.toFixed(1)} vs ${line} line (${seasonEdge>=0?"+":""}${seasonEdge.toFixed(1)}).`);
  reasons.push(priceGap===null?"FanDuel price comparison unavailable.":`FanDuel ${odds>0?"+"+odds:odds} implies ${implied.toFixed(1)}% break-even; L10 rate gap is ${priceGap>=0?"+":""}${priceGap} points (need +5).`);
  if(!priceAllowed) reasons.push("Price is shorter than -200 or invalid; excluded from qualifying OVERs.");
  if(shot) reasons.push(shot.playerEdge>0&&shot.opponentEdge>0?"Shot-zone fit also supports this matchup.":"Shot-zone evidence is mixed and is not counted as confirmation.");
  return {score:Math.round(score),grade,label,weakness,exploitConfirmed,defenseVerified,playerSupported,pricePass,productionPass,qualified:["A","B","C"].includes(grade),reasons};
}


function injuryForPlayer(injuries, player) {
  const name = normalize(player?.player || player?.name);
  const id = String(player?.player_id || player?.id || "");
  for (const group of injuries || []) for (const item of group.injuries || []) {
    const athlete = item.athlete || {};
    if ((id && String(athlete.id || item.id || "") === id) || (name && normalize(athlete.displayName || athlete.name) === name)) return item;
  }
  return null;
}
function blockedByInjury(item) {
  if (!item) return false;
  const status = String(item.status || "").toLowerCase();
  const fantasy = String(item.details?.fantasyStatus?.abbreviation || "").toLowerCase();
  const fantasyDescription = String(item.details?.fantasyStatus?.description || "").toLowerCase();
  const type = String(item.type?.abbreviation || "").toLowerCase();
  const typeName = String(item.type?.name || "").toLowerCase();
  return /out|doubtful|questionable|day.to.day|game.time|suspend|inactive|injured reserve/.test(status) ||
    ["out","o","d","dd","q","gtd","ofs"].includes(fantasy) ||
    ["out","o","d","dd","q","gtd","ofs"].includes(fantasyDescription) ||
    ["o","d","dd","q"].includes(type) ||
    /injury_status_(out|doubtful|questionable|day_to_day)/.test(typeName);
}

export function buildDiscoveryBoard({ odds, roster = [], seasonPlayers = [], positionDefense = [], playerPositions = {}, shotcharts = {}, injuries = [], selectedTeams = null } = {}) {
  const selected = selectedTeams?.map(normalize);
  const rows = [];
  for (const event of odds?.events || []) {
    const { home, away } = eventTeams(event);
    if (!home || !away || (selected && (!selected.includes(normalize(home)) || !selected.includes(normalize(away))))) continue;
    for (const outcome of event.outcomes || []) {
      const market = CORE[outcome.market] || CORE[outcome.provider_market];
      const line = num(outcome.line), price = num(outcome.odds);
      if (!market || line === null || price === null || String(outcome.side || "Over").toLowerCase() !== "over") continue;
      if (outcome.line_type && String(outcome.line_type).toLowerCase() !== "main") continue;
      const player = findPlayer(outcome.player, roster, seasonPlayers);
      if (!player) continue;
      const injury = injuryForPlayer(injuries, player);
      if (blockedByInjury(injury)) continue;
      const team = player.team;
      const opponent = normalize(team) === normalize(home) ? away : normalize(team) === normalize(away) ? home : "";
      if (!opponent) continue;
      const playerPositionEvidence = playerPositions[String(player.player_id)] || playerPositions[String(player.id)] || null;
      const defense = matchupDefense(opponent, playerPositionEvidence?.position, market, positionDefense, playerPositionEvidence?.position_games_last5);
      const games = player.games || [];
      const windows = Object.fromEntries([5,10,15,20].map(n => [n, hitRate(games, market, line, n)]));
      const seasonAverage = num(player.season_averages?.[market]);
      const l5 = num(player[market + "_l5"]), l10 = num(player[market + "_l10"]);
      const l10Average = l10 ?? averageLast(games, market, 10);
      const l20Average = num(player[market + "_l20"]) ?? averageLast(games, market, 20);
      const formAverage = l10Average ?? l5 ?? seasonAverage;
      const edge = formAverage === null ? null : Number((formAverage - line).toFixed(2));
      const shot = market === "points" ? playerShotStrength(player, opponent, roster, shotcharts) : null;
      const defenseScore = defense ? defense.rank : 0;
      const playerScore = (edge === null ? 0 : Math.max(-5, Math.min(5, edge))) +
        (shot ? Math.max(-1, Math.min(1, shot.weightedEfficiencyEdge * 3)) : 0);
      const lineScore = windows[10].pct === null ? (edge === null ? -99 : edge) : windows[10].pct;
      const assessment = assessOpportunity({ defense, windows, l10Average, l20Average, seasonAverage, line, odds:price, shot });
      const impliedProbability = price > 0 ? 100 / (price + 100) * 100 : 10000 / (Math.abs(price) + 100);
      const historicalRate = windows[10].count >= 5 ? windows[10].pct : null;
      const priceGap = historicalRate === null ? null : Number((historicalRate - impliedProbability).toFixed(1));
      const tier = defense ? dvpTier(defense.rank, defense.rankCount) : "unranked";
      const weaknessLabel = !assessment.defenseVerified ? "DVP RANK UNVERIFIED" : tier === "soft" ? "SOFT SPOT" : tier === "neutral" ? "NEUTRAL" : tier === "tough" ? "TOUGH" : "DVP RANK UNVERIFIED";
      const reasons = [];
      if (defense && dvpTier(defense.rank, defense.rankCount) !== "unranked") reasons.push(`${opponent} ranks #${defense.rank}/30 (${defense.tier}) for ${defense.position} ${market} allowed (${defense.allowed.toFixed(1)} per game; ${defense.sample} qualifying games).`);
      else if (defense) reasons.push(`${opponent} allows ${defense.allowed.toFixed(1)} ${market} per game to ${defense.position}, but the DvP rank is pending (${defense.rankCount ?? 0}/30 teams meet the sample requirement).`);
      else reasons.push(`No verified ${player.position || "position"}-group ${market} defense data is available for ${opponent}; defensive weakness is ungraded.`);
      if (edge !== null) reasons.push(`${player.player} averages ${formAverage.toFixed(1)} ${market} over the recent-form baseline versus the actual ${line} FanDuel over line (${edge >= 0 ? "+" : ""}${edge.toFixed(1)}).`);
      if (windows[10].pct !== null) reasons.push(`L10 cleared this line in ${windows[10].hits} of ${windows[10].count} decided games (${windows[10].pct}%; pushes excluded).`);
      if (shot) reasons.push(`Shot-zone fit: ${shot.zone.replaceAll("_"," ")} — player produces ${shot.playerPps.toFixed(2)} points/shot vs ${shot.playerExpected.toFixed(2)} expected, while ${opponent} allows ${shot.allowedPps.toFixed(2)} vs ${shot.allowedExpected.toFixed(2)} expected (${shot.opponentAttempts} opponent attempts).`);
      rows.push({
        key: `${event.id}-${normalize(outcome.player)}-${outcome.market}-${line}`,
        playerId: String(player.id), player: player.player || player.name, team, position: player.position || "—",
        opponent, matchup: `${away} @ ${home}`, market, line, odds: price, bookmakerLink: event.bookmaker_link || null,
        defense, defenseScore, weaknessLabel, seasonAverage, l5: num(player[market + "_l5"]), l10: num(player[market + "_l10"]),
        l15: num(player[market + "_l15"]), l20: num(player[market + "_l20"]), l10Average, l20Average, edge, windows, shot,
        playerScore, lineScore, assessment, impliedProbability: Number(impliedProbability.toFixed(1)), historicalRate, priceGap, reasons: [...assessment.reasons, ...reasons], sourceUpdatedAt: odds.updated_at || null,
      });
    }
  }
  return rows.sort((a,b) =>
    Number(b.assessment.exploitConfirmed) - Number(a.assessment.exploitConfirmed) ||
    b.assessment.score - a.assessment.score ||
    b.defenseScore - a.defenseScore ||
    b.playerScore - a.playerScore ||
    b.lineScore - a.lineScore
  );
}


function onePerPlayer(rows) {
  const chosen = new Map();
  for (const row of rows) {
    const key = row.market + ":" + normalize(row.player);
    const prior = chosen.get(key);
    if (!prior || row.assessment.score > prior.assessment.score ||
      (row.assessment.score === prior.assessment.score && (row.priceGap ?? -999) > (prior.priceGap ?? -999))) {
      chosen.set(key, row);
    }
  }
  return [...chosen.values()];
}

export function buildBestBets(board, limit = 5) {
  const qualified = onePerPlayer((board || []).filter(row => row.assessment?.qualified));
  const byMarket = market => qualified
    .filter(row => row.market === market)
    .sort((a, b) => b.assessment.score - a.assessment.score ||
      (b.priceGap ?? -999) - (a.priceGap ?? -999) ||
      (b.defense?.rank ?? 0) - (a.defense?.rank ?? 0))
    .slice(0, limit);
  const mismatches = qualified
    .filter(row => row.assessment.exploitConfirmed && row.defense && dvpTier(row.defense.rank, row.defense.rankCount) === "soft" && row.defense.rank >= 26)
    .sort((a, b) => (b.defense.rank - a.defense.rank) ||
      b.assessment.score - a.assessment.score ||
      (b.priceGap ?? -999) - (a.priceGap ?? -999))
    .slice(0, limit);
  return {
    points: byMarket("points"),
    rebounds: byMarket("rebounds"),
    assists: byMarket("assists"),
    mismatches,
    qualifiedCount: qualified.length
  };
}
