import { useEffect, useMemo, useState } from "react";
import { Activity, Search, Shield } from "lucide-react";

const MARKETS = [
  { key: "rushingYards", label: "Rushing yards", short: "RUSH YDS" },
  { key: "receivingYards", label: "Receiving yards", short: "REC YDS" },
  { key: "receptions", label: "Receptions", short: "REC" }
];
const fmt = v => v === null || v === undefined ? "—" : Number(v).toFixed(1);
const dateFmt = v => v ? new Date(v).toLocaleDateString("en-CA", { month: "short", day: "numeric" }) : "—";

export default function NFLDashboard() {
  const [data, setData] = useState(null), [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(""), [position, setPosition] = useState("All skill positions"), [selectedId, setSelectedId] = useState(""), [market, setMarket] = useState("rushingYards");
  useEffect(() => {
    let active = true;
    fetch(`${import.meta.env.BASE_URL}data/nfl-analytics.json?t=${Date.now()}`)
      .then(r => { if (!r.ok) throw new Error("NFL analytics file is unavailable."); return r.json(); })
      .then(json => { if (active) { setData(json); setError(""); } })
      .catch(e => { if (active) setError(e.message || "NFL data could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const players = useMemo(() => (data?.players || []).filter(p =>
    ["RB","FB","WR","TE"].includes(p.position) &&
    (position === "All skill positions" || p.position === position) &&
    (!query || (p.player + " " + p.team).toLowerCase().includes(query.toLowerCase()))
  ).sort((a,b) => a.player.localeCompare(b.player)), [data, position, query]);
  const selected = players.find(p => String(p.playerId) === String(selectedId)) || players[0] || null;
  const marketInfo = MARKETS.find(m => m.key === market) || MARKETS[0];
  const defenses = useMemo(() => (data?.defenses || []).filter(d => d.team && d.position === selected?.position && Number.isFinite(d[market])), [data, selected, market]);
  const ranked = [...defenses].sort((a,b) => a[market] - b[market]);
  useEffect(() => { if (selected && String(selectedId) !== String(selected.playerId)) setSelectedId(String(selected.playerId)); }, [selected, selectedId]);

  if (loading) return <div className="empty">Loading NFL analytics…</div>;
  if (!data) return <section className="panel"><div className="eyebrow">NFL DATA</div><h2>NFL dashboard</h2><div className="note-box">{error || "NFL analytics are not available."}</div></section>;

  return <div className="nfl-dashboard">
    <div className="hero"><div><div className="eyebrow">NFL · PLAYER PROP RESEARCH</div><h2>NFL dashboard</h2><div className="subtle">Skill-position research · rushing yards, receiving yards and receptions.</div></div><span className="tag">2026 SEASON</span></div>
    <div className="grid stats-grid" style={{marginTop:12}}>
      <div className="metric"><div className="label">PLAYERS TRACKED</div><div className="value">{data.meta.playerCount}</div><div className="note">ESPN player records</div></div>
      <div className="metric"><div className="label">COMPLETED GAMES</div><div className="value">{data.meta.completedGames}</div><div className="note">Season game summaries</div></div>
      <div className="metric"><div className="label">PLAYER GAME LOGS</div><div className="value">{Number(data.meta.playerGameRows).toLocaleString()}</div><div className="note">Individual player-game rows</div></div>
    </div>
    <section className="panel" style={{marginTop:14}}>
      <div className="panel-title"><div><div className="eyebrow">PLAYER DATABASE</div><h3>Find a player</h3></div><span className="tag">{players.length} PLAYERS</span></div>
      <div className="grid" style={{gridTemplateColumns:"minmax(0,1fr) 190px",gap:10}}>
        <div className="field"><label>Search player or team</label><div style={{position:"relative"}}><Search size={15} style={{position:"absolute",left:12,top:13,opacity:.65}}/><input className="input" style={{paddingLeft:36}} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search NFL players…"/></div></div>
        <div className="field"><label>Position</label><select className="select" value={position} onChange={e=>setPosition(e.target.value)}>{["All skill positions","RB","WR","TE","FB"].map(p=><option key={p}>{p}</option>)}</select></div>
      </div>
      <div className="table-wrap" style={{marginTop:12,maxHeight:300,overflow:"auto"}}><table><thead><tr><th>Player</th><th>Pos</th><th>Team</th><th>GP</th><th>Season {marketInfo.short}</th></tr></thead><tbody>
        {players.slice(0,100).map(p=><tr key={p.playerId} onClick={()=>setSelectedId(String(p.playerId))} style={{cursor:"pointer",background:String(selected?.playerId)===String(p.playerId)?"rgba(87,220,176,.09)":undefined}}><td className="player-name">{p.player}</td><td>{p.position}</td><td>{p.teamAbbreviation||p.team}</td><td>{p.season.gamesPlayed}</td><td>{fmt(p.season[market])}</td></tr>)}
      </tbody></table>{!players.length&&<div className="empty">No players match this search.</div>}</div>
      {players.length>100&&<div className="subtle" style={{marginTop:8}}>Showing first 100 results. Narrow the search to find a player.</div>}
    </section>
    {selected&&<section className="panel" style={{marginTop:14}}>
      <div className="panel-title"><div><div className="eyebrow">PLAYER RESEARCH</div><h3>{selected.player} <span className="muted">· {selected.team}</span></h3></div><span className="tag">{selected.position}</span></div>
      <div className="field" style={{maxWidth:260,marginBottom:12}}><label>Research market</label><select className="select" value={market} onChange={e=>setMarket(e.target.value)}>{MARKETS.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></div>
      <div className="trend-grid">{["L5","L10","L15","L20"].map(w=><div className="trend" key={w}><span>{w} AVG</span><strong>{fmt(selected.windows?.[w]?.[market])}</strong><span>{selected.windows?.[w]?.gamesPlayed||0} games</span></div>)}<div className="trend"><span>SEASON AVG</span><strong>{fmt(selected.season?.[market])}</strong><span>{selected.season?.gamesPlayed||0} games</span></div></div>
      <div className="panel-title" style={{marginTop:18}}><h3>Recent game log</h3><span className="tag">{marketInfo.short}</span></div>
      <div className="table-wrap"><table><thead><tr><th>Date</th><th>Opponent</th><th>Status</th><th>{marketInfo.label}</th><th>Usage</th></tr></thead><tbody>{(selected.games||[]).slice(0,20).map(g=><tr key={g.gameId}><td>{dateFmt(g.gameDate)}</td><td>{g.opponent||"—"}</td><td>{g.gameStatus||"Final"}</td><td className="player-name">{fmt(g[market])}</td><td>{market==="rushingYards"?fmt(g.rushingAttempts)+" carries":fmt(g.targets)+" targets"}</td></tr>)}</tbody></table></div>
      <div className="note-box" style={{marginTop:12}}>Historical results only. No verified FanDuel player lines or odds are connected; no sportsbook prices are invented.</div>
    </section>}
    <section className="panel" style={{marginTop:14}}>
      <div className="panel-title"><div><div className="eyebrow">DEFENSIVE MATCHUPS</div><h3>Position allowances</h3></div><Shield size={18}/></div>
      {ranked.length?<div className="table-wrap"><table><thead><tr><th>Defense</th><th>Pos</th><th>Games</th><th>{marketInfo.label} allowed / game</th><th>Rank</th></tr></thead><tbody>{ranked.map((d,i)=><tr key={d.teamId+"-"+d.position}><td className="player-name">{d.team}</td><td>{d.position}</td><td>{d.gamesPlayed}</td><td>{fmt(d[market])}</td><td>#{i+1}/{ranked.length}</td></tr>)}</tbody></table></div>:<div className="empty">No verified position allowance sample is available yet.</div>}
    </section>
    <div className="note-box" style={{marginTop:14}}><Activity size={13} style={{display:"inline",marginRight:7}}/>ESPN public data · Updated {new Date(data.meta.generatedAt).toLocaleString("en-CA",{timeZone:"America/Toronto"})} · {data.meta.limitations}</div>
  </div>;
}
