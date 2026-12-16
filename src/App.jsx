import { useEffect, useMemo, useState } from "react";
import { Activity, CalendarDays, Clock3, Database, Plus, RefreshCw, Search, Users, CircleHelp, Trash2, ChevronRight } from "lucide-react";
import { useLiveProps } from "./hooks/useLiveProps";

const NAV=["Home","Player Props","Player Profile","Matchups","Defense","My Slip"];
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
const dateLabel=v=>v?new Date(v).toLocaleString("en-CA",{weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}):"Time TBA";
function hitRate(games,market,line,limit=100){
 const target=Number(line),maxGames=Math.max(0,Math.floor(Number(limit)||0));
 if(line===null||line===undefined||String(line).trim()===""||!Number.isFinite(target)||!Array.isArray(games)||maxGames===0)return{hits:0,misses:0,pushes:0,count:0,sample:0,pct:null};
 const rows=games.filter(g=>g&&g[market]!==null&&g[market]!==undefined&&g[market]!==""&&Number.isFinite(Number(g[market])))
  .slice()
  .sort((a,b)=>{const at=Date.parse(a.date||"");const bt=Date.parse(b.date||"");return Number.isFinite(bt)&&Number.isFinite(at)?bt-at:0;})
  .slice(0,maxGames);
 const hits=rows.filter(g=>Number(g[market])>target).length;
 const pushes=rows.filter(g=>Number(g[market])===target).length;
 const count=rows.length-pushes,misses=count-hits;
 return{hits,misses,pushes,count,sample:rows.length,pct:count?Math.round(hits/count*100):null};
}
function injuriesByName(feed){const map=new Map();for(const t of feed?.items||[])for(const i of t.injuries||[]){const n=i.athlete?.displayName;if(n)map.set(n.toLowerCase(),{status:i.status||i.type?.description||"Status unavailable",note:i.shortComment||i.longComment||""});}return map;}

export default function App(){
 const {snapshot,odds,shotcharts,loading,error,refresh,bdlStatus,getBdlStats,getPlayerShotChart,getTeamDefenseChart,getLeagueDefenseZones,shotchartApiConfigured}=useLiveProps();
 const [remotePlayerShot,setRemotePlayerShot]=useState(null),[remoteDefenseShot,setRemoteDefenseShot]=useState(null),[shotLoading,setShotLoading]=useState(false),[shotError,setShotError]=useState("");
 const [leagueDefense,setLeagueDefense]=useState(null),[leagueDefenseLoading,setLeagueDefenseLoading]=useState(false),[leagueDefenseError,setLeagueDefenseError]=useState("");
 const [section,setSection]=useState("Home"),[query,setQuery]=useState(""),[teamFilter,setTeamFilter]=useState("All teams"),[selectedGameTeams,setSelectedGameTeams]=useState(null),[selectedGameLabel,setSelectedGameLabel]=useState(""),[market,setMarket]=useState("points"),[playerId,setPlayerId]=useState(""),[line,setLine]=useState(""),[price,setPrice]=useState(""),[slip,setSlip]=useState([]),[bdlResult,setBdlResult]=useState(null),[bdlLoading,setBdlLoading]=useState(false),[bdlError,setBdlError]=useState(""),[profileMarket,setProfileMarket]=useState("points"),[profileView,setProfileView]=useState("shots"),[profileFilter,setProfileFilter]=useState("L10"),[profileTab,setProfileTab]=useState("Graph");
 const feeds=snapshot?.feeds||{},roster=feeds.rosters?.players||[],season=feeds.season_gamelogs?.players||[],seasonMap=useMemo(()=>new Map(season.map(p=>[String(p.player_id),p])),[season]);
 const games=feeds.scoreboard?.events||[],teamsPlaying=useMemo(()=>{const names=new Set();games.forEach(e=>e.competitions?.forEach(c=>c.competitors?.forEach(p=>names.add(teamName(p).toLowerCase()))));return [...new Set(roster.filter(p=>names.has(String(p.team).toLowerCase())).map(p=>p.team))].sort();},[games,roster]);
 const players=useMemo(()=>roster.filter(p=>teamsPlaying.includes(p.team)),[roster,teamsPlaying]),filtered=useMemo(()=>players.filter(p=>(!selectedGameTeams||selectedGameTeams.includes(p.team))&&(teamFilter==="All teams"||p.team===teamFilter)&&(!query||p.name.toLowerCase().includes(query.toLowerCase())||p.team.toLowerCase().includes(query.toLowerCase()))),[players,selectedGameTeams,teamFilter,query]);
 const player=playerId?seasonMap.get(String(playerId)):null,playerGames=player?.games||[],injury=player?injuriesByName(feeds.injuries).get(player.player.toLowerCase()):null,defense=player?(feeds.team_defense?.teams||[]).find(t=>t.team===player.team):null,playerShot=player?(shotcharts?.players?.[String(player.player_id)]||Object.values(shotcharts?.players||{}).find(x=>String(x.name||"").toLowerCase()===String(player.player).toLowerCase())||null):null;
 const currentGame=player?games.find(e=>(e.competitions?.[0]?.competitors||[]).some(c=>teamName(c)===player.team)):null;
 const currentOpp=(currentGame?.competitions?.[0]?.competitors||[]).find(c=>teamName(c)!==player?.team);
 const currentOpponent=currentOpp?teamName(currentOpp):"";
 const currentOpponentAbbr=currentOpponent?roster.find(p=>p.team===currentOpponent)?.team_abbreviation:"";
 const currentOpponentCode=({SA:"SAS",GS:"GSW",NO:"NOP",NY:"NYK",UTAH:"UTA",WSH:"WAS"})[currentOpponentAbbr]||currentOpponentAbbr;