const number = value => value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;

export function getStatValue(game, statKey) {
  const pts = number(game?.points ?? game?.pts) ?? 0;
  const reb = number(game?.rebounds ?? game?.reb) ?? 0;
  const ast = number(game?.assists ?? game?.ast) ?? 0;
  const stl = number(game?.steals ?? game?.stl) ?? 0;
  const blk = number(game?.blocks ?? game?.blk) ?? 0;
  const threes = number(game?.threes ?? game?.fg3m ?? game?.tpm) ?? 0;
  const values = {
    points: pts, pts, rebounds: reb, reb, assists: ast, ast,
    steals: stl, stl, blocks: blk, blk, threes, fg3m: threes,
    pts_reb: pts + reb, pr: pts + reb,
    pts_ast: pts + ast, pa: pts + ast,
    reb_ast: reb + ast, ra: reb + ast,
    pts_reb_ast: pts + reb + ast, pra: pts + reb + ast,
    stl_blk: stl + blk
  };
  return number(values[statKey] ?? game?.[statKey]);
}

export function calcHitRate(games, statKey, line, mode = "over") {
  const target = number(line);
  if (!Array.isArray(games) || target === null) return { hits: 0, misses: 0, pushes: 0, total: 0, pct: null };
  const values = games.map(game => getStatValue(game, statKey)).filter(value => value !== null);
  const hits = values.filter(value => mode === "under" ? value < target : value > target).length;
  const pushes = values.filter(value => value === target).length;
  const total = values.length - pushes;
  return { hits, misses: total - hits, pushes, total, pct: total ? Math.round(hits / total * 100) : null };
}

export function buildSplitSummary(games, statKey, line, opponent = "") {
  const ordered = [...(games || [])].sort((a, b) => Date.parse(b.date || "") - Date.parse(a.date || ""));
  const h2h = opponent ? ordered.filter(game => String(game.opponent || "").toLowerCase() === String(opponent).toLowerCase()) : [];
  return {
    L5: calcHitRate(ordered.slice(0, 5), statKey, line),
    L10: calcHitRate(ordered.slice(0, 10), statKey, line),
    L20: calcHitRate(ordered.slice(0, 20), statKey, line),
    H2H: calcHitRate(h2h, statKey, line),
    Season: calcHitRate(ordered, statKey, line)
  };
}

export function calcSeasonVsL5(games, statKeys = ["points", "rebounds", "assists"]) {
  const ordered = [...(games || [])].sort((a, b) => Date.parse(b.date || "") - Date.parse(a.date || ""));
  const average = (rows, key) => {
    const values = rows.map(game => getStatValue(game, key)).filter(value => value !== null);
    return values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)) : null;
  };
  return {
    season: Object.fromEntries(statKeys.map(key => [key, average(ordered, key)])),
    last5: Object.fromEntries(statKeys.map(key => [key, average(ordered.slice(0, 5), key)]))
  };
}
