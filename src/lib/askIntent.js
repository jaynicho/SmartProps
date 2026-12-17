const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Deterministic multi-label intent routing. Entity resolution uses live roster/slate data. */
export function routeAskIntent(question) {
  const q = normalize(question);
  const words = new Set(q.split(" "));
  const intents = [];
  const has = (...terms) => terms.some(term => words.has(term) || q.includes(term));
  const injury = has("injur", "out", "doubtful", "questionable", "availability", "available", "teammate", "replacement", "minutes bump", "role change", "who benefits");
  const prop = has("over", "under", "prop", "line", "odds", "price", "worth it", "bet", "hit rate", "probability");
  const team = has("team", "defens", "weakness", "weak", "strength", "strong", "allow", "matchup", "positions");
  const matchup = has("matchup", "versus", "vs", "exploit", "take advantage", "defend", "defens", "dvp");
  if (injury) intents.push("injury_impact");
  if (team) intents.push("team_weakness");
  if (matchup) intents.push("player_matchup");
  if (prop) intents.push("prop_analysis");
  if (!intents.length) intents.push("general_research");
  return { primary: intents[0], intents, multiIntent: intents.length > 1 };
}
