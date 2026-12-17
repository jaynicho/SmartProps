const POSITIONS = new Set(["G", "F", "C"]);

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
    const ranked = rows.filter(row => numeric(row[stat + "_allowed"]) !== null && row.games_sampled >= 20)
      .sort((a,b) => a[stat + "_allowed"] - b[stat + "_allowed"]);
    rows.forEach(row => {
      row[stat + "_rank"] = null;
      row[stat + "_rank_count"] = ranked.length;
      row[stat + "_rank_status"] = ranked.length === 30 ? "complete" : "incomplete_league_coverage";
    });
    if (ranked.length !== 30) continue;
    ranked.forEach(row => {
      row[stat + "_rank"] = 1 + ranked.filter(other => other[stat + "_allowed"] < row[stat + "_allowed"]).length;
      row[stat + "_rank_count"] = 30;
      row[stat + "_rank_status"] = "complete";
    });
  }
  return rows.sort((a,b) => a.team.localeCompare(b.team));
}


const DVP_TEAM_ALIASES = {
  "atl":"atlanta hawks","atlanta":"atlanta hawks","bos":"boston celtics","boston":"boston celtics","bkn":"brooklyn nets","brooklyn":"brooklyn nets","cha":"charlotte hornets","charlotte":"charlotte hornets",
  "chi":"chicago bulls","chicago":"chicago bulls","cle":"cleveland cavaliers","cleveland":"cleveland cavaliers","dal":"dallas mavericks","dallas":"dallas mavericks","den":"denver nuggets","denver":"denver nuggets",
  "det":"detroit pistons","detroit":"detroit pistons","gs":"golden state warriors","gsw":"golden state warriors",
  "hou":"houston rockets","houston":"houston rockets","ind":"indiana pacers","indiana":"indiana pacers","lac":"los angeles clippers","la clippers":"los angeles clippers",
  "lal":"los angeles lakers","la lakers":"los angeles lakers","mem":"memphis grizzlies","memphis":"memphis grizzlies","mia":"miami heat","miami":"miami heat",
  "mil":"milwaukee bucks","milwaukee":"milwaukee bucks","min":"minnesota timberwolves","minnesota":"minnesota timberwolves","no":"new orleans pelicans","nop":"new orleans pelicans",
  "nyk":"new york knicks","okc":"oklahoma city thunder","orl":"orlando magic","phi":"philadelphia 76ers",
  "phx":"phoenix suns","por":"portland trail blazers","sas":"san antonio spurs","sa":"san antonio spurs",
  "sac":"sacramento kings","sacramento":"sacramento kings","tor":"toronto raptors","toronto":"toronto raptors","uta":"utah jazz","utah":"utah jazz",
  "was":"washington wizards","wsh":"washington wizards","washington":"washington wizards","golden state":"golden state warriors",
  "new york":"new york knicks","new orleans":"new orleans pelicans","oklahoma city":"oklahoma city thunder",
  "phoenix":"phoenix suns","portland":"portland trail blazers","san antonio":"san antonio spurs"
};

export function normalizeDvpTeam(value) {
  const key = String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
  return DVP_TEAM_ALIASES[key] || key;
}

export function dvpTier(rank, rankCount = null) {
  const value = numeric(rank);
  const count = numeric(rankCount);
  if (value === null || count !== 30 || !Number.isInteger(value) || value < 1 || value > 30) return "unranked";
  if (value <= 10) return "tough";
  if (value <= 20) return "neutral";
  return "soft";
}

/**
 * Select player-profile matchup signals without ever promoting a tough rank
 * into a soft/neutral recommendation. Rank 30 is softest; rank 1 is toughest.
 */
export function selectDvpMatchupSignals(rows = []) {
  const ranked = (rows || []).map(row => ({ ...row, tier: dvpTier(row.rank, row.count) }))
    .filter(row => row.tier !== "unranked");
  const soft = ranked.filter(row => row.tier === "soft")
    .sort((a, b) => Number(b.rank) - Number(a.rank))[0] || null;
  const neutral = ranked.filter(row => row.tier === "neutral")
    .sort((a, b) => Number(b.rank) - Number(a.rank))[0] || null;
  const toughRows = ranked.filter(row => row.tier === "tough");
  const toughest = toughRows.slice().sort((a, b) => Number(a.rank) - Number(b.rank))[0] || null;
  const leastTough = toughRows.slice().sort((a, b) => Number(b.rank) - Number(a.rank))[0] || null;
  const bestAvailable = soft || neutral || leastTough;
  const bestAvailableKind = soft ? "soft" : neutral ? "neutral" : toughRows.length ? "all-tough" : null;
  return {
    soft, neutral, toughest, leastTough, bestAvailable, bestAvailableKind,
    allRankedTough: ranked.length > 0 && toughRows.length === ranked.length,
    rankedCount: ranked.length
  };
}
