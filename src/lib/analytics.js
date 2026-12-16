export function hitRate(games, market, line, limit = 100) {
  const target = Number(line);
  const maxGames = Math.max(0, Math.floor(Number(limit) || 0));

  if (
    line === null ||
    line === undefined ||
    String(line).trim() === "" ||
    !Number.isFinite(target) ||
    !Array.isArray(games) ||
    maxGames === 0
  ) {
    return { hits: 0, misses: 0, pushes: 0, count: 0, sample: 0, pct: null };
  }

  const rows = games
    .filter(
      (game) =>
        game &&
        game[market] !== null &&
        game[market] !== undefined &&
        game[market] !== "" &&
        Number.isFinite(Number(game[market]))
    )
    .slice()
    .sort((a, b) => {
      const aTime = Date.parse(a.date || "");
      const bTime = Date.parse(b.date || "");
      return Number.isFinite(aTime) && Number.isFinite(bTime) ? bTime - aTime : 0;
    })
    .slice(0, maxGames);

  const hits = rows.filter((game) => Number(game[market]) > target).length;
  const pushes = rows.filter((game) => Number(game[market]) === target).length;
  const count = rows.length - pushes;
  const misses = count - hits;

  return {
    hits,
    misses,
    pushes,
    count,
    sample: rows.length,
    pct: count ? Math.round((hits / count) * 100) : null,
  };
}
