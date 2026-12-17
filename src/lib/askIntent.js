const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Deterministic, multi-label intent routing. Entity resolution is performed by the caller
 * against the live roster/slate before the selected analysis modules run. */
export function routeAskIntent(question) {
  const q = normalize(question);
  const intents = [];
  const injury = /\b(injur|out |out\b|doubtful|questionable|day to day|available|availability|teammate|who benefits|next man up|replacement|minutes bump|role change)\b/.test(q);
  const prop = /\b(over|under|prop|line|odds|price|worth it|bet|hit rate|probability|prob)\b/.test(q);
  const team = /\b(team|defense|defence|weakness|weak|strength|strong|allow|allows|allowed|giving up|matchup|positions)\b/.test(q);
  const matchup = /\b(matchup|versus|\bvs\b|exploit|take advantage|defend|defense|defence|dvp)\b/.test(q);
  if (injury) intents.push("injury_impact");
  if (team) intents.push("team_weakness");
  if (matchup) intents.push("player_matchup");
  if (prop) intents.push("prop_analysis");
  if (!intents.length) intents.push("general_research");
  return { primary: intents[0], intents, multiIntent: intents.length > 1 };
}
