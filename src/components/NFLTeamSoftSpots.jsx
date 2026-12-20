import { useMemo } from "react";
import "./NFLTeamSoftSpots.css";

const POSITIONS = ["QB", "RB", "WR", "TE"];
const cleanStatus = value => String(value || "").trim().toUpperCase().replace(/[_-]+/g, " ").replace(/\\s+/g, " ");
const normName = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const num = value => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);
const fmt = value => value == null ? "—" : value.toFixed(1);
const teamOf = player => String(player.teamId || player.games?.[0]?.teamId || "");

function pprAllowed(row, position) {
  const v = key => num(row[key]) ?? 0;
  if (position === "QB") return v("passingYards") * 0.04 + v("passingTD") * 4 + v("rushingYards") * 0.1 + v("rushingTD") * 6;
  if (position === "RB") return (v("rushingYards") + v("receivingYards")) * 0.1 + v("receptions") + (v("rushingTD") + v("receivingTD")) * 6;
  return v("receivingYards") * 0.1 + v("receptions") + v("receivingTD") * 6;
}

function statusTone(status) {
  if (/OUT|INACTIVE|IR|INJURED RESERVE|PUP|SUSPENDED|DOUBTFUL/.test(status)) return "#fca5a5";
  if (/QUESTIONABLE|LIMITED|DAY TO DAY/.test(status)) return "#fcd34d";
  return "#cbd5e1";
}

export default function NFLTeamSoftSpots({ team, opponent, data, injuryData }) {
  const teamId = String(team?.id || "");
  const injuryUpdatedAt = injuryData?.meta?.updatedAt;
  const injuryFresh = Boolean(injuryUpdatedAt && Number.isFinite(Date.parse(injuryUpdatedAt)) && Date.now() - Date.parse(injuryUpdatedAt) <= 6 * 60 * 60 * 1000);

  const softSpots = useMemo(() => {
    const rows = (data?.defenses || []).filter(row => String(row.teamId) === teamId && POSITIONS.includes(row.position));
    return POSITIONS.map(position => {
      const group = (data?.defenses || []).filter(row => row.position === position);
      const ranked = group.map(row => ({ ...row, pprAllowed: pprAllowed(row, position) })).filter(row => Number.isFinite(row.pprAllowed));
      ranked.sort((a, b) => b.pprAllowed - a.pprAllowed);
      const own = ranked.find(row => String(row.teamId) === teamId);
      if (!own) return null;
      const rank = ranked.findIndex(row => String(row.teamId) === teamId) + 1;
      const sample = num(own.windows?.Season?.gamesPlayed) ?? num(own.gamesPlayed);
      return { position, rank, total: ranked.length, ppr: own.pprAllowed, sample };
    }).filter(Boolean).sort((a, b) => a.rank - b.rank);
  }, [data, teamId]);

  const injuries = useMemo(() => {
    if (!injuryFresh) return [];
    const rosterByName = new Map((data?.players || []).filter(player => teamOf(player) === teamId).map(player => [normName(player.player), player]));
    const seen = new Set();
    return (injuryData?.players || []).flatMap(report => {
      const player = rosterByName.get(normName(report.player));
      if (!player) return [];
      const status = cleanStatus(report.status);
      const key = normName(report.player) + "|" + status;
      if (!status || seen.has(key)) return [];
      seen.add(key);
      return [{ name: report.player, status, detail: report.injury || "" }];
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [data, injuryData, injuryFresh, teamId]);

  const notable = softSpots.filter(item => item.rank <= 10).slice(0, 2);
  const shown = notable.length ? notable : softSpots.slice(0, 2);

  return <section className="nfl-softspot-panel" aria-label={`${team?.name || "Team"} defensive soft spots`}>
    <div className="nfl-softspot-heading"><span>KEY DvP & INJURY SOFT SPOTS</span><small>{team?.abbreviation || team?.name || "TEAM"} DEFENSE</small></div>
    {shown.length ? <div className="nfl-softspot-copy">
      {shown.map(item => <p key={item.position}>
        <b>{item.position} vs {team?.abbreviation || team?.name}:</b> {item.rank <= 10 ? `one of the ${item.rank} softest matchups in the league` : `ranked ${item.rank} of ${item.total} in points allowed`} — approximately <b>{fmt(item.ppr)} PPR points allowed per game</b> ({item.sample ?? "—"} game sample). {opponent?.abbreviation || opponent?.name || "Opposing"} {item.position}s are the position group to investigate.
      </p>)}
    </div> : <p className="nfl-softspot-muted">Position-based defensive data is not available for this team yet.</p>}
    <div className="nfl-softspot-injuries">
      <b>INJURY IMPACT</b>
      {!injuryFresh ? <p className="nfl-softspot-muted">Current injury report is unavailable or older than 6 hours. No player is assumed healthy.</p> :
        injuries.length ? <ul>{injuries.map((item, index) => <li key={item.name + index}><b>{item.name}</b> <span style={{color:statusTone(item.status)}}>{item.status}</span>{item.detail ? ` · ${item.detail}` : ""}</li>)}</ul> :
        <p className="nfl-softspot-muted">No players from this team appear on the current ESPN injury report. This does not independently confirm game-day Active status.</p>}
    </div>
    <div className="nfl-softspot-foot">DvP uses SmartProps season defensive position logs and estimated PPR scoring (0.5 PPR not used). Injury status: ESPN · {injuryFresh ? new Date(injuryUpdatedAt).toLocaleString("en-CA", { month:"short", day:"numeric", hour:"numeric", minute:"2-digit" }) : "not current"}.</div>
  </section>;
}
