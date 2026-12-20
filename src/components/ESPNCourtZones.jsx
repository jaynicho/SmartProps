import React, { useMemo, useState } from "react";
import "./ESPNCourtZones.css";

const ZONES = [
  { source: "Restricted Area", key: "restricted_area", label: "Restricted area", short: "RA", shape: "M390 385 L510 385 L525 478 Q450 518 375 478 Z", cx: 450, cy: 452 },
  { source: "In The Paint (Non-RA)", key: "paint", label: "Paint", short: "PAINT", shape: "M345 345 L555 345 L590 555 L310 555 Z", cx: 450, cy: 390 },
  { source: "Mid-Range", key: "midrange", label: "Mid-range", short: "MID", shape: "M300 300 L390 300 L375 480 L275 650 L155 430 Z M510 300 L600 300 L745 430 L625 650 L525 480 Z", cx: 450, cy: 285 },
  { source: "Left Corner 3", key: "corner_left", label: "Left corner 3", short: "LC3", shape: "M105 430 L300 430 L275 650 L40 650 Z", cx: 170, cy: 555 },
  { source: "Right Corner 3", key: "corner_right", label: "Right corner 3", short: "RC3", shape: "M600 430 L795 430 L860 650 L625 650 Z", cx: 730, cy: 555 },
  { source: "Above the Break 3", key: "above_break_3", label: "Above the break 3", short: "AB3", shape: "M155 430 Q450 610 745 430 L875 690 L25 690 Z", cx: 450, cy: 125 }
];
const COLORS = { toughest: "#ef625e", tough: "#ed9458", middle: "#e9c65d", soft: "#45c995", unranked: "#49a9e8" };
const rankTier = rank => rank == null ? "unranked" : rank <= 5 ? "toughest" : rank <= 10 ? "tough" : rank <= 20 ? "middle" : "soft";
const fmt = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? "—" : Number(value).toFixed(1) + "%";

