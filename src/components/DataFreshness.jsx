// Age thresholds reflect the expected update cadence of each source.
const SOURCES = [
  { key: "nba", label: "NBA stats & defense", getTime: d => d?.updated_at, staleAfter: 2 * 60 * 60 * 1000, cadence: "Hourly feed" },
  { key: "odds", label: "FanDuel prop lines", getTime: d => d?.updated_at, staleAfter: 90 * 60 * 1000, cadence: "30-minute feed" },
  { key: "shots", label: "Shot charts & zones", getTime: d => d?.updated_at, getCoverage: d => {
      const players = Object.keys(d?.players || {}).length;
      const teams = Object.keys(d?.teams || {}).length;
      return `${players} player chart${players === 1 ? "" : "s"} · ${teams} team chart${teams === 1 ? "" : "s"}`;
    }, staleAfter: 7 * 24 * 60 * 60 * 1000, cadence: "Season cache · scheduled low-budget refresh" }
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
  const age = Math.max(0, Date.now() - date.getTime());
  return {
    status: age > source.staleAfter ? "stale" : "fresh",
    age: ageLabel(age),
    time: date.toLocaleString("en-CA", { timeZone: "America/Toronto", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
  };
}

export default function DataFreshness({ nba, odds, shotcharts }) {
  const values = { nba, odds, shots: shotcharts };
  const rows = SOURCES.map(source => ({
    ...source,
    ...describe(source, values[source.key]),
    coverage: source.getCoverage?.(values[source.key]) || "",
    coverageLimited: source.key === "shots" && (
      Object.keys(values.shots?.players || {}).length < 5 ||
      Object.keys(values.shots?.teams || {}).length < 5
    )
  }));
  const issues = rows.filter(row => row.status !== "fresh" || row.coverageLimited);
  return <section className="sp-freshness" aria-label="Data freshness">
    <div className="sp-freshness-head">
      <div><span className="sp-eyebrow">SOURCE MONITOR</span><b>Data freshness</b></div>
      <span className={"sp-freshness-summary " + (issues.length ? "has-issues" : "all-fresh")}>{issues.length ? issues.length + " SOURCE" + (issues.length === 1 ? "" : "S") + " NEED ATTENTION" : "ALL SOURCES FRESH"}</span>
    </div>
    <div className="sp-freshness-grid">
      {rows.map(row => <div className={"sp-freshness-item " + row.status} key={row.key}>
        <div className="sp-freshness-label"><i/><b>{row.label}</b></div>
        <strong>{row.age}</strong>
        <small>{row.status === "missing" ? row.time : row.time + " · " + row.cadence + (row.coverage ? " · " + row.coverage : "")}</small>
        {row.status === "stale" && <em>Older than expected</em>}
        {row.status === "missing" && <em>Feed unavailable</em>}
        {row.coverageLimited && <em>Coverage limited — fewer than 5 player or team charts cached</em>}
      </div>)}
    </div>
    {issues.length > 0 && <p className="sp-freshness-note">Use caution with shortlist grades when a required source is stale or unavailable. Missing data is not filled in or estimated.</p>}
  </section>;
}
