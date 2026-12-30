// Freshness is evaluated against the datasets the matchup engine actually consumes.
const SOURCES = [
  { key: "nba", label: "NBA stats & defense", getTime: d => d?.updated_at, staleAfter: 2 * 60 * 60 * 1000, cadence: "Hourly feed" },
  { key: "odds", label: "FanDuel prop lines", getTime: d => d?.updated_at, staleAfter: 90 * 60 * 1000, cadence: "30-minute feed" }
];

function ageLabel(ms) {
  if (ms < 60000) return "Just now";
  if (ms < 3600000) return Math.floor(ms / 60000) + "m ago";
  if (ms < 86400000) return Math.floor(ms / 3600000) + "h ago";
  return Math.floor(ms / 86400000) + "d ago";
}

function describe(source, data) {
  const raw = source.getTime(data);
  if (!raw) return { status: "missing", age: "No timestamp", time: "Not available" };
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return { status: "missing", age: "Invalid timestamp", time: "Not available" };
  const delta = Date.now() - date.getTime();
  if (delta < -5 * 60 * 1000) return { status: "missing", age: "Future timestamp", time: "Check feed clock" };
  const age = Math.max(0, delta);
  return {
    status: age > source.staleAfter ? "stale" : "fresh",
    age: ageLabel(age),
    time: date.toLocaleString("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
  };
}

export default function DataFreshness({ nba, odds, playerZoneProfiles, zoneDefense }) {
  const playerCount = Object.keys(playerZoneProfiles?.players || {}).length;
  const teamCount = Object.keys(zoneDefense?.teams || {}).length;
  const profileTime = playerZoneProfiles?.generated_at;
  const defenseTime = zoneDefense?.generated_at;
  const timestamps = [profileTime, defenseTime].filter(Boolean).map(v => new Date(v).getTime()).filter(Number.isFinite);
  const zonesTime = timestamps.length === 2 ? new Date(Math.min(...timestamps)).toISOString() : null;
  const zoneAge = zonesTime ? describe({ getTime: d => d?.updated_at, staleAfter: 48 * 60 * 60 * 1000 }, { updated_at: zonesTime }) : { status: "missing", age: "No timestamp", time: "Not available" };
  const rows = [
    ...SOURCES.map(source => ({ ...source, ...describe(source, source.key === "nba" ? nba : odds) })),
    {
      key: "zones", label: "Shot charts & zones", ...zoneAge,
      cadence: "ESPN season cache · daily refresh",
      coverage: playerCount + " player profiles · " + teamCount + " team defenses",
      coverageLimited: playerCount < 5 || teamCount < 5
    }
  ];
  const issues = rows.filter(row => row.status !== "fresh" || row.coverageLimited);
  return <details className="sp-freshness" aria-label="Data freshness">
    <summary className="sp-freshness-head">
      <div><span className="sp-eyebrow">SOURCE MONITOR</span><b>Data freshness · {rows.length} feeds</b></div>
      <span className={"sp-freshness-summary " + (issues.length ? "has-issues" : "all-fresh")}>{issues.length ? issues.length + " SOURCE" + (issues.length === 1 ? "" : "S") + " NEED ATTENTION" : "ALL SOURCES FRESH"}</span>
    </summary>
    <div className="sp-freshness-grid">
      {rows.map(row => <div className={"sp-freshness-item " + row.status} key={row.key}>
        <div className="sp-freshness-label"><i/><b>{row.label}</b></div>
        <strong>{row.age}</strong>
        <small>{row.status === "missing" ? row.time : row.time + " · " + row.cadence + (row.coverage ? " · " + row.coverage : "")}</small>
        {row.status === "stale" && <em>Older than expected</em>}
        {row.status === "missing" && <em>{row.age === "Future timestamp" ? "Invalid feed clock" : "Feed unavailable"}</em>}
        {row.coverageLimited && <em>Coverage limited — fewer than 5 player profiles or team defenses cached</em>}
      </div>)}
    </div>
    {issues.length > 0 && <p className="sp-freshness-note">Use caution with shortlist grades when a required source is stale or unavailable. Missing data is not filled in or estimated.</p>}
  </details>;
}
