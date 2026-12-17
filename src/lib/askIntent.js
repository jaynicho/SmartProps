const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Deterministic multi-label intent routing. Entity resolution uses live roster/slate data. */
export function routeAskIntent(question) {
  const q = normalize(question);
  const intents = [];
  const injury = /injur|\\bout\\b|doubtful|questionable|day to day|available|availability|teammate|who benefits|next man up|replacement|minutes bump|role change/.test(q);
  const prop = /\\bover\\b|\\bunder\\b|prop|line|odds|price|worth it|\\bbet\\b|hit rate|probability|\\bprob\\b/.test(q);
  const team = /\\bteam\\b|defens|weakness|\\bweak\\b|strength|\\bstrong\\b|allow|matchup|positions/.test(q);
  const matchup = /matchup|versus|\\bvs\\b|exploit|take advantage|defend|defens|dvp/.test(q);
  if (injury) intents.push("injury_impact");
  if (team) intents.push("team_weakness");
  if (matchup) intents.push("player_matchup");
  if (prop) intents.push("prop_analysis");
  if (!intents.length) intents.push("general_research");
  return { primary: intents[0], intents, multiIntent: intents.length > 1 };
}
