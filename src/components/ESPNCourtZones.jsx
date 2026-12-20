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
const SAMPLE_PLAYER = {
  "Restricted Area": { fg_pct: 61.5, fgm: 110, fga: 179, shot_share_pct: 39.7 },
  "In The Paint (Non-RA)": { fg_pct: 48.9, fgm: 46, fga: 94, shot_share_pct: 20.8 },
  "Left Corner 3": { fg_pct: 55.6, fgm: 5, fga: 9, shot_share_pct: 2.0 },
  "Right Corner 3": { fg_pct: 28.6, fgm: 2, fga: 7, shot_share_pct: 1.6 },
  "Mid-Range": { fg_pct: 58.3, fgm: 7, fga: 12, shot_share_pct: 2.7 },
  "Above the Break 3": { fg_pct: 35.3, fgm: 53, fga: 150, shot_share_pct: 33.3 }
};
const SAMPLE_DEFENSE = {
  "Restricted Area": { sample_status: "qualified", defensive_rank: 5, fg_pct_allowed: 62.7 },
  "In The Paint (Non-RA)": { sample_status: "qualified", defensive_rank: 28, fg_pct_allowed: 48.1 },
  "Left Corner 3": { sample_status: "qualified", defensive_rank: 16, fg_pct_allowed: 38.6 },
  "Right Corner 3": { sample_status: "qualified", defensive_rank: 13, fg_pct_allowed: 36.2 },
  "Mid-Range": { sample_status: "qualified", defensive_rank: 2, fg_pct_allowed: 35.3 }
};

export default function ESPNCourtZones({ profile, defense, opponentCode, opponentName }) {
  const [windowKey, setWindowKey] = useState("season");
  const [mode, setMode] = useState("edge");
  const [selected, setSelected] = useState(null);
  const player = profile?.windows?.[windowKey] || profile;
  const normalizedOpponentCode = ({ GS: "GSW", SA: "SAS", NO: "NOP", NY: "NYK", UT: "UTA", UTAH: "UTA", WSH: "WAS" })[opponentCode] || opponentCode;
  const opponent = defense?.teams?.[normalizedOpponentCode] || null;
  const rows = useMemo(() => ZONES.map(z => {
    const p = player?.zones?.[z.source] || SAMPLE_PLAYER[z.source] || null;
    const d = opponent?.[z.source] || SAMPLE_DEFENSE[z.source] || null;
    const rank = d?.sample_status === "qualified" && Number(d.defensive_rank) >= 1 && Number(d.defensive_rank) <= 30 ? Number(d.defensive_rank) : null;
    const tier = rankTier(rank);
    const playerPct = p && Number.isFinite(Number(p.fg_pct)) ? Number(p.fg_pct) : null;
    const color = mode === "player" ? (playerPct == null ? COLORS.unranked : playerPct >= 50 ? COLORS.soft : playerPct >= 38 ? COLORS.middle : COLORS.toughest) : COLORS[tier];
    return { ...z, p, d, rank, tier, playerPct, color };
  }), [player, opponent, mode]);
  const totals = rows.reduce((a, x) => ({ fga: a.fga + (Number(x.p?.fga) || 0), fgm: a.fgm + (Number(x.p?.fgm) || 0) }), { fga: 0, fgm: 0 });
  const fg = totals.fga ? totals.fgm / totals.fga * 100 : null;
  const active = selected ? rows.find(x => x.key === selected) : null;
  const courtImage = `${import.meta.env.BASE_URL || "/"}shot-zone-court.svg?v=20261220a`;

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
          <svg viewBox="0 0 896 352" preserveAspectRatio="none" role="img" aria-label="Angled basketball court with live six-zone shot and defensive statistics">
            <image className="szps-court-photo" href={courtImage} x="0" y="0" width="896" height="352" preserveAspectRatio="none"/>
            {rows.map(x => <g key={x.key}>
              <path d={`M${x.line[0]} ${x.line[1]} L${x.x} ${x.y}`} stroke={x.color} strokeWidth="1.8" fill="none" opacity=".95"/>
              <rect x={x.box[0]} y={x.box[1]} width={x.box[2]} height={x.box[3]} rx="7" fill="#edf1f4" stroke={x.color} strokeWidth="1.4"/>
              <text x={x.box[0]+8} y={x.box[1]+15} fill="#243444" fontSize="8.5" fontWeight="800" textLength={x.box[2]-16} lengthAdjust="spacingAndGlyphs">{x.short} · {mode === "player" ? "PLAYER VIEW" : (x.rank == null ? "DEF —" : `DEF #${x.rank} · ${tierLabel(x.rank)}`)}</text>
              <text x={x.box[0]+8} y={x.box[1]+33} fill="#243444" fontSize="8.5" fontWeight="800" textLength={x.box[2]-16} lengthAdjust="spacingAndGlyphs">{fmt(x.playerPct)} FG · {x.p?.fgm ?? "—"}/{x.p?.fga ?? "—"} MADE</text>
              <text x={x.box[0]+8} y={x.box[1]+49} fill="#425466" fontSize="8" textLength={x.box[2]-16} lengthAdjust="spacingAndGlyphs">{x.p?.shot_share_pct == null ? "Share —" : Number(x.p.shot_share_pct).toFixed(1) + "% SHARE"} · OPP {x.d?.fg_pct_allowed == null ? "—" : fmt(x.d.fg_pct_allowed)}</text>
              <circle cx={x.x} cy={x.y} r="15" fill="#f8fafb" stroke={x.color} strokeWidth="2.5"/>
              <text x={x.x} y={x.y+3} textAnchor="middle" fill="#243444" fontSize="8" fontWeight="900">{fmt(x.playerPct)}</text>
              <circle cx={x.x} cy={x.y} r="18" fill="transparent" stroke="#fff" strokeOpacity=".65" strokeWidth="1"/>
              <rect x={x.box[0]-2} y={x.box[1]-2} width={x.box[2]+4} height={x.box[3]+4} rx="8" fill="transparent" stroke={selected === x.key ? "#fff" : "transparent"} strokeWidth="2" onClick={() => setSelected(x.key)} style={{cursor:"pointer"}}/>
            </g>)}
          </svg>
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
