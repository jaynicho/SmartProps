import Simulator from "./components/Simulator";
import { useEffect, useMemo, useState } from "react";
import { Activity, CalendarDays, Clock3, Database, Plus, RefreshCw, Search, Users, CircleHelp, Trash2, ChevronRight } from "lucide-react";
import { useLiveProps } from "./hooks/useLiveProps";
import { hitRate } from "./lib/analytics";
import { dvpTier, normalizeDvpTeam, selectDvpMatchupSignals } from "./lib/dvpCalculator.js";
import { buildDiscoveryBoard } from "./lib/discovery";
import DiscoveryBoard from "./components/DiscoveryBoard";
import DataFreshness from "./components/DataFreshness";
import UnifiedPlayerResearch from "./components/UnifiedPlayerResearch";
import ESPNCourtZones from "./components/ESPNCourtZones.jsx";
import ReboundAssistIntel from "./components/ReboundAssistIntel.jsx";
import GameLogPerformanceChart from "./components/GameLogPerformanceChart.jsx";
import DailySlateBoard from "./components/DailySlateBoard";
import NBASoftestMatchups from "./components/NBASoftestMatchups";
import AskAnything from "./components/AskAnything";
import NFLDashboard from "./components/NFLDashboard";
import NFLSimulator from "./components/NFLSimulator.jsx";

const NAV=["Home","Player Props","Player Profile","Discover","Matchups","Defense","My Slip"];
const MARKETS=[{key:"points",label:"Points",short:"PTS"},{key:"rebounds",label:"Rebounds",short:"REB"},{key:"assists",label:"Assists",short:"AST"}];
const safe=v=>v===null||v===undefined||v===""?"—":v;
const americanToDecimal=o=>o>0?1+o/100:1+100/Math.abs(o);
const formatOdds=v=>v>0?"+"+v:String(v);
const fanDuelMarketLabel=k=>({
 "player_points":"POINTS","player_rebounds":"REBOUNDS","player_assists":"ASSISTS","player_threes":"THREES MADE",
 "player_steals":"STEALS","player_blocks":"BLOCKS","player_turnovers":"TURNOVERS",
 "player_points_rebounds":"POINTS + REBOUNDS","player_points_assists":"POINTS + ASSISTS",
 "player_rebounds_assists":"REBOUNDS + ASSISTS","player_points_rebounds_assists":"POINTS + REBOUNDS + ASSISTS",
 "player_double_double":"DOUBLE-DOUBLE","player_triple_double":"TRIPLE-DOUBLE"
}[k]||String(k||"").replace("player_","").replaceAll("_"," ").replace(" alternate","").toUpperCase());
const teamName=c=>typeof c.team==="string"?c.team:c.team?.displayName||c.team?.name||"Unknown";
const nbaLogoCode=abbr=>({ATL:"atl",BOS:"bos",BKN:"bkn",BRK:"bkn",CHA:"cha",CHI:"chi",CLE:"cle",DAL:"dal",DEN:"den",DET:"det",GS:"gs",GSW:"gs",HOU:"hou",IND:"ind",LAC:"lac",LAL:"lal",MEM:"mem",MIA:"mia",MIL:"mil",MIN:"min",NO:"no",NOP:"no",NY:"ny",NYK:"ny",OKC:"okc",ORL:"orl",PHI:"phi",PHX:"phx",PHO:"phx",POR:"por",SA:"sa",SAS:"sa",SAC:"sac",TOR:"tor",UTAH:"utah",UTA:"utah",WSH:"wsh",WAS:"wsh"})[String(abbr||"").toUpperCase()]||String(abbr||"").toLowerCase();
const nbaLocalDay=v=>{const d=v?new Date(v):new Date();return Number.isNaN(d.getTime())?"":new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).filter(p=>["year","month","day"].includes(p.type)).map(p=>p.value).join("-");};
const dateLabel=v=>v?new Date(v).toLocaleString("en-CA",{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}):"Time TBA";

function readSavedRoute(){try{return window.history.state?.smartPropsRoute||JSON.parse(localStorage.getItem("smartprops-route")||sessionStorage.getItem("smartprops-route")||"null")||{};}catch{return {};}}
function injuriesByName(feed){const map=new Map();for(const t of feed?.items||[])for(const i of t.injuries||[]){const n=i.athlete?.displayName;if(n)map.set(n.toLowerCase(),{status:i.status||i.type?.description||"Status unavailable",note:i.shortComment||i.longComment||""});}return map;}

