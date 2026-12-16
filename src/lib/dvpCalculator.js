const POSITIONS = new Set(["PG", "SG", "SF", "PF", "C"]);

const numeric = value => value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;

// Rows must represent one player's completed game with an explicit primary position
// and the opposing team whose defense allowed that player's production.
export function computePositionDvP(playerGameRows, targetPosition) {
  if (!POSITIONS.has(String(targetPosition || "").toUpperCase())) return [];
  const position = String(targetPosition).toUpperCase();
  const grouped = new Map();

  for (const row of playerGameRows || []) {
    if (String(row.position || row.pos || "").toUpperCase() !== position) continue;
    const team = String(row.defending_team || row.opponent || "").trim();
    const gameId = String(row.game_id || "");
    if (!team || !gameId) continue;
    const key = team.toLowerCase() + "|" + gameId;
    if (!grouped.has(key)) grouped.set(key, { team, game_id: gameId, date: row.date || "", totals: {} });
    const bucket = grouped.get(key);
    for (const stat of ["points", "rebounds", "assists", "steals", "blocks", "turnovers", "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "oreb", "dreb"]) {
      const value = numeric(row[stat] ?? row[({points:"pts",rebounds:"reb",assists:"ast",steals:"stl",blocks:"blk",turnovers:"tov"}[stat])]);
      if (value !== null) bucket.totals[stat] = (bucket.totals[stat] || 0) + value;
    }
  }

  const byTeam = new Map();
  for (const game of grouped.values()) {
    const key = game.team.toLowerCase();
    if (!byTeam.has(key)) byTeam.set(key, { team: game.team, games: [] });
    byTeam.get(key).games.push(game);
  }

  const rows = [...byTeam.values()].map(({team, games}) => {
    games.sort((a,b) => Date.parse(b.date || "") - Date.parse(a.date || ""));
    const result = { team, position, games_sampled: games.length };
    const stats = ["points", "rebounds", "assists", "steals", "blocks", "turnovers", "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "oreb", "dreb"];
    for (const stat of stats) {
      const values = games.map(game => game.totals[stat]).filter(value => value !== undefined);
      result[stat + "_allowed"] = values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)) : null;
    }
    result.rebounds_assists_allowed = result.rebounds_allowed !== null && result.assists_allowed !== null ? Number((result.rebounds_allowed + result.assists_allowed).toFixed(2)) : null;
    result.points_rebounds_allowed = result.points_allowed !== null && result.rebounds_allowed !== null ? Number((result.points_allowed + result.rebounds_allowed).toFixed(2)) : null;
    result.points_assists_allowed = result.points_allowed !== null && result.assists_allowed !== null ? Number((result.points_allowed + result.assists_allowed).toFixed(2)) : null;
    result.pra_allowed = [result.points_allowed, result.rebounds_allowed, result.assists_allowed].every(value => value !== null) ? Number((result.points_allowed + result.rebounds_allowed + result.assists_allowed).toFixed(2)) : null;
    return result;
  });

  const rankableStats = ["points", "rebounds", "assists", "steals", "blocks", "turnovers", "fgm", "fga", "ftm", "fta", "fg3m", "fg3a", "oreb", "dreb", "rebounds_assists", "points_rebounds", "points_assists", "pra"];
  for (const stat of rankableStats) {
    const ranked = rows.filter(row => numeric(row[stat + "_allowed"]) !== null).sort((a,b) => a[stat + "_allowed"] - b[stat + "_allowed"]);
    ranked.forEach((row, index) => {
      row[stat + "_rank"] = index + 1; // #1 toughest (least allowed), highest rank softest
      row[stat + "_rank_count"] = ranked.length;
    });
  }
  return rows.sort((a,b) => a.team.localeCompare(b.team));
}

export function dvpTier(rank, rankCount = 30) {
  const value = numeric(rank);
  if (value === null) return "unranked";
  const softStart = Math.max(1, rankCount - 9);
  if (value >= softStart) return "soft";
  if (value >= Math.max(1, softStart - 10)) return "middle";
  if (value >= Math.max(1, softStart - 15)) return "tough";
  return "toughest";
}
