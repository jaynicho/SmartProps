import { hitRate } from "./analytics.js";

const CORE = {
  player_points: "points", player_points_alternate: "points",
  player_rebounds: "rebounds", player_rebounds_alternate: "rebounds",
  player_assists: "assists", player_assists_alternate: "assists",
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
function matchupDefense(opponent, position, market, defenseRows) {
  const row = (defenseRows || []).find(d =>
    normalize(d.team) === normalize(opponent) && String(d.position || "").toUpperCase() === String(position || "").toUpperCase()
  );
  if (!row) return null;
  const rank = num(row[market + "_allowed_rank_l10"]);
  const allowed = num(row[market + "_allowed_l10"]);
  if (rank === null || allowed === null) return null;
  return { rank, allowed, sample: num(row.games_sampled) || 0, rankCount: num(row[market + "_allowed_rank_count_l10"]) || 30, position: row.position };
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

function assessOpportunity({ defense, windows, edge, seasonAverage, line, shot }) {
  const l10 = windows[10], l20 = windows[20];
  const defensiveSample = defense?.sample || 0;
  const softFloor = defense ? Math.max(1, defense.rankCount - 9) : 99;
  const toughCeiling = defense ? Math.min(10, Math.max(1, Math.ceil(defense.rankCount / 3))) : 0;
  const weakness = !defense ? null : defense.rank >= softFloor && defense.rankCount - defense.rank < 5 ? "ELITE_SOFT_SPOT" : defense.rank >= softFloor ? "SOFT_SPOT" : defense.rank >= Math.max(1, softFloor - 5) ? "MILD_EDGE" : "NO_CLEAR_WEAKNESS";
  const defensePoints = !defense ? 0 : defense.rank >= softFloor && defense.rankCount - defense.rank < 5 ? 30 : defense.rank >= softFloor ? 24 : defense.rank >= Math.max(1, softFloor - 5) ? 12 : 0;
  const samplePoints = !defense ? 0 : defensiveSample >= 15 ? 10 : defensiveSample >= 10 ? 7 : defensiveSample >= 5 ? 3 : 0;
  const hitPoints = l10.pct === null ? 0 : l10.pct >= 70 ? 20 : l10.pct >= 60 ? 16 : l10.pct >= 50 ? 12 : l10.pct >= 40 ? 6 : 0;
  const longerHitPoints = l20.pct === null ? 0 : l20.pct >= 65 ? 15 : l20.pct >= 55 ? 11 : l20.pct >= 50 ? 7 : l20.pct >= 40 ? 3 : 0;
  const edgePoints = edge === null ? 0 : edge >= 4 ? 15 : edge >= 2 ? 12 : edge >= 0.5 ? 8 : edge >= 0 ? 4 : 0;
  const shotPoints = shot && shot.playerEdge > 0 && shot.opponentEdge > 0 ? 10 : shot && (shot.playerEdge > 0 || shot.opponentEdge > 0) ? 4 : 0;
  const score = defensePoints + samplePoints + hitPoints + longerHitPoints + edgePoints + shotPoints;
  const defenseVerified = !!defense && defensiveSample >= 5;
  const exploitConfirmed = defenseVerified && defense.rank >= softFloor;
  const playerSupported = l10.count >= 5 && (l20.count >= 10 || edge !== null);
  let grade = "D";
  let label = "Weak evidence";
  if (!defenseVerified || l10.count < 5) { grade = "N/A"; label = "Insufficient evidence"; }
  else if (exploitConfirmed && playerSupported && score >= 75) { grade = "A"; label = "Strong matchup + player fit"; }
  else if (exploitConfirmed && playerSupported && score >= 60) { grade = "B"; label = "Good matchup + player fit"; }
  else if (exploitConfirmed && playerSupported && score >= 45) { grade = "C"; label = "Some supporting evidence"; }
  else if (!exploitConfirmed) { grade = "D"; label = "No verified defensive soft spot"; }
  const reasons = [];
  if (defenseVerified) reasons.push(defense.rank >= softFloor
    ? `Opponent is a verified soft spot (rank #${defense.rank} of ${defense.rankCount}; ${defensiveSample} games).`
    : `Opponent is not in the weakest defensive tier (rank #${defense.rank} of ${defense.rankCount}; ${defensiveSample} games).`);
  else reasons.push("Defensive weakness is not verified with a sufficient sample.");
  if (l10.count >= 5) reasons.push(`L10 over hit rate: ${l10.hits}/${l10.count} (${l10.pct}%).`);
  else reasons.push("Fewer than five decided L10 games; recent hit-rate evidence is limited.");
  if (l20.count >= 10) reasons.push(`L20 over hit rate: ${l20.hits}/${l20.count} (${l20.pct}%).`);
  if (edge !== null) reasons.push(`Recent average is ${edge >= 0 ? "+" : ""}${edge.toFixed(1)} versus the line.`);
  if (shot) reasons.push(shot.playerEdge > 0 && shot.opponentEdge > 0
    ? `Player efficiency and opponent allowance both support the ${shot.zone.replaceAll("_"," ")} zone.`
    : "Shot-zone evidence is mixed; it does not independently confirm an advantage.");
  return { score, grade, label, weakness, exploitConfirmed, defenseVerified, playerSupported, qualified: ["A","B","C"].includes(grade), reasons };
}


export function buildDiscoveryBoard({ odds, roster = [], seasonPlayers = [], positionDefense = [], shotcharts = {}, selectedTeams = null } = {}) {
  const selected = selectedTeams?.map(normalize);
  const rows = [];
  for (const event of odds?.events || []) {
    const { home, away } = eventTeams(event);
    if (!home || !away || (selected && (!selected.includes(normalize(home)) || !selected.includes(normalize(away))))) continue;
    for (const outcome of event.outcomes || []) {
      const market = CORE[outcome.market] || CORE[outcome.provider_market];
      const line = num(outcome.line), price = num(outcome.odds);
      if (!market || line === null || price === null || String(outcome.side || "Over").toLowerCase() !== "over") continue;
      const player = findPlayer(outcome.player, roster, seasonPlayers);
      if (!player) continue;
      const team = player.team;
      const opponent = normalize(team) === normalize(home) ? away : normalize(team) === normalize(away) ? home : "";
      if (!opponent) continue;
      const defense = matchupDefense(opponent, player.position, market, positionDefense);
      const games = player.games || [];
      const windows = Object.fromEntries([5,10,15,20].map(n => [n, hitRate(games, market, line, n)]));
      const seasonAverage = num(player.season_averages?.[market]);
      const l5 = num(player[market + "_l5"]), l10 = num(player[market + "_l10"]);
      const formAverage = l10 ?? l5 ?? seasonAverage;
      const edge = formAverage === null ? null : Number((formAverage - line).toFixed(2));
      const shot = market === "points" ? playerShotStrength(player, opponent, roster, shotcharts) : null;
      const defenseScore = defense ? 31 - defense.rank : 0;
      const playerScore = (edge === null ? 0 : Math.max(-5, Math.min(5, edge))) +
        (shot ? Math.max(-1, Math.min(1, shot.weightedEfficiencyEdge * 3)) : 0);
      const lineScore = windows[10].pct === null ? (edge === null ? -99 : edge) : windows[10].pct;
      const assessment = assessOpportunity({ defense, windows, edge, seasonAverage, line, shot });
      const impliedProbability = price > 0 ? 100 / (price + 100) * 100 : 10000 / (Math.abs(price) + 100);
      const historicalRate = windows[10].count >= 5 ? windows[10].pct : null;
      const priceGap = historicalRate === null ? null : Number((historicalRate - impliedProbability).toFixed(1));
      const softFloor = defense ? Math.max(1, defense.rankCount - 9) : 99;
      const weaknessLabel = !defense ? "DEFENSE DATA MISSING" : defense.rank >= softFloor ? "SOFT SPOT" : defense.rank <= Math.min(10, Math.ceil(defense.rankCount/3)) ? "TOUGH" : "MIDDLE";
      const reasons = [];
      if (defense) reasons.push(`${opponent} ranks #${defense.rank} of ${positionDefense.filter(d => d.position === player.position && num(d[market + "_allowed_rank_l10"]) !== null).length || 30} in ${player.position} ${market} allowed (${defense.allowed.toFixed(1)} per game, ${defense.sample} games).`);
      else reasons.push(`No verified ${player.position || "position"}-specific ${market} defense rank is available for ${opponent}; defensive weakness is ungraded.`);
      if (edge !== null) reasons.push(`${player.player} averages ${formAverage.toFixed(1)} ${market} over the recent-form baseline versus the actual ${line} FanDuel over line (${edge >= 0 ? "+" : ""}${edge.toFixed(1)}).`);
      if (windows[10].pct !== null) reasons.push(`L10 cleared this line in ${windows[10].hits} of ${windows[10].count} decided games (${windows[10].pct}%; pushes excluded).`);
      if (shot) reasons.push(`Shot-zone fit: ${shot.zone.replaceAll("_"," ")} — player produces ${shot.playerPps.toFixed(2)} points/shot vs ${shot.playerExpected.toFixed(2)} expected, while ${opponent} allows ${shot.allowedPps.toFixed(2)} vs ${shot.allowedExpected.toFixed(2)} expected (${shot.opponentAttempts} opponent attempts).`);
      rows.push({
        key: `${event.id}-${normalize(outcome.player)}-${outcome.market}-${line}`,
        playerId: String(player.id), player: player.player || player.name, team, position: player.position || "—",
        opponent, matchup: `${away} @ ${home}`, market, line, odds: price, bookmakerLink: event.bookmaker_link || null,
        defense, defenseScore, weaknessLabel, seasonAverage, l5: num(player[market + "_l5"]), l10: num(player[market + "_l10"]),
        l15: num(player[market + "_l15"]), l20: num(player[market + "_l20"]), edge, windows, shot,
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
    .filter(row => row.assessment.exploitConfirmed && row.defense && row.defense.rank >= row.defense.rankCount - 4)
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
