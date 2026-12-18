import { useEffect, useMemo, useState } from "react";

const POSITIONS = ["QB","RB","FB","WR","TE"];
const fmt = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? "—" : Number(v).toFixed(1);
const teamLogoUrl = team => { const abbr = String(team?.abbreviation || team?.shortDisplayName || "").toLowerCase(); return abbr ? `https://a.espncdn.com/i/teamlogos/nfl/500/${abbr}.png` : ""; };
const normalize = v => String(v || "").toLowerCase().replace(/[^a-z0-9]/g,"");
const dateKey = value => value ? new Date(value).toLocaleDateString("en-CA",{timeZone:"America/Toronto"}) : "";
const marketSets = {
  QB: [["passingYards","Passing yards"],["passingTD","Passing TDs"],["completions","Completions"],["attempts","Pass attempts"],["rushingYards","Rushing yards"]],
  RB: [["rushingYards","Rushing yards"],["rushingAttempts","Carries"],["receivingYards","Receiving yards"],["receptions","Receptions"],["targets","Targets"]],
  FB: [["rushingYards","Rushing yards"],["rushingAttempts","Carries"],["receivingYards","Receiving yards"],["receptions","Receptions"],["targets","Targets"]],
  WR: [["receivingYards","Receiving yards"],["receptions","Receptions"],["targets","Targets"],["rushingYards","Rushing yards"]],
  TE: [["receivingYards","Receiving yards"],["receptions","Receptions"],["targets","Targets"],["rushingYards","Rushing yards"]]
};
const getSeason = (p,key) => p?.season?.[key] ?? null;
const getWindow = (p,window,key) => p?.windows?.[window]?.[key] ?? null;

