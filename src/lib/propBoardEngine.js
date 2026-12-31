import { hitRate } from "./analytics.js";
import { buildMatchupZoneRows, summarizeMatchupZones } from "./matchupEngine.js";

const MARKET_KEYS = {
  player_points: "points",
  player_rebounds: "rebounds",
  player_assists: "assists",
};
const WINDOW_WEIGHTS = { 5: 0.15, 10: 0.35, 15: 0.25, 20: 0.25 };
const num = value => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) ? Number(value) : null;
const norm = value => String(value || "").trim().toLowerCase();
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const teamCode = code => ({ SA: "SAS", GS: "GSW", NO: "NOP", NY: "NYK", UTAH: "UTA", WSH: "WAS" })[code] || code;

function injuryIndex(feed) {
  const result = new Map();
  for (const team of feed?.items || []) {
    for (const injury of team.injuries || []) {
      const name = norm(injury.athlete?.displayName);
      if (name) result.set(name, {
        status: injury.status || injury.type?.description || "Status unavailable",
        note: injury.shortComment || injury.longComment || "",
      });
    }
  }
  return result;
}

function findChart(charts, player) {
  if (!charts || !player) return null;
  return charts.players?.[String(player.player_id)]
    || Object.values(charts.players || {}).find(row => norm(row.name) === norm(player.player));
}

function findTeamChart(charts, code, teamName) {
  if (!charts) return null;
  return charts.teams?.[code]
    || Object.values(charts.teams || {}).find(row =>
      norm(row.team) === norm(teamName) || String(row.team || "").toUpperCase() === String(code || "").toUpperCase()
    );
}

function hitWindows(games, market, line) {
  return Object.fromEntries([5, 10, 15, 20].map(window => [
    "l" + window,
    hitRate(games, market, line, window),
  ]));
}

function weightedHitRate(windows) {
  let weighted = 0;
  let weights = 0;
  for (const [window, weight] of Object.entries(WINDOW_WEIGHTS)) {
    const result = windows["l" + window];
    if (result?.pct !== null && result?.pct !== undefined && result.count > 0) {
      weighted += result.pct * weight;
      weights += weight;
    }
  }
  return weights ? weighted / weights : null;
}

function defensiveRead(row, market, position) {
  const rank = num(row?.[market + "_allowed_rank_l10"]);
  const allowed = num(row?.[market + "_allowed_l10"]);
  const games = num(row?.games_sampled);
  if (rank === null) return {
    rank: null, allowed, games,
    label: "DEFENSE RANK UNAVAILABLE",
    explanation: "No verified opponent-versus-position rank is available; SmartProp will not invent a defensive weakness.",
  };
  const label = rank <= 5 ? "ELITE DEFENSE" : rank <= 10 ? "TOUGH" : rank <= 20 ? "NEUTRAL" : rank <= 25 ? "SOFT SPOT" : "MAJOR SOFT SPOT";
  const explanation = rank >= 21
    ? `${row.team} ranks #${rank}/30 for production allowed to ${position}s in ${market} over ${games ?? "an unreported"} games, allowing ${allowed ?? "an unavailable"} per game. This is a top-10 positional weakness.`
    : rank <= 10
      ? `${row.team} ranks #${rank}/30 against ${position}s in ${market}; this is a top-10 defensive matchup, not a soft spot.`
      : `${row.team} ranks #${rank}/30 against ${position}s in ${market}; this is a neutral range, not a top-10 weakness.`;
  return { rank, allowed, games, label, explanation };
}

