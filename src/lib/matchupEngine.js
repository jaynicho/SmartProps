const ZONES = [
  ["restricted_area", "Restricted area"],
  ["paint", "Paint"],
  ["midrange", "Mid-range"],
  ["corner_3", "Corner threes"],
  ["above_break_3", "Above-the-break threes"],
];

const normalize = value => {
  const key = String(value ?? "").toLowerCase().replace(/[ -]+/g, "_");
  return ({
    restricted: "restricted_area",
    at_rim: "restricted_area",
    in_the_paint: "paint",
    mid_range: "midrange",
    corner_threes: "corner_3",
    above_the_break_3: "above_break_3",
  })[key] || key;
};

const numeric = value =>
  value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value))
    ? Number(value)
    : null;

const mapZones = chart =>
  Object.fromEntries((chart?.zones || []).map(zone => [normalize(zone.zone), zone]));

const rankFor = (leagueDefense, key, team) => {
  const row = (leagueDefense?.zones?.[key] || []).find(
    item => String(item.team || "").toUpperCase() === String(team || "").toUpperCase()
  );
  return numeric(row?.rank);
};

const rankLabel = rank => {
  if (rank === null) return "RANK UNAVAILABLE";
  if (rank <= 10) return "SOFT SPOT";
  if (rank <= 20) return "AVERAGE";
  if (rank <= 25) return "TOUGH";
  return "ELITE DEFENSE";
};

const pct = value => value === null ? "unavailable" : `${(value * 100).toFixed(1)}%`;
const pps = value => value === null ? "unavailable" : value.toFixed(2);

export function buildMatchupZoneRows({ playerChart, defenseChart, leagueDefense, opponentCode }) {
  const players = mapZones(playerChart);
  const defenses = mapZones(defenseChart);

  return ZONES.map(([key, name]) => {
    const player = players[key];
    const defense = defenses[key];
    if (!player || !defense) return null;

    const attempts = numeric(player.attempts) ?? 0;
    const allowedAttempts = numeric(defense.attempts);
    const playerPct = numeric(player.pct);
    const allowedPct = numeric(defense.pct);
    const playerPps = numeric(player.points_per_shot);
    const playerExpected = numeric(player.expected_points_per_shot);
    const allowedPps = numeric(defense.points_per_shot);
    const allowedExpected = numeric(defense.expected_points_per_shot);
    const share = numeric(playerChart?.share?.[key]);
    const rank = rankFor(leagueDefense, key, opponentCode);
    const sample = attempts >= 20 ? "GOOD" : attempts >= 10 ? "LIMITED" : "SMALL";
    const defenseDelta = allowedPps !== null && allowedExpected !== null
      ? allowedPps - allowedExpected
      : null;
    const playerDelta = playerPps !== null && playerExpected !== null
      ? playerPps - playerExpected
      : null;

    const efficiencyContext = defenseDelta === null
      ? " Allowed points per shot versus expected efficiency is unavailable."
      : ` It allows ${pps(allowedPps)} points per shot versus ${pps(allowedExpected)} expected (${defenseDelta >= 0.03 ? "above" : defenseDelta <= -0.03 ? "below" : "near"} expected scoring efficiency).`;
    const defenseWhy = rank === null
      ? "The opponent's league rank is not available, so this zone cannot be graded as a defensive weakness." + efficiencyContext
      : rank <= 10
        ? `The opponent is ${rankLabel(rank).toLowerCase()} in this zone (#${rank}/30), allowing ${pct(allowedPct)} shooting across ${allowedAttempts ?? "an unreported"} attempts. This is a league-relative weakness, not just a high raw percentage.` + efficiencyContext
        : rank >= 26
          ? `The opponent is one of the strongest defenses here (#${rank}/30), allowing ${pct(allowedPct)} shooting across ${allowedAttempts ?? "an unreported"} attempts.` + efficiencyContext
          : `The opponent ranks #${rank}/30 here. That is not a top-10 soft spot; treat it as a neutral-to-tough area rather than a clear defensive target.` + efficiencyContext;

    const playerWhy = playerDelta === null
      ? `The player has ${attempts} attempts in this zone; efficiency-versus-expectation is unavailable.`
      : `The player has ${attempts} attempts (${pct(share)} of tracked shots) and produces ${pps(playerPps)} points per shot, ${playerDelta >= 0.03 ? "above" : playerDelta <= -0.03 ? "below" : "near"} his expected ${pps(playerExpected)}.`;

    const fit = rank !== null && rank <= 10 && attempts >= 10 && playerPps !== null
      ? "MATCHUP FIT"
      : rank !== null && rank >= 26
        ? "DEFENSIVE WARNING"
        : attempts < 10
          ? "SMALL PLAYER SAMPLE"
          : "NO CLEAR EDGE";

    const score = (rank === null ? 0 : (15 - rank) / 15)
      + Math.min(attempts, 100) / 100
      + (playerDelta ?? 0) * 2
      + (share ?? 0);

    return {
      key, name, attempts, allowedAttempts, playerPct, allowedPct,
      playerPps, playerExpected, allowedPps, allowedExpected,
      playerDelta, defenseDelta, share, rank, sample, fit, score,
      defenseWhy, playerWhy,
      explanation: `${defenseWhy} ${playerWhy}`,
    };
  }).filter(Boolean);
}

export function summarizeMatchupZones(rows) {
  const qualified = rows.filter(row => row.attempts >= 10 && row.rank !== null);
  const advantages = qualified
    .filter(row => row.rank <= 10 && row.playerPps !== null)
    .sort((a, b) => b.score - a.score);
  const dangers = qualified
    .filter(row => row.rank >= 26)
    .sort((a, b) => (b.share ?? 0) - (a.share ?? 0));
  return {
    best: advantages[0] || null,
    danger: dangers[0] || null,
    available: rows.length,
  };
}
