import React, { useMemo, useState } from "react";
import "./ESPNCourtZones.css";
import ShotZoneCourt from "./ShotZoneCourt";

const ZONES = [
  { source: "Restricted Area", key: "restricted_area", courtId: "RA", label: "Restricted Area", short: "RA" },
  { source: "In The Paint (Non-RA)", key: "paint", courtId: "Paint", label: "Paint", short: "PAINT" },
  { source: "Left Corner 3", key: "corner_left", courtId: "LC3", label: "Left Corner 3", short: "LC3" },
  { source: "Right Corner 3", key: "corner_right", courtId: "RC3", label: "Right Corner 3", short: "RC3" },
  { source: "Mid-Range", key: "midrange", courtId: "Mid", label: "Mid-range", short: "MID" },
  { source: "Above the Break 3", key: "above_break_3", courtId: "AB3", label: "Above the Break 3", short: "AB3" }
];
const COLORS = { toughest: "#b91c3c", tough: "#e07a24", middle: "#e9c65d", soft: "#45c995", unranked: "#49a9e8" };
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
  const courtZones = rows.filter(x => x.p || x.rank != null).map(x => ({
    id: x.courtId,
    label: x.short,
    fga: Number(x.p?.fga) || 0,
    fgPct: x.playerPct,
    rank: x.rank,
    difficulty: mode === "player" ? "PLAYER FG%" : tierLabel(x.rank),
    color: x.color
  }));
  const selectedCourtId = rows.find(x => x.key === selected)?.courtId || null;

  return <section className="pm-court-module sz-propseason">
    <header className="szps-head">
      <div><span className="eyebrow">ESPN SHOT DATA · MATCHUP ZONES</span><h3>{player?.name || profile?.name || "Player"} <span>vs</span> {opponentName || "Opponent"}</h3><p>Live player shot profile matched with opponent defensive efficiency by court zone.</p></div>
      <div className="szps-controls">
        <div className="szps-segment"><button className={windowKey === "season" ? "active" : ""} onClick={() => {setWindowKey("season");setSelected(null);}}>SEASON</button><button className={windowKey === "last20" ? "active" : ""} onClick={() => {setWindowKey("last20");setSelected(null);}}>LAST 20</button></div>
        <div className="szps-segment"><button className={mode === "edge" ? "active" : ""} onClick={() => {setMode("edge");setSelected(null);}}>MATCHUP</button><button className={mode === "player" ? "active" : ""} onClick={() => {setMode("player");setSelected(null);}}>PLAYER</button></div>
      </div>
    </header>
    <div className="szps-summary"><div><small>PLAYER FGA</small><b>{totals.fga.toLocaleString()}</b></div><div><small>PLAYER FG%</small><b>{fmt(fg)}</b></div><div><small>PTS / SHOT</small><b>{Number.isFinite(Number(player?.points_per_shot)) ? Number(player.points_per_shot).toFixed(2) : "—"}</b></div><div><small>GAMES TRACKED</small><b>{player?.game_count ?? "—"}</b></div></div>
    <ShotZoneCourt zones={courtZones} selectedZoneId={selectedCourtId} onSelectZone={zone => setSelected(rows.find(x => x.courtId === zone.id)?.key || null)} />
    <div className="szps-layout" style={{gridTemplateColumns:"minmax(0, 1fr)"}}>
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
