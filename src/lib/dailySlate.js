/**
 * Daily matchup discovery from the normalized ESPN snapshot.
 * Ranking convention: #1 toughest, #30 softest. This is G/F/C only.
 * Props remain empty until a verified sportsbook line feed is connected.
 */
export function buildDailySlate(nbaData, options = {}) {
  const maxSoftRank = options.maxSoftRank ?? 10;
  const minGames = options.minGames ?? 5;
  if (!nbaData?.players || !nbaData?.dvp) {
    return { softSpots: [], playerAdvantages: [], qualifyingProps: [], status: "unavailable" };
  }

  const softSpots = [];
  for (const [position, teams] of Object.entries(nbaData.dvp)) {
    for (const [team, row] of Object.entries(teams)) {
      for (const [metric, value] of Object.entries(row.metrics || {})) {
        if (value.rank !== null && value.rank >= 21 && value.rank <= 30 && (value.sampleGames ?? 0) >= minGames) {
          softSpots.push({ team, position, metric, rank: value.rank, allowedPerGame: value.allowedPerGame, sampleGames: value.sampleGames });
        }
      }
    }
  }
  softSpots.sort((a, b) => b.rank - a.rank || (b.allowedPerGame ?? -Infinity) - (a.allowedPerGame ?? -Infinity));

  const playerAdvantages = [];
  for (const player of nbaData.players) {
    if (!player.matchup?.opponent || !player.matchup?.dvp) continue;
    const metricAdvantages = [];
    for (const [metric, value] of Object.entries(player.matchup.dvp.metrics || {})) {
      if (value.rank === null || value.rank < 21 || value.sampleGames < minGames) continue;
      const playerL10 = player.splits?.L10?.[metric];
      if (playerL10 === null || playerL10 === undefined) continue;
      metricAdvantages.push({
        metric,
        dvpRank: value.rank,
        allowedPerGame: value.allowedPerGame,
        opponentSampleGames: value.sampleGames,
        playerL10,
        playerSeason: player.splits?.SEASON?.[metric] ?? null
      });
    }
    if (metricAdvantages.length) {
      playerAdvantages.push({
        playerId: player.playerId,
        playerName: player.name,
        team: player.team,
        position: player.position,
        opponent: player.matchup.opponent,
        advantages: metricAdvantages.sort((a, b) => b.dvpRank - a.dvpRank)
      });
    }
  }
  playerAdvantages.sort((a, b) => Math.max(...b.advantages.map(x => x.dvpRank)) - Math.max(...a.advantages.map(x => x.dvpRank)));

  return {
    softSpots,
    playerAdvantages,
    qualifyingProps: [],
    status: nbaData.meta?.propLinesStatus === "unavailable" ? "matchups_only_no_verified_lines" : "ready"
  };
}
