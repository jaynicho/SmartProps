import { useMemo } from "react";
import { nflDvpTier } from "../lib/nflDvp.js";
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
      ranked.sort((a, b) => a.pprAllowed - b.pprAllowed || String(a.teamId).localeCompare(String(b.teamId)));
      const own = ranked.find(row => String(row.teamId) === teamId);
      if (!own) return null;
      const rank = ranked.findIndex(row => String(row.teamId) === teamId) + 1;
      const sample = num(own.windows?.Season?.gamesPlayed) ?? num(own.gamesPlayed);
      return { position, rank, total: ranked.length, ppr: own.pprAllowed, sample };
    }).filter(Boolean).sort((a, b) => b.rank - a.rank);
  }, [data, teamId]);

  const notable = softSpots.filter(item => item.rank >= 21 && item.total === 32).slice(0, 2);
  const shown = notable.length ? notable : softSpots.slice(0, 2);

  return <section className="nfl-softspot-panel" aria-label={`${team?.name || "Team"} defensive soft spots`}>
    <div className="nfl-softspot-heading"><span>DEFENSIVE MATCHUP</span><small>{team?.abbreviation || team?.name || "TEAM"} DEFENSE</small></div>
    {shown.length ? <div className="nfl-softspot-copy">
      {shown.map(item => <p key={item.position}>
        <b>{item.position} vs {team?.abbreviation || team?.name}:</b> {nflDvpTier(item.rank, item.total) === "UNRANKED" ? `ranked #${item.rank} of ${item.total} in points allowed (rank pending)` : `ranked #${item.rank} of ${item.total} defenses (${nflDvpTier(item.rank, item.total).toLowerCase()})`} — approximately <b>{fmt(item.ppr)} PPR points allowed per game</b> ({item.sample ?? "—"} game sample). {opponent?.abbreviation || opponent?.name || "Opposing"} {item.position}s
      </p>)}
    </div> : <p className="nfl-softspot-muted">Position-based defensive data is not available for this team yet.</p>}
    {shown.length > 0 && <div className="nfl-softspot-foot">Season PPR allowed · #1 toughest · #21–32 soft</div>}
  </section>;
}
