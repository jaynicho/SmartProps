import React, { useMemo, useState } from "react";
import "./ESPNCourtZones.css";

const ZONES = [
  { source: "Restricted Area", key: "restricted_area", label: "Restricted Area", short: "RA", x: 379, y: 93, box: [258, 4, 136, 58], line: [326, 62] },
  { source: "In The Paint (Non-RA)", key: "paint", label: "Paint", short: "PAINT", x: 517, y: 96, box: [495, 4, 155, 58], line: [572, 62] },
  { source: "Left Corner 3", key: "corner_left", label: "Left Corner 3", short: "LC3", x: 227, y: 128, box: [18, 151, 150, 58], line: [168, 180] },
  { source: "Right Corner 3", key: "corner_right", label: "Right Corner 3", short: "RC3", x: 668, y: 128, box: [728, 151, 150, 58], line: [728, 180] },
  { source: "Mid-Range", key: "midrange", label: "Mid-range", short: "MID", x: 335, y: 173, box: [252, 288, 150, 58], line: [327, 288] },
  { source: "Above the Break 3", key: "above_break_3", label: "AB3", short: "AB3", x: 550, y: 253, box: [475, 288, 205, 58], line: [578, 288] }
];
const COLORS = { toughest: "#ef625e", tough: "#ed9458", middle: "#e9c65d", soft: "#45c995", unranked: "#49a9e8" };
const rankTier = rank => rank == null ? "unranked" : rank <= 5 ? "toughest" : rank <= 10 ? "tough" : rank <= 20 ? "middle" : "soft";
const fmt = value => value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? "—" : Number(value).toFixed(1) + "%";
const tierLabel = rank => rank == null ? "UNRANKED" : rank <= 5 ? "TOUGHEST" : rank <= 10 ? "TOUGH" : rank <= 20 ? "MIDDLE" : "SOFT";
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
    const color = mode === "player" ? (playerPct == null ? COLORS.unranked : playerPct >= 50 ? COLORS.soft : playerPct >= 38 ? COLORS.middle : COLORS.toughest) : COLORS[tier];
    return { ...z, p, d, rank, tier, playerPct, color };
  }), [player, opponent, mode]);
  const totals = rows.reduce((a, x) => ({ fga: a.fga + (Number(x.p?.fga) || 0), fgm: a.fgm + (Number(x.p?.fgm) || 0) }), { fga: 0, fgm: 0 });
  const fg = totals.fga ? totals.fgm / totals.fga * 100 : null;
  const active = selected ? rows.find(x => x.key === selected) : null;
  const courtImage = "https://upload.wikimedia.org/wikipedia/commons/f/f0/NBA_basketball_court_perspective_top_view.webp";

  return <section className="pm-court-module sz-propseason">
    <header className="szps-head">
      <div><span className="eyebrow">ESPN SHOT DATA · MATCHUP ZONES</span><h3>{player?.name || profile?.name || "Player"} <span>vs</span> {opponentName || "Opponent"}</h3><p>Live player shot profile matched with opponent defensive efficiency by court zone.</p></div>
      <div className="szps-controls">
        <div className="szps-segment"><button className={windowKey === "season" ? "active" : ""} onClick={() => setWindowKey("season")}>SEASON</button><button className={windowKey === "last20" ? "active" : ""} onClick={() => setWindowKey("last20")}>LAST 20</button></div>
        <div className="szps-segment"><button className={mode === "edge" ? "active" : ""} onClick={() => setMode("edge")}>MATCHUP</button><button className={mode === "player" ? "active" : ""} onClick={() => setMode("player")}>PLAYER</button></div>
      </div>
    </header>
    <div className="szps-summary"><div><small>PLAYER FGA</small><b>{totals.fga.toLocaleString()}</b></div><div><small>PLAYER FG%</small><b>{fmt(fg)}</b></div><div><small>PTS / SHOT</small><b>{Number.isFinite(Number(player?.points_per_shot)) ? Number(player.points_per_shot).toFixed(2) : "—"}</b></div><div><small>GAMES TRACKED</small><b>{player?.game_count ?? "—"}</b></div></div>
    <div className="szps-layout">
      <div className="szps-court-wrap">
        <div className="szps-court">
          <img className="szps-court-photo" src={courtImage} alt="Full NBA basketball court, hardwood floor, overhead view" />
        </div>
        <div className="szps-legend">
          <span><i style={{background:COLORS.toughest}}/>Toughest 1–5</span>
          <span><i style={{background:COLORS.tough}}/>Tough 6–10</span>
          <span><i style={{background:COLORS.middle}}/>Middle 11–20</span>
          <span><i style={{background:COLORS.soft}}/>Soft 21–30</span>
          <span><i style={{background:COLORS.unranked}}/>Unranked / low sample</span>
        </div>
        <p className="szps-note">Defense rank: #1 allows the lowest opponent FG% (toughest); #30 allows the highest (softest). Displayed player values come from the selected ESPN sample; missing data stays blank.</p>
      </div>
      <aside className="szps-zone-list">
        {rows.map(x => <button type="button" key={x.key} className={`szps-zone-row ${selected === x.key ? "selected" : ""}`} onClick={() => setSelected(x.key)} style={{"--zone-color": x.color}}>
          <span className="szps-zone-top"><b>{x.label}</b><strong>{fmt(x.playerPct)}</strong></span>
          <span className="szps-zone-meta">{x.p?.fgm ?? "—"} / {x.p?.fga ?? "—"} made · attempts · {x.p?.shot_share_pct == null ? "—" : Number(x.p.shot_share_pct).toFixed(1) + "% share"}</span>
          <span className="szps-zone-rank">{mode === "player" ? (x.p ? (Number.isFinite(Number(x.p.points_per_shot)) ? Number(x.p.points_per_shot).toFixed(2) + " points / shot" : "Points / shot —") : "Player data unavailable") : (x.rank == null ? "DEFENSE UNRANKED" : `DEF #${x.rank}/30 · ${tierLabel(x.rank)}`)} <em>{x.d?.fg_pct_allowed == null ? "Opponent FG% —" : "Opponent " + fmt(x.d.fg_pct_allowed)}</em></span>
        </button>)}
      </aside>
    </div>
    {active && <div className="szps-detail"><b>{active.label}</b><span>Player: {active.p?.fgm ?? "—"} makes / {active.p?.fga ?? "—"} attempts · {fmt(active.playerPct)} FG</span><span>Opponent: {active.rank == null ? "No qualified defensive rank" : `#${active.rank}/30 · ${tierLabel(active.rank)}`} · {active.d?.fga_allowed ?? "—"} FGA allowed · {active.d?.fg_pct_allowed == null ? "—" : fmt(active.d.fg_pct_allowed)}</span></div>}
  </section>;
}
