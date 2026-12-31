const normalize = value => String(value || "").normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]/g, "")
  .replace(/(jr|sr|ii|iii|iv|v)$/, "");

const unavailable = player => {
  const status = String(player?.status || player?.type?.description || "").toLowerCase();
  return ["out", "inactive", "suspend", "doubtful", "injured reserve"].some(token => status.includes(token));
};

function lineupForTeam(event, team, teamId) {
  const records = (event?.competitions || []).flatMap(competition => competition.lineups || []);
  return records.find(row => teamId && String(row.team_id || "") === String(teamId))
    || records.find(row => normalize(row.team) === normalize(team))
    || null;
}

/**
 * Resolve a lineup without allowing a stale scheduled projection to override
 * a live event's confirmed starting five. Every displayed player must belong
 * to the requested team's current ESPN roster.
 */
export function resolveTeamLineup({
  currentEvent,
  scheduledEvent,
  team,
  teamId,
  roster = [],
  injuryItems = [],
  injuriesAvailable = false,
  snapshotUpdatedAt,
  now = Date.now(),
  maxAgeMs = 45 * 60 * 1000
}) {
  const empty = { status: "Not announced", confirmed: [], expected: [] };
  if (!injuriesAvailable) return { ...empty, reason: "Injury report unavailable; starters are withheld." };

  const age = now - Date.parse(snapshotUpdatedAt || "");
  if (!Number.isFinite(age) || age > maxAgeMs || age < -60000) {
    return { ...empty, reason: "Data refresh is overdue; starters are withheld." };
  }

  const state = String(currentEvent?.status?.type?.state || "").toLowerCase();
  const liveOrFinal = state === "in" || state === "post" || Boolean(currentEvent?.status?.type?.completed);
  const currentLineup = lineupForTeam(currentEvent, team, teamId);
  const scheduledLineup = lineupForTeam(scheduledEvent, team, teamId);
  const isConfirmed = row => String(row?.status || "").toLowerCase() === "confirmed"
    && (row?.confirmed || []).length === 5;

  // The live scoreboard often omits lineups. The scheduled snapshot is also
  // populated from ESPN's event-summary boxscore, which records the actual
  // five starters. Reuse that boxscore-confirmed five during live play, but
  // never promote a pregame projection to confirmed.
  let raw;
  if (liveOrFinal) {
    raw = isConfirmed(currentLineup) ? currentLineup
      : isConfirmed(scheduledLineup) ? scheduledLineup : null;
  } else {
    raw = currentLineup || scheduledLineup;
  }
  if (!raw) return { ...empty, reason: liveOrFinal
    ? "Game is live; ESPN has not returned a confirmed starting five in its boxscore yet."
    : "Lineup data has not been collected for this game." };

  const confirmed = isConfirmed(raw);
  if (liveOrFinal && !confirmed) {
    return { ...empty, reason: "Game is live; projected starters are not treated as confirmed." };
  }
  const selected = confirmed ? (raw.confirmed || []) : (raw.expected || []);
  if (selected.length !== 5) {
    return { ...empty, reason: "A complete five-player lineup is not verified." };
  }

  const teamRoster = roster.filter(player => String(player.team || "") === String(team));
  if (!teamRoster.length) {
    return { ...empty, reason: "Current team roster is unavailable; lineup membership cannot be verified." };
  }
  const resolvePlayer = candidate => {
    const id = String(candidate?.id || candidate?.player_id || "");
    if (id) {
      const idMatch = roster.find(player => String(player.id || player.player_id || "") === id);
      if (idMatch) return String(idMatch.team || "") === String(team) ? idMatch : null;
    }
    const key = normalize(candidate?.name || candidate?.fullName);
    return key ? teamRoster.find(player => normalize(player.name) === key) || null : null;
  };

  const matched = selected.map(resolvePlayer);
  if (matched.some(player => !player)) {
    return { ...empty, reason: "Lineup contains a player who cannot be matched to this team's current roster." };
  }
  const ids = matched.map(player => String(player.id || player.player_id || ""));
  const names = matched.map(player => normalize(player.name));
  if (new Set(ids).size !== 5 || new Set(names).size !== 5) {
    return { ...empty, reason: "Lineup contains duplicate players; the starting five is withheld." };
  }

  const teamInjuries = injuryItems.filter(group => {
    const groupTeam = group.team || {};
    const id = String(groupTeam.id || group.teamId || group.team_id || group.id || "");
    const name = groupTeam.displayName || groupTeam.name || group.displayName || group.name || "";
    return (id && teamId && id === String(teamId)) || normalize(name) === normalize(team);
  }).flatMap(group => group.injuries || []);
  const blockedIds = new Set(teamInjuries.filter(unavailable)
    .map(injury => String(injury.athlete?.id || injury.player_id || "")).filter(Boolean));
  const blockedNames = new Set(teamInjuries.filter(unavailable)
    .map(injury => normalize(injury.athlete?.displayName || injury.athlete?.fullName || injury.name)).filter(Boolean));
  // Once ESPN's boxscore confirms a player actually started, that evidence
  // outranks a stale pregame injury designation. Injury filtering remains
  // mandatory for projected pregame lineups.
  if (!confirmed && matched.some(player => blockedIds.has(String(player.id || player.player_id || "")) || blockedNames.has(normalize(player.name)))) {
    return { ...empty, reason: "A listed starter is marked unavailable; the lineup is withheld pending correction." };
  }

  const players = matched.map((player, index) => ({
    ...selected[index],
    ...player,
    id: String(player.id || player.player_id),
    name: player.name
  }));
  return confirmed
    ? { ...raw, status: "Confirmed", confirmed: players, expected: players }
    : { ...raw, status: "Expected", confirmed: [], expected: players };
}