export default function App(){
 const {snapshot,odds,shotcharts,zoneDefense,playerZoneProfiles,reboundAssistEvents,loading,error,refresh,bdlStatus,getBdlStats,getPlayerShotChart,getTeamDefenseChart,getLeagueDefenseZones,shotchartApiConfigured}=useLiveProps();
 const [liveScoreboard,setLiveScoreboard]=useState(null);
 const [scoreboardError,setScoreboardError]=useState(false);
 useEffect(()=>{
  let active=true,controller=null,busy=false;
  const loadScores=async()=>{
   if(busy)return;busy=true;controller=new AbortController();
   const timeout=window.setTimeout(()=>controller?.abort(),10000);
   try{
    const today=nbaLocalDay(),base="https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?limit=100&dates=";
    const get=async day=>{const response=await fetch(base+day.replace(/-/g,""),{cache:"no-store",signal:controller.signal});if(!response.ok)throw new Error("Scoreboard HTTP "+response.status);return response.json();};
    let data=await get(today),displayDay=today;
    if(!(data.events||[]).length){
     const days=Array.from({length:14},(_,i)=>{const d=new Date(today+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+i+1);return d.toISOString().slice(0,10);});
     const results=await Promise.allSettled(days.map(day=>get(day)));
     const next=results.findIndex(r=>r.status==="fulfilled"&&(r.value.events||[]).length>0);
     if(next>=0){data=results[next].value;displayDay=days[next];}
     else if(results.some(r=>r.status==="rejected"))throw new Error("Upcoming schedule unavailable");
    }
    if(active){setLiveScoreboard({...data,displayDay});setScoreboardError(false);}
   }catch{if(active)setScoreboardError(true);}
   finally{window.clearTimeout(timeout);busy=false;}
  };
  loadScores();const timer=window.setInterval(loadScores,60000);
  return()=>{active=false;controller?.abort();window.clearInterval(timer);};
 },[]);
 // SmartProps uses the light-grey theme by default.
 const [lightMode,setLightMode]=useState(true);
 useEffect(()=>{try{localStorage.setItem("smartprops-theme",lightMode?"light":"dark");}catch{}},[lightMode]);
 const [matchupFilter,setMatchupFilter]=useState("all");
 const [nbaGameTab,setNbaGameTab]=useState("");
 const [remotePlayerShot,setRemotePlayerShot]=useState(null),[remoteDefenseShot,setRemoteDefenseShot]=useState(null),[shotLoading,setShotLoading]=useState(false),[shotError,setShotError]=useState("");
 const [leagueDefense,setLeagueDefense]=useState(null),[leagueDefenseLoading,setLeagueDefenseLoading]=useState(false),[leagueDefenseError,setLeagueDefenseError]=useState("");
 const initialRoute=useMemo(()=>readSavedRoute(),[]);
 const [section,setSection]=useState(()=>initialRoute.section||"Home"),[sport,setSport]=useState(()=>initialRoute.sport||(initialRoute.section==="NFL"?"NFL":"NBA")),[query,setQuery]=useState(""),[teamFilter,setTeamFilter]=useState("All teams"),[selectedGameTeams,setSelectedGameTeams]=useState(()=>initialRoute.selectedGameTeams||null),[selectedGameLabel,setSelectedGameLabel]=useState(()=>initialRoute.selectedGameLabel||""),[market,setMarket]=useState(()=>initialRoute.market||"points"),[playerId,setPlayerId]=useState(()=>initialRoute.playerId||""),[line,setLine]=useState(""),[price,setPrice]=useState(""),[slip,setSlip]=useState([]),[bdlResult,setBdlResult]=useState(null),[bdlLoading,setBdlLoading]=useState(false),[bdlError,setBdlError]=useState(""),[profileMarket,setProfileMarket]=useState(()=>initialRoute.profileMarket||"points"),[profileChartRange,setProfileChartRange]=useState(()=>initialRoute.profileChartRange||"L10"),[profileView,setProfileView]=useState("shots"),[profileFilter,setProfileFilter]=useState("L10"),[profileTab,setProfileTab]=useState("Graph"),[zonesPlayerId,setZonesPlayerId]=useState(""),[zonesGameId,setZonesGameId]=useState(""),[zonesQuery,setZonesQuery]=useState(""),[zonesMode,setZonesMode]=useState("shots");
  function navigateSection(nextSection){const route={section:nextSection,sport,selectedGameTeams,selectedGameLabel,playerId};window.history.pushState({...window.history.state,smartPropsRoute:route},"",window.location.href);setSection(nextSection);}
 function switchSport(nextSport){if(nextSport==="NBA"){try{localStorage.removeItem("smartprops-nfl-team");localStorage.removeItem("smartprops-nfl-player");}catch{}}const nextSection=nextSport==="NFL"?"NFL":"Home";const route={section:nextSection,sport:nextSport,selectedGameTeams,selectedGameLabel,playerId};window.history.pushState({...window.history.state,smartPropsRoute:route},"",window.location.href);setSport(nextSport);setSection(nextSection);}
  function navigateGame(away,home){const label=away+" @ "+home;const route={section:"Player Props",selectedGameTeams:[away,home],selectedGameLabel:label,playerId:""};window.history.pushState({...window.history.state,smartPropsRoute:route},"",window.location.href);setSelectedGameTeams([away,home]);setSelectedGameLabel(label);setTeamFilter("All teams");setQuery("");setPlayerId("");setLine("");setPrice("");setSection("Player Props");}
  useEffect(()=>{const route={section,sport,selectedGameTeams,selectedGameLabel,playerId,market,profileMarket,profileChartRange};try{localStorage.setItem("smartprops-route",JSON.stringify(route));}catch{}window.history.replaceState({...window.history.state,smartPropsRoute:route},"",window.location.href);const onPopState=e=>{const r=e.state?.smartPropsRoute;if(!r||((r.sport||(r.section==="NFL"?"NFL":"NBA"))!=="NFL")){try{localStorage.removeItem("smartprops-nfl-team");localStorage.removeItem("smartprops-nfl-player");}catch{}}if(!r){setSport("NBA");setSection("Home");setSelectedGameTeams(null);setSelectedGameLabel("");setPlayerId("");setLine("");setPrice("");return;}try{localStorage.setItem("smartprops-route",JSON.stringify(r));}catch{}setSport(r.sport||(r.section==="NFL"?"NFL":"NBA"));setSection(r.section||"Home");setSelectedGameTeams(r.selectedGameTeams||null);setSelectedGameLabel(r.selectedGameLabel||"");setPlayerId(r.playerId||"");setLine("");setPrice("");};window.addEventListener("popstate",onPopState);return()=>window.removeEventListener("popstate",onPopState);},[section,sport,selectedGameTeams,selectedGameLabel,playerId,market,profileMarket,profileChartRange]);
 const feeds=snapshot?.feeds||{},roster=feeds.rosters?.players||[],season=feeds.season_gamelogs?.players||[],seasonMap=useMemo(()=>new Map(season.map(p=>[String(p.player_id),p])),[season]); const h2hPlayers=feeds.h2h_gamelogs?.players||[],h2hMap=useMemo(()=>new Map(h2hPlayers.map(p=>[String(p.player_id),p.games||[]])),[h2hPlayers]);
 const officialDvpReady=feeds.position_defense_source?.ok===true&&feeds.position_defense?.source==="ESPN per-game NBA boxscore summaries";
 const positionDefenseRows=officialDvpReady?(feeds.position_defense?.teams||[]):[];
 const games=useMemo(()=>liveScoreboard?.events ?? (feeds.scoreboard?.events||[]).filter(e=>e.date&&nbaLocalDay(e.date)===nbaLocalDay()),[liveScoreboard,feeds.scoreboard]),teamsPlaying=useMemo(()=>{const names=new Set();games.forEach(e=>e.competitions?.forEach(c=>c.competitors?.forEach(p=>names.add(teamName(p).toLowerCase()))));return [...new Set(roster.filter(p=>names.has(String(p.team).toLowerCase())).map(p=>p.team))].sort();},[games,roster]);
 const players=useMemo(()=>roster.filter(p=>teamsPlaying.includes(p.team)),[roster,teamsPlaying]),filtered=useMemo(()=>players.filter(p=>(!selectedGameTeams||selectedGameTeams.includes(p.team))&&(teamFilter==="All teams"||p.team===teamFilter)&&(!query||p.name.toLowerCase().includes(query.toLowerCase())||p.team.toLowerCase().includes(query.toLowerCase()))),[players,selectedGameTeams,teamFilter,query]);
 const zoneProfileList=useMemo(()=>Object.values(playerZoneProfiles?.players||{}).map(profile=>{const matched=roster.find(p=>String(p.id||p.player_id)===String(profile.player_id)||String(p.name||"").toLowerCase()===String(profile.name||"").toLowerCase());return {...profile,rosterPlayer:matched||null,displayTeam:matched?.team||profile.team||"Team unavailable",displayAbbr:matched?.team_abbreviation||profile.team||"—"};}).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||""))),[playerZoneProfiles,roster]);
 useEffect(()=>{if(!zoneProfileList.length||zoneProfileList.some(p=>String(p.player_id)===String(zonesPlayerId)))return;const current=zoneProfileList.find(p=>String(p.player_id)===String(playerId));const firstScheduled=zoneProfileList.find(p=>p.rosterPlayer&&games.some(g=>(g.competitions?.[0]?.competitors||[]).some(x=>teamName(x)===p.rosterPlayer.team)));const initial=current||firstScheduled||zoneProfileList[0];setZonesPlayerId(String(initial.player_id));},[zoneProfileList,playerId,games,zonesPlayerId]);
 const zonesSelectedProfile=zoneProfileList.find(p=>String(p.player_id)===String(zonesPlayerId))||null;
 const zonesSelectedRoster=zonesSelectedProfile?.rosterPlayer||null;
 const zonesSelectedGame=games.find(g=>String(g.id)===String(zonesGameId))||games.find(g=>(g.competitions?.[0]?.competitors||[]).some(x=>teamName(x)===zonesSelectedRoster?.team))||games[0]||null;
 const zonesGameCompetitors=zonesSelectedGame?.competitions?.[0]?.competitors||[];
 const zonesOpponentCompetitor=zonesGameCompetitors.find(x=>teamName(x)!==zonesSelectedRoster?.team)||null;
 const zonesOpponentName=zonesOpponentCompetitor?teamName(zonesOpponentCompetitor):"";
 const zonesOpponentAbbr=zonesOpponentName?roster.find(p=>p.team===zonesOpponentName)?.team_abbreviation||"":"";
 const zonesOpponentCode=({SA:"SAS",GS:"GSW",NO:"NOP",NY:"NYK",UTAH:"UTA",WSH:"WAS"})[zonesOpponentAbbr]||zonesOpponentAbbr;
 const zonesGameTeams=zonesGameCompetitors.map(teamName);
 const zonesPlayerChoices=zoneProfileList.filter(p=>(!zonesQuery||String(p.name||"").toLowerCase().includes(zonesQuery.toLowerCase())||String(p.displayAbbr||"").toLowerCase().includes(zonesQuery.toLowerCase()))&&(!zonesGameTeams.length||!p.rosterPlayer||zonesGameTeams.includes(p.rosterPlayer.team)));

 const player=playerId?seasonMap.get(String(playerId)):null,playerGames=player?.games||[],injury=player?injuriesByName(feeds.injuries).get(player.player.toLowerCase()):null,defense=player?(feeds.team_defense?.teams||[]).find(t=>t.team===player.team):null,playerShot=player?(shotcharts?.players?.[String(player.player_id)]||Object.values(shotcharts?.players||{}).find(x=>String(x.name||"").toLowerCase()===String(player.player).toLowerCase())||null):null;
 const currentGame=player?games.find(e=>(e.competitions?.[0]?.competitors||[]).some(c=>teamName(c)===player.team)):null;
 const currentOpp=(currentGame?.competitions?.[0]?.competitors||[]).find(c=>teamName(c)!==player?.team);
 const currentOpponent=currentOpp?teamName(currentOpp):"";
 const currentOpponentAbbr=currentOpponent?roster.find(p=>p.team===currentOpponent)?.team_abbreviation:"";
 const officialPlayerSlot=player?(feeds.position_defense?.player_positions?.[String(player.player_id)]||feeds.position_defense?.player_positions?.[String(player.id)]||null):null;
 const playerHasPositionEvidence=Number(officialPlayerSlot?.position_games_last5||0)>=3;
 const playerDvpPosition=String(officialPlayerSlot?.position||"").toUpperCase();
 const positionDefense=playerHasPositionEvidence?positionDefenseRows.find(t=>normalizeDvpTeam(t.team)===normalizeDvpTeam(currentOpponent)&&t.position===playerDvpPosition)||null:null;
 const positionStat=["points","rebounds","assists"].includes(market)?market:"points";
 const positionRank=positionDefense?.[positionStat+"_allowed_rank_l10"];
 const positionRankCount=positionDefense?.[positionStat+"_allowed_rank_count_l10"]??null;
 const positionTier=dvpTier(positionRank,positionRankCount);
 const positionRead=positionTier==="tough"?"Tough matchup":positionTier==="neutral"?"Neutral matchup":positionTier==="soft"?"Soft spot":"Rank unverified";
 const positionRankLabel=positionTier==="unranked"?"pending ("+(positionRankCount??0)+"/30)": "#"+positionRank+"/30";
 const positionRankLabelFor=stat=>{const rank=positionDefense?.[stat+"_allowed_rank_l10"],count=positionDefense?.[stat+"_allowed_rank_count_l10"];return dvpTier(rank,count)==="unranked"?"pending ("+(count??0)+"/30)":"#"+rank+"/30";};
 const currentOpponentCode=({SA:"SAS",GS:"GSW",NO:"NOP",NY:"NYK",UTAH:"UTA",WSH:"WAS"})[currentOpponentAbbr]||currentOpponentAbbr;
 useEffect(()=>{let active=true;setRemotePlayerShot(null);setRemoteDefenseShot(null);setShotError("");if(!player||!shotchartApiConfigured)return;setShotLoading(true);Promise.allSettled([getPlayerShotChart(player.player),currentOpponentCode?getTeamDefenseChart(currentOpponentCode):Promise.resolve(null)]).then(([p,d])=>{if(!active)return;if(p.status==="fulfilled")setRemotePlayerShot(p.value);else setShotError(p.reason?.message||"Player shot chart unavailable.");if(d.status==="fulfilled")setRemoteDefenseShot(d.value);else setShotError(old=>old||d.reason?.message||"Opponent defense chart unavailable.");}).finally(()=>{if(active)setShotLoading(false);});return()=>{active=false;};},[player?.player_id,currentOpponentCode,shotchartApiConfigured,getPlayerShotChart,getTeamDefenseChart]);
 const marketInfo=MARKETS.find(m=>m.key===market),hit=line!==""&&player?hitRate(playerGames,market,Number(line)):null,updated=snapshot?.updated_at?new Date(snapshot.updated_at).toLocaleString("en-CA",{timeZone:"America/Toronto"}):"—";
 const slateDate=new Date((liveScoreboard?.displayDay||nbaLocalDay())+"T12:00:00Z").toLocaleDateString("en-CA",{timeZone:"America/Toronto",weekday:"long",month:"long",day:"numeric"});
 function selectPlayer(id,sectionName="Player Props"){const nextId=String(id);const route={section:sectionName,selectedGameTeams,selectedGameLabel,playerId:nextId};window.history.pushState({...window.history.state,smartPropsRoute:route},"",window.location.href);setPlayerId(nextId);setSection(sectionName);setLine("");setPrice("");setBdlResult(null);setBdlError("");} async function crossCheckBdl(){if(!player)return;setBdlLoading(true);setBdlError("");try{setBdlResult(await getBdlStats(player.player));}catch(e){setBdlError(e.message||"BallDontLie cross-check unavailable.");}finally{setBdlLoading(false);}}
 function addLeg(){if(!player||line===""||price==="")return;const oddsValue=Math.trunc(Number(price)),lineValue=Number(line);if(!Number.isFinite(oddsValue)||oddsValue===0||!Number.isFinite(lineValue)||slip.some(x=>x.playerId===String(player.player_id)))return;setSlip(old=>[...old,{id:String(player.player_id)+"-"+market,playerId:String(player.player_id),player:player.player,team:player.team,market:marketInfo.label,line:lineValue,odds:oddsValue}]);}
 const decimal=slip.reduce((v,x)=>v*americanToDecimal(x.odds),1),combined=decimal>=2?Math.round((decimal-1)*100):Math.round(-100/(decimal-1));
 const injuryMap=useMemo(()=>injuriesByName(feeds.injuries),[feeds.injuries]);
 const homeDiscoveryBoard=useMemo(()=>buildDiscoveryBoard({odds,roster,seasonPlayers:season,positionDefense:positionDefenseRows,playerPositions:feeds.position_defense?.player_positions||{},shotcharts,injuries:feeds.injuries?.items||[]}),[odds,roster,season,feeds.position_defense,shotcharts,feeds.injuries]);
 const gradedMatchupCount=new Set(homeDiscoveryBoard.filter(row=>row.assessment.qualified).map(row=>row.matchup)).size;
 useEffect(()=>{window.scrollTo({top:0,left:0,behavior:"instant"});const main=document.querySelector(".sp-main");if(main)main.scrollTop=0;document.documentElement.scrollTop=0;},[section,selectedGameTeams,playerId]);
 function openGame(g){const cs=g.competitions?.[0]?.competitors||[],a=cs.find(c=>c.home_away==="away")||cs[0],h=cs.find(c=>c.home_away==="home")||cs[1];navigateGame(a?teamName(a):"Away",h?teamName(h):"Home");}

 const header=<header className="sp-topbar"><div className="sp-brand"><div className="sp-brand-mark">S</div><div><b>SMARTPROP</b><small>MULTI-SPORT PROP INTELLIGENCE</small></div></div><div className="sp-top-center">{sport==="NFL"?<span className="sp-live-indicator"><i/>ESPN NFL ANALYTICS</span>:<><span className="sp-live-indicator"><i className={error?"offline":""}></i>{loading?"SYNCING DATA":error?"DATA ISSUE":"LIVE DATA CONNECTED"}</span><span className="sp-updated">UPDATED {updated}</span></>}</div><div className="sp-top-actions"><span className="sp-mode-pill">FREE DATA MODE</span><button className="sp-refresh" onClick={refresh} disabled={loading}><RefreshCw size={14}/><span>{loading?"Refreshing":"Refresh"}</span></button></div></header>
 function Metric({icon,label,value,note}){return <div className="metric"><div style={{display:"flex",justifyContent:"space-between",color:"#57dcb0"}}>{icon}<span className="label">{label}</span></div><div className="value">{value??"—"}</div><div className="note">{note}</div></div>;}
 function Research({withDefense=false}){return <section className="panel" style={{marginTop:14}}><div className="panel-title"><div><div className="eyebrow">Player breakdown</div><h3 style={{marginTop:5}}>{player.player} <span className="muted">· {player.team}</span></h3></div><span className="tag">{player.position||"NBA"}</span><button className="btn ghost" onClick={()=>navigateSection("Player Profile")}>Open full profile <ChevronRight size={12}/></button></div><div className="grid stats-grid" style={{marginTop:0}}><Metric label="Season average" value={safe(player.season_averages?.[market])} note={marketInfo.label}/><Metric label="Games played" value={safe(player.games_played)} note="Recorded games"/><Metric label="L5 average" value={safe(player[market+"_l5"])} note={(player[market+"_games_l5"]||0)+" games sampled"}/><Metric label="L10 average" value={safe(player[market+"_l10"])} note={(player[market+"_games_l10"]||0)+" games sampled"}/></div><div className="panel-title" style={{marginTop:15}}><h3>Trend windows · {marketInfo.short}</h3></div><div className="trend-grid">{[5,10,15,20].map(n=><div className="trend" key={n}><span>L{n}</span><strong>{safe(player[market+"_l"+n])}</strong><span>{player[market+"_games_l"+n]||0} games</span></div>)}<div className="trend"><span>Season</span><strong>{safe(player.season_averages?.[market])}</strong><span>{player.games_played||0} games</span></div></div><div className="grid" style={{gridTemplateColumns:"1fr 1fr",marginTop:15}}><div className="field"><label>Stat market</label><select className="select" value={market} onChange={e=>setMarket(e.target.value)}>{MARKETS.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></div><div className="field"><label>Actual FanDuel over line</label><input className="input" type="number" min="0" step=".5" placeholder="e.g. 24.5" value={line} onChange={e=>setLine(e.target.value)}/></div></div>{line!==""&&<div className="note-box" style={{marginTop:12}}>Over {line}: {hit?.pct===null?"No valid sample":hit.pct+"% hit rate"} · {hit?.hits||0}/{hit?.count||0} decided games · {hit?.pushes||0} pushes excluded.</div>}{injury&&<div className="note-box" style={{marginTop:12,background:"#241a11",borderColor:"#66502b",color:"#e6c58b"}}>Injury feed: {injury.status}. {injury.note}</div>}{withDefense&&<div className="note-box" style={{marginTop:12}}>{positionDefense?<><b>{positionRead} · {positionDefense.position} vs {positionDefense.team}</b><br/>{marketInfo.short}: {safe(positionDefense[positionStat+"_allowed_l10"])} allowed per game (DvP {positionRankLabel}) · Points: {safe(positionDefense.points_allowed_l10)} ({positionRankLabelFor("points")}) · Rebounds: {safe(positionDefense.rebounds_allowed_l10)} ({positionRankLabelFor("rebounds")}) · Assists: {safe(positionDefense.assists_allowed_l10)} ({positionRankLabelFor("assists")}). Based on {positionDefense.games_l10||0}/10 recent team games.</>:<>{playerHasPositionEvidence?"No complete per-game "+playerDvpPosition+" DvP sample is available for "+(currentOpponent||"this opponent")+".":"No stable ESPN box-score position is recorded in at least three of this player's last five games with their current team. No current-roster position is substituted."} No estimate is substituted.</>}</div>}{withDefense&&defense&&<div className="note-box" style={{marginTop:12}}>Recent team-defense sample: {defense.team}, {defense.games_sampled} games in the last 10 calendar days. Points allowed/game: {safe(defense.points_allowed_l10)} · rebounds allowed/game: {safe(defense.rebounds_allowed_l10)} · assists allowed/game: {safe(defense.assists_allowed_l10)}.</div>}<div className="panel-title" style={{marginTop:17}}><h3>Recent game log</h3><span className="tag">LATEST 10</span><button className="btn ghost" onClick={crossCheckBdl} disabled={bdlLoading}><Database size={12}/>{bdlLoading?"Checking BDL…":"Cross-check BDL"}</button></div>{bdlError&&<div className="note-box" style={{marginBottom:10}}>{bdlError} ESPN remains the active source.</div>}{bdlResult&&<div className="note-box" style={{marginBottom:10}}>BallDontLie matched {bdlResult.player?.first_name} {bdlResult.player?.last_name} and returned {bdlResult.data?.length||0} stats rows. {bdlResult.data?.length?"Compare these separately with the ESPN game log.":""}</div>}<GameLogPerformanceChart games={playerGames} market={market} marketLabel={marketInfo.short} line={line} position={playerDvpPosition} positionDefenseRows={positionDefenseRows}/>{section==="My Slip"&&<div style={{marginTop:12}} className="grid"><div className="field"><label>American odds (enter actual price)</label><input className="input" type="number" placeholder="+115" value={price} onChange={e=>setPrice(e.target.value)}/></div><button className="btn primary" onClick={addLeg} disabled={!line||!price||slip.some(x=>x.playerId===String(player.player_id))}><Plus size={14}/>Add over to slip</button></div>}</section>;}
 function Overview(){
  const valueBoard=useMemo(()=>buildDiscoveryBoard({odds,roster,seasonPlayers:season,positionDefense:positionDefenseRows,playerPositions:feeds.position_defense?.player_positions||{},shotcharts,injuries:feeds.injuries?.items||[],selectedTeams:selectedGameTeams}),[odds,roster,season,feeds.position_defense,shotcharts,feeds.injuries,selectedGameTeams]);
  const liveEventsById=new Map((liveScoreboard?.events||[]).map(event=>[String(event.id),event]));
  const matchups=games.map(e=>{
   const liveEvent=liveEventsById.get(String(e.id));
   const scoreEvent=liveEvent||e;
   const cs=e.competitions?.[0]?.competitors||[],scoreCompetitors=scoreEvent.competitions?.[0]?.competitors||cs;
   const a=cs.find(c=>c.home_away==="away")||cs[0],h=cs.find(c=>c.home_away==="home")||cs[1];
   const liveAway=scoreCompetitors.find(c=>c.home_away==="away")||scoreCompetitors[0],liveHome=scoreCompetitors.find(c=>c.home_away==="home")||scoreCompetitors[1];
   const scoreStatus=scoreEvent.status?.type?.shortDetail||scoreEvent.status?.type?.detail||(typeof e.status==="string"?e.status:"Scheduled");
   const scoreState=scoreEvent.status?.type?.state||"pre";
   const scoreCompleted=Boolean(scoreEvent.status?.type?.completed)||scoreState==="post";
   const awayScore=liveAway?.score??null,homeScore=liveHome?.score??null;
   const away=a?teamName(a):"Away",home=h?teamName(h):"Home";
   const oddsRows=e.competitions?.[0]?.odds||e.odds||[];
   const go=(Array.isArray(oddsRows)?oddsRows.find(x=>String(x.provider?.name||x.provider_name||"").toLowerCase().includes("fanduel"))||[...oddsRows].sort((x,y)=>(Number(x.provider?.priority??x.provider_priority??99))-(Number(y.provider?.priority??y.provider_priority??99)))[0]:oddsRows)||{};
   const ho=go.homeTeamOdds||{},ao=go.awayTeamOdds||{};
   const total=Number(go.overUnder??go.over_under??go.total??go.total_points);
   const rawHomeSpread=ho.spread??go.spread??go.home_spread??go.spread_home;
   const homeSpread=rawHomeSpread==null?null:Number(rawHomeSpread);
   const rawAwaySpread=ao.spread??go.away_spread??go.spread_away;
   const awaySpread=rawAwaySpread==null?(homeSpread===null?null:-homeSpread):Number(rawAwaySpread);
   const validTotal=Number.isFinite(total)&&total>0;
   const awaySpreadOdds=ao.spreadOdds??ao.spread_odds??go.away_spread_odds??null;
   const homeSpreadOdds=ho.spreadOdds??ho.spread_odds??go.home_spread_odds??null;
   const overOdds=go.overOdds??go.over_odds??go.overUnderOdds?.over??go.total_over_odds??null;
   const underOdds=go.underOdds??go.under_odds??go.overUnderOdds?.under??go.total_under_odds??null;
   const projectionSpread=homeSpread??(awaySpread==null?null:-awaySpread);
   const homeProj=validTotal&&projectionSpread!==null?((total-projectionSpread)/2).toFixed(1):null;
   const awayProj=validTotal&&projectionSpread!==null?((total+projectionSpread)/2).toFixed(1):null;
   const bestFor=(team,opponent)=>{
    const lineup=teamLineup(team);
    const starters=lineup.status==="Confirmed"?lineup.confirmed||[]:lineup.status==="Expected"?lineup.expected||[]:[];
    const starterIds=new Set(starters.map(p=>String(p.id||p.player_id||"")).filter(Boolean));
    const starterNames=new Set(starters.map(p=>String(p.name||"").trim().toLowerCase()).filter(Boolean));
    const injuryEntries=(feeds.injuries?.items||[]).flatMap(t=>t.injuries||[]);
    const blocked=injuryEntries.filter(x=>/\bout\b|inactive|suspend|doubtful|injured reserve/i.test(String(x.status||x.type?.description||"")));
    const unavailable=new Set(blocked.map(x=>String(x.athlete?.id||x.player_id||"")).filter(Boolean));
    const unavailableNames=new Set(blocked.map(x=>String(x.athlete?.displayName||"").trim().toLowerCase()).filter(Boolean));
    const candidates=valueBoard.filter(row=>row.team===team&&row.opponent===opponent
      &&!unavailable.has(String(row.playerId))&&!unavailableNames.has(String(row.player||"").toLowerCase())
      &&(starterIds.has(String(row.playerId))||starterNames.has(String(row.player||"").trim().toLowerCase())));
    return candidates.map(row=>{
     const r=seasonMap.get(String(row.playerId));
     const minutes=Number(r?.minutes_l5);
     return {...row,player:row.player,market:row.market,rank:row.defense?.rank??null,
      minutes:Number.isFinite(minutes)?minutes:0,line:row.line,odds:row.odds,
      qualified:row.assessment.qualified,score:row.assessment.score,
      reason:row.assessment.reasons?.find(reason=>/does not|not a soft|unavailable|pending|need|requires|insufficient/i.test(reason))||row.assessment.label,
      source:"Verified main FanDuel Over line + ESPN evidence"};
    }).sort((a,b)=>Number(b.qualified)-Number(a.qualified)||b.score-a.score)[0]||null;
   };
   const teamLineup=team=>{
    const teamId=roster.find(p=>p.team===team)?.team_id;
    const raw=(e.competitions?.[0]?.lineups||[]).find(x=>(teamId&&String(x.team_id)===String(teamId))||x.team===team);
    const empty={status:"Not announced",confirmed:[],expected:[]};
    const age=Date.now()-Date.parse(snapshot?.updated_at||"");
    if(!raw)return {...empty,reason:"Lineup data has not been collected for this game."};
    if(!feeds.injuries?.ok)return {...empty,reason:"Injury report unavailable; starters are withheld."};
    if(!Number.isFinite(age)||age>45*60*1000||age< -60000)return {...empty,reason:"Data refresh is overdue; starters are withheld."};
    const injuryTeams=feeds.injuries.items||[];
    const isUnavailable=x=>{
     const status=String(x.status||x.type?.description||"").toLowerCase();
     return ["out","inactive","suspend","doubtful","injured reserve"].some(token=>status.includes(token));
    };
    const entries=injuryTeams.flatMap(t=>t.injuries||[]);
    const blocked=entries.filter(isUnavailable);
    const ids=new Set(blocked.map(x=>String(x.athlete?.id||x.player_id||"")).filter(Boolean));
    // Match names only within the same team. A league-wide name set can
    // incorrectly remove a same-named player from another club.
    const teamInjuryItems=injuryTeams.filter(t=>{
     const injuryTeamId=String(t.team?.id||t.teamId||t.team_id||t.id||"");
     return injuryTeamId&&teamId&&injuryTeamId===String(teamId);
    });
    const teamBlocked=teamInjuryItems.flatMap(t=>t.injuries||[]).filter(isUnavailable);
    const normalizeAthleteName=value=>{
     const plain=Array.from(String(value||"").normalize("NFKD").toLowerCase()).filter(ch=>{
      const code=ch.codePointAt(0);return !(code>=768&&code<=879);
     }).join("").replaceAll(".","").replaceAll(",","").replaceAll("'","");
     const compact=plain.replaceAll(" ","");
     return ["jr","sr","ii","iii","iv","v"].reduce((name,suffix)=>name.endsWith(suffix)?name.slice(0,-suffix.length):name,compact);
    };
    const names=new Set(teamBlocked.map(x=>normalizeAthleteName(x.athlete?.displayName||x.athlete?.fullName||x.name)).filter(Boolean));
    const eligible=p=>{const id=String(p.id||p.player_id||"");return id? !ids.has(id): !names.has(normalizeAthleteName(p.name));};
    const confirmed=(raw.confirmed||[]).filter(eligible);
    const expected=(raw.expected||[]).filter(eligible);
    if(raw.status==="Confirmed"&&confirmed.length===5)return {...raw,confirmed,expected:confirmed};
    if(raw.status==="Expected"&&expected.length===5)return {...raw,confirmed:[],expected};
    // Never hide a useful partial projection just because an ID mismatch or
    // incomplete feed leaves fewer than five. Render the available names and
    // explicit TBD slots; this remains Expected, never Confirmed.
    const partial=(expected.length?expected:confirmed).slice(0,5);
    if(partial.length)return {...raw,status:"Expected",confirmed:[],expected:partial,
      reason:`Only ${partial.length} eligible projected players are available; remaining spots are TBD.`};
    return {...empty,reason:"No eligible projected players are available from the current feeds."};
   };
   const provider=go.provider?.name||go.provider_name||"ESPN odds";
   return{id:e.id,away,home,awayScore,homeScore,scoreStatus,scoreState,scoreCompleted,provider,time:e.date?new Date(e.date).toLocaleTimeString("en-CA",{hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}):"Time TBA",status:scoreStatus,total:validTotal?total:null,overOdds,underOdds,awaySpread,homeSpread,awaySpreadOdds,homeSpreadOdds,awayML:ao.moneyLine??ao.moneyline??go.away_team_odds_money_line??go.away_moneyline??null,homeML:ho.moneyLine??ho.moneyline??go.home_team_odds_money_line??go.home_moneyline??null,awayProj,homeProj,awayBest:bestFor(away,home),homeBest:bestFor(home,away),awayLineup:teamLineup(away),homeLineup:teamLineup(home)};
  });
  const activeGame=games.find(e=>String(e.id)===String(nbaGameTab))||games[0]||null;
  const qualified=valueBoard.filter(row=>row.assessment.qualified).slice(0,8);
  const qualifiedCount=valueBoard.filter(row=>row.assessment.qualified).length;
  return <div className="pm-home"><div className="pm-page-head"><div><div className="eyebrow">NBA PLAYER PROPS / {slateDate.toUpperCase()}</div>{selectedGameLabel&&<h2>{selectedGameLabel}</h2>}{selectedGameTeams&&<button className="btn ghost" style={{marginTop:9}} onClick={()=>{setSelectedGameTeams(null);setSelectedGameLabel("");}}>← Show all games</button>}</div></div>
  <section className="pm-games-section">
  <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}><img src="https://a.espncdn.com/i/teamlogos/leagues/500/nba.png" alt="NBA" style={{width:26,height:26,objectFit:"contain"}}/><strong>NBA GAMES</strong><span className="pm-count" style={{marginLeft:"auto"}}>{games.length} GAMES</span></div>
  {Array.from(matchups.reduce((map,g)=>{const time=g.time||"Time TBA";if(!map.has(time))map.set(time,[]);map.get(time).push(g);return map;},new Map()),([time,games])=>({time,games})).map(group=><div key={group.time} style={{marginBottom:10}}>
  <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:5,color:"#54718d",fontWeight:700,fontSize:12}}><Clock3 size={14}/>{group.time} ET</div>
  <div role="tablist" aria-label={"NBA games at "+group.time} style={{display:"flex",gap:8,overflowX:"auto",paddingBottom:4}}>
  {group.games.map(g=>{const active=String((matchups.find(x=>String(x.id)===nbaGameTab)||matchups[0])?.id)===String(g.id);return <button key={g.id} type="button" role="tab" aria-selected={active} onClick={()=>setNbaGameTab(String(g.id))} style={{flex:"0 0 auto",display:"flex",alignItems:"center",gap:5,padding:"7px 10px",borderRadius:9,border:active?"2px solid #3182ce":"1px solid #8995a4",background:active?"#e2efff":"#f1f3f5",color:"#172c43",cursor:"pointer",fontWeight:600}}>
  {[g.away,g.home].map((team,i)=>{const abbr=roster.find(p=>p.team===team)?.team_abbreviation||"";const code=nbaLogoCode(abbr);return <span key={team} style={{display:"flex",alignItems:"center",gap:4}}>{i===1&&<small>@</small>}<img src={"https://a.espncdn.com/i/teamlogos/nba/500/"+code+".png"} alt="" onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src="https://a.espncdn.com/i/teamlogos/leagues/500/nba.png";}} style={{width:26,height:26,objectFit:"contain"}}/><span style={{fontSize:11}}>{abbr||team}</span></span>})}
  </button>})}
  
  </div></div>)}
  {liveScoreboard?.displayDay&&liveScoreboard.displayDay!==nbaLocalDay()&&<div className="note-box" style={{marginBottom:10}}>No NBA games today · Next games: {new Date(liveScoreboard.displayDay+"T12:00:00Z").toLocaleDateString("en-CA",{weekday:"long",month:"long",day:"numeric",timeZone:"America/Toronto"})} · Eastern time</div>}
  <div className="pm-game-grid" style={{marginTop:12}}>{matchups.length?[matchups.find(x=>String(x.id)===nbaGameTab)||matchups[0]].map(g=>{
   const openTeam=team=>{const route={section:"Player Props",selectedGameTeams:[team],selectedGameLabel:team,playerId:""};window.history.pushState({...window.history.state,smartPropsRoute:route},"",window.location.href);setSelectedGameTeams([team]);setSelectedGameLabel(team);setTeamFilter(team);setQuery("");setPlayerId("");setSection("Player Props");};
    const openRosterPlayer=(team,name)=>{const p=roster.find(x=>x.team===team&&String(x.name||"").toLowerCase()===String(name||"").toLowerCase())||roster.find(x=>String(x.name||"").toLowerCase()===String(name||"").toLowerCase());if(p)selectPlayer(p.id,"Player Profile");};
    const renderTeam=(team,side,best,lineup)=>{
    const abbr=roster.find(p=>p.team===team)?.team_abbreviation||"";
    const soft=best&&Number(best.rank)>=21&&Number(best.rank)<=30;
    const starters=lineup.status==="Confirmed"?lineup.confirmed:lineup.expected||[];
    const sample=Number(best?.rank)>=21?"L10":"";
    return <div key={team} style={{padding:"15px 14px",borderBottom:"1px solid #e5eaf0"}}>
     <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto auto auto",alignItems:"center",gap:12}}>
      <div style={{display:"flex",alignItems:"center",gap:12,minWidth:0}}><img src={"https://a.espncdn.com/i/teamlogos/nba/500/"+nbaLogoCode(abbr)+".png"} alt="" onError={e=>{e.currentTarget.style.visibility="hidden";}} style={{width:48,height:48,objectFit:"contain",flex:"0 0 auto"}}/><div style={{minWidth:0}}><button type="button" onClick={()=>openTeam(team)} style={{display:"block",fontSize:16,color:"#172033",fontWeight:850,padding:0,border:0,background:"transparent",textAlign:"left",cursor:"pointer"}}>{team}</button><span style={{display:"block",fontSize:12,color:"#64748b",marginTop:3}}>{side.toUpperCase()} · PROJ {side==="away"?(g.awayProj??"—"):(g.homeProj??"—")}</span></div></div>
      <div style={{textAlign:"center"}}><small style={{display:"block",fontSize:10,color:"#94a3b8",fontWeight:800}}>SPREAD</small><b style={{fontSize:14,color:"#26364b"}}>{side==="away"?(g.awaySpread??"—"):(g.homeSpread??"—")}</b><small style={{display:"block",fontSize:11,color:"#64748b"}}>{formatOdds(side==="away"?g.awaySpreadOdds:g.homeSpreadOdds)}</small></div>
      <div style={{textAlign:"center"}}><small style={{display:"block",fontSize:10,color:"#94a3b8",fontWeight:800}}>ML</small><b style={{fontSize:14,color:"#475569"}}>{formatOdds(side==="away"?g.awayML:g.homeML)}</b></div>
      <div style={{textAlign:"center"}}><small style={{display:"block",fontSize:10,color:"#94a3b8",fontWeight:800}}>TOTAL</small><b style={{fontSize:14,color:"#26364b"}}>{(side==="away"?"O ":"U ")+(g.total??"—")}</b><small style={{display:"block",fontSize:11,color:"#64748b"}}>{formatOdds(side==="away"?g.overOdds:g.underOdds)}</small></div>
     </div>
     <div style={{marginTop:14,padding:"15px 14px",borderRadius:17,border:soft?"2px solid #a7ead4":"1px solid #e2e8f0",borderLeft:soft?"6px solid #16b981":"1px solid #e2e8f0",background:soft?"#f4fbf8":"#f8fafc"}}>
      {soft?<><div style={{display:"inline-block",padding:"5px 10px",borderRadius:9,background:"#d9f4eb",border:"1px solid #91e2ca",color:"#087b5a",fontSize:11,fontWeight:900,letterSpacing:".04em"}}>SOFT SPOT · #{best.rank}/30</div>
       <button type="button" onClick={()=>selectPlayer(best.playerId,"Player Profile")} style={{display:"block",fontSize:19,fontWeight:850,color:"#172033",marginTop:9,padding:0,border:0,background:"transparent",textAlign:"left",cursor:"pointer"}}>{best.player}</button>
       <div style={{fontSize:13,color:"#64748b",marginTop:3}}>{best.position||"Position"} · L5 {best.minutes>0?best.minutes.toFixed(1)+" MPG":"minutes unavailable"} · DvP #{best.rank}/30</div>
       <div style={{display:"inline-flex",alignItems:"center",gap:9,marginTop:12,padding:"9px 12px",borderRadius:13,border:"1px solid #a7ead4",background:"#fff"}}><b style={{fontSize:13,color:"#172033"}}>{String(best.market).toUpperCase()} O {best.line}</b><span style={{fontSize:12,color:"#94a3b8"}}>FanDuel</span><b style={{padding:"6px 9px",borderRadius:9,background:"#07966e",color:"#fff",fontSize:14}}>{formatOdds(best.odds)}</b></div>
       <div style={{marginTop:12,paddingTop:11,borderTop:"1px solid #c9eee1",fontSize:13,lineHeight:1.45,color:"#17664f"}}>✓ {best.reason||"Verified positional defensive rank indicates a soft matchup."}</div>
      </>:<div style={{fontSize:13,color:"#64748b",fontWeight:650}}>{best?"No qualifying soft matchup for the available starters.":"No verified starting-five prop is available yet."}</div>}
     </div>
     <div style={{marginTop:14,padding:14,border:"1px solid #e2e8f0",borderRadius:15,background:"#f8fafc"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:10}}><b style={{fontSize:12,color:"#94a3b8",letterSpacing:".04em"}}>{lineup.status==="Confirmed"?"CONFIRMED STARTING FIVE":"EXPECTED STARTING FIVE"}</b><span style={{fontSize:11,color:"#dc3655",fontWeight:800}}>{lineup.status==="Confirmed"||lineup.status==="Expected"?"": "LINEUP NOT POSTED"}</span></div>
      {starters.length?<div style={{display:"flex",flexWrap:"wrap",gap:7}}>{Array.from({length:5},(_,i)=>starters[i]?<span key={starters[i].id||starters[i].name||i} style={{padding:"7px 10px",borderRadius:11,border:"1px solid #e0e6ed",background:"#fff",fontSize:12,color:"#263449"}}><b style={{color:"#94a3b8",marginRight:6}}>{starters[i].position||["PG","SG","SF","PF","C"][i]}</b><button type="button" onClick={()=>openRosterPlayer(team,starters[i].name)} style={{padding:0,border:0,background:"transparent",color:"#263449",fontSize:12,fontWeight:700,textAlign:"left",cursor:"pointer"}}>{starters[i].name}</button></span>:<span key={"tbd-"+i} style={{padding:"7px 10px",borderRadius:11,border:"1px dashed #b8c3cf",background:"#f1f5f9",fontSize:12,color:"#64748b"}}><b style={{marginRight:6}}>{["PG","SG","SF","PF","C"][i]}</b>TBD</span>)}</div>:<div style={{fontSize:12,color:"#64748b"}}>{lineup.reason||"No verified starting five is available yet."}</div>}
     </div>
    </div>;
   };
   return <section className="pm-game-card pm-game-card-updated" key={g.id} style={{display:"block",width:"100%",padding:0,overflow:"hidden",background:"#fff",color:"#172b42",border:"1px solid #dce4ec",borderRadius:18,boxShadow:"0 4px 16px rgba(25,50,75,.07)"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"13px 15px",background:"#f8fafc",borderBottom:"1px solid #e2e8f0"}}><b style={{fontSize:13,color:"#334155"}}>{g.time} ET</b><b style={{fontSize:15,color:"#475569"}}>O/U {g.total??"—"}</b><span style={{padding:"6px 10px",borderRadius:30,background:"#d9f4eb",border:"1px solid #91e2ca",color:"#087b5a",fontSize:11,fontWeight:900}}>● SOFTEST MATCHUPS</span></div>
    {(g.scoreState==="in"||g.scoreCompleted)&&g.awayScore!==null&&g.homeScore!==null&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"13px 16px",background:g.scoreCompleted?"#eef2f7":"#eaf7f2",borderBottom:"1px solid #dce5ed"}}><span style={{fontSize:11,fontWeight:900,letterSpacing:".06em",color:g.scoreCompleted?"#475569":"#087b5a"}}>{g.scoreCompleted?"FINAL":"● LIVE · "+g.scoreStatus}</span><b style={{fontSize:20,fontWeight:900,color:"#172b42",fontVariantNumeric:"tabular-nums"}}>{roster.find(p=>p.team===g.away)?.team_abbreviation||"AWAY"} {g.awayScore} <span style={{color:"#94a3b8"}}>–</span> {roster.find(p=>p.team===g.home)?.team_abbreviation||"HOME"} {g.homeScore}</b></div>}
    <div style={{display:"grid",gridTemplateColumns:"1fr",gap:0}}>{renderTeam(g.away,"away",g.awayBest,g.awayLineup)}{renderTeam(g.home,"home",g.homeBest,g.homeLineup)}</div>
   </section>;
  }):<div className="empty">{scoreboardError?"Unable to load the live NBA schedule. Retrying automatically…":liveScoreboard?"No upcoming NBA games found in the next 14 days.":"Loading upcoming NBA games…"}</div>}</div>
  {activeGame&&<NBASoftestMatchups games={[activeGame]} rows={positionDefenseRows} ready={officialDvpReady}/>}
  </section>
  <div className="pm-board-head"><div><span className="eyebrow">DVP + PLAYER FORM + FANDUEL PRICE</span><h3>Best DvP value on today's slate</h3><p>Only verified defensive soft spots with supporting player evidence. No forced picks.</p></div><span className="pm-count">{qualifiedCount} QUALIFIED</span></div>
  {qualified.length?<div className="pm-player-grid">{qualified.map((row,index)=><button className="pm-player-card" key={row.key} onClick={()=>{selectPlayer(row.playerId,"Player Profile");setMarket(row.market);setLine(String(row.line));setPrice(String(row.odds));}}><div className="pm-card-top"><span className="pm-team-pill">#{index+1} · GRADE {row.assessment.grade}</span><span className="pm-team-pill">{row.position}</span><span className="pm-card-match">{row.matchup}</span><ChevronRight size={13}/></div><b className="pm-player-name">{row.player}</b><span className="pm-player-role">{row.team} vs {row.opponent} · {row.market.toUpperCase()}</span><div className="pm-line-price"><div><small>FANDUEL OVER</small><b>{row.line}</b></div><div><small>FANDUEL ODDS</small><b className="pm-odds">{formatOdds(row.odds)}</b></div><div><small>DVP SOFT SPOT</small><b>#{row.defense.rank}/{row.defense.rankCount}</b></div></div><div className="pm-card-stats"><div><small>L10 HIT</small><b>{row.windows[10].pct===null?"—":row.windows[10].pct+"%"}</b><small>{row.windows[10].hits}/{row.windows[10].count} decided</small></div><div><small>L20 HIT</small><b>{row.windows[20].pct===null?"—":row.windows[20].pct+"%"}</b><small>{row.windows[20].hits}/{row.windows[20].count} decided</small></div><div><small>RECENT AVG VS LINE</small><b>{row.edge===null?"—":(row.edge>0?"+":"")+row.edge.toFixed(1)}</b><small>Recent form baseline</small></div><div><small>DEFENSE ALLOWS</small><b>{row.defense.allowed.toFixed(1)}</b><small>{row.position} · {row.defense.sample} games</small></div></div><div className="pm-research-explanation" style={{marginTop:9,textAlign:"left"}}><b>{row.assessment.label.toUpperCase()}</b><p>{row.assessment.reasons.slice(0,3).join(" ")}</p></div><div className="pm-card-open">OPEN PLAYER RESEARCH <ChevronRight size={12}/></div></button>)}</div>:<div className="pm-no-lines"><Activity size={22}/><b>No qualified DvP value spots right now</b><p>There are no props on this slate that currently pass both the defensive-soft-spot and player-evidence checks. SmartProp won't fill this space with ordinary prop lines. Check Discover for the full research board.</p><button className="btn ghost" onClick={()=>navigateSection("Discover")}>Open full discovery board <ChevronRight size={12}/></button></div>}
  <div className="pm-home-footer"><div><b>{games.length}</b><span>games today</span></div><div><b>{players.length}</b><span>players on slate</span></div><div><b>{feeds.season_gamelogs?.players_with_games??season.length}</b><span>players with game logs</span></div><button className="btn ghost" onClick={()=>navigateSection("Discover")}>Full prop discovery <ChevronRight size={12}/></button></div></div>;
 }
 function PlayerTrends(){
  const rosterTeams=selectedGameTeams||teamsPlaying;
  const activeRosterTeam=rosterTeams.includes(teamFilter)?teamFilter:(rosterTeams[0]||"");
  const teamGroups=rosterTeams
   .filter(team=>team===activeRosterTeam)
   .map(team=>{
    const teamPlayers=roster.filter(p=>p.team===team&&(!query||p.name.toLowerCase().includes(query.toLowerCase())));
    const ranked=teamPlayers.map(p=>{
     const r=seasonMap.get(String(p.id));
     const l5=Number(r?.minutes_l5),seasonMin=Number(r?.season_averages?.minutes);
     const minutes=Number.isFinite(l5)&&l5>0?l5:Number.isFinite(seasonMin)&&seasonMin>0?seasonMin:null;
     const injury=injuryMap.get(String(p.name||"").toLowerCase())||null;
     const status=String(injury?.status||"").toLowerCase();
     const unavailable=/out|inactive|suspend|injured reserve|not with team/.test(status);
     const starts=Number.isFinite(Number(p.starts_last5))?Number(p.starts_last5):null;
     return {p,r,minutes,injury,unavailable,starts};
    }).sort((a,b)=>(b.minutes??-1)-(a.minutes??-1)||a.p.name.localeCompare(b.p.name));
    const starters=ranked.filter(x=>!x.unavailable&&x.starts!==null&&x.starts>0)
     .sort((a,b)=>b.starts-a.starts||(b.minutes??-1)-(a.minutes??-1)).slice(0,5);
    const starterIds=new Set(starters.map(x=>String(x.p.id)));
    return {team,players:ranked,starters,unavailable:ranked.filter(x=>x.unavailable),bench:ranked.filter(x=>!x.unavailable&&!starterIds.has(String(x.p.id)))};
   }).filter(group=>group.players.length);
  const PlayerCard=({entry,role,rank})=>{
   const {p,r,minutes}=entry;
   return <button className="pm-roster-player" key={p.id} onClick={()=>selectPlayer(p.id,"Player Profile")}>
    <div className="pm-roster-player-top"><b>{p.name}</b><span>{p.team_abbreviation} · {p.position||"—"}{p.jersey?" · #"+p.jersey:""}</span></div>
    <div className="pm-roster-role"><strong>{role==="starter"?"RECENT STARTER":role==="unavailable"?"UNAVAILABLE":"BENCH / ROTATION"}</strong><span>{minutes===null?"MIN N/A":minutes.toFixed(1)+" MPG"}{entry.starts!==null?" · "+entry.starts+"/5 starts":""}{rank?" · #"+rank:""}</span>{entry.injury?<small className="pm-roster-injury">{entry.injury.status}{entry.injury.note?" · "+entry.injury.note:""}</small>:null}</div>
    <div className="pm-roster-stats"><span><small>L5 PTS</small><b>{safe(r?.points_l5)}</b></span><span><small>L5 REB</small><b>{safe(r?.rebounds_l5)}</b></span><span><small>L5 AST</small><b>{safe(r?.assists_l5)}</b></span><span><small>SEASON MIN</small><b>{safe(r?.season_averages?.minutes)}</b></span></div>
    <span className="pm-roster-open">OPEN PLAYER RESEARCH →</span>
   </button>;
  };
  return <div className="pm-home pm-roster-page">
   <div className="pm-page-head"><div><div className="eyebrow">TEAM ROTATION</div><h2>{selectedGameLabel||"Today's matchup"}</h2></div></div>
   <section className="pm-panel pm-roster-controls"><div className="pm-panel-head"><h3>Find a player</h3></div><div className="pm-filters"><div className="field pm-search"><label>Search player</label><div className="pm-searchbox"><Search size={14}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Player name..."/></div></div></div><div className="pm-team-tabs" role="tablist" aria-label="Matchup teams">{rosterTeams.map(t=><button type="button" role="tab" aria-selected={activeRosterTeam===t} className={activeRosterTeam===t?"active":""} key={t} onClick={()=>setTeamFilter(t)}>{t}</button>)}</div></section>
   {teamGroups.length?teamGroups.map(group=><section className="pm-panel pm-roster-team" key={group.team}>
    <div className="pm-roster-team-head"><div><span className="eyebrow">TEAM ROSTER</span><h3>{group.team}</h3></div><span className="pm-count">{group.players.length} PLAYERS</span></div>
    <div className="pm-roster-group-head"><b>Recent starting lineup</b><span>Based on verified starts in each team's last five completed games</span></div>
    {group.starters.length?<div className="pm-roster-grid">{group.starters.map((entry,i)=><PlayerCard entry={entry} role="starter" rank={i+1} key={entry.p.id}/>)}</div>:<div className="pm-data-empty compact">No verified recent starts are available. SmartProps will not guess a starting five.</div>}
    <div className="pm-roster-group-head bench"><b>Bench / rotation</b><span>Active players without a verified start in the recent sample · ordered by minutes</span></div>
    {group.bench.length?<div className="pm-roster-grid">{group.bench.map(entry=><PlayerCard entry={entry} role="bench" key={entry.p.id}/>)}</div>:<div className="pm-data-empty compact">No additional active rotation players.</div>}
    {group.unavailable.length?<><div className="pm-roster-group-head bench"><b>Injured / unavailable</b><span>Kept separate so unavailable players cannot be presented as starters</span></div><div className="pm-roster-grid">{group.unavailable.map(entry=><PlayerCard entry={entry} role="unavailable" key={entry.p.id}/>)}</div></>:null}
   </section>):<div className="pm-data-empty"><b>No players found for this game</b><p>Check the selected matchup or clear the player search.</p></div>}
  </div>;
 }

 function CourtDiagram({chart,titleText,defenseRanks,defenseTeam,defenseChart}){
  const [courtView,setCourtView]=useState("player");
  const normalize=value=>{const v=String(value||"").toLowerCase().replace(/[ -]+/g,"_");return ({restricted:"restricted_area",at_rim:"restricted_area",in_the_paint:"paint",mid_range:"midrange",corner_threes:"corner_3",above_the_break_3:"above_break_3",three_point_above_the_break:"above_break_3"})[v]||v;};
  const playerZones=Object.fromEntries((chart?.zones||[]).map(z=>[normalize(z.zone),z]));
  const opponentZones=Object.fromEntries((defenseChart?.zones||[]).map(z=>[normalize(z.zone),z]));
  const zoneDefs=[["above_break_3","Above the break"],["corner_3","Corner threes*"],["midrange","Mid-range"],["paint","Paint"],["restricted_area","Restricted area"]];
  const activeZones=courtView==="player"?playerZones:opponentZones;
  const rankFor=key=>{const list=defenseRanks?.[key]||[];const row=list.find(x=>String(x.team||"").toUpperCase()===String(defenseTeam||"").toUpperCase());return Number.isFinite(Number(row?.rank))?Number(row.rank):null;};
  const stateFor=key=>{
    const z=activeZones[key];
    if(!z)return{fill:"#14263a",label:"NO DATA",rank:null};
    if(courtView==="defense"){
      const rank=rankFor(key);
      if(rank===null)return{fill:"#14263a",label:"RANK PENDING",rank:null};
      if(rank<=5)return{fill:"#c83d48",label:"TOUGHEST",rank};
      if(rank<=10)return{fill:"#e98532",label:"TOUGH",rank};
       if(rank<=20)return{fill:"#d5bd32",label:"MIDDLE",rank};
      return{fill:"#15965b",label:"SOFT",rank};
    }
    const expected=Number(z.expected_points_per_shot),actual=Number(z.points_per_shot);
    if(Number.isFinite(expected)&&Number.isFinite(actual)){
      const diff=actual-expected;
      if(diff>=.08)return{fill:"#15965b",label:"ABOVE AVG",rank:null};
      if(diff<=-.08)return{fill:"#c83d48",label:"BELOW AVG",rank:null};
      return{fill:"#d5bd32",label:"ON AVG",rank:null};
    }
    return{fill:"#14263a",label:"NO BASELINE",rank:null};
  };
  const pct=z=>Number.isFinite(Number(z?.pct))?(Number(z.pct)*100).toFixed(0)+"%":"—";
  const attempts=z=>Number.isFinite(Number(z?.attempts))?Number(z.attempts).toLocaleString():"—";
  const total=(chart?.zones||[]).filter(z=>normalize(z.zone)!=="free_throw").reduce((n,z)=>n+(Number(z.attempts)||0),0);
  const made=(chart?.zones||[]).filter(z=>normalize(z.zone)!=="free_throw").reduce((n,z)=>n+(Number(z.made)||0),0);
  const fg=total?Math.round(made/total*100)+"%":"—";
  const pps=total?((chart?.zones||[]).filter(z=>normalize(z.zone)!=="free_throw").reduce((n,z)=>n+(Number(z.points_per_shot)||0)*(Number(z.attempts)||0),0)/total).toFixed(2):"—";
  const card=([key,label])=>{const z=activeZones[key],state=stateFor(key);if(!z)return <div className="pm-court-zone-card missing" key={key}><b>{label}</b><strong>—</strong><span>Zone data unavailable</span></div>;const rank=state.rank;return <div className="pm-court-zone-card" key={key} style={{"--zone-color":state.fill}}><div><b>{label}</b><strong>{pct(z)}</strong></div><span className="pm-court-zone-status">{courtView==="defense"?(rank===null?"RANK PENDING":"#"+rank+" / 30 · "+state.label):state.label}</span><small>{attempts(z)} FGA · {Number.isFinite(Number(z.points_per_shot))?Number(z.points_per_shot).toFixed(2)+" pts/shot":"points/shot —"}</small></div>;};
  const zoneFill=key=>stateFor(key).fill;
  const badge=(key,x,y)=>{
    const z=activeZones[key],s=stateFor(key),value=courtView==="defense"?(s.rank===null?"—":"#"+s.rank):pct(z);
    return <g key={key} transform={"translate("+x+" "+y+")"}><rect x="-36" y="-15" width="72" height="30" rx="5" fill="#07111c" fillOpacity=".92" stroke="#ffffff" strokeOpacity=".68"/><text x="0" y="-1" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="900">{value}</text><text x="0" y="10" textAnchor="middle" fill="#e7edf4" fontSize="7" fontWeight="800">{courtView==="defense"?(s.rank===null?"RANK N/A":s.label):attempts(z)+" FGA"}</text></g>;
  };
  return <section className="pm-court-module">
   <div className="pm-court-head"><div><span className="eyebrow">SHOOTING ZONES</span><h3>{titleText}</h3><p>{courtView==="player"?"Where this player converts shots, compared with expected efficiency.":"How this opponent defends each area, ranked against all 30 teams."}</p></div><div className="pm-court-toggle"><button className={courtView==="player"?"active":""} onClick={()=>setCourtView("player")}>PLAYER</button><button className={courtView==="defense"?"active":""} onClick={()=>setCourtView("defense")} disabled={!defenseChart}>OPP DEFENSE</button></div></div>
   <div className="pm-court-summary"><div><small>PLAYER FGA</small><b>{total?total.toLocaleString():"—"}</b></div><div><small>PLAYER FG%</small><b>{fg}</b></div><div><small>PTS / SHOT</small><b>{pps}</b></div><div><small>SEASON</small><b>{chart?.season||defenseChart?.season||"2026–27"}</b></div></div>
   <div className="pm-court-stage">
    <svg className="pm-pro-court" viewBox="0 0 500 460" role="img" aria-label={titleText+" interactive basketball shooting zone map"}>
     <defs><clipPath id="smartprop-court-clip"><rect x="42" y="18" width="416" height="420" rx="2"/></clipPath></defs>
     <g clipPath="url(#smartprop-court-clip)">
      <rect x="42" y="18" width="416" height="420" fill="#101b28"/>
      <path d="M42 18H458V250H420V438H80V250H42Z" fill={zoneFill("above_break_3")}/>
      <path d="M42 250H80V438H42Z M420 250H458V438H420Z" fill={zoneFill("corner_3")}/>
      <path d="M80 250 Q250 18 420 250 L420 438H80Z" fill={zoneFill("midrange")}/>
      <rect x="170" y="270" width="160" height="168" fill={zoneFill("paint")}/>
      <path d="M208 390 A42 42 0 0 1 292 390 L292 438H208Z" fill={zoneFill("restricted_area")}/>
     </g>
     <g fill="none" stroke="#f0f3f6" strokeWidth="2.5" strokeOpacity=".96">
      <rect x="42" y="18" width="416" height="420"/>
      <path d="M80 438V250 Q250 18 420 250V438"/>
      <rect x="170" y="270" width="160" height="168"/>
      <path d="M170 270H330"/>
      <circle cx="250" cy="270" r="58"/>
      <path d="M208 390A42 42 0 0 1 292 390"/>
      <path d="M225 414H275" strokeWidth="5"/>
      <path d="M231 402H269" strokeWidth="3"/>
     </g>
     <g fontFamily="Arial,sans-serif" fontWeight="900" textAnchor="middle" fill="#fff" fontSize="10" letterSpacing="1">
      <text x="250" y="82">ABOVE THE BREAK</text><text x="250" y="245">MID-RANGE</text><text x="250" y="330">PAINT</text><text x="250" y="380">RESTRICTED AREA</text>
      <text x="60" y="340" transform="rotate(-90 60 340)">CORNER 3*</text><text x="440" y="340" transform="rotate(90 440 340)">CORNER 3*</text>
     </g>
     {badge("above_break_3",250,110)}{badge("corner_3",61,284)}{badge("corner_3",439,284)}{badge("midrange",250,225)}{badge("paint",250,344)}{badge("restricted_area",250,405)}
    </svg>
   </div>
   <div className="pm-court-legend">{courtView==="defense"?<><span><i style={{background:"#c83d48"}}/>Toughest · 1–5</span><span><i style={{background:"#e98532"}}/>Tough · 6–10</span><span><i style={{background:"#d5bd32"}}/>Middle · 11–20</span><span><i style={{background:"#15965b"}}/>Soft · 21–30</span></>:<><span><i style={{background:"#15965b"}}/>Above expected</span><span><i style={{background:"#d5bd32"}}/>Near expected</span><span><i style={{background:"#c83d48"}}/>Below expected</span></>}</div>
   <div className="pm-court-footnote">{courtView==="defense"?"Opponent colors use league-wide opponent FG% allowed by zone. Rank 1 means the toughest defense; rank 30 means the weakest defense. Unranked zones stay visibly marked as pending rather than being assigned a made-up rank.":"Player colors compare points per shot with the source's expected points per shot. Green is above expectation; red is below expectation. The source combines left and right corner-three data, so both corner labels repeat the same combined figure."} </div>
  </section>;
 }


 function ESPNMatchupCourt({profile, defense, opponentCode, opponentName}){
  const [shotFilter,setShotFilter]=useState("All shots");
  const [profileWindow,setProfileWindow]=useState("season");
  const viewProfile=profile?.windows?.[profileWindow]||profile;
  const zones=[
   ["Restricted Area","Restricted area","restricted_area","2PT",{x:400,y:100}],
   ["In The Paint (Non-RA)","Paint","paint","2PT",{x:400,y:143}],
   ["Mid-Range","Mid-range","midrange","2PT",{x:400,y:250}],
   ["Left Corner 3","Left corner","corner_left","3PT",{x:100,y:135}],
   ["Right Corner 3","Right corner","corner_right","3PT",{x:700,y:135}],
   ["Above the Break 3","Above the break","above_break_3","3PT",{x:400,y:300}]
  ];
  const defenseCode=({SAS:"SA",GSW:"GS",NOP:"NO",NYK:"NY",UTA:"UTAH",WAS:"WSH"})[opponentCode]||opponentCode;
  const team=defense?.teams?.[defenseCode]||null;
  const rows=zones.map(([source,label,key,type,point])=>{
   const p=viewProfile?.zones?.[source]||null,d=team?.[source]||null;
   const attempts=Number(p?.fga)||0,fgm=Number(p?.fgm)||0,pct=attempts?fgm/attempts*100:null;
   const allowed=Number(d?.fga_allowed)||0,allowedPct=d?.fg_pct_allowed!=null&&Number.isFinite(Number(d.fg_pct_allowed))?Number(d.fg_pct_allowed):null;
   const rank=d?.sample_status==="qualified"&&d?.defensive_rank!=null&&Number(d.defensive_rank)>=1&&Number(d.defensive_rank)<=30?Number(d.defensive_rank):null;
   const status=rank===null?"UNRANKED":rank<=5?"TOUGHEST":rank<=10?"TOUGH":rank<=20?"MIDDLE":"SOFT";
   const color=rank===null?"#48A9E8":rank<=5?"#F0645A":rank<=10?"#F28A55":rank<=20?"#F0C653":"#42D39A";
   return {source,label,key,type,point,p,d,attempts,pct,allowed,allowedPct,rank,status,color,share:Number(p?.shot_share_pct)||0,pps:Number.isFinite(Number(p?.points_per_shot))?Number(p.points_per_shot):null};
  });
  const visible=rows.filter(x=>shotFilter==="All shots"||x.type===shotFilter),total=visible.reduce((n,x)=>n+x.attempts,0),made=visible.reduce((n,x)=>n+(Number(x.p?.fgm)||0),0);
  const fg=total?made/total*100:null,pps=total?visible.reduce((n,x)=>n+(Number(x.pps)||0)*x.attempts,0)/total:null;
  const volumeMax=Math.max(1,...rows.map(x=>x.attempts)),topZones=[...visible].filter(x=>x.attempts>0).sort((a,b)=>b.attempts-a.attempts).slice(0,3);
  const volumeSorted=[...visible].filter(x=>x.attempts>0).sort((a,b)=>b.attempts-a.attempts);
  const softestZone=[...visible].filter(x=>x.rank!==null).sort((a,b)=>b.rank-a.rank)[0]||null;
  const zoneExplanation=x=>{
   const volumeNote=x.share>=30?"Primary volume hub":x.share>=12?"Secondary scoring option":"Lower-volume scoring area";
   const defenseNote=x.rank===null?"opponent rank is not qualified":x.rank<=5?"one of the league's toughest zones":x.rank<=10?"a difficult defensive zone":x.rank<=20?"around league-average resistance":"one of the softer defensive zones";
   return volumeNote+" · "+(x.pct===null?"FG% unavailable":x.pct.toFixed(1)+"% FG")+" · "+(x.rank===null?"DEF rank unavailable":"DEF #"+x.rank+"/30")+" — "+defenseNote+".";
  };
  const fmt=v=>v===null||v===undefined||!Number.isFinite(Number(v))?"—":Number(v).toFixed(1)+"%";
  const opacity=x=>x.attempts?Math.max(.32,Math.min(.88,.32+.56*(x.attempts/volumeMax))):.12;
  const r=22,circ=2*Math.PI*r;
  const calloutLayout={
   restricted_area:{cx:450,cy:153,bx:8,by:112,w:164,side:"left"},
   paint:{cx:450,cy:260,bx:728,by:212,w:164,side:"right"},
   corner_left:{cx:245,cy:190,bx:8,by:300,w:164,side:"left"},
   corner_right:{cx:655,cy:190,bx:728,by:324,w:164,side:"right"},
   midrange:{cx:310,cy:365,bx:8,by:488,w:164,side:"left"},
   above_break_3:{cx:450,cy:525,bx:728,by:488,w:164,side:"right"}
  };
  const badge=x=>{
   const p=calloutLayout[x.key],short=x.key==="restricted_area"?"RA":x.key==="paint"?"Paint":x.key==="midrange"?"Mid":x.key==="corner_left"?"LC3":x.key==="corner_right"?"RC3":"AB3";
   const label=x.rank===null?"Rank —": "Rank #"+x.rank+" · "+x.status[0]+x.status.slice(1).toLowerCase();
   const boxX=p.side==="left"?p.bx:p.bx,boxY=p.by,boxW=p.w,boxH=36;
   const lineX=p.side==="left"?boxX+boxW:boxX;
   const lineY=boxY+boxH/2;
   const pct=x.pct===null?"—":x.pct.toFixed(1)+"%";
   return <g key={x.key}>
    <g className="sz-desktop-callout"><line x1={lineX} y1={lineY} x2={p.cx} y2={p.cy} stroke={x.color} strokeWidth="2" strokeOpacity=".95"/>
    </g><circle className="sz-zone-marker" data-def-rank={x.rank??"unranked"} data-def-tier={x.rank===null?"unranked":x.rank<=5?"toughest":x.rank<=10?"tough":x.rank<=20?"middle":"soft"} cx={p.cx} cy={p.cy} r="23" fill={x.color} style={{fill:x.color,stroke:"#ffffff"}} fillOpacity="1" stroke="#ffffff" strokeWidth="2.5"/>
    <circle cx={p.cx} cy={p.cy} r="18" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeOpacity=".85"/>
    <text className="sz-ring-label" x={p.cx} y={p.cy+4} textAnchor="middle" fill="#ffffff" fontSize="10" fontWeight="900">{pct}</text>
    <g className="sz-desktop-callout"><rect x={boxX} y={boxY} width={boxW} height={boxH} rx="7" fill={x.color} fillOpacity="1" stroke="#ffffff" strokeWidth="1.8"/>
    <text className="sz-callout-title" x={boxX+9} y={boxY+14} fill="#101923" fontSize="10" fontWeight="950">{short} · {label}</text>
    <text className="sz-callout-meta" x={boxX+9} y={boxY+27} fill="#101923" fontSize="9" fontWeight="900">{x.attempts} FGA</text></g>
   </g>;
  };
  return <section className="pm-court-module sz-matte-module">
   <div className="pm-court-head"><div><span className="eyebrow">ESPN SHOT DATA · ZONE MATCHUP</span><h3>{viewProfile?.name||"Player"} vs. {opponentName||"opponent"}</h3><p>Player shot volume and efficiency compared with the opponent's verified zone defense.</p></div><span className="pm-panel-meta">{viewProfile?.date_range?.start||"—"} to {viewProfile?.date_range?.end||"—"}</span></div>
   <div className="pm-court-summary"><div><small>PLAYER FGA</small><b>{total.toLocaleString()}</b></div><div><small>PLAYER FG%</small><b>{fmt(fg)}</b></div><div><small>PTS / SHOT</small><b>{pps===null?"—":pps.toFixed(2)}</b></div><div><small>TRACKED GAMES</small><b>{viewProfile?.game_count||0}</b></div></div>
   <div className="sz-filter-row"><div className="sz-segmented">{["season","last20"].map(v=><button key={v} className={"sz-btn "+(profileWindow===v?"active":"")} onClick={()=>setProfileWindow(v)}>{v==="season"?"Full Season":"Last 20"}</button>)}</div><div className="sz-segmented">{["All shots","2PT","3PT"].map(v=><button key={v} className={"sz-btn "+(shotFilter===v?"active":"")} onClick={()=>setShotFilter(v)}>{v}</button>)}</div></div>
   <div className="sz-court-card"><div className="sz-card-top"><div><b>SHOT ZONE EFFICIENCY</b><small>Half-court shot chart · Based on {total.toLocaleString()} total field goal attempts</small></div><span>{total.toLocaleString()} FGA</span></div>
    <div className="sz-court-stage"><svg className="sz-court-svg sz-photo-court" viewBox="0 0 900 700" preserveAspectRatio="xMidYMid meet" role="img" aria-label={"Real hardwood basketball court with live shot-zone overlays for "+(viewProfile?.name||"player")}>
     <defs>
      <clipPath id="szPhotoCourtClip"><path d="M125 40 L775 40 L875 690 L25 690 Z"/></clipPath>
     </defs>
     <image href="https://sportshub.cbsistatic.com/i/r/2020/06/01/74a3e9dc-e851-476a-a7a5-3f16e966d733/thumbnail/1200x675/7b2edcd98ae675ec94026aeb14fa9a68/3-point-line.jpg" x="0" y="0" width="900" height="700" preserveAspectRatio="xMidYMid slice"/>
     <g clipPath="url(#szPhotoCourtClip)">
      {rows.map(x=><g key={x.key} className="sz-zone-shape" data-zone={x.key} data-def-rank={x.rank??"unranked"} data-def-tier={x.rank===null?"unranked":x.rank<=5?"toughest":x.rank<=10?"tough":x.rank<=20?"middle":"soft"} style={{"--zone-color":x.color}} opacity={shotFilter!=="All shots"&&shotFilter!==x.type?.18:1}>
       {x.key==="restricted_area"?<path d="M390 365 L510 365 L530 475 Q450 520 370 475 Z" fill={x.color} fillOpacity=".48" stroke="#fff" strokeOpacity=".65" strokeWidth="2"/>:null}
       {x.key==="paint"?<path d="M345 345 L555 345 L590 555 L310 555 Z" fill={x.color} fillOpacity=".38" stroke="#fff" strokeOpacity=".6" strokeWidth="2"/>:null}
       {x.key==="corner_left"?<path d="M105 430 L300 430 L275 650 L40 650 Z" fill={x.color} fillOpacity=".38" stroke="#fff" strokeOpacity=".55" strokeWidth="2"/>:null}
       {x.key==="corner_right"?<path d="M600 430 L795 430 L860 650 L625 650 Z" fill={x.color} fillOpacity=".38" stroke="#fff" strokeOpacity=".55" strokeWidth="2"/>:null}
       {x.key==="midrange"?<><path d="M300 300 L390 300 L370 480 L275 650 L155 430 Z" fill={x.color} fillOpacity=".34"/><path d="M510 300 L600 300 L745 430 L625 650 L530 480 Z" fill={x.color} fillOpacity=".34"/></>:null}
       {x.key==="above_break_3"?<path d="M155 430 Q450 610 745 430 L875 690 L25 690 Z" fill={x.color} fillOpacity=".32"/>:null}
      </g>)}
     </g>
     <g>{visible.map(badge)}</g>
    </svg></div>

    <div className="sz-legend"><span><i style={{background:"#F0645A"}}/>Toughest · 1–5</span><span><i style={{background:"#F28A55"}}/>Tough · 6–10</span><span><i style={{background:"#F0C653"}}/>Middle · 11–20</span><span><i style={{background:"#42D39A"}}/>Soft · 21–30</span><span><i style={{background:"#48A9E8"}}/>Unranked</span></div>
   </div>
   <div className="sz-source-note">Source: ESPN public shot-location data and verified opponent zone-defense snapshot. Only qualified defensive samples receive a rank. Corner threes use the source's left/right corner splits.</div>
  </section>;
 }

 function ZonesDashboard(){
  const selected=zonesSelectedProfile;
  const profileDate=playerZoneProfiles?.generated_at?new Date(playerZoneProfiles.generated_at).toLocaleString("en-CA",{timeZone:"America/Toronto",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"update unavailable";
  const gameButtons=games.map(g=>{const cs=g.competitions?.[0]?.competitors||[],away=cs.find(x=>x.home_away==="away")||cs[0],home=cs.find(x=>x.home_away==="home")||cs[1];return{id:String(g.id),away:away?teamName(away):"Away",home:home?teamName(home):"Home",label:(away?teamName(away):"Away")+" @ "+(home?teamName(home):"Home")};});
  const currentGameId=zonesSelectedGame?String(zonesSelectedGame.id):"";
  const playerOptions=zonesPlayerChoices.length?zonesPlayerChoices:zoneProfileList.filter(p=>!zonesQuery||String(p.name||"").toLowerCase().includes(zonesQuery.toLowerCase()));
  const selectZonePlayer=id=>{setZonesPlayerId(String(id));const chosen=zoneProfileList.find(p=>String(p.player_id)===String(id));const g=chosen?.rosterPlayer?games.find(x=>(x.competitions?.[0]?.competitors||[]).some(t=>teamName(t)===chosen.rosterPlayer.team)):null;if(g)setZonesGameId(String(g.id));};
  const changeGame=id=>{setZonesGameId(String(id));const g=games.find(x=>String(x.id)===String(id));const teams=(g?.competitions?.[0]?.competitors||[]).map(teamName);const first=zoneProfileList.find(p=>p.rosterPlayer&&teams.includes(p.rosterPlayer.team));if(first)setZonesPlayerId(String(first.player_id));};
  return <div className="pm-zones-page">
   <div className="pm-page-head"><div><span className="eyebrow">NBA SHOT-LOCATION INTELLIGENCE</span><h2>ZONES</h2><p>Player shot distribution matched against the opponent's verified zone defense. Select a game, then a player.</p></div><div className="pm-data-state"><i className="live-dot"/><b>ESPN ZONE DATA</b><small>{zoneProfileList.length} player profiles · Updated {profileDate}</small></div></div>
   <section className="pm-games-section"><div className="pm-section-head"><div><span className="eyebrow">TODAY'S MATCHUPS</span><h3>Choose a game</h3></div><span className="pm-count">{gameButtons.length} GAMES</span></div><div className="pm-game-grid">{gameButtons.length?gameButtons.map(g=><button type="button" className={"pm-game-card "+(currentGameId===g.id?"pm-zone-game-active":"")} key={g.id} onClick={()=>changeGame(g.id)}><div className="pm-team-line"><b>{g.away}</b><span>AWAY</span></div><span className="pm-at">@</span><div className="pm-team-line"><b>{g.home}</b><span>HOME</span></div></button>):<div className="empty">No games in the current ESPN scoreboard.</div>}</div></section>
   <section className="panel pm-zones-controls"><div className="field"><label>Find player</label><input className="input" value={zonesQuery} onChange={e=>setZonesQuery(e.target.value)} placeholder="Search player or team..."/></div><div className="field"><label>Player · {playerOptions.length} profiles in selected matchup</label><select className="select" value={selected?String(selected.player_id):""} onChange={e=>selectZonePlayer(e.target.value)}>{playerOptions.map(p=><option key={p.player_id} value={p.player_id}>{p.name} · {p.displayAbbr}</option>)}</select></div><div className="pm-template-tabs pm-zones-mode-tabs"><button className={zonesMode==="shots"?"active":""} onClick={()=>setZonesMode("shots")}>SHOTS</button><button className={zonesMode==="assists"?"active":""} onClick={()=>setZonesMode("assists")}>ASSISTS</button><button className={zonesMode==="rebounds"?"active":""} onClick={()=>setZonesMode("rebounds")}>REBOUNDS</button></div></section>
   {zonesMode==="shots"?<ESPNCourtZones profile={selected} defense={zoneDefense} opponentCode={zonesOpponentCompetitor?.team?.abbreviation || zonesOpponentCompetitor?.team?.shortDisplayName} opponentName={zonesOpponentCompetitor ? teamName(zonesOpponentCompetitor) : "Opponent"} />:<ReboundAssistIntel events={reboundAssistEvents} playerId={selected?.player_id} playerName={selected?.name} mode={zonesMode} />}
   <section className="panel pm-zones-support-grid"><div className="eyebrow">WHEN A TEAMMATE SITS</div><h3>On/off impact</h3><div className="pm-template-unavailable compact"><b>Verified on/off splits not connected</b><p>The current free feed does not include player-level teammate on/off shot-volume splits. No multipliers are applied to the player's zone shares.</p></div></section>   <p className="court-data-note">Sources: ESPN shot-location and play-by-play feeds. Rank 1 allows the lowest opponent FG% (toughest); rank 30 allows the highest (softest). Assist zones represent the teammate's made-shot location. Rebound zones represent the preceding missed-shot location, not the rebounder's exact position. These event views currently use ESPN; independent source cross-checking is the next data-quality step.</p>
  </div>;
 }
 function MatchupZoneRead({playerChart,defenseChart,opponentCode,opponentName,leagueDefense}){
  const keys=[["restricted_area","Restricted area"],["paint","Paint"],["midrange","Mid-range"],["corner_3","Corner threes"],["above_break_3","Above-the-break threes"]];
  const normalize=value=>{const v=String(value||"").toLowerCase().replace(/[ -]+/g,"_");return ({restricted:"restricted_area",at_rim:"restricted_area",in_the_paint:"paint",mid_range:"midrange",corner_threes:"corner_3",above_the_break_3:"above_break_3"})[v]||v;};
  const pMap=Object.fromEntries((playerChart?.zones||[]).map(z=>[normalize(z.zone),z]));
  const dMap=Object.fromEntries((defenseChart?.zones||[]).map(z=>[normalize(z.zone),z]));
  const rankFor=key=>(leagueDefense?.zones?.[key]||[]).find(x=>String(x.team||"").toUpperCase()===String(opponentCode||"").toUpperCase())?.rank;
  const rows=keys.map(([key,name])=>{const p=pMap[key],d=dMap[key],rank=rankFor(key);return {key,name,p,d,rank,playerPct:Number.isFinite(Number(p?.pct))?Number(p.pct):null,oppPct:Number.isFinite(Number(d?.pct))?Number(d.pct):null,attempts:Number(p?.attempts)||0};}).filter(x=>x.p&&x.d&&x.playerPct!==null&&x.oppPct!==null&&x.attempts>=5);
  const soft=rows.filter(x=>Number.isFinite(x.rank)&&x.rank>=21).sort((a,b)=>((b.playerPct-b.oppPct)-(a.playerPct-a.oppPct)));
  const tough=rows.filter(x=>Number.isFinite(x.rank)&&x.rank<=10).sort((a,b)=>((a.playerPct-a.oppPct)-(b.playerPct-b.oppPct)));
  const best=soft[0]||rows.slice().sort((a,b)=>((b.playerPct-b.oppPct)-(a.playerPct-a.oppPct)))[0];
  const worst=tough[0]||rows.slice().sort((a,b)=>((a.playerPct-a.oppPct)-(b.playerPct-b.oppPct)))[0];
  const fmt=v=>(v*100).toFixed(1)+"%";
  const rankLabel=r=>!Number.isFinite(r)?"Rank unavailable":r<=5?"TOUGHEST · "+r+"/30":r<=10?"TOUGH · "+r+"/30":r<=20?"MIDDLE · "+r+"/30":"SOFT · "+r+"/30";
  return <section className="pm-panel matchup-read"><div className="pm-panel-head"><div><span className="eyebrow">PLAYER ADVANTAGE REPORT</span><h3>{playerChart?.name||"Player"} vs. {opponentName||"opponent"}</h3></div><span className="pm-panel-meta">SHOT ZONE MATCHUP</span></div>
   {best?<div className="matchup-signal-grid">
    <div className="matchup-signal advantage"><small>BEST SCORING OPPORTUNITY</small><b>{best.name}</b><p>Player shoots {fmt(best.playerPct)} in this zone ({best.attempts} attempts). {opponentName||"Opponent"} allows {fmt(best.oppPct)} here. {rankLabel(best.rank)}.</p></div>
    <div className="matchup-signal disadvantage"><small>AREA TO BE CAREFUL</small><b>{worst?.name||"No clear tough zone"}</b><p>{worst? "Player shoots "+fmt(worst.playerPct)+" here; opponent allows "+fmt(worst.oppPct)+". "+rankLabel(worst.rank)+".":"No clear difficult zone could be identified from the available sample."}</p></div>
   </div>:<div className="pm-data-empty compact"><b>Advantage summary is waiting for verified zone data</b><p>SmartProp needs player and opponent shot percentages, plus the opponent's league rank, before it can call a zone an advantage. It will not guess when a sample or rank is missing.</p></div>}
   <div className="matchup-zone-list">{rows.map(x=><div className="matchup-zone-row" key={x.key}><b>{x.name}</b><span>Player {fmt(x.playerPct)} · {x.attempts} FGA</span><span>Allowed {fmt(x.oppPct)}</span><em className={x.rank>=21?"advantage-text":x.rank<=10?"disadvantage-text":"mixed-text"}>{rankLabel(x.rank)}</em></div>)}</div>
   <div className="court-data-note">Advantage summaries compare the player's actual field-goal percentage in each zone with the opponent's allowed percentage and league rank. This is a shot-profile matchup signal, not a guarantee or a substitute for minutes, usage, defender assignments, or the betting line.</div>
  </section>;
 }
 function PlayerDvpSummary({player,opponent,positionDefenseRows=[],hasPositionEvidence=false,dvpPosition="",market="points",line=null,marketValues=[]}){
  const [showData,setShowData]=useState(false);
  const position=String(dvpPosition||"").toUpperCase();
  const positionLabel=({G:"guards",PG:"point guards",SG:"shooting guards",F:"forwards",SF:"small forwards",PF:"power forwards",C:"centers"})[position]||position.toLowerCase();
  const valid=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v));
  const row=hasPositionEvidence?positionDefenseRows.find(r=>String(r.position||"").toUpperCase()===position&&normalizeDvpTeam(r.team)===normalizeDvpTeam(opponent)):null;
  const stats=["points","rebounds","assists"].map(stat=>{
   const allowed=row?.[stat+"_allowed_l10"];
   const leagueRows=positionDefenseRows.filter(r=>String(r.position||"").toUpperCase()===position&&valid(r[stat+"_allowed_l10"])&&Number(r[stat+"_allowed_rank_count_l10"])===30&&Number(r[stat+"_games_l10"]||0)>=8);
   const leagueAvg=leagueRows.length===30?leagueRows.reduce((sum,r)=>sum+Number(r[stat+"_allowed_l10"]),0)/30:null;
   const rank=row?.[stat+"_allowed_rank_l10"],count=row?.[stat+"_allowed_rank_count_l10"];
   const rankL20=row?.[stat+"_allowed_rank_l20"],countL20=row?.[stat+"_allowed_rank_count_l20"];
   const rankSeason=row?.[stat+"_allowed_rank_season"],countSeason=row?.[stat+"_allowed_rank_count_season"];
   const playerAvg=player?.season_averages?.[stat],recentAvg=player?.[stat+"_l10"];
   const delta=valid(allowed)&&valid(leagueAvg)?Number(allowed)-Number(leagueAvg):null;
   return {stat,label:({points:"Points",rebounds:"Rebounds",assists:"Assists"})[stat],allowed,leagueAvg,rank,count,
    tier:dvpTier(rank,count),tierL20:dvpTier(rankL20,countL20),tierSeason:dvpTier(rankSeason,countSeason),
    playerAvg,recentAvg,delta,edgePct:valid(leagueAvg)&&Number(leagueAvg)!==0&&valid(allowed)?(Number(allowed)-Number(leagueAvg))/Number(leagueAvg)*100:null,sample:row?.[stat+"_games_l10"]??0};
  }).filter(x=>valid(x.allowed));
  const signals=selectDvpMatchupSignals(stats);
  const soft=signals.soft,tough=signals.toughest,bestAvailable=signals.bestAvailable,bestAvailableKind=signals.bestAvailableKind;
  const fmt=v=>valid(v)?Number(v).toFixed(1):"—";
  const ordinal=n=>{const v=Number(n),m=v%100;if(m>=11&&m<=13)return v+"th";return v+(v%10===1?"st":v%10===2?"nd":v%10===3?"rd":"th");};
  const rankSentence=x=>{
   const playerName=player?.player||player?.name||"This player";
   const playerPart=valid(x.playerAvg)?playerName+" averages "+fmt(x.playerAvg)+" "+x.label.toLowerCase()+" per game. ":"";
   if(!valid(x.leagueAvg))return playerPart+"The opponent's allowed average is "+fmt(x.allowed)+" per game, but a complete league comparison is not available yet.";
   const difference=Math.abs(x.delta);
   const comparison=difference<0.05?"right around the league average":x.delta>0?fmt(difference)+" above the league average":fmt(difference)+" below the league average";
   const matchup=x.tier==="soft"?"That gives "+playerName+" a potentially favourable matchup.":x.tier==="tough"?"That points to a tougher-than-average matchup for "+playerName+".":"That makes this a fairly average matchup for "+playerName+".";
   return playerPart+opponent+" allow "+fmt(x.allowed)+" "+x.label.toLowerCase()+" per game to "+positionLabel+", compared with "+fmt(x.leagueAvg)+" league-wide ("+comparison+"). "+matchup;
  };
  const Signal=({item,kind})=>{if(!item)return null;
   const values=marketValues.slice(0,10).filter(valid).map(Number);
   const hasLine=valid(line);
   const decided=hasLine?values.filter(value=>value!==Number(line)):[];
   const probability=market===item.stat&&hasLine&&decided.length>=5?decided.filter(value=>value>Number(line)).length/decided.length*100:null;
   const probReason=market!==item.stat?"Different market":!hasLine?"No line":decided.length<5?"Insufficient games":"";
   return <div className={"matchup-signal "+(kind==="soft"?"advantage":kind==="tough"||kind==="all-tough"?"disadvantage":"neutral")}>
   <small>{kind==="soft"?"POTENTIALLY FAVOURABLE MATCHUP":kind==="tough"?"TOUGHEST MATCHUP":kind==="all-tough"?"NO CLEAR DEFENSIVE OPENING":"MATCHUP OVERVIEW"}</small>
   <h3 className="matchup-player-name">{player?.player||player?.name||"Player"}</h3>
   <p>{rankSentence(item)}</p>
   <div className="matchup-stat-pills">
    <span><small>DEF VS {position}</small><b>{valid(item.rank)?ordinal(item.rank)+" / 30":"—"}</b></span>
    <span><small>EDGE VS LEAGUE</small><b>{valid(item.edgePct)?(Number(item.edgePct)>0?"+":"")+Number(item.edgePct).toFixed(1)+"%":"—"}</b></span>
    <span><small>PROB · L10</small><b>{valid(probability)?probability.toFixed(1)+"%":probReason}</b></span>
   </div>
   <button type="button" className="matchup-show-data" onClick={()=>setShowData(v=>!v)} aria-expanded={showData}>{showData?"Hide data":"Show data"} <span>{showData?"−":"＋"}</span></button>
   {showData&&<div className="matchup-supporting-data">
    <div className="matchup-supporting-data-heading"><b>LATEST 10-GAME DEFENSIVE DATA</b></div>
    <div><span>Player season average</span><b>{fmt(item.playerAvg)} {item.label.toLowerCase()}</b></div>
    <div><span>{opponent} allowed to {positionLabel}</span><b>{fmt(item.allowed)} per game</b></div>
    <div><span>League average allowed</span><b>{fmt(item.leagueAvg)} per game</b></div>
    <div><span>Difference vs league</span><b>{item.delta===null?"—":(item.delta>0?"+":"")+fmt(item.delta)} per game</b></div>
    <div><span>Position rank</span><b>{valid(item.rank)&&Number(item.count)===30?ordinal(item.rank)+" of 30":"Not verified"}</b></div>
   </div>}
   <div className="matchup-data-note">The comparison uses the latest 10-game defensive sample and a complete 30-team league average. It describes the matchup, not a guaranteed result.</div>
  </div>;};
  return <section className="pm-panel matchup-read pm-dvp-first-look">
   <div className="pm-panel-head"><div><span className="eyebrow">MATCHUP INTELLIGENCE</span><h3>{opponent?opponent+" vs "+positionLabel:"Opponent matchup overview"}</h3></div></div>
   {soft||tough||bestAvailable?<div className="matchup-signal-grid">
    {soft?<Signal item={soft} kind="soft"/>:<Signal item={bestAvailable} kind={bestAvailableKind==="all-tough"?"all-tough":"neutral"}/>}
    {tough&&(soft||signals.neutral)?<Signal item={tough} kind="tough"/>:null}
   </div>:<div className="pm-data-empty compact"><b>No clear matchup read yet</b><p>SmartProps is waiting for a reliable defensive sample before making a summary.</p></div>}
  </section>;
 }
 function PlayerProfile(){
  if(!player)return <div className="pm-empty-profile"><div className="eyebrow">PLAYER RESEARCH</div><h2>Select a player</h2><p>Choose a name from today's prop board to open the full player breakdown.</p><button className="btn primary" onClick={()=>navigateSection("Home")}>Back to today's board</button></div>;
  const game=games.find(e=>(e.competitions?.[0]?.competitors||[]).some(c=>teamName(c)===player.team)),cs=game?.competitions?.[0]?.competitors||[],opp=cs.find(c=>teamName(c)!==player.team),opponent=opp?teamName(opp):null,abbr=roster.find(p=>p.team===opponent)?.team_abbreviation,code=({SA:"SAS",GS:"GSW",NO:"NOP",NY:"NYK",UTAH:"UTA",WSH:"WAS"})[abbr]||abbr;
  const playerRoster=roster.find(p=>String(p.id)===String(player.player_id)||String(p.name||"").toLowerCase()===String(player.player).toLowerCase());
  const teamAbbr=playerRoster?.team_abbreviation||"NBA";
  const jerseyNumber=playerRoster?.jersey||"";
  const teamAccent=({ATL:"#e03a3e",BOS:"#007a33",BKN:"#ffffff",CHA:"#1d8ca8",CHI:"#ce1141",CLE:"#860038",DAL:"#00538c",DEN:"#0e2240",DET:"#c8102e",GSW:"#1d428a",HOU:"#ce1141",IND:"#002d62",LAC:"#c8102e",LAL:"#552583",MEM:"#5d76a9",MIA:"#98002e",MIL:"#00471b",MIN:"#0c2340",NOP:"#0c2340",NYK:"#f58426",OKC:"#007ac1",ORL:"#0077c0",PHI:"#006bb6",PHX:"#1d1160",POR:"#e03a3e",SAC:"#5a2d81",SAS:"#c4ced4",TOR:"#ce1141",UTA:"#002b5c",WAS:"#002b5c"})[teamAbbr]||"#3b83a6";
  const defChart=remoteDefenseShot||shotcharts?.teams?.[code]||shotcharts?.teams?.[abbr]||Object.values(shotcharts?.teams||{}).find(x=>String(x.team||"").toUpperCase()===String(code||"").toUpperCase());
  const displayedPlayerShot=remotePlayerShot||playerShot;
  const espnPlayerProfile=playerZoneProfiles?.players?.[String(player.player_id)]||Object.values(playerZoneProfiles?.players||{}).find(x=>String(x.name||"").toLowerCase()===String(player.player).toLowerCase())||null;
  const zoneKeys=["Restricted Area","In The Paint (Non-RA)","Mid-Range","Left Corner 3","Right Corner 3","Above the Break 3"];
  const profileRows=Object.values(playerZoneProfiles?.players||{});
  const comparableProfiles=espnPlayerProfile?profileRows.filter(p=>String(p.player_id)!==String(espnPlayerProfile.player_id)&&Number(p.fga)>=20).map(p=>{
   const a=zoneKeys.map(z=>Number(espnPlayerProfile.zones?.[z]?.shot_share_pct)||0),b=zoneKeys.map(z=>Number(p.zones?.[z]?.shot_share_pct)||0);
   const distance=Math.sqrt(a.reduce((sum,v,i)=>sum+(v-b[i])**2,0)/zoneKeys.length);
   const match=Math.max(0,Math.min(100,Math.round(100-distance/100*100)));
   const rosterMatch=roster.find(x=>String(x.name||"").toLowerCase()===String(p.name||"").toLowerCase());
   return {...p,similarity:match,position:rosterMatch?.position||"—"};
  }).sort((a,b)=>b.similarity-a.similarity).slice(0,8):[];
  const shotProfileGroups=[
   {name:"At the rim",zones:["Restricted Area","In The Paint (Non-RA)"]},
   {name:"Mid-range",zones:["Mid-Range"]},
   {name:"Three-point range",zones:["Left Corner 3","Right Corner 3","Above the Break 3"]}
  ].map(group=>{
   const rows=group.zones.map(z=>espnPlayerProfile?.zones?.[z]).filter(Boolean);
   const fga=rows.reduce((n,x)=>n+(Number(x.fga)||0),0),fgm=rows.reduce((n,x)=>n+(Number(x.fgm)||0),0);
   const points=rows.reduce((n,x)=>n+(Number(x.points_per_shot)||0)*(Number(x.fga)||0),0);
   return {...group,fga,share:espnPlayerProfile?.fga?Math.round(fga/espnPlayerProfile.fga*100):null,fgPct:fga?Math.round(fgm/fga*1000)/10:null,pps:fga?Math.round(points/fga*100)/100:null};
  });
  const lines=(odds?.events||[]).flatMap(e=>(e.outcomes||[]).filter(o=>String(o.player||"").toLowerCase()===player.player.toLowerCase()).map(o=>({...o,matchup:(e.away_team||"")+" @ "+(e.home_team||"")})));
  const recent=playerGames.slice(0,10).slice().reverse(),max=Math.max(1,...recent.map(g=>Number(g.points)||0));
  const profileMarkets=[{key:"points",label:"Points",unit:"PTS"},{key:"rebounds",label:"Rebounds",unit:"REB"},{key:"assists",label:"Assists",unit:"AST"},{key:"threes",label:"Three-pointers made",unit:"3PM"},{key:"pts_ast",label:"Points + Assists",unit:"PA"},{key:"pts_reb",label:"Points + Rebounds",unit:"PR"},{key:"reb_ast",label:"Rebounds + Assists",unit:"RA"},{key:"pts_reb_ast",label:"Points + Rebounds + Assists",unit:"PRA"},{key:"steals",label:"Steals",unit:"STL"},{key:"blocks",label:"Blocks",unit:"BLK"},{key:"turnovers",label:"Turnovers",unit:"TOV"},{key:"fouls",label:"Personal fouls",unit:"PF"},{key:"ft_attempted",label:"Free throws attempted",unit:"FTA"},{key:"double_double",label:"Double-double",unit:"DD"},{key:"triple_double",label:"Triple-double",unit:"TD"}];
  const selectedProfileMarket=profileMarkets.find(m=>m.key===profileMarket)||profileMarkets[0];
  const marketValue=g=>{
   const aliases={points:["points","pts"],rebounds:["rebounds","reb"],assists:["assists","ast"],threes:["threes","three_pointers_made","three_pointers","fg3m","3pm"],steals:["steals","stl"],blocks:["blocks","blk"],turnovers:["turnovers","tov"],fouls:["fouls","personal_fouls","pf"],ft_attempted:["ft_attempted","free_throws_attempted","fta"]};
   if(selectedProfileMarket.key==="double_double")return g.double_double===true||g.double_double===1?1:g.double_double===false||g.double_double===0?0:null;
   if(selectedProfileMarket.key==="triple_double")return g.triple_double===true||g.triple_double===1?1:g.triple_double===false||g.triple_double===0?0:null;
   if(["pts_ast","pts_reb","reb_ast","pts_reb_ast"].includes(selectedProfileMarket.key)){
    const p=Number(g.points??g.pts),r=Number(g.rebounds??g.reb),a=Number(g.assists??g.ast);
    if(selectedProfileMarket.key==="pts_ast")return Number.isFinite(p)&&Number.isFinite(a)?p+a:null;
    if(selectedProfileMarket.key==="pts_reb")return Number.isFinite(p)&&Number.isFinite(r)?p+r:null;
    if(selectedProfileMarket.key==="reb_ast")return Number.isFinite(r)&&Number.isFinite(a)?r+a:null;
    return Number.isFinite(p)&&Number.isFinite(r)&&Number.isFinite(a)?p+r+a:null;
   }
   const keys=aliases[selectedProfileMarket.key]||[selectedProfileMarket.key];
   for(const key of keys){const value=g[key];if(value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value)))return Number(value);}
   return null;
  };
  const marketRows=playerGames.filter(g=>marketValue(g)!==null);
  const avgRows=marketRows.slice(0,player.games_played||marketRows.length);
  const avgValue=avgRows.length?avgRows.reduce((a,g)=>a+marketValue(g),0)/avgRows.length:null;
  const windowAvg=n=>{const rows=marketRows.slice(0,n);return rows.length?rows.reduce((a,g)=>a+marketValue(g),0)/rows.length:null;};
  const marketTrend=marketRows.slice(0,15).reverse();
  const marketMax=Math.max(1,...marketTrend.map(g=>marketValue(g)||0));
  const formatMarketValue=v=>v===null||v===undefined?"—":selectedProfileMarket.key==="double_double"||selectedProfileMarket.key==="triple_double"?(v*100).toFixed(0)+"%":Number(v).toFixed(1);
  const oddsMarketByProfile={points:["player_points","player_points_alternate"],rebounds:["player_rebounds","player_rebounds_alternate"],assists:["player_assists","player_assists_alternate"],threes:["player_threes","player_threes_alternate"],pts_ast:["player_points_assists","player_points_assists_alternate"],pts_reb:["player_points_rebounds","player_points_rebounds_alternate"],reb_ast:["player_rebounds_assists","player_rebounds_assists_alternate"],pts_reb_ast:["player_points_rebounds_assists","player_points_rebounds_assists_alternate"],steals:["player_steals","player_steals_alternate"],blocks:["player_blocks","player_blocks_alternate"],turnovers:["player_turnovers","player_turnovers_alternate"],double_double:["player_double_double"],triple_double:["player_triple_double"]};
  const selectedOdds=lines.filter(o=>(oddsMarketByProfile[profileMarket]||[]).includes(o.provider_market||o.market)).sort((a,b)=>Math.abs(Number(a.line)-Number(avgValue??0))-Math.abs(Number(b.line)-Number(avgValue??0)))[0];
  const researchLine=selectedOdds?.line!==undefined?Number(selectedOdds.line):null;
  const researchOdds=selectedOdds?.odds;
  const profileFilteredRows=marketRows.filter(g=>{
    if(profileFilter==="H2H")return String(g.opponent||"").toLowerCase()===String(opponent||"").toLowerCase()&&Boolean(opponent);
    if(profileFilter==="Home")return String(g.home_away||g.location||"").toLowerCase().includes("home");
    if(profileFilter==="Away")return String(g.home_away||g.location||"").toLowerCase().includes("away");
    return true;
  }).slice(0,profileFilter==="L5"?5:profileFilter==="L10"?10:profileFilter==="Season"?marketRows.length:marketRows.length);
  const graphAverage=profileFilteredRows.length?profileFilteredRows.reduce((sum,g)=>sum+marketValue(g),0)/profileFilteredRows.length:null;
  const graphHits=researchLine===null?null:profileFilteredRows.filter(g=>marketValue(g)>researchLine).length;
  const graphDecided=researchLine===null?0:profileFilteredRows.filter(g=>marketValue(g)!==researchLine).length;
  const graphPct=graphDecided?Math.round(graphHits/graphDecided*100):null;
  const chartMax=Math.max(1,...profileFilteredRows.map(g=>marketValue(g)||0),researchLine||0)*1.18;
  const profileChartRows=profileFilteredRows.slice().reverse();
  const windowHit=n=>{if(researchLine===null)return null;const sample=marketRows.slice(0,n),decided=sample.filter(g=>marketValue(g)!==researchLine),hits=decided.filter(g=>marketValue(g)>researchLine).length;return{hits,count:decided.length,pct:decided.length?Math.round(hits/decided.length*100):null,pushes:sample.length-decided.length};};
  const seasonHit=windowHit(marketRows.length||0);
  const projectionRows=marketRows.slice(0,10),projection=projectionRows.length?projectionRows.reduce((sum,g)=>sum+marketValue(g),0)/projectionRows.length:null;
  const h5=windowHit(5),h10=windowHit(10),h20=windowHit(20);
  const matchupGrade="NOT GRADED";
  const researchExplanation=researchLine===null?"No matching FanDuel line is available for this market. Select a market with a live line to calculate hit rates against its actual price.":projection===null?"A verified projection cannot be calculated because the game log has no usable sample.":`The last ${projectionRows.length} recorded games average ${formatMarketValue(projection)} ${selectedProfileMarket.unit}. The current FanDuel line is ${researchLine}. ${h10?.count?`The player cleared it in ${h10.hits} of ${h10.count} decided L10 games (${h10.pct}%).`:"There is not enough recent game-log data to calculate an L10 hit rate."} This is a recent-form baseline, not a predictive model.`;
  return <div className="pm-profile"><div className="pm-profile-crumb"><button className="pm-crumb-back" onClick={()=>{if(game&&cs.length===2){const names=cs.map(teamName);navigateGame(names[0],names[1]);}else navigateSection("Player Props");}}>← {game?"BACK TO MATCHUP":"BACK TO PLAYER PROPS"}</button><span>/</span><b>{player.player.toUpperCase()}</b></div>
  <section className="panel" style={{marginBottom:12,padding:12}}>
   <div className="eyebrow" style={{marginBottom:8}}>SWITCH PLAYER</div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:8}}>
    {[player.team,opponent].filter(Boolean).map(team=><label key={team} style={{display:"grid",gap:4,fontSize:12,fontWeight:700}}>
     {team===player.team?"Teammates":"Opponents"} · {team}
     <select className="select" value={team===player.team?String(player.player_id):""} onChange={e=>{if(e.target.value)selectPlayer(e.target.value,"Player Profile");}}>
      <option value="" disabled>Select player</option>
      {roster.filter(p=>p.team===team&&seasonMap.has(String(p.id||p.player_id))).sort((a,b)=>String(a.name).localeCompare(String(b.name))).map(p=><option key={p.id||p.player_id} value={String(p.id||p.player_id)}>{p.name} · {p.position||"—"}</option>)}
     </select>
    </label>)}
   </div>
  </section>
  <section className="pm-player-hero pm-player-banner" style={{"--team-accent":teamAccent}}><div className="pm-avatar pm-player-photo"><span className="pm-photo-fallback">#{jerseyNumber||"—"}</span><img src={`https://a.espncdn.com/i/headshots/nba/players/full/${player.player_id}.png`} alt={`${player.player} portrait`} onError={e=>{e.currentTarget.style.display="none";e.currentTarget.parentElement.classList.add("photo-missing");}}/></div><div className="pm-player-identity"><div className="eyebrow">PLAYER PROFILE / 2026–27</div><h2>{player.player}</h2><p>{player.team} · {player.position||"NBA"} · {player.games_played||0} games {opponent?"· vs "+opponent:""}</p><div className="pm-banner-meta"><span>#{jerseyNumber||"—"} JERSEY</span><span>{teamAbbr}</span><span>{opponent?"VS "+(abbr||"OPP"):"NO GAME"}</span></div></div><div className="pm-banner-team"><img src={`https://a.espncdn.com/i/teamlogos/nba/500/${String(teamAbbr).toLowerCase()}.png`} alt={`${player.team} logo`} onError={e=>{e.currentTarget.style.display="none";}}/><b>{teamAbbr}</b></div></section>
  
  <section className="pm-scout-report" style={{background:"#f3f5f7",color:"#172435",border:"1px solid #d9e0e8",borderRadius:14,padding:14,marginBottom:12}}>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
    <div><div style={{fontSize:11,fontWeight:800,color:"#52647b",letterSpacing:1}}>PLAYER SCOUTING REPORT</div><h3 style={{margin:"4px 0",color:"#172435"}}>{player.player} · {selectedProfileMarket.label}</h3></div>
    <span style={{fontSize:12,fontWeight:700,color:"#315b8a"}}>{opponent?"VS "+opponent:"NO UPCOMING MATCHUP"}</span>
   </div>
   <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8,margin:"12px 0"}}>
    {[["L10 BASELINE",projection===null?"—":formatMarketValue(projection)],["FANDUEL LINE",researchLine===null?"—":researchLine],["PRICE",researchOdds==null?"—":Number(researchOdds)>0?"+"+researchOdds:String(researchOdds)]].map(([label,value])=><div key={label} style={{background:"#fff",borderRadius:8,padding:9,border:"1px solid #dce2e9"}}><div style={{fontSize:10,color:"#52647b",fontWeight:700}}>{label}</div><strong style={{fontSize:21,color:"#172435"}}>{value}</strong></div>)}
   </div>
   {h10&&<div style={{fontSize:13,fontWeight:700,marginBottom:6}}>Over {researchLine}: {h10.hits} of {h10.count} decided games (L10){h10.pushes?" · "+h10.pushes+" pushes":""}</div>}
   {(()=>{
    const rows=marketRows.slice(0,10).reverse(); if(!rows.length)return <p style={{color:"#52647b"}}>No recorded games for this market.</p>;
    const vals=rows.map(g=>marketValue(g)),peak=Math.max(1,...vals,researchLine??0);
    return <div style={{background:"#fff",border:"1px solid #dce2e9",borderRadius:9,padding:"10px 8px"}}>
     <div style={{fontSize:12,fontWeight:700,color:"#34465d",marginBottom:8}}>LAST {rows.length} GAMES · {selectedProfileMarket.unit}</div>
     <div style={{position:"relative",height:120,display:"flex",alignItems:"end",gap:4}}>
      {researchLine!==null&&<div style={{position:"absolute",bottom:(researchLine/peak*100)+"%",left:0,right:0,borderTop:"2px dashed #b58927",zIndex:2,pointerEvents:"none"}}/>}
      {rows.map((g,i)=>{const v=vals[i],hit=researchLine!==null&&v>researchLine;return <div key={i} title={String(g.opponent||"Opponent")+" · "+v} style={{flex:1,minWidth:0,height:Math.max(3,v/peak*100)+"%",background:researchLine===null?"#6885a4":hit?"#16875e":"#9aa5b2",borderRadius:"4px 4px 0 0",position:"relative",display:"flex",alignItems:"end",justifyContent:"center"}}><span style={{fontSize:10,color:"#fff",fontWeight:800,paddingBottom:3}}>{v}</span></div>})}
     </div>
     <div style={{display:"flex",gap:4,marginTop:4}}>{rows.map((g,i)=><span key={i} style={{flex:1,minWidth:0,textAlign:"center",fontSize:9,color:"#52647b",overflow:"hidden"}}>{String(g.opponent||"").slice(0,3).toUpperCase()}</span>)}</div>
    </div>;
   })()}
   <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8,marginTop:10}}>
    {[["SEASON",marketRows.length],["LAST 5",5],["LAST 10",10]].map(([label,n])=>{const rows=marketRows.slice(0,n);const v=rows.length?rows.reduce((a,g)=>a+marketValue(g),0)/rows.length:null;return <div key={label} style={{background:"#fff",padding:8,borderRadius:8}}><div style={{fontSize:10,color:"#52647b",fontWeight:700}}>{label} AVG</div><b style={{fontSize:18,color:"#172435"}}>{v===null?"—":formatMarketValue(v)}</b></div>})}
   </div>
   {researchLine!==null&&projection!==null&&<div style={{display:"grid",gap:6,marginTop:10}}>
    <div style={{background:"#e5f2eb",borderRadius:8,padding:9,color:"#176342",fontSize:13}}><b>Case for</b> · {h10?.hits??0} overs in {h10?.count??0} decided recent games.</div>
    <div style={{background:"#f8e9e7",borderRadius:8,padding:9,color:"#923d37",fontSize:13}}><b>Case against</b> · {h10?.count? h10.count-h10.hits:0} unders in the same sample. {projection<researchLine?"L10 baseline is below the line.":""}</div>
   </div>}
   <div style={{fontSize:11,color:"#52647b",marginTop:8}}>L10 baseline is a historical average, not a predictive projection.</div>
  </section>
  <PlayerDvpSummary player={player} opponent={opponent} positionDefenseRows={positionDefenseRows} hasPositionEvidence={playerHasPositionEvidence} dvpPosition={playerDvpPosition} market={profileMarket} line={researchLine} marketValues={marketRows.map(marketValue)}/>
  <section className="pm-panel pm-zones-profile-panel">
   <div className="pm-section-head"><div><span className="eyebrow">PLAYER LOCATION INTELLIGENCE</span><h3>Shots · Assists · Rebounds</h3></div></div>
   <div className="pm-template-tabs pm-zones-mode-tabs" role="tablist" aria-label="Player zone views">
    <button type="button" role="tab" aria-selected={profileView==="shots"} className={profileView==="shots"?"active":""} onClick={()=>setProfileView("shots")}>SHOTS</button>
    <button type="button" role="tab" aria-selected={profileView==="assists"} className={profileView==="assists"?"active":""} onClick={()=>setProfileView("assists")}>ASSISTS</button>
    <button type="button" role="tab" aria-selected={profileView==="rebounds"} className={profileView==="rebounds"?"active":""} onClick={()=>setProfileView("rebounds")}>REBOUNDS</button>
   </div>
   {profileView==="shots"?<ESPNCourtZones profile={espnPlayerProfile} defense={zoneDefense} opponentCode={code} opponentName={opponent || "Opponent"} />:<ReboundAssistIntel events={reboundAssistEvents} playerId={player.player_id} playerName={player.player} mode={profileView} />}
   <p className="court-data-note">Assist zones show the teammate's made-shot location; rebound zones show the preceding missed-shot location, not the player's exact position.</p>
  </section>
  <UnifiedPlayerResearch chartRange={profileChartRange} onChartRangeChange={setProfileChartRange} historicalGames={h2hMap.get(String(player.player_id))||[]} player={player} opponent={opponent} market={profileMarket} markets={profileMarkets} onMarketChange={setProfileMarket} marketValue={marketValue} marketRows={marketRows} games={playerGames} line={researchLine} odds={researchOdds} quotes={lines.filter(o=>(oddsMarketByProfile[profileMarket]||[]).includes(o.provider_market||o.market))} injury={injury} positionDefenseRows={positionDefenseRows} dvpPosition={playerDvpPosition} roster={roster} seasonProfiles={season} oddsFeed={odds} teamDefenseRows={feeds.team_defense?.teams||[]} playerPositions={feeds.position_defense?.player_positions||{}} slateGames={games} injuries={feeds.injuries?.items||[]} dataUpdatedAt={snapshot?.generated_at||""} onSelectPlayer={name=>{const p=roster.find(x=>String(x.name||"").toLowerCase()===String(name||"").toLowerCase());if(p)selectPlayer(p.id,"Player Profile");}} />
  <div className="pm-profile-columns" style={{gridTemplateColumns:"minmax(0,1fr)"}}>
  <div className="pm-profile-side">
   
   {injury&&<section className="pm-panel pm-injury"><span className="eyebrow">INJURY REPORT</span><b>{injury.status}</b><p>{injury.note}</p></section>}
  </div></div><div className="dunk-credit">Shot locations and zone data by <a href="https://dunkapi.com/data/nba-shot-chart-data" target="_blank" rel="noreferrer">DunkAPI</a>.</div></div>;
 }
 function Matchup(){return <><div className="hero"><div><div className="eyebrow">Weakness first / player second</div><h2>Matchup lab</h2><div className="subtle">Find defensive advantages and difficult matchups.</div></div></div><section className="panel"><div className="field"><label>Player</label><select className="select" value={playerId} onChange={e=>{setPlayerId(e.target.value);setLine("");}}><option value="">Select player...</option>{players.map(p=><option key={p.id} value={p.id}>{p.name} — {p.team}</option>)}</select></div>{player?<Research withDefense/>:<div className="empty" style={{marginTop:12}}>Choose a player on today's slate.</div>}</section></>;}
  function Defense(){const positional=positionDefenseRows;const dvpRank=(row,stat)=>{const count=row[stat+"_allowed_rank_count_l10"]??0;const rank=row[stat+"_allowed_rank_l10"];return Number(count)===30&&rank!=null?"#"+rank+"/30":"Pending ("+count+"/30)";};return <><div className="hero"><div><div className="eyebrow">Team + position opponent box scores</div><h2>Defense map</h2><div className="subtle">See which positions opposing defenses struggle or excel against.</div></div></div><section className="panel"><div className="panel-title"><h3>Team defense · recent 10-day sample</h3></div><div className="pm-market-coverage" style={{marginBottom:12}}><b>Defensive rank convention</b><span>#1–#10 tough · #11–#20 neutral · #21–#30 soft.</span></div><div className="table-wrap"><table><thead><tr><th>Team</th><th>Games</th><th>Points allowed</th><th>PTS rank</th><th>Rebounds allowed</th><th>Assists allowed</th><th>REB rank</th><th>AST rank</th></tr></thead><tbody>{(feeds.team_defense?.teams||[]).map(t=><tr key={t.team_id}><td className="player-name">{t.team}</td><td>{t.games_l10}</td><td>{safe(t.points_allowed_l10)}</td><td>{safe(t.points_allowed_rank_l10)}</td><td>{safe(t.rebounds_allowed_l10)}</td><td>{safe(t.assists_allowed_l10)}</td><td>{safe(t.rebounds_allowed_rank_l10)}</td><td>{safe(t.assists_allowed_rank_l10)}</td></tr>)}</tbody></table></div>{!feeds.team_defense?.teams?.length&&<div className="empty">No defensive sample in this snapshot.</div>}</section><section className="panel" style={{marginTop:14}}><div className="panel-title"><div><span className="eyebrow">POSITIONAL DEFENSE</span><h3>Opponent stats allowed by position</h3></div><span className="tag">{positional.length} team-position rows</span></div><div className="pm-market-coverage"><b>How to read it</b><span>#1–#10 tough · #11–#20 neutral · #21–#30 soft.</span></div><div className="table-wrap"><table><thead><tr><th>Defense</th><th>Position</th><th>Games</th><th>PTS / G</th><th>PTS rank</th><th>REB / G</th><th>REB rank</th><th>AST / G</th><th>AST rank</th></tr></thead><tbody>{positional.map((t,i)=><tr key={t.team+"-"+t.position+"-"+i}><td className="player-name">{t.team}</td><td>{t.position}</td><td>{t.games_sampled}</td><td>{safe(t.points_allowed_l10)}</td><td>{dvpRank(t,"points")}</td><td>{safe(t.rebounds_allowed_l10)}</td><td>{dvpRank(t,"rebounds")}</td><td>{safe(t.assists_allowed_l10)}</td><td>{dvpRank(t,"assists")}</td></tr>)}</tbody></table></div>{!positional.length&&<div className="empty">{officialDvpReady?"No verified position rows are available in this sample.":"ESPN per-game DvP has not verified a complete current snapshot. No current-roster position fallback or estimated ranks are shown."}</div>}</section></>;}
 function Slip(){return <><div className="hero"><div><div className="eyebrow">Over-only / manually verified lines</div><h2>Slip builder</h2><div className="subtle">No unders, no PRA, no threes and no duplicate players.</div></div></div><div className="grid" style={{gridTemplateColumns:"minmax(0,1.3fr) minmax(280px,1fr)"}}><section className="panel"><div className="panel-title"><h3>Add a leg</h3><span className="tag">FANDUEL</span></div><div className="grid"><div className="field"><label>Player</label><select className="select" value={playerId} onChange={e=>{setPlayerId(e.target.value);setLine("");setPrice("");}}><option value="">Select player...</option>{players.map(p=><option key={p.id} value={p.id}>{p.name} — {p.team}</option>)}</select></div>{player&&<Research/>}<div className="grid" style={{gridTemplateColumns:"1fr 1fr"}}><div className="field"><label>Market</label><select className="select" value={market} onChange={e=>setMarket(e.target.value)}>{MARKETS.map(m=><option key={m.key} value={m.key}>{m.label}</option>)}</select></div><div className="field"><label>Over line</label><input className="input" type="number" step=".5" placeholder="e.g. 19.5" value={line} onChange={e=>setLine(e.target.value)}/></div><div className="field"><label>American odds</label><input className="input" type="number" placeholder="+115" value={price} onChange={e=>setPrice(e.target.value)}/></div></div>{player&&line!==""&&<div className="note-box">Historical hit rate: {hit?.pct===null?"No valid sample":hit.pct+"%"} · {hit?.hits||0}/{hit?.count||0} decided games.</div>}<button className="btn primary" onClick={addLeg} disabled={!player||!line||!price||slip.some(x=>x.playerId===String(player.player_id))}><Plus size={14}/>Add over</button>{player&&slip.some(x=>x.playerId===String(player.player_id))&&<span className="subtle">This player is already on the slip.</span>}</div></section><section className="panel"><div className="panel-title"><h3>Your slip</h3><span className="tag">{slip.length} LEGS</span></div>{slip.length? <>{slip.map(l=><div className="slip-row" key={l.id}><div><b>{l.player}</b><div className="subtle">{l.market} OVER {l.line} · {l.team}</div></div><b className="good">{formatOdds(l.odds)}</b><button className="btn danger" onClick={()=>setSlip(old=>old.filter(x=>x.id!==l.id))}><Trash2 size={13}/></button></div>)}<div style={{display:"flex",justifyContent:"space-between",paddingTop:14}}><span className="subtle">Combined price</span><strong className="good" style={{fontSize:22}}>{formatOdds(combined)}</strong></div><button className="btn ghost" style={{width:"100%",marginTop:12}} onClick={()=>setSlip([])}>Clear slip</button></>:<div className="empty">Add players using verified FanDuel lines and odds.</div>}</section></div></>;}
 const navItems=[["Home","⌂"],["Ask AI","✧"],["Daily Slate","▥"],["Player Props","▤"],["Player Profile","◉"],["Discover","✦"],["Simulator","◉"],["Matchups","⇄"],["ZONES","◉"],["Defense","◈"],["My Slip","＋"]];
 return <div className={"sp-app"+(lightMode?" light-mode":"")}>{header}
  <div className="sp-datebar sp-datebar-compact"><b>{sport==="NFL"?"NFL RESEARCH":slateDate}</b><div className="sp-sport-switch" role="group" aria-label="Choose sport" style={{display:"flex",alignItems:"center",gap:5,padding:4,borderRadius:10,background:"var(--panel, #171c25)"}}><button onClick={()=>switchSport("NBA")} aria-pressed={sport==="NBA"} style={{padding:"8px 14px",border:0,borderRadius:7,fontWeight:800,cursor:"pointer",background:sport==="NBA"?"var(--accent, #38bdf8)":"transparent",color:sport==="NBA"?"#07111c":"var(--text, #dbeafe)"}}>NBA</button><button onClick={()=>switchSport("NFL")} aria-pressed={sport==="NFL"} style={{padding:"8px 14px",border:0,borderRadius:7,fontWeight:800,cursor:"pointer",background:sport==="NFL"?"var(--accent, #38bdf8)":"transparent",color:sport==="NFL"?"#07111c":"var(--text, #dbeafe)"}}>NFL</button></div></div>
  {sport!=="NFL"&&<div className="sp-game-ticker">{games.slice(0,12).map((g,i)=>{const cs=g.competitions?.[0]?.competitors||[],a=cs.find(c=>c.home_away==="away")||cs[0],h=cs.find(c=>c.home_away==="home")||cs[1];return <button key={g.id||i} onClick={()=>openGame(g)}><small>{g.status?.type?.shortDetail||g.status?.type?.detail||(typeof g.status==="string"?g.status:"UPCOMING")}</small><b>{a?teamName(a):"—"} <em>@</em> {h?teamName(h):"—"}</b></button>})}</div>}
  <div className="sp-layout"><aside className="sp-sidebar"><div className="sp-side-label">WORKSPACE</div>{navItems.map(([n,ic])=><button key={n} className={"sp-nav-item "+(section===n?"active":"")} onClick={()=>navigateSection(n)}><span>{ic}</span>{n}<ChevronRight size={13}/></button>)}<div className="sp-sidebar-foot"><span className="sp-eyebrow">DATA STATUS</span><b><i/> ESPN NBA FEED</b><b><i/> ESPN NFL FEED</b><b><i className={odds?.ok?"":"pending"}/> FANDUEL ODDS</b><small>Free sources · no paid data</small></div></aside>
   <main className="sp-main">{sport!=="NFL"&&<><DataFreshness nba={snapshot} odds={odds} playerZoneProfiles={playerZoneProfiles} zoneDefense={zoneDefense}/>{error&&<div className="note-box sp-error"><CircleHelp size={13} style={{display:"inline",verticalAlign:"middle",marginRight:7}}/>{error}. No data is fabricated.</div>}</>}{sport==="NFL"?(section==="Simulator"?<NFLSimulator/>:section==="Ask AI"?<AskAnything initialLeague="NFL"/>:section==="Player Props"?<NFLDashboard view="props"/>:<NFLDashboard view="home"/>):loading&&!snapshot?<div className="empty">Loading NBA data…</div>:!snapshot?<div className="empty">NBA snapshot unavailable. Check the data refresh workflow.</div>:section==="Home"?<Overview/>:section==="Daily Slate"?<DailySlateBoard onSelectPlayer={(id,m)=>{selectPlayer(id,"Player Profile");if(["points","rebounds","assists","threes","pts_ast","pts_reb","reb_ast","pts_reb_ast","steals","blocks","turnovers"].includes(m))setProfileMarket(m);}} onAddLeg={p=>{if(slip.some(x=>String(x.playerId)===String(p.playerId)))return;const marketName=({points:"Points",rebounds:"Rebounds",assists:"Assists",steals:"Steals",blocks:"Blocks",turnovers:"Turnovers"})[p.metric]||p.metric;if(Number(p.odds)<-200||String(p.metric).toLowerCase().includes("three"))return;setSlip(old=>[...old,{id:String(p.playerId)+"-"+p.metric,playerId:String(p.playerId),player:p.playerName,team:p.team,market:marketName,line:Number(p.line),odds:Number(p.odds)}]);navigateSection("My Slip");}}/>:section==="Ask AI"?<AskAnything roster={roster} season={season} odds={odds} positionDefenseRows={positionDefenseRows} teamDefenseRows={feeds.team_defense?.teams||[]} dataUpdatedAt={snapshot?.generated_at||""} playerPositions={feeds.position_defense?.player_positions||{}} games={games} injuries={feeds.injuries?.items||[]} onSelectPlayer={name=>{const p=roster.find(x=>String(x.name||"").toLowerCase()===String(name||"").toLowerCase());if(p)selectPlayer(p.id,"Player Profile");}}/>:section==="Player Props"?<PlayerTrends/>:section==="Player Profile"?<PlayerProfile/>:section==="Simulator"?<Simulator odds={odds} games={games} roster={roster} season={season} positionDefense={positionDefenseRows} playerPositions={feeds.position_defense?.player_positions||{}} shotcharts={shotcharts} injuries={feeds.injuries?.items||[]} onSelectPlayer={id=>selectPlayer(id,"Player Profile")}/>:section==="Discover"?<DiscoveryBoard odds={odds} roster={roster} season={season} positionDefense={positionDefenseRows} playerPositions={feeds.position_defense?.player_positions||{}} shotcharts={shotcharts} selectedTeams={selectedGameTeams} selectedLabel={selectedGameLabel} onShowAll={()=>{setSelectedGameTeams(null);setSelectedGameLabel("");}} onSelectPlayer={row=>{selectPlayer(row.playerId,"Player Profile");setMarket(row.market);setLine(String(row.line));setPrice(String(row.odds));}}/>:section==="Matchups"?<Matchup/>:section==="ZONES"?<ZonesDashboard/>:section==="Defense"?<Defense/>:<Slip/>}
    <footer className="sp-footer">SmartProps picks, predictions and simulations are estimates only. No pick or projected hit is guaranteed. Verify sportsbook lines before betting.</footer>
   </main>
  </div>
  <nav className="sp-bottom-nav" aria-label="Main navigation">{[["Home","⌂"],["Ask AI","✧"],["Simulator","◉"],["Player Props","▤"]].map(([n,ic])=><button type="button" key={n} aria-current={section===n?"page":undefined} className={section===n?"active":""} onClick={(event)=>{event.preventDefault();event.stopPropagation();navigateSection(n);}}><span aria-hidden="true">{ic}</span><small>{n==="Player Props"?"Props":n}</small></button>)}</nav>
 </div>;
}