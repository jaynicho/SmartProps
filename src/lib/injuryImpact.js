import { normalizeDvpTeam } from "./dvpCalculator.js";

const n = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
const norm = value => String(value || "").trim().toLowerCase();
const statusRisk = status => /out|doubtful|questionable|injur|suspend|day.to.day/i.test(String(status || ""));

export function buildInjuryImpact({ player, roster = [], season = [], injuries = [] }) {
  if (!player) return { status: "unverified", reason: "No player was resolved." };
  const targetName = norm(player.name || player.player);
  const team = player.team || "";
  const injuryRows = (injuries || []).flatMap(group => (group.injuries || []).map(item => ({
    item, team: group.team?.displayName || group.team?.name || group.team_name || group.team || ""
  })));
  const own = injuryRows.find(row => targetName && team &&
    normalizeDvpTeam(row.team) === normalizeDvpTeam(team) &&
    norm(row.item.athlete?.displayName) === targetName)?.item || null;
  const absences = injuryRows.filter(row =>
    normalizeDvpTeam(row.team) === normalizeDvpTeam(team) &&
    statusRisk(row.item.status) &&
    norm(row.item.athlete?.displayName) !== targetName
  );
  const candidates = absences.map(({ item }) => {
    const absentName = item.athlete?.displayName || "";
    const absentRoster = roster.find(p => norm(p.name) === norm(absentName));
    const absentPos = String(absentRoster?.position || "").toUpperCase();
    const peers = roster.filter(p =>
      normalizeDvpTeam(p.team) === normalizeDvpTeam(team) &&
      p.id !== absentRoster?.id &&
      !injuryRows.some(row => normalizeDvpTeam(row.team) === normalizeDvpTeam(team) &&
        norm(row.item.athlete?.displayName) === norm(p.name) && statusRisk(row.item.status)) &&
      absentPos && String(p.position || "").toUpperCase() === absentPos
    ).map(p => {
      const profile = season.find(s => norm(s.player) === norm(p.name));
      const logs = (profile?.games || []).slice(0, 10);
      const minutes = logs.map(g => n(g.minutes)).filter(v => v !== null);
      const last5 = minutes.slice(0, 5), last10 = minutes.slice(0, 10);
      const avg = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
      return {
        name: p.name, position: p.position, startsLast5: n(p.starts_last5),
        gamesSampled: minutes.length, avgMinutesL5: avg(last5), avgMinutesL10: avg(last10),
        minuteTrend: avg(last5) !== null && avg(last10) !== null ? Number((avg(last5)-avg(last10)).toFixed(1)) : null,
        evidence: minutes.length >= 5 ? "recent_game_logs" : "limited_or_missing_game_logs"
      };
    }).sort((a,b) => (b.startsLast5 ?? -1) - (a.startsLast5 ?? -1) || (b.avgMinutesL5 ?? -1) - (a.avgMinutesL5 ?? -1));
    return { absent: absentName, status: item.status || "Status unavailable", detail: item.shortComment || item.longComment || "", position: absentPos || null, candidates: peers.slice(0, 4) };
  });
  return {
    status: own ? (own.status || "Status unavailable") : "No injury listed in current feed",
    ownInjury: own ? { status: own.status || "Status unavailable", detail: own.shortComment || own.longComment || "", date: own.date || null } : null,
    teammateAbsences: candidates,
    coverage: {
      injuryFeedAvailable: injuries.length > 0,
      rosterAvailable: roster.length > 0,
      gameLogProfiles: season.length,
      limitations: [
        "Position-group peers are candidates, not confirmed replacements.",
        "Minutes history does not prove a future minutes or usage increase.",
        "Starting lineups and late-scratch changes may not yet be confirmed."
      ]
    }
  };
}
