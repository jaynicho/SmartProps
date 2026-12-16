import { hitRate } from "./analytics";

const CORE = {
  player_points: "points", player_points_alternate: "points",
  player_rebounds: "rebounds", player_rebounds_alternate: "rebounds",
  player_assists: "assists", player_assists_alternate: "assists",
};
const normalize = value => String(value || "").toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const TEAM_ALIASES = { SA:"SAS", GS:"GSW", NO:"NOP", NY:"NYK", UTAH:"UTA", WSH:"WAS" };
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
  return { rank, allowed, sample: num(row.games_sampled) || 0, position: row.position };
}
function playerShotStrength(player, shotcharts) {
  const charts = shotcharts?.players || {};
  const chart = charts[String(player.player_id)] || Object.values(charts).find(x => normalize(x.name) === normalize(player.player));
  if (!chart?.zones?.length) return null;
  const usable = chart.zones.filter(z => z.zone !== "free_throw" && num(z.attempts) >= 8 && num(z.points_per_shot) !== null && num(z.expected_points_per_shot) !== null);
  if (!usable.length) return null;
  const total = usable.reduce((s,z) => s + Number(z.attempts), 0);
  const weighted = usable.reduce((s,z) => s + (Number(z.points_per_shot) - Number(z.expected_points_per_shot)) * Number(z.attempts), 0) / total;
  const best = usable.slice().sort((a,b) => (Number(b.points_per_shot)-Number(b.expected_points_per_shot)) - (Number(a.points_per_shot)-Number(a.expected_points_per_shot)))[0];
  return { weightedEfficiencyEdge: weighted, bestZone: best.zone, bestZoneEdge: Number(best.points_per_shot)-Number(best.expected_points_per_shot), attempts: total };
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
      const shot = market === "points" ? playerShotStrength(player, shotcharts) : null;
      const defenseScore = defense ? 31 - defense.rank : 0;
      const playerScore = (edge === null ? 0 : Math.max(-5, Math.min(5, edge))) +
        (shot ? Math.max(-1, Math.min(1, shot.weightedEfficiencyEdge * 3)) : 0);
      const lineScore = windows[10].pct === null ? (edge === null ? -99 : edge) : windows[10].pct;
      const weaknessLabel = !defense ? "DEFENSE DATA MISSING" : defense.rank <= 10 ? "SOFT SPOT" : defense.rank <= 20 ? "MIDDLE" : "TOUGH";
      const reasons = [];
      if (defense) reasons.push(`${opponent} ranks #${defense.rank} of ${positionDefense.filter(d => d.position === player.position && num(d[market + "_allowed_rank_l10"]) !== null).length || 30} in ${player.position} ${market} allowed (${defense.allowed.toFixed(1)} per game, ${defense.sample} games).`);
      else reasons.push(`No verified ${player.position || "position"}-specific ${market} defense rank is available for ${opponent}; defensive weakness is ungraded.`);
      if (edge !== null) reasons.push(`${player.player} averages ${formAverage.toFixed(1)} ${market} over the recent-form baseline versus the actual ${line} FanDuel over line (${edge >= 0 ? "+" : ""}${edge.toFixed(1)}).`);
      if (windows[10].pct !== null) reasons.push(`L10 cleared this line in ${windows[10].hits} of ${windows[10].count} decided games (${windows[10].pct}%; pushes excluded).`);
      if (shot) reasons.push(`Shot profile: ${shot.bestZone.replaceAll("_"," ")} is ${shot.bestZoneEdge >= 0 ? "+" : ""}${(shot.bestZoneEdge * 100).toFixed(1)} percentage points per shot above expected across ${shot.attempts} tracked attempts.`);
      rows.push({
        key: `${event.id}-${normalize(outcome.player)}-${outcome.market}-${line}`,
        playerId: String(player.id), player: player.player || player.name, team, position: player.position || "—",
        opponent, matchup: `${away} @ ${home}`, market, line, odds: price, bookmakerLink: event.bookmaker_link || null,
        defense, defenseScore, weaknessLabel, seasonAverage, l5: num(player[market + "_l5"]), l10: num(player[market + "_l10"]),
        l15: num(player[market + "_l15"]), l20: num(player[market + "_l20"]), edge, windows, shot,
        playerScore, lineScore, reasons, sourceUpdatedAt: odds.updated_at || null,
      });
    }
  }
  return rows.sort((a,b) =>
    b.defenseScore - a.defenseScore ||
    b.playerScore - a.playerScore ||
    b.lineScore - a.lineScore ||
    (b.odds - a.odds)
  );
}