export function buildRankedPropBoard({
  odds,
  feeds,
  selectedTeams = null,
  market = "points",
  shotcharts = null,
  leagueDefense = null,
}) {
  const roster = feeds?.rosters?.players || [];
  const season = feeds?.season_gamelogs?.players || [];
  const seasonById = new Map(season.map(row => [String(row.player_id), row]));
  const rosterByNameTeam = new Map(roster.map(row => [norm(row.name) + "|" + norm(row.team), row]));
  const injuries = injuryIndex(feeds?.injuries);
  const positional = feeds?.position_defense?.teams || [];
  const selected = selectedTeams?.map(norm) || null;

  const candidates = (odds?.events || [])
    .filter(event => !selected || (selected.includes(norm(event.home_team)) && selected.includes(norm(event.away_team))))
    .flatMap(event => (event.outcomes || []).map((outcome, index) => {
      const stat = MARKET_KEYS[outcome.provider_market || outcome.market];
      if (!stat || stat !== market || String(outcome.side || "").toLowerCase() !== "over") return null;
      if (num(outcome.line) === null || num(outcome.odds) === null || Number(outcome.odds) === 0) return null;

      const playerRoster = rosterByNameTeam.get(norm(outcome.player) + "|" + norm(event.home_team))
        || rosterByNameTeam.get(norm(outcome.player) + "|" + norm(event.away_team));
      if (!playerRoster) return null;
      const player = seasonById.get(String(playerRoster.id ?? playerRoster.player_id))
        || season.find(row => norm(row.player) === norm(playerRoster.name) && norm(row.team) === norm(playerRoster.team));
      if (!player || !Array.isArray(player.games) || !player.games.length) return null;

      const playerTeam = playerRoster.team;
      const opponent = norm(playerTeam) === norm(event.home_team) ? event.away_team : event.home_team;
      const opponentRow = positional.find(row => norm(row.team) === norm(opponent) && row.position === playerRoster.position);
      const defense = defensiveRead(opponentRow, stat, playerRoster.position || "position-group");
      const line = Number(outcome.line);
      const oddsValue = Number(outcome.odds);
      const windows = hitWindows(player.games, stat, line);
      const weightedHit = weightedHitRate(windows);
      const averages = Object.fromEntries([5, 10, 15, 20].map(n => ["l" + n, num(player[stat + "_l" + n])]));
      const edgeL10 = averages.l10 === null ? null : averages.l10 - line;
      const availability = injuries.get(norm(player.player)) || null;
      const status = norm(availability?.status);
      const isOut = status === "out" || status.includes("out -") || status.includes("inactive") || status.includes("injured reserve") || status === "suspended";
      const injuryRisk = status.includes("questionable") || status.includes("doubtful") ? 1 : status.includes("probable") ? 0.25 : 0;
      const sample = windows.l10.sample || windows.l10.count || 0;
      const priceEligible = oddsValue >= -180;

      let zoneSummary = null;
      if (stat === "points") {
        const opponentRoster = roster.find(row => norm(row.team) === norm(opponent));
        const opponentCode = teamCode(opponentRoster?.team_abbreviation);
        const playerChart = findChart(shotcharts, player);
        const defenseChart = findTeamChart(shotcharts, opponentCode, opponent);
        if (playerChart && defenseChart && leagueDefense) {
          const zoneRows = buildMatchupZoneRows({
            playerChart, defenseChart, leagueDefense, opponentCode,
          });
          zoneSummary = summarizeMatchupZones(zoneRows);
        }
      }

      const hitScore = weightedHit === null ? 0 : (weightedHit - 50) * 0.35;
      const trendScore = edgeL10 === null ? 0 : clamp((edgeL10 / Math.max(line, 5)) * 100, -15, 15) * 0.7;
      const defenseScore = defense.rank === null ? 0
        : defense.rank >= 21 ? (defense.rank - 20) * 1.5
        : defense.rank <= 10 ? -(11 - defense.rank) * 1.1
        : 0;
      const zoneBonus = zoneSummary?.best ? 5 : 0;
      const score = clamp(50 + hitScore + trendScore + defenseScore + zoneBonus - injuryRisk * 12, 0, 100);
      const strongFit = !isOut && !injuryRisk && priceEligible && defense.rank !== null && defense.rank >= 21
        && windows.l10.count >= 5 && windows.l10.pct >= 60 && edgeL10 !== null && edgeL10 > 0;
      const watchlist = !isOut && !injuryRisk && priceEligible && defense.rank !== null && defense.rank >= 21
        && windows.l10.count >= 5 && windows.l10.pct >= 50;
      const grade = strongFit ? "STRONG MATCHUP FIT" : watchlist ? "WATCHLIST" : defense.rank !== null && defense.rank <= 5 ? "DEFENSIVE WARNING" : "NO CLEAR EDGE";

      return {
        key: String(event.id) + "-" + index,
        playerId: String(playerRoster.id ?? playerRoster.player_id),
        player: player.player,
        team: playerTeam,
        position: playerRoster.position,
        opponent,
        matchup: event.away_team + " @ " + event.home_team,
        market: stat,
        marketLabel: stat.toUpperCase(),
        line,
        odds: oddsValue,
        lineType: outcome.line_type || "main",
        averages,
        seasonAverage: num(player.season_averages?.[stat]),
        windows,
        weightedHit,
        edgeL10,
        defense,
        zoneSummary,
        availability,
        isOut,
        injuryRisk: Boolean(injuryRisk),
        priceEligible,
        sample,
        score: Math.round(score),
        grade,
        strongFit,
        watchlist,
        defenseWhy: defense.explanation,
        playerWhy: weightedHit === null
          ? "Not enough valid game-log results to calculate a recent over hit rate."
          : `The player cleared this exact line in ${windows.l10.hits}/${windows.l10.count} decided games over the last 10 (${windows.l10.pct}%). The L10 average is ${averages.l10 ?? "unavailable"} versus the ${line} line (${edgeL10 === null ? "edge unavailable" : (edgeL10 > 0 ? "+" : "") + edgeL10.toFixed(1)}).`,
        reason: defense.explanation + " " + (weightedHit === null ? "Recent line history is unavailable." : `L10 hit rate: ${windows.l10.pct}% (${windows.l10.hits}/${windows.l10.count}); L10 average ${averages.l10 ?? "—"} against ${line}.`),
      };
    }))
    .filter(Boolean);

  return candidates.sort((a, b) => b.score - a.score);
}