export default function NFLTeamProfiles({data,propData,injuryData,selectedTeamId,onSelectTeam,onBackToMatchups,standalone=false}) {
  const teamId = selectedTeamId || "";
  const setTeamId = onSelectTeam || (()=>{});
  const [playerId,setPlayerId] = useState(()=>{try{return sessionStorage.getItem("smartprops-nfl-player")||"";}catch{return "";}});
  useEffect(()=>{try{sessionStorage.setItem("smartprops-nfl-team",teamId);sessionStorage.setItem("smartprops-nfl-player",playerId);}catch{}},[teamId,playerId]);
  const [market,setMarket] = useState("");
  const [activePosition,setActivePosition] = useState("QB");
  const today = dateKey(new Date().toISOString());
  const todayGames = useMemo(() => (data?.slateGames||[]).filter(g=>dateKey(g.date)===today),[data,today]);
  const teams = useMemo(() => {
    const found = new Map();
    todayGames.forEach(game => [game.awayTeam,game.homeTeam].forEach(team => {
      if(team?.id && !found.has(String(team.id))) found.set(String(team.id),team);
    }));
    return [...found.values()].sort((a,b)=>String(a.name||"").localeCompare(String(b.name||"")));
  },[todayGames]);
  const allSlateGames = data?.slateGames || [];
  const selectedTeam = allSlateGames.flatMap(g=>[g.awayTeam,g.homeTeam]).find(t=>String(t?.id)===String(teamId)) || teams.find(t=>String(t.id)===String(teamId)) || null;
  const teamName = selectedTeam?.name || "";
  const selectedMatchup = allSlateGames.find(g=>!g.completed&&(String(g.awayTeam?.id)===String(teamId)||String(g.homeTeam?.id)===String(teamId))) || allSlateGames.find(g=>String(g.awayTeam?.id)===String(teamId)||String(g.homeTeam?.id)===String(teamId));
  const opposingTeam = selectedMatchup ? (String(selectedMatchup.awayTeam?.id)===String(teamId)?selectedMatchup.homeTeam:selectedMatchup.awayTeam) : null;
  const currentRosterIds = new Set(data?.meta?.currentRosterPlayerIds || []);
  const rosterFeedUpdatedAt = data?.meta?.currentRosterUpdatedAt || data?.meta?.generatedAt;
  const rosterFeedFresh = currentRosterIds.size > 100 && Number.isFinite(Date.parse(rosterFeedUpdatedAt || "")) && Date.now() - Date.parse(rosterFeedUpdatedAt) <= 48 * 60 * 60 * 1000;
  const injuryUpdatedAt = injuryData?.meta?.updatedAt;
  const injuryFeedFresh = Boolean(injuryUpdatedAt && Number.isFinite(Date.parse(injuryUpdatedAt)) && Date.now() - Date.parse(injuryUpdatedAt) <= 6 * 60 * 60 * 1000);
  const injuryByName = new Map((injuryData?.players || []).map(item => [normalize(item.player), item]));
  const playerAvailability = p => {
    const report = injuryByName.get(normalize(p?.player));
    const status = String(report?.status || "").trim().toUpperCase().replace(/[_-]+/g," ").replace(/\\s+/g," ");
    if (!injuryFeedFresh) return { label:"STATUS UNVERIFIED", kind:"unknown", detail:"Injury report is missing or older than 6 hours." };
    if (!report) return { label:"NOT LISTED", kind:"unknown", detail:"No player-specific status was supplied by the current injury report." };
    if (["ACTIVE","HEALTHY","AVAILABLE"].includes(status)) return { label:"ACTIVE", kind:"active", detail:"Listed as " + status + " on the current injury report." };
    if (["OUT","IR","INJURED RESERVE","RESERVE/INJURED","PUP","PHYSICALLY UNABLE TO PERFORM","NFI","NON FOOTBALL INJURY","SUSPENDED","SUSPENSION","INACTIVE","NOT PLAYING","NOT EXPECTED TO PLAY","DNP"].includes(status)) return { label:status, kind:"out", detail:report.description || report.injury || "Listed unavailable on the current injury report." };
    if (["QUESTIONABLE","DOUBTFUL","LIMITED","DAY TO DAY"].includes(status)) return { label:status, kind:"warning", detail:report.description || report.injury || "Availability is not confirmed." };
    return { label:status || "STATUS UNVERIFIED", kind:"unknown", detail:report.description || report.injury || "Availability is not confirmed." };
  };
  const roster = useMemo(() => (data?.players||[]).filter(p=>String(p.teamId||p.games?.[0]?.teamId||"")===String(teamId)&&POSITIONS.includes(p.position)&&(!rosterFeedFresh||currentRosterIds.has(String(p.playerId)))).sort((a,b)=>POSITIONS.indexOf(a.position)-POSITIONS.indexOf(b.position)||a.player.localeCompare(b.player)),[data,teamId,rosterFeedFresh]);
  const player = roster.find(p=>String(p.playerId)===String(playerId)) || null;
  const positionTabs = ["QB","RB","WR","TE"];
  const positionCount = position => roster.filter(p=>position==="RB"?(p.position==="RB"||p.position==="FB"):p.position===position).length;
  const visibleRoster = roster.filter(p=>activePosition==="RB"?(p.position==="RB"||p.position==="FB"):p.position===activePosition);
  const options = marketSets[player?.position] || [];
  const activeMarket = options.some(x=>x[0]===market)?market:(options[0]?.[0]||"");
  const playerStatus = player ? playerAvailability(player) : null;
  const injuryStatus = playerStatus?.label || "Not listed";
  const upcomingGame = allSlateGames.filter(g=>!g.completed).find(g=>(String(g.awayTeam?.id)===String(player?.teamId))||(String(g.homeTeam?.id)===String(player?.teamId))) || allSlateGames.find(g=>(String(g.awayTeam?.id)===String(player?.teamId))||(String(g.homeTeam?.id)===String(player?.teamId)));
  const opponentTeam = upcomingGame ? (String(upcomingGame.awayTeam?.id)===String(player?.teamId)?upcomingGame.homeTeam:upcomingGame.awayTeam) : null;
  const defenseRows = (data?.defenses||[]).filter(r=>r.position===player?.position&&Number.isFinite(Number(r[activeMarket])));
  const rankedDefense = defenseRows.slice().sort((a,b)=>Number(b[activeMarket])-Number(a[activeMarket]));
  const opponentDefense = rankedDefense.find(r=>String(r.teamId)===String(opponentTeam?.id));
  const defenseRank = opponentDefense ? rankedDefense.findIndex(r=>r.teamId===opponentDefense.teamId)+1 : null;
  const event = (propData?.events||[]).find(e=>String(e.gameId)===String(upcomingGame?.id));
  const fdLine = (event?.outcomes||[]).find(o=>o.market===activeMarket&&(String(o.playerId||"")===String(player?.playerId)||normalize(o.player)===normalize(player?.player)));
  const games = (player?.games||[]).slice().sort((a,b)=>new Date(b.gameDate)-new Date(a.gameDate));
  const hitRate = (n) => {
    if(!fdLine||!Number.isFinite(Number(fdLine.line))) return null;
    const vals=games.slice(0,n).map(g=>g[activeMarket]).filter(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v))&&Number(v)!==Number(fdLine.line));
    return vals.length?Math.round(vals.filter(v=>Number(v)>Number(fdLine.line)).length/vals.length*100):null;
  };
  return <section id="nfl-team-profiles" className="nfl-section nfl-team-profiles" style={standalone?{maxWidth:1100,margin:"0 auto",width:"100%"}:undefined}>
    <div className="nfl-section-head"><div><div className="eyebrow">{standalone&&selectedTeam?"NFL TEAM PROFILE":"TONIGHT'S TEAMS"}</div><h3>{standalone&&selectedTeam?teamName:"Open a team profile"}</h3></div>{standalone&&selectedTeam?<button type="button" className="nfl-profile-back" onClick={onBackToMatchups}>Back to matchups</button>:<span className="nfl-count">{teams.length} teams playing</span>}</div>
    <p className="nfl-intro">Only teams playing tonight are listed. Select a team to open its roster, then choose a player to view season averages, recent form, game logs and available FanDuel lines.</p>
    {!standalone&&teams.length ? <div className="nfl-team-profile-grid">{teams.map(team=>{
      const count=(data?.players||[]).filter(p=>String(p.teamId||p.games?.[0]?.teamId||"")===String(team.id)&&POSITIONS.includes(p.position)).length;
      return <button type="button" key={team.id} className={"nfl-team-profile-tile"+(teamId===String(team.id)?" active":"")} onClick={()=>{setTeamId(String(team.id));setPlayerId("");setMarket("");setActivePosition("QB");}}>
        <div style={{display:"flex",alignItems:"center",gap:9,width:"100%",textAlign:"left"}}>{teamLogoUrl(team)&&<img src={teamLogoUrl(team)} alt="" style={{display:"block",width:40,height:40,objectFit:"contain",flex:"0 0 40px"}} onError={e=>{e.currentTarget.style.display="none";}}/>}<div style={{display:"flex",flexDirection:"column",alignItems:"flex-start",justifyContent:"center",gap:4,minWidth:0,flex:"1 1 auto"}}><div style={{display:"block",width:"100%",fontSize:13,fontWeight:900,lineHeight:1.2,color:"#7dd3fc",textAlign:"left",overflowWrap:"anywhere"}}>{team.name||team.abbreviation}</div><div style={{display:"block",width:"100%",fontSize:10,fontWeight:800,lineHeight:1.2,color:"#aebdcb",textAlign:"left"}}>{todayGames.some(g=>String(g.homeTeam?.id)===String(team.id))?"HOME":todayGames.some(g=>String(g.awayTeam?.id)===String(team.id))?"AWAY":"TEAM"}</div></div></div><small>{count} tracked players</small>
      </button>;
    })}</div> : <div className="nfl-empty">No teams are available in the current NFL schedule feed.</div>}
    {teamName&&<div className="nfl-team-roster" style={standalone?{border:"2px solid #38bdf8",boxShadow:"0 0 0 3px rgba(56,189,248,.16)",borderRadius:12,padding:16,background:"rgba(56,189,248,.13)"}:undefined}>
      <div className="nfl-team-profile-title"><div><small style={standalone?{color:"#38bdf8",fontWeight:900,letterSpacing:".12em"}:undefined}>SELECTED TEAM · TEAM PROFILE</small><h4 style={{display:"flex",alignItems:"center",gap:10}}>{teamLogoUrl(selectedTeam)&&<img src={teamLogoUrl(selectedTeam)} alt="" style={{width:38,height:38,objectFit:"contain"}} onError={e=>{e.currentTarget.style.display="none";}}/>}{teamName}</h4><span>{roster.length} tracked offensive players</span></div><button type="button" className="nfl-profile-back" onClick={()=>{setTeamId("");setPlayerId("");}}>Back to tonight's teams</button></div>
      {opposingTeam?.id&&<div className="nfl-opponent-tabs" role="tablist" aria-label="Switch between matchup teams" style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,margin:"14px 0 8px"}}><button type="button" role="tab" aria-selected="true" style={{padding:"10px 8px",borderRadius:9,border:"2px solid #0284c7",background:"#dbeafe",color:"#075985",fontWeight:900}}>{selectedTeam?.abbreviation||teamName}</button><button type="button" role="tab" aria-selected="false" onClick={()=>{setTeamId(String(opposingTeam.id));setPlayerId("");setMarket("");setActivePosition("QB");}} style={{padding:"10px 8px",borderRadius:9,border:"1px solid #b8c9d8",background:"#eef2f6",color:"#075985",fontWeight:900}}>{opposingTeam.abbreviation||opposingTeam.name}</button></div>}
      <div className="nfl-position-tabs" role="tablist" aria-label="Filter players by position" style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:8,margin:"16px 0 12px"}}>{positionTabs.map(position=><button type="button" role="tab" aria-selected={activePosition===position} key={position} onClick={()=>{setActivePosition(position);setPlayerId("");setMarket("");}} style={{minWidth:0,padding:"11px 6px",borderRadius:10,border:activePosition===position?"2px solid #38bdf8":"1px solid #cbd5e1",background:activePosition===position?"#dbeafe":"#f1f5f9",color:"#075985",fontWeight:900,fontSize:13,boxShadow:activePosition===position?"0 0 0 2px rgba(56,189,248,.22)":"none"}}>{position}<span style={{display:"block",fontSize:11,opacity:.9,marginTop:3}}>{positionCount(position)} players</span></button>)}</div>
      <div className="nfl-availability-legend" style={{display:"flex",flexWrap:"wrap",gap:8,margin:"8px 0 12px",fontSize:12,color:"#334155"}}>
        <span>Availability: <b style={{color:"#166534"}}>● ACTIVE</b></span><span><b style={{color:"#b91c1c"}}>● OUT / INACTIVE</b></span><span><b style={{color:"#a16207"}}>● QUESTIONABLE / DOUBTFUL</b></span><span><b style={{color:"#475569"}}>● UNVERIFIED</b></span>
      </div>
      {!rosterFeedFresh&&<div className="nfl-empty" style={{marginBottom:10}}>Current roster feed is stale or unavailable. Player list cannot be fully verified against today's roster.</div>}
      <div className="nfl-roster-player-grid">{visibleRoster.map(p=>{const status=playerAvailability(p);return <button type="button" key={p.playerId} className={"nfl-roster-player"+(String(playerId)===String(p.playerId)?" active":"")} onClick={()=>{setPlayerId(String(p.playerId));setMarket("");}}>
        <span>{p.position}</span><b>{p.player}</b><small>{p.season?.gamesPlayed||0} GP · L5 {fmt(p.windows?.L5?.[p.position==="QB"?"passingYards":p.position==="RB"||p.position==="FB"?"rushingYards":"receivingYards"])}</small>
        <strong style={{display:"inline-flex",alignItems:"center",gap:5,marginTop:6,fontSize:10,fontWeight:900,color:status.kind==="active"?"#166534":status.kind==="out"?"#b91c1c":status.kind==="warning"?"#a16207":"#475569"}}>{status.kind==="active"?"✓":status.kind==="out"?"✕":status.kind==="warning"?"⚠":"●"} {status.label}</strong>
      </button>})}</div>
      {!roster.length&&<div className="nfl-empty">No player records are currently available for this team.</div>}
      {!!roster.length&&!visibleRoster.length&&<div className="nfl-empty">No tracked {activePosition} players are available for this team.</div>}
    </div>}
    {player&&<div className="nfl-player-profile">
      <div className="nfl-team-profile-title"><div><small>{player.position} · {player.teamAbbreviation||teamName}</small><h4>{player.player}</h4><span>Roster / injury report: {injuryStatus}</span></div><span className="nfl-profile-status" style={{background:playerStatus?.kind==="active"?"#dcfce7":playerStatus?.kind==="out"?"#fee2e2":playerStatus?.kind==="warning"?"#fef3c7":"#e2e8f0",color:playerStatus?.kind==="active"?"#166534":playerStatus?.kind==="out"?"#991b1b":playerStatus?.kind==="warning"?"#92400e":"#334155",border:"1px solid currentColor",padding:"6px 9px",borderRadius:8,fontWeight:900}}>{playerStatus?.kind==="active"?"✓ ":playerStatus?.kind==="out"?"✕ ":playerStatus?.kind==="warning"?"⚠ ":"● "}{injuryStatus}</span></div>
      {playerStatus&&<div style={{margin:"10px 0",padding:"10px 12px",borderRadius:8,background:playerStatus.kind==="active"?"#f0fdf4":playerStatus.kind==="out"?"#fef2f2":playerStatus.kind==="warning"?"#fffbeb":"#f1f5f9",color:"#1e293b",border:"1px solid #cbd5e1",fontSize:13,fontWeight:700}}>{playerStatus.detail}{injuryUpdatedAt?" · Report updated "+new Date(injuryUpdatedAt).toLocaleString("en-CA",{timeZone:"America/Toronto"}):""}</div>}
      <div className="nfl-player-tools"><div className="field"><label>Stat category</label><select className="select" value={activeMarket} onChange={e=>setMarket(e.target.value)}>{options.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div></div>
      <div className="nfl-profile-stat-grid">
        {[["L5 AVG",getWindow(player,"L5",activeMarket)],["L10 AVG",getWindow(player,"L10",activeMarket)],["L15 AVG",getWindow(player,"L15",activeMarket)],["L20 AVG",getWindow(player,"L20",activeMarket)],["SEASON AVG",getSeason(player,activeMarket)],["GAMES",player.season?.gamesPlayed]].map(([label,value])=><div key={label}><small>{label}</small><b>{fmt(value)}</b></div>)}
      </div>
      <div className="nfl-profile-line"><div><small>UPCOMING OPPONENT · DvP</small><b>{opponentTeam?.name||"No upcoming opponent"}{defenseRank?" · #"+defenseRank+"/32 soft":""}</b></div><div><small>FANDUEL MAIN OVER</small><b>{fdLine?String(fdLine.line)+" · "+(Number(fdLine.odds)>0?"+":"")+fdLine.odds:"Not verified"}</b></div><div><small>L5 / L10 / L20 OVER HIT RATE</small><b>{hitRate(5)??"—"}% / {hitRate(10)??"—"}% / {hitRate(20)??"—"}%</b></div></div>
      <div className="nfl-profile-game-log"><div className="nfl-profile-log-head"><b>RECENT GAME LOG</b><span>{options.find(x=>x[0]===activeMarket)?.[1]}</span></div>
        <div className="table-wrap"><table><thead><tr><th>Date</th><th>OPP</th><th>STATUS</th><th>{options.find(x=>x[0]===activeMarket)?.[1]||"Stat"}</th><th>ROLE</th></tr></thead><tbody>{games.slice(0,10).map(g=><tr key={g.gameId}><td>{g.gameDate?new Date(g.gameDate).toLocaleDateString("en-CA",{month:"numeric",day:"numeric",timeZone:"America/Toronto"}):"—"}</td><td>{g.opponent||"—"}</td><td>{g.gameStatus||"—"}</td><td>{fmt(g[activeMarket])}</td><td>{fmt(g.targets??g.rushingAttempts)}</td></tr>)}</tbody></table>{!games.length&&<div className="nfl-empty">No verified game logs for this player.</div>}</div>
      </div>
      <div className="nfl-profile-note">FanDuel lines, hit rates and role statistics are shown only when the matching source data is available. A missing value is not estimated.</div>
    </div>}
  </section>;
}