export default function ESPNCourtZones({ profile, defense, opponentCode, opponentName }) {
  const [windowKey, setWindowKey] = useState("season");
  const [mode, setMode] = useState("edge");
  const [selected, setSelected] = useState(null);
  const player = profile?.windows?.[windowKey] || profile;
  const normalizedOpponentCode = ({ GS: "GSW", SA: "SAS", NO: "NOP", NY: "NYK", UT: "UTA", UTAH: "UTA", WSH: "WAS" })[opponentCode] || opponentCode;
  const opponent = defense?.teams?.[normalizedOpponentCode] || null;
  const rows = useMemo(() => ZONES.map(z => {
    const p = player?.zones?.[z.source] || null;
    const d = opponent?.[z.source] || null;
    const rank = d?.sample_status === "qualified" && Number(d.defensive_rank) >= 1 && Number(d.defensive_rank) <= 30 ? Number(d.defensive_rank) : null;
    const tier = rankTier(rank);
    const playerPct = p && Number.isFinite(Number(p.fg_pct)) ? Number(p.fg_pct) : null;
    const leaguePct = d && Number.isFinite(Number(d.league_fg_pct)) ? Number(d.league_fg_pct) : null;
    const color = mode === "player" ? (playerPct == null ? COLORS.unranked : playerPct >= 50 ? COLORS.soft : playerPct >= 38 ? COLORS.middle : COLORS.toughest) : COLORS[tier];
    return { ...z, p, d, rank, tier, playerPct, leaguePct, color };
  }), [player, opponent, mode]);
  const totals = rows.reduce((a, x) => ({ fga: a.fga + (Number(x.p?.fga) || 0), fgm: a.fgm + (Number(x.p?.fgm) || 0) }), { fga: 0, fgm: 0 });
  const fg = totals.fga ? totals.fgm / totals.fga * 100 : null;
  const active = selected ? rows.find(x => x.key === selected) : null;
  const courtImage = `${import.meta.env.BASE_URL || "/"}E4F526C8-65AB-430D-BE11-DF3BAEA5392F.jpeg`;
  const tierLabel = rank => rank == null ? "UNRANKED" : rank <= 5 ? "TOUGHEST" : rank <= 10 ? "TOUGH" : rank <= 20 ? "MIDDLE" : "SOFT";

  return <section className="pm-court-module sz-propseason">
    <header className="szps-head">
      <div><span className="eyebrow">ESPN SHOT DATA · MATCHUP ZONES</span><h3>{player?.name || profile?.name || "Player"} <span>vs</span> {opponentName || "Opponent"}</h3><p>Player shot profile matched with opponent defensive efficiency by court zone.</p></div>
      <div className="szps-controls">
        <div className="szps-segment"><button className={windowKey === "season" ? "active" : ""} onClick={() => setWindowKey("season")}>SEASON</button><button className={windowKey === "last20" ? "active" : ""} onClick={() => setWindowKey("last20")}>LAST 20</button></div>
        <div className="szps-segment"><button className={mode === "edge" ? "active" : ""} onClick={() => setMode("edge")}>MATCHUP</button><button className={mode === "player" ? "active" : ""} onClick={() => setMode("player")}>PLAYER</button></div>
      </div>
    </header>
    <div className="szps-summary"><div><small>PLAYER FGA</small><b>{totals.fga.toLocaleString()}</b></div><div><small>PLAYER FG%</small><b>{fmt(fg)}</b></div><div><small>PTS / SHOT</small><b>{Number.isFinite(Number(player?.points_per_shot)) ? Number(player.points_per_shot).toFixed(2) : "—"}</b></div><div><small>GAMES TRACKED</small><b>{player?.game_count ?? "—"}</b></div></div>
    <div className="szps-layout">
      <div className="szps-court-wrap">
        <div className="szps-court" style={{"--court-image": `url("${courtImage}")`}}>
          <svg viewBox="0 0 900 700" role="img" aria-label="Basketball half court with six live shooting zones">
            <defs><clipPath id="szps-court-clip"><path d="M125 40 L775 40 L875 690 L25 690 Z"/></clipPath></defs>
            <g clipPath="url(#szps-court-clip)">
              <rect x="25" y="40" width="850" height="650" fill="#b98553" fillOpacity=".13"/>
              {rows.map(x => <path key={x.key} d={x.shape} fill={x.color} fillOpacity={active?.key === x.key ? ".74" : ".48"} stroke="#fff" strokeWidth={active?.key === x.key ? "4" : "1.6"} strokeOpacity=".9" onClick={() => setSelected(x.key)} className="szps-zone" />)}
            </g>
            <g fill="none" stroke="#f7ead7" strokeWidth="3" strokeOpacity=".95">
              <path d="M125 40H775L875 690H25Z"/><path d="M105 430H795"/><path d="M300 430V345H600V430"/><path d="M345 345V555H555V345"/><path d="M390 385H510"/><path d="M375 478Q450 518 525 478"/><path d="M155 430Q450 610 745 430"/><path d="M155 430Q450 20 745 430"/><path d="M365 345A85 85 0 0 1 535 345"/><path d="M425 355H475"/><circle cx="450" cy="360" r="12"/>
            </g>
            {rows.map(x => <g key={x.key} onClick={() => setSelected(x.key)} className="szps-marker" role="button" tabIndex="0">
              <circle cx={x.cx} cy={x.cy} r="31" fill="#08131e" stroke={x.color} strokeWidth="5"/>
              <text x={x.cx} y={x.cy-3} textAnchor="middle" fill="#fff" fontSize="17" fontWeight="900">{fmt(x.playerPct)}</text>
              <text x={x.cx} y={x.cy+14} textAnchor="middle" fill="#dce8f2" fontSize="10" fontWeight="800">{x.short}</text>
            </g>)}
          </svg>
        </div>
        <div className="szps-legend"><span><i style={{background:COLORS.toughest}}/>Toughest · 1–5</span><span><i style={{background:COLORS.tough}}/>Tough · 6–10</span><span><i style={{background:COLORS.middle}}/>Middle · 11–20</span><span><i style={{background:COLORS.soft}}/>Soft · 21–30</span><span><i style={{background:COLORS.unranked}}/>Unranked</span></div>
        <p className="szps-note">Defense rank: #1 allows the lowest opponent FG% (toughest); #30 allows the highest (softest). Unqualified samples remain unranked.</p>
      </div>
      <aside className="szps-zone-list">
        {rows.map(x => <button type="button" key={x.key} className={`szps-zone-row ${selected === x.key ? "selected" : ""}`} onClick={() => setSelected(x.key)} style={{"--zone-color": x.color}}>
          <span className="szps-zone-top"><b>{x.label}</b><strong>{fmt(x.playerPct)}</strong></span>
          <span className="szps-zone-meta">{x.p?.fgm ?? "—"} / {x.p?.fga ?? "—"} made · attempts <i>·</i> {x.p?.shot_share_pct == null ? "—" : Number(x.p.shot_share_pct).toFixed(1) + "% share"}</span>
          <span className="szps-zone-rank">{mode === "player" ? (x.p ? Number(x.p.points_per_shot).toFixed(2) + " points / shot" : "Player data unavailable") : (x.rank == null ? "DEFENSE UNRANKED" : `DEF #${x.rank}/30 · ${tierLabel(x.rank)}`)} <em>{x.d?.fg_pct_allowed == null ? "Opponent FG% —" : "Opponent " + fmt(x.d.fg_pct_allowed)}</em></span>
        </button>)}
      </aside>
    </div>
    {active && <div className="szps-detail"><b>{active.label}</b><span>Player: {active.p?.fgm ?? "—"} makes / {active.p?.fga ?? "—"} attempts · {fmt(active.playerPct)} FG</span><span>Opponent: {active.rank == null ? "No qualified defensive rank" : `#${active.rank}/30 · ${tierLabel(active.rank)}`} · {active.d?.fga_allowed ?? "—"} FGA allowed · {active.d?.fg_pct_allowed == null ? "—" : fmt(active.d.fg_pct_allowed)}</span></div>}
  </section>;
}
