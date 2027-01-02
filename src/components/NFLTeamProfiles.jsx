import NFLFieldZones from "./NFLFieldZones.jsx";
import { useEffect, useMemo, useState } from "react";
import AskAnything from "./AskAnything.jsx";
import "./nfl-team-intelligence.css";

const POSITIONS = ["QB","RB","FB","WR","TE"];
const fmt = v => v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? "—" : Number(v).toFixed(1);
const teamLogoUrl = team => {
  const idToAbbr = {"1":"atl","2":"buf","3":"chi","4":"cin","5":"cle","6":"dal","7":"den","8":"det","9":"gb","10":"ten","11":"ind","12":"kc","13":"lv","14":"lar","15":"mia","16":"min","17":"ne","18":"no","19":"nyg","20":"nyj","21":"phi","22":"ari","23":"pit","24":"lac","25":"sf","26":"sea","27":"tb","28":"wsh","29":"car","30":"jax","33":"bal","34":"hou"};
  const raw = String(team?.abbreviation || team?.shortDisplayName || "").toLowerCase();
  const key = normalize(team?.name || team?.displayName || team?.shortDisplayName || raw);
  const abbr = idToAbbr[String(team?.id || "").replace(/^espn:/,"")] || NFL_LOGO_ABBR[key] || (NFL_TEAM_THEMES[raw] ? raw : "");
  return abbr ? `https://a.espncdn.com/i/teamlogos/nfl/500/${abbr}.png` : "";
};
const NFL_TEAM_THEMES = {
  ari:["#97233F","#000000","#FFB612"],atl:["#A71930","#000000","#A5ACAF"],bal:["#241773","#000000","#9E7C0C"],
  buf:["#00338D","#C60C30","#FFFFFF"],car:["#0085CA","#101820","#BFC0BF"],chi:["#0B162A","#C83803","#FFFFFF"],
  cin:["#FB4F14","#000000","#FFFFFF"],cle:["#311D00","#FF3C00","#FFFFFF"],dal:["#003594","#869397","#FFFFFF"],
  den:["#FB4F14","#002244","#FFFFFF"],det:["#0076B6","#B0B7BC","#FFFFFF"],gb:["#203731","#FFB612","#FFFFFF"],
  hou:["#03202F","#A71930","#FFFFFF"],ind:["#002C5F","#A2AAAD","#FFFFFF"],jax:["#006778","#D7A22A","#FFFFFF"],
  kc:["#E31837","#FFB81C","#FFFFFF"],lv:["#000000","#A5ACAF","#FFFFFF"],lac:["#0080C6","#FFC20E","#FFFFFF"],
  lar:["#003594","#FFA300","#FFFFFF"],mia:["#008E97","#FC4C02","#FFFFFF"],min:["#4F2683","#FFC62F","#FFFFFF"],
  ne:["#002244","#C60C30","#B0B7BC"],no:["#D3BC8D","#101820","#FFFFFF"],nyg:["#0B2265","#A71930","#FFFFFF"],
  nyj:["#125740","#000000","#FFFFFF"],phi:["#004C54","#A5ACAF","#FFFFFF"],pit:["#FFB612","#101820","#FFFFFF"],
  sf:["#AA0000","#B3995D","#FFFFFF"],sea:["#002244","#69BE28","#A5ACAF"],tb:["#D50A0A","#34302B","#B1BABF"],
  ten:["#0C2340","#4B92DB","#C8102E"],wsh:["#5A1414","#FFB612","#FFFFFF"]
};
const NFL_LOGO_ABBR = {
  arizona:"ari",cardinals:"ari",atlanta:"atl",falcons:"atl",baltimore:"bal",ravens:"bal",buffalo:"buf",bills:"buf",
  carolina:"car",panthers:"car",chicago:"chi",bears:"chi",cincinnati:"cin",bengals:"cin",cleveland:"cle",browns:"cle",
  dallas:"dal",cowboys:"dal",denver:"den",broncos:"den",detroit:"det",lions:"det",greenbay:"gb",packers:"gb",
  houston:"hou",texans:"hou",indianapolis:"ind",colts:"ind",jacksonville:"jax",jaguars:"jax",kansascity:"kc",chiefs:"kc",
  lasvegas:"lv",raiders:"lv",lachargers:"lac",chargers:"lac",losangeleschargers:"lac",larams:"lar",rams:"lar",losangelesrams:"lar",
  miami:"mia",dolphins:"mia",minnesota:"min",vikings:"min",newengland:"ne",patriots:"ne",neworleans:"no",saints:"no",
  newyorkgiants:"nyg",giants:"nyg",newyorkjets:"nyj",jets:"nyj",philadelphia:"phi",eagles:"phi",pittsburgh:"pit",steelers:"pit",
  sanfrancisco:"sf","49ers":"sf",seattle:"sea",seahawks:"sea",tampabay:"tb",buccaneers:"tb",tennessee:"ten",titans:"ten",
  washington:"wsh",commanders:"wsh"
};
const opponentLogoUrl = (value, teamId) => {
  const idMap = {"1":"atl","2":"buf","3":"chi","4":"cin","5":"cle","6":"dal","7":"den","8":"det","9":"gb","10":"ten","11":"ind","12":"kc","13":"lv","14":"lar","15":"mia","16":"min","17":"ne","18":"no","19":"nyg","20":"nyj","21":"phi","22":"ari","23":"pit","24":"lac","25":"sf","26":"sea","27":"tb","28":"wsh","29":"car","30":"jax","33":"bal","34":"hou"};
  const key = normalize(value);
  const abbr = idMap[String(teamId||"")] || NFL_LOGO_ABBR[key] || (["ari","atl","bal","buf","car","chi","cin","cle","dal","den","det","gb","hou","ind","jax","kc","lv","lac","lar","mia","min","ne","no","nyg","nyj","phi","pit","sf","sea","tb","ten","wsh"].includes(key) ? key : "");
  return abbr ? `https://a.espncdn.com/i/teamlogos/nfl/500/${abbr}.png` : "";
};
const chartOpponentLogoUrl = (opponentId, opponent) => {
  const current2026 = {
    "25":"https://logo-index.com/wp-content/uploads/2026/06/49ers.svg",
    "13":"https://a.espncdn.com/i/teamlogos/nfl/500/lv.png",
    "19":"https://logo-index.com/wp-content/uploads/2026/06/new-york-giants.svg"
  };
  return current2026[String(opponentId||"")] || opponentLogoUrl(opponent, opponentId);
};
const playerPhotoUrl = player => player?.playerId ? `https://a.espncdn.com/i/headshots/nfl/players/full/${player.playerId}.png` : "";
const normalize = v => String(v || "").toLowerCase().replace(/[^a-z0-9]/g,"");
const dateKey = value => value ? new Date(value).toLocaleDateString("en-CA",{timeZone:"America/Toronto"}) : "";
const marketSets = {
  QB: [["passingYards","Passing yards"],["passingTD","Passing TDs"],["completions","Completions"],["attempts","Pass attempts"],["rushingYards","Rushing yards"],["interceptions","Interceptions"]],
  RB: [["rushingYards","Rushing yards"],["rushingAttempts","Carries"],["receivingYards","Receiving yards"],["receptions","Receptions"],["targets","Targets"],["rushingTD","Rushing TDs"]],
  FB: [["rushReceivingYards","Rush + receiving yards"],["rushingYards","Rushing yards"],["rushingAttempts","Carries"],["receivingYards","Receiving yards"],["receptions","Receptions"],["targets","Targets"],["rushingTD","Rushing TDs"]],
  WR: [["receivingYards","Receiving yards"],["receptions","Receptions"],["targets","Targets"],["rushingYards","Rushing yards"],["receivingTD","Receiving TDs"]],
  TE: [["receivingYards","Receiving yards"],["receptions","Receptions"],["targets","Targets"],["rushingYards","Rushing yards"],["receivingTD","Receiving TDs"]]
};
const getSeason = (p,key) => {
  if(key==="rushReceivingYards"){
    const vals=(p?.games||[]).filter(g=>g.rushingYards!=null&&g.receivingYards!=null&&Number.isFinite(Number(g.rushingYards))&&Number.isFinite(Number(g.receivingYards))).map(g=>Number(g.rushingYards)+Number(g.receivingYards));
    return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null;
  }
  return p?.season?.[key] ?? null;
};
const getWindow = (p,window,key) => p?.windows?.[window]?.[key] ?? null;
const statLabel = key => ({rushReceivingYards:"Rush + receiving yards",passingYards:"Passing yards",passingTD:"Passing TDs",interceptions:"Interceptions",completions:"Completions",attempts:"Pass attempts",rushingYards:"Rushing yards",rushingAttempts:"Carries",rushingTD:"Rushing TDs",receivingYards:"Receiving yards",receptions:"Receptions",targets:"Targets",receivingTD:"Receiving TDs"}[key]||key);
const rankTier = (rank,total) => !rank||!total ? "unranked" : rank<=10 ? "tough" : rank<=20 ? "neutral" : "soft";
const normalizeId = value => String(value||"").replace(/^espn:/,"").replace(/\D/g,"");
const metricCard = {background:"#eef2f6",border:"1px solid #cbd5e1",borderRadius:10,padding:"12px",minWidth:0,color:"#1e293b"};
const sectionCard = {background:"#f1f5f9",border:"1px solid #cbd5e1",borderRadius:12,padding:14,color:"#1e293b",marginTop:14};

export default function NFLTeamProfiles({data,propData,injuryData,selectedTeamId,onSelectTeam,onBackToMatchups,selectedGameId,standalone=false}) {
  const teamId = selectedTeamId || "";
  const setTeamId = onSelectTeam || (()=>{});
  const [playerId,setPlayerId] = useState(()=>{try{return localStorage.getItem("smartprops-nfl-player")||"";}catch{return "";}});
  useEffect(()=>{try{localStorage.setItem("smartprops-nfl-team",teamId);localStorage.setItem("smartprops-nfl-player",playerId);}catch{}},[teamId,playerId]);
  const [market,setMarket] = useState(()=>{try{return localStorage.getItem("smartprops-nfl-market")||"rushingYards";}catch{return "";}});
  const [chartWindow,setChartWindow] = useState("L10");
  const [activePosition,setActivePosition] = useState(()=>{try{return localStorage.getItem("smartprops-nfl-position")||"RB";}catch{return "QB";}});
  useEffect(()=>{try{localStorage.setItem("smartprops-nfl-market",market);localStorage.setItem("smartprops-nfl-chart-window",chartWindow);localStorage.setItem("smartprops-nfl-position",activePosition);}catch{}},[market,chartWindow,activePosition]);
  const [manualLine,setManualLine] = useState("");
  const [shareMetric,setShareMetric] = useState("targets");
  const [shareWindow,setShareWindow] = useState("Season");
  const [sharePosition,setSharePosition] = useState("All");
  const [shareVisibleCount,setShareVisibleCount] = useState(5);
  const [similarWindow,setSimilarWindow] = useState("Season");
  const [similarVisibleCount,setSimilarVisibleCount] = useState(12);
  const [similarSourceData,setSimilarSourceData] = useState(null);
  const [teamTendenciesData,setTeamTendenciesData] = useState(null);
  useEffect(() => {
    let active = true;
    fetch(`${import.meta.env.BASE_URL}data/nfl-team-tendencies.json`)
      .then(response => { if (!response.ok) throw new Error("NFL team tendencies unavailable"); return response.json(); })
      .then(json => { if (active) setTeamTendenciesData(json); })
      .catch(() => { if (active) setTeamTendenciesData(null); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    fetch(`${import.meta.env.BASE_URL}data/similar_players_nfl.json`)
      .then(response => { if (!response.ok) throw new Error("Similar-player data unavailable"); return response.json(); })
      .then(json => { if (active) setSimilarSourceData(json); })
      .catch(() => { if (active) setSimilarSourceData(null); });
    return () => { active = false; };
  }, []);
  const today = dateKey(new Date().toISOString());
  const todayGames = useMemo(() => {
    const games = data?.slateGames || [];
    const todaySlate = games.filter(g=>dateKey(g.date)===today);
    if (todaySlate.length) return todaySlate;
    const upcoming = games.filter(g=>!g.completed && Date.parse(g.date)>Date.now()).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
    if (!upcoming.length) return [];
    const nextDay = dateKey(upcoming[0].date);
    return upcoming.filter(g=>dateKey(g.date)===nextDay);
  },[data,today]);
  const teams = useMemo(() => {
    const found = new Map();
    todayGames.forEach(game => [game.awayTeam,game.homeTeam].forEach(team => { if(team?.id && !found.has(String(team.id))) found.set(String(team.id),team); }));
    return [...found.values()].sort((a,b)=>String(a.name||"").localeCompare(String(b.name||"")));
  },[todayGames]);
  const allSlateGames = data?.slateGames || [];
  const selectedTeam = allSlateGames.flatMap(g=>[g.awayTeam,g.homeTeam]).find(t=>String(t?.id)===String(teamId)) || teams.find(t=>String(t.id)===String(teamId)) || null;
  const teamName = selectedTeam?.name || "";
  const selectedMatchup = allSlateGames.find(g=>String(g.id)===String(selectedGameId)&&(String(g.awayTeam?.id)===String(teamId)||String(g.homeTeam?.id)===String(teamId))) || allSlateGames.find(g=>!g.completed&&(String(g.awayTeam?.id)===String(teamId)||String(g.homeTeam?.id)===String(teamId))) || allSlateGames.find(g=>String(g.awayTeam?.id)===String(teamId)||String(g.homeTeam?.id)===String(teamId));
  const opposingTeam = selectedMatchup ? (String(selectedMatchup.awayTeam?.id)===String(teamId)?selectedMatchup.homeTeam:selectedMatchup.awayTeam) : null;
  const isHome = String(selectedMatchup?.homeTeam?.id)===String(teamId);
  const currentRosterIds = new Set(data?.meta?.currentRosterPlayerIds || []);
  const rosterFeedUpdatedAt = data?.meta?.currentRosterUpdatedAt || data?.meta?.generatedAt;
  const rosterFeedFresh = currentRosterIds.size > 100 && Number.isFinite(Date.parse(rosterFeedUpdatedAt || "")) && Date.now() - Date.parse(rosterFeedUpdatedAt) <= 48 * 60 * 60 * 1000;
  const injuryUpdatedAt = injuryData?.meta?.updatedAt;
  const injuryFeedFresh = Boolean(injuryUpdatedAt && Number.isFinite(Date.parse(injuryUpdatedAt)) && Date.now() - Date.parse(injuryUpdatedAt) <= 6 * 60 * 60 * 1000);
  const injuryByName = new Map((injuryData?.players || []).map(item => [normalize(item.player), item]));
  const playerAvailability = p => {
    const report = injuryByName.get(normalize(p?.player));
    const status = String(report?.status || "").trim().toUpperCase().replace(/[_-]+/g," ").replace(/\s+/g," ");
    if (!injuryFeedFresh) return { label:"STATUS UNVERIFIED", kind:"unknown", detail:"Injury report is missing or older than 6 hours." };
    if (!report) return { label:"UNVERIFIED", kind:"unknown", detail:"Player is on the tracked roster, but the current injury report does not provide a player-specific availability status. This does not mean the player is inactive." };
    if (["ACTIVE","HEALTHY","AVAILABLE"].includes(status)) return { label:"ACTIVE", kind:"active", detail:"Listed as " + status + " on the current injury report." };
    if (["OUT","IR","INJURED RESERVE","RESERVE/INJURED","PUP","PHYSICALLY UNABLE TO PERFORM","NFI","NON FOOTBALL INJURY","SUSPENDED","SUSPENSION","INACTIVE","NOT PLAYING","NOT EXPECTED TO PLAY","DNP"].includes(status)) return { label:status, kind:"out", detail:report.description || report.injury || "Listed unavailable on the current injury report." };
    if (["QUESTIONABLE","DOUBTFUL","LIMITED","DAY TO DAY"].includes(status)) return { label:status, kind:"warning", detail:report.description || report.injury || "Availability is not confirmed." };
    return { label:status || "STATUS UNVERIFIED", kind:"unknown", detail:report.description || report.injury || "Availability is not confirmed." };
  };
  const roster = useMemo(() => (data?.players||[]).filter(p=>String(p.teamId||p.games?.[0]?.teamId||"")===String(teamId)&&POSITIONS.includes(p.position)&&(!rosterFeedFresh||currentRosterIds.has(String(p.playerId)))).sort((a,b)=>POSITIONS.indexOf(a.position)-POSITIONS.indexOf(b.position)||a.player.localeCompare(b.player)),[data,teamId,rosterFeedFresh]);
  const player = roster.find(p=>String(p.playerId)===String(playerId)) || null;
  useEffect(()=>{if(!player)return;setShareMetric(player.position==="WR"||player.position==="TE"?"targets":"rushingAttempts");setSharePosition(["WR","RB","TE"].includes(player.position)?player.position:"All");},[playerId,player?.position]);
  useEffect(()=>{if(!playerId||!player)return;requestAnimationFrame(()=>document.getElementById("nfl-player-profile")?.scrollIntoView({behavior:"smooth",block:"start"}));},[playerId,player]);
  const positionTabs = ["QB","RB","WR","TE","STATUS"];
  const statusRoster = roster.filter(p=>["out","unknown","warning"].includes(playerAvailability(p).kind));
  // Keep current-roster players visible even when the injury feed omits them.
  // Missing status means UNVERIFIED, never OUT and never silently removed.
  const positionRoster = roster.filter(p=>!["out","warning"].includes(playerAvailability(p).kind));
  const positionCount = position => position==="STATUS" ? statusRoster.length : positionRoster.filter(p=>position==="RB"?(p.position==="RB"||p.position==="FB"):p.position===position).length;
  const visibleRoster = activePosition==="STATUS" ? statusRoster : positionRoster.filter(p=>activePosition==="RB"?(p.position==="RB"||p.position==="FB"):p.position===activePosition);
  // Always open a usable player profile when a team is selected. A saved player
  // can belong to a different team, and some teams have no players in the saved
  // position tab; recover to the first populated position/player instead of
  // leaving the performance chart hidden behind an empty profile selection.
  useEffect(()=>{
    if(!roster.length) return;
    if(!visibleRoster.length && activePosition!=="STATUS"){
      const firstPosition=["QB","RB","WR","TE"].find(pos=>positionRoster.some(p=>pos==="RB"?(p.position==="RB"||p.position==="FB"):p.position===pos));
      if(firstPosition){setActivePosition(firstPosition);setPlayerId("");}
      return;
    }
    if(!player && visibleRoster.length) setPlayerId(String(visibleRoster[0].playerId));
  },[roster,positionRoster,visibleRoster,activePosition,player,playerId]);
  // A saved rushing market must not open an empty rushing chart for a receiver.
  // Reset only on player changes, so manually selected markets remain usable.
  useEffect(() => {
    if (!player) return;
    const markets = marketSets[player.position] || [];
    const primary = markets.find(([key]) => {
      const values = (player.games || []).map(g => g[key]);
      return values.some(v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)));
    });
    if (primary) setMarket(primary[0]);
    setManualLine("");
  }, [playerId]);
  const options = marketSets[player?.position] || [];
  // A saved market can be valid for the position but absent from this player's logs.
  // Resolve synchronously so the first render never selects an empty stat.
  const hasMarketLogs = key => (player?.games || []).some(g =>
    g[key] !== null && g[key] !== undefined && g[key] !== "" && Number.isFinite(Number(g[key])));
  const activeMarket = (options.some(x=>x[0]===market) && hasMarketLogs(market) ? market : null)
    || options.find(([key])=>hasMarketLogs(key))?.[0] || options[0]?.[0] || "";
  const playerStatus = player ? playerAvailability(player) : null;
  const injuryStatus = playerStatus?.label || "Not listed";
  const upcomingGame = selectedMatchup || allSlateGames.filter(g=>!g.completed).find(g=>(String(g.awayTeam?.id)===String(player?.teamId))||(String(g.homeTeam?.id)===String(player?.teamId))) || allSlateGames.find(g=>(String(g.awayTeam?.id)===String(player?.teamId))||(String(g.homeTeam?.id)===String(player?.teamId)));
  const opponentTeam = upcomingGame ? (String(upcomingGame.awayTeam?.id)===String(player?.teamId)?upcomingGame.homeTeam:upcomingGame.awayTeam) : null;
  const defenseRows = (data?.defenses||[]).filter(r=>r.position===player?.position&&r[activeMarket]!=null&&Number.isFinite(Number(r[activeMarket])));
  const rankedDefense = defenseRows.slice().sort((a,b)=>Number(b[activeMarket])-Number(a[activeMarket]));
  const opponentDefense = rankedDefense.find(r=>String(r.teamId)===String(opponentTeam?.id));
  const defenseRank = opponentDefense ? rankedDefense.findIndex(r=>r.teamId===opponentDefense.teamId)+1 : null;
  const lineMatchesPlayer = o => o.market===activeMarket && (normalizeId(o.playerId)===normalizeId(player?.playerId) || normalize(o.player)===normalize(player?.player)) && String(o.side||"Over").toLowerCase()==="over" && o.line!=null && Number.isFinite(Number(o.line));
  const event = (propData?.events||[]).find(e=>String(e.gameId)===String(upcomingGame?.id)) || (propData?.events||[]).find(e=>(e.outcomes||[]).some(lineMatchesPlayer));
  const fdLine = (event?.outcomes||[]).find(lineMatchesPlayer) || null;
  const withCombined = g => {
    const valid = v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
    return {...g, rushReceivingYards:valid(g.rushingYards)&&valid(g.receivingYards)?Number(g.rushingYards)+Number(g.receivingYards):null};
  };
  const games = (player?.games||[]).map(withCombined).sort((a,b)=>new Date(b.gameDate)-new Date(a.gameDate));
  // NFL logs are not consistent about opponent fields: some feeds use ESPN IDs,
  // others store abbreviations or display names. Match against every available
  // opponent identifier so H2H does not silently return an empty chart.
  const opponentAliases = new Set([
    opponentTeam?.id, opponentTeam?.abbreviation, opponentTeam?.shortDisplayName,
    opponentTeam?.displayName, opponentTeam?.name
  ].filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(v=>normalize(v)));
  const opponentIdAliases = new Set([String(opponentTeam?.id||""),normalizeId(opponentTeam?.id)].filter(Boolean));
  const h2hGames = opponentTeam ? [...games, ...(player?.historicalGames || []).map(withCombined)].filter(g=>{
    const raw = g.opponent ?? g.opponentName ?? g.opponentAbbreviation ?? g.opponentTeam?.name ?? "";
    const rawId = g.opponentId ?? g.opponentTeamId ?? g.opponentTeam?.id ?? "";
    const idMatch = rawId !== "" && (opponentIdAliases.has(String(rawId)) || opponentIdAliases.has(normalizeId(rawId)));
    const nameMatch = [raw,g.opponentName,g.opponentAbbreviation].filter(Boolean).some(v=>opponentAliases.has(normalize(v)));
    const value = g[activeMarket];
    return (idMatch || nameMatch) && value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
  }).filter((g,i,a)=>a.findIndex(x=>(g.gameId && x.gameId ? String(x.gameId)===String(g.gameId) : x.gameDate===g.gameDate && String(x.opponentId||x.opponent||"")===String(g.opponentId||g.opponent||"")))===i)
    .sort((a,b)=>new Date(b.gameDate)-new Date(a.gameDate)) : [];
  const chartGames = chartWindow==="H2H" ? h2hGames : games;
  const gradedGames = games.filter(g=>g[activeMarket]!==null&&g[activeMarket]!==undefined&&Number.isFinite(Number(g[activeMarket])));
  const l10Reference = gradedGames.length ? Math.round((gradedGames.slice(0,10).reduce((sum,g)=>sum+Number(g[activeMarket]),0)/Math.min(10,gradedGames.length))*2)/2 : null;
  const activeLine = manualLine.trim()!=="" ? Number(manualLine) : fdLine?.line!=null ? Number(fdLine.line) : l10Reference;
  const lineSource = manualLine.trim()!=="" ? "CUSTOM LINE" : fdLine?.line!=null ? "FANDUEL LINE" : "L10 AVG REFERENCE";
  const h2hDecidedGames = h2hGames.filter(g=>activeLine!==null&&Number(g[activeMarket])!==activeLine);
  const h2hHitRate = activeLine===null || !h2hDecidedGames.length ? null : Math.round(h2hDecidedGames.filter(g=>Number(g[activeMarket])>activeLine).length/h2hDecidedGames.length*100);
  const hitRate = (n) => {
    if(activeLine===null||!Number.isFinite(activeLine)) return null;
    const vals=games.slice(0,n).map(g=>g[activeMarket]).filter(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v))&&Number(v)!==activeLine);
    return vals.length?Math.round(vals.filter(v=>Number(v)>activeLine).length/vals.length*100):null;
  };
  const average = (rows,key) => { const values=rows.map(g=>g[key]).filter(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v)));return values.length?values.reduce((sum,v)=>sum+Number(v),0)/values.length:null; };
  const windows = {L5:games.slice(0,5),L10:games.slice(0,10),L15:games.slice(0,15),L20:games.slice(0,20)};
  const tier = rankTier(defenseRank,rankedDefense.length);
  const statusColor = playerStatus?.kind==="active"?"#166534":playerStatus?.kind==="out"?"#991b1b":playerStatus?.kind==="warning"?"#92400e":"#475569";
  const profileMarkets = options.map(([key,label])=>({key,label}));
  // Team opportunity totals must include every recorded player, not just the selected position.
  const shareData = useMemo(() => {
    const teamRows = (data?.players||[]).flatMap(p => (p.games||[])
      .filter(g => String(g.teamId)===String(teamId) && g.gameId)
      .map(g => ({p,g})));
    const gameDates = new Map();
    teamRows.forEach(({g})=>gameDates.set(String(g.gameId),g.gameDate||""));
    const ids = [...gameDates.keys()].sort((a,b)=>String(gameDates.get(b)).localeCompare(String(gameDates.get(a))));
    const selected = new Set(shareWindow==="Season"?ids:ids.slice(0,Number(shareWindow.slice(1))));
    const totals = new Map(); let total=0, missing=0;
    teamRows.forEach(({p,g})=>{
      if(!selected.has(String(g.gameId))) return;
      const raw=g[shareMetric];
      if(raw===null||raw===undefined||raw===""||!Number.isFinite(Number(raw))) {missing++;return;}
      const v=Number(raw); total+=v;
      const id=String(p.playerId);
      if(!totals.has(id)) totals.set(id,{p,total:0,games:new Set()});
      const row=totals.get(id);row.total+=v;row.games.add(String(g.gameId));
    });
    return {total,missing,gameCount:selected.size,rows:[...totals.values()].map(r=>({...r,gp:r.games.size,avg:r.games.size?r.total/r.games.size:null,share:total>0?100*r.total/total:null})).sort((a,b)=>b.total-a.total||a.p.player.localeCompare(b.p.player))};
  },[data,teamId,shareMetric,shareWindow]);
  const filteredShareRows = useMemo(()=>shareData.rows.filter(r=>sharePosition==="All"||r.p.position===sharePosition||(sharePosition==="RB"&&r.p.position==="FB")),[shareData.rows,sharePosition]);
  useEffect(()=>{setShareVisibleCount(5);},[shareMetric,shareWindow,sharePosition,playerId]);
  const nflOpponentCode = value => {
    const code = String(value || "").toUpperCase();
    return ({ LAR: "LA", JAC: "JAX", WSH: "WAS" })[code] || code;
  };
  const tendencyTeamCode = ({ LAR: "LA", JAC: "JAX", WSH: "WAS" })[String(selectedTeam?.abbreviation || "").toUpperCase()] || String(selectedTeam?.abbreviation || "").toUpperCase();
  const teamTendencies = teamTendenciesData?.teams?.[tendencyTeamCode] || null;
  const tendencyNumber = (value, suffix = "") => value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : Number(value).toFixed(1) + suffix;
  const similarMatchups = similarSourceData?.matchups || {};
  const similarOpponent = nflOpponentCode(opponentTeam?.abbreviation || opponentTeam?.shortDisplayName || "");
  const similarPosition = player?.position === "FB" ? "RB" : (player?.position || "");
  const marketToSimilarStat = { passingYards: "pass_yds", rushingYards: "rush_yds", receivingYards: "rec_yds", receptions: "receptions" };
  const similarStat = marketToSimilarStat[activeMarket] || "";
  const similarStatLabel = { pass_yds: "Passing yards", rush_yds: "Rushing yards", rec_yds: "Receiving yards", receptions: "Receptions" }[similarStat] || statLabel(activeMarket);
  const similarAllRows = similarMatchups?.[similarOpponent]?.[similarPosition]?.[similarStat] || [];
  const similarWindowKey = similarWindow === "L5" ? "avg_l5" : similarWindow === "L10" ? "avg_l10" : "avg_season";
  const similarMinBaseline = similarStat === "pass_yds" ? 100 : similarStat === "receptions" ? 2.5 : similarPosition === "RB" && similarStat === "rush_yds" ? 20 : similarPosition === "WR" && similarStat === "rec_yds" ? 25 : similarPosition === "TE" && similarStat === "rec_yds" ? 15 : 0;
  const similarRows = similarAllRows.map(row => {
    const baselineValue = row[similarWindowKey] ?? row.baseline;
    const baseline = Number(baselineValue);
    const result = Number(row.result);
    if (!Number.isFinite(baseline) || baseline < similarMinBaseline || !Number.isFinite(result)) return null;
    const diff = result - baseline;
    return { ...row, baseline, diff, diff_pct: diff / baseline * 100 };
  }).filter(Boolean);
  useEffect(()=>{setSimilarVisibleCount(12);},[similarOpponent,similarPosition,similarStat,similarWindow]);
  const visibleSimilarRows = similarRows.slice(0,similarVisibleCount);
  const similarAvgDiff = similarRows.length ? similarRows.reduce((sum,row) => sum + row.diff, 0) / similarRows.length : null;
  const similarAvgDiffPct = similarRows.length ? similarRows.reduce((sum,row) => sum + row.diff_pct, 0) / similarRows.length : null;
  const similarHits = similarRows.filter(row => row.result > row.baseline).length;
  const similarHitRate = similarRows.length ? similarHits / similarRows.length * 100 : null;
  const dateFmt = value => value ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value)+"T12:00:00" : value).toLocaleDateString("en-CA",{month:"short",day:"numeric",timeZone:"America/Toronto"}) : "—";
  return <><style>{`
    .nfl-team-profile-compact .nfl-share-mobile-list { display:none; }
    .nfl-team-profile-compact .nfl-team-roster { border:0!important; box-shadow:none!important; padding:10px!important; background:#f8fafc!important; }
    .nfl-team-profile-compact #nfl-player-profile { border:0!important; box-shadow:none!important; padding:12px!important; }
    .nfl-team-profile-compact #nfl-player-profile [style*="border: 1px solid"]:not(button):not(input):not(select) { border-color:transparent!important; }
    .nfl-team-profile-compact #nfl-player-profile [style*="border:1px solid"]:not(button):not(input):not(select) { border-color:transparent!important; }
    .nfl-team-profile-compact #nfl-player-profile > div[style*="background"] { margin-top:10px!important; }
      .nfl-team-profile-compact #nfl-player-profile .nfl-performance-chart { display:block; width:100%!important; min-width:0!important; max-width:100%!important; height:auto!important; }
      .nfl-team-profile-compact #nfl-player-profile .nfl-performance-chart-wrap { display:block; width:calc(100% + 20px); max-width:none; min-width:0; margin-left:-20px; overflow:hidden!important; padding-bottom:0; }
    .nfl-team-profile-compact #nfl-player-profile .nfl-performance-chart-card { border:0!important; box-shadow:none!important; padding:4px 0!important; background:transparent!important; border-radius:0!important; }
    .nfl-team-profile-compact #nfl-player-profile [style*="fontSize: 12px"] { font-size:13px!important; }
    .nfl-team-profile-compact #nfl-player-profile [style*="fontSize: 13px"] { font-size:14px!important; }
    @media (max-width:600px) {
      .nfl-team-profile-compact #nfl-player-profile { width:100%!important; max-width:100%!important; min-width:0!important; box-sizing:border-box!important; padding:8px!important; overflow:hidden!important; }
      .nfl-team-profile-compact #nfl-player-profile .nfl-performance-chart { width:100%!important; min-width:0!important; max-width:100%!important; height:auto!important; }
      .nfl-team-profile-compact #nfl-player-profile .nfl-performance-chart-wrap { width:100%!important; max-width:100%!important; min-width:0!important; margin-left:0!important; overflow:hidden!important; }
      .nfl-team-profile-compact #nfl-player-profile .nfl-performance-chart-card { padding:4px 0!important; }
      .nfl-team-profile-compact .nfl-opportunity-share { display:block!important; width:100%!important; max-width:100%!important; min-width:0!important; box-sizing:border-box!important; overflow:hidden!important; }
      .nfl-team-profile-compact .nfl-opportunity-share > div { width:100%!important; min-width:0!important; max-width:100%!important; box-sizing:border-box!important; overflow-x:hidden!important; }
      .nfl-team-profile-compact .nfl-share-table-wrap { display:none!important; }
      .nfl-team-profile-compact .nfl-share-mobile-list { display:block!important; width:100%!important; max-width:100%!important; min-width:0!important; overflow:hidden!important; }
      .nfl-team-profile-compact .nfl-share-mobile-list * { min-width:0!important; box-sizing:border-box!important; }
      .nfl-team-profile-compact .nfl-similar-players { width:100%!important; max-width:100%!important; min-width:0!important; overflow:hidden!important; }
      .nfl-team-profile-compact .nfl-similar-table { display:block!important; width:100%!important; max-width:100%!important; min-width:0!important; overflow:hidden!important; box-sizing:border-box!important; }
      .nfl-team-profile-compact .nfl-similar-table table { display:table!important; width:100%!important; max-width:100%!important; min-width:0!important; table-layout:fixed!important; border-spacing:0!important; box-sizing:border-box!important; font-size:8px!important; }
      .nfl-team-profile-compact .nfl-similar-table th, .nfl-team-profile-compact .nfl-similar-table td { box-sizing:border-box!important; padding:6px 1px!important; overflow:hidden!important; text-overflow:clip!important; }
      .nfl-team-profile-compact .nfl-similar-table .nfl-similar-diff-value { color:#ffffff!important; -webkit-text-fill-color:#ffffff!important; }
      .nfl-team-profile-compact .nfl-similar-table th:nth-child(1), .nfl-team-profile-compact .nfl-similar-table td:nth-child(1) { width:13%; }
      .nfl-team-profile-compact .nfl-similar-table th:nth-child(2), .nfl-team-profile-compact .nfl-similar-table td:nth-child(2) { width:8%; }
      .nfl-team-profile-compact .nfl-similar-table th:nth-child(3), .nfl-team-profile-compact .nfl-similar-table td:nth-child(3) { width:25%; white-space:normal!important; overflow-wrap:anywhere!important; }
      .nfl-team-profile-compact .nfl-similar-table th:nth-child(4), .nfl-team-profile-compact .nfl-similar-table td:nth-child(4) { width:11%; }
      .nfl-team-profile-compact .nfl-similar-table th:nth-child(5), .nfl-team-profile-compact .nfl-similar-table td:nth-child(5) { width:13%; }
      .nfl-team-profile-compact .nfl-similar-table th:nth-child(6), .nfl-team-profile-compact .nfl-similar-table td:nth-child(6) { width:30%; white-space:nowrap!important; padding-right:7px!important; text-align:right!important; }
    }
    .sp-nfl-team-hero { padding:clamp(16px,3vw,26px); margin:4px 0 18px; border-radius:20px; color:#10243a; background:linear-gradient(125deg,#f2f8ff 0%,#ffffff 65%,#eaf4fc 100%); border:1px solid #dce8f3; box-shadow:0 10px 30px rgba(15,35,60,.055); }
    .sp-nfl-team-hero-kicker { font-size:10px; font-weight:950; letter-spacing:.14em; color:#1478bd; }
    .sp-nfl-team-hero-main { display:flex; align-items:center; gap:14px; margin-top:10px; min-width:0; }
    .sp-nfl-team-hero-main img { width:clamp(58px,9vw,84px); height:clamp(58px,9vw,84px); object-fit:contain; flex:0 0 auto; }
    .sp-nfl-team-hero-main h2 { margin:0; font-size:clamp(25px,4vw,36px); line-height:1.08; letter-spacing:-.04em; color:#10243a; }
    .sp-nfl-team-hero-main p { margin:6px 0 0; color:#5a7188; font-size:13px; }
    .sp-nfl-team-hero-meta { display:flex; flex-wrap:wrap; gap:7px; margin-top:16px; }
    .sp-nfl-team-hero-meta span { padding:7px 10px; border-radius:8px; background:#e7f1fa; color:#365a79; font-size:11px; font-weight:800; }
    .nfl-team-profile-compact { color:#10243a!important; }
    .nfl-team-profile-compact .nfl-section-head { align-items:center; padding:16px 0 14px; border-bottom:1px solid #dbe5ef; margin-bottom:14px; }
    .nfl-team-profile-compact .nfl-section-head h3 { font-size:clamp(22px,3vw,30px); letter-spacing:-.035em; color:#10243a; }
    .nfl-team-profile-compact .nfl-team-roster { background:#fff!important; border:1px solid #dbe5ef!important; border-radius:18px!important; box-shadow:0 8px 28px rgba(15,35,60,.06)!important; padding:clamp(12px,2vw,22px)!important; }
    .nfl-team-profile-compact .nfl-team-profile-title { padding:4px 0 14px; border-bottom:1px solid #e5edf5; }
    .nfl-team-profile-compact .nfl-team-profile-title h4 { font-size:clamp(21px,3vw,28px)!important; letter-spacing:-.03em; color:#10243a!important; }
    .nfl-team-profile-compact .nfl-position-tabs button { min-height:54px; border-radius:11px!important; background:#f1f6fb!important; border:1px solid #d9e4ef!important; color:#36516c!important; }
    .nfl-team-profile-compact .nfl-position-tabs button[aria-selected="true"] { background:#e5f2ff!important; border:1.5px solid #1684d4!important; color:#075985!important; box-shadow:inset 0 0 0 1px rgba(22,132,212,.08); }
    .nfl-team-profile-compact .nfl-roster-player-grid { display:grid!important; grid-template-columns:repeat(auto-fill,minmax(min(100%,185px),1fr))!important; gap:9px!important; }
    .nfl-team-profile-compact .nfl-roster-player { min-height:112px; text-align:left; align-items:flex-start; border:1px solid #dce6f0!important; border-radius:13px!important; background:#fff!important; padding:12px!important; box-shadow:0 2px 7px rgba(15,35,60,.035); }
    .nfl-team-profile-compact .nfl-roster-player.active { border:1.5px solid #1684d4!important; background:#f0f8ff!important; box-shadow:0 0 0 3px rgba(22,132,212,.09); }
    .nfl-team-profile-compact .nfl-roster-player b { color:#142b43; font-size:14px; line-height:1.3; }
    .nfl-team-profile-compact #nfl-player-profile { background:#fff!important; border:1px solid #dce6f0!important; border-radius:18px!important; box-shadow:0 8px 28px rgba(15,35,60,.06); padding:clamp(12px,2vw,22px)!important; }
    .nfl-team-profile-compact #nfl-player-profile > div:first-child { padding:8px 0 16px!important; }
    .nfl-team-profile-compact #nfl-player-profile > div:first-child img { border-radius:16px!important; background:#edf4fa!important; }
    .nfl-team-profile-compact .nfl-performance-chart-card { border:1px solid #e0e9f2!important; border-radius:14px!important; background:#fbfdff!important; padding:12px!important; }
    .nfl-team-profile-compact .nfl-similar-players { background:#fff!important; border:1px solid #dce6f0!important; border-radius:15px!important; }
    .nfl-team-profile-compact .nfl-share-mobile-list > div { border-color:#e4ebf3!important; }
    .nfl-team-profile-compact .nfl-profile-back { border:1px solid #cbd9e7!important; border-radius:10px!important; background:#f5f9fd!important; color:#17466d!important; font-weight:850!important; padding:9px 12px!important; }
    @media(max-width:640px) {
      .nfl-team-profile-compact .nfl-section-head { align-items:flex-start; gap:10px; }
      .nfl-team-profile-compact .nfl-position-tabs { gap:5px!important; }
      .nfl-team-profile-compact .nfl-position-tabs button { padding:9px 2px!important; font-size:11px!important; }
      .nfl-team-profile-compact .nfl-roster-player-grid { grid-template-columns:repeat(2,minmax(0,1fr))!important; }
      .nfl-team-profile-compact .nfl-roster-player { min-height:106px; padding:10px!important; }
    }
  `}</style><section id="nfl-team-profiles" data-team={(selectedTeam?.abbreviation||"").toLowerCase()} className="nfl-section nfl-team-profiles nfl-team-profile-compact" style={{"--team-primary":(NFL_TEAM_THEMES[(selectedTeam?.abbreviation||"").toLowerCase()]||["#35BCE9","#172639","#FFFFFF"])[0],"--team-secondary":(NFL_TEAM_THEMES[(selectedTeam?.abbreviation||"").toLowerCase()]||["#35BCE9","#172639","#FFFFFF"])[1],"--team-accent":(NFL_TEAM_THEMES[(selectedTeam?.abbreviation||"").toLowerCase()]||["#35BCE9","#172639","#FFFFFF"])[2],...(standalone?{maxWidth:1100,margin:"0 auto",width:"100%"}:{})}}>
    {standalone&&selectedTeam&&<div className="sp-nfl-team-hero"><div className="sp-nfl-team-hero-kicker">SMARTPROPS · TEAM INTELLIGENCE</div><div className="sp-nfl-team-hero-main">{teamLogoUrl(selectedTeam)&&<img src={teamLogoUrl(selectedTeam)} alt="" onError={e=>{e.currentTarget.style.display="none";}}/>}<div><h2>{selectedTeam?.name||teamName}</h2><p>vs {opposingTeam?.name||opposingTeam?.abbreviation||"Opponent"} · {selectedMatchup?.week?`Week ${selectedMatchup.week}`:"NFL matchup"}</p><button type="button" className="nfl-team-hero-back" onClick={onBackToMatchups}>Back to Matchups</button></div>{opposingTeam&&teamLogoUrl(opposingTeam)&&<img className="nfl-team-hero-opponent" src={teamLogoUrl(opposingTeam)} alt="" onError={e=>{e.currentTarget.style.display="none";}}/>}</div><div className="sp-nfl-team-hero-meta"><span>{roster.length} tracked players</span><span>{rosterFeedFresh?"● ACTIVE DATA":"● UNVERIFIED DATA"}</span></div></div>}
    <div className="nfl-section-head"><div><div className="eyebrow">{standalone&&selectedTeam?"NFL TEAM PROFILE":"SLATE TEAMS"}</div><h3>{standalone&&selectedTeam?teamName:"Explore team rosters"}</h3></div>{standalone&&selectedTeam?<button type="button" className="nfl-profile-back" onClick={onBackToMatchups}>Back to matchups</button>:<span className="nfl-count">{teams.length} teams playing</span>}</div>
    {!standalone&&teams.length ? <div className="nfl-team-profile-grid">{teams.map(team=>{
      const count=(data?.players||[]).filter(p=>String(p.teamId||p.games?.[0]?.teamId||"")===String(team.id)&&POSITIONS.includes(p.position)).length;
      return <button type="button" key={team.id} className={"nfl-team-profile-tile"+(teamId===String(team.id)?" active":"")} onClick={()=>{setTeamId(String(team.id));setPlayerId("");setMarket("");setManualLine("");setActivePosition("QB");}}>
        <div style={{display:"flex",alignItems:"center",gap:9,width:"100%",textAlign:"left"}}>{teamLogoUrl(team)&&<img src={teamLogoUrl(team)} alt="" style={{display:"block",width:40,height:40,objectFit:"contain",flex:"0 0 40px"}} onError={e=>{e.currentTarget.style.display="none";}}/>}<div style={{display:"flex",flexDirection:"column",alignItems:"flex-start",justifyContent:"center",gap:4,minWidth:0,flex:"1 1 auto"}}><div style={{display:"block",width:"100%",fontSize:13,fontWeight:900,lineHeight:1.2,color:"#075985",textAlign:"left",overflowWrap:"anywhere"}}>{team.name||team.abbreviation}</div><div style={{display:"block",width:"100%",fontSize:10,fontWeight:800,lineHeight:1.2,color:"#475569",textAlign:"left"}}>{todayGames.some(g=>String(g.homeTeam?.id)===String(team.id))?"HOME":"AWAY"}</div></div></div><small>{count} tracked players</small>
      </button>;
    })}</div> : null}
    {teamName&&<div className="nfl-team-roster" style={standalone?{border:"1px solid #cbd5e1",boxShadow:"0 0 0 2px rgba(56,189,248,.12)",borderRadius:12,padding:16,background:"#f8fafc"}:undefined}>
      <div className="nfl-team-profile-title"><div><small style={{color:"#0369a1",fontWeight:900,letterSpacing:".12em"}}>SELECTED TEAM · TEAM PROFILE</small><h4 style={{display:"flex",alignItems:"center",gap:10,color:"#075985"}}>{teamLogoUrl(selectedTeam)&&<img src={teamLogoUrl(selectedTeam)} alt="" style={{width:38,height:38,objectFit:"contain"}} onError={e=>{e.currentTarget.style.display="none";}}/>}{teamName}</h4><span style={{color:"#475569"}}>{roster.length} tracked offensive players</span></div><button type="button" className="nfl-profile-back" onClick={()=>{setTeamId("");setPlayerId("");setManualLine("");}}>Back to teams</button></div>
      {opposingTeam?.id&&<div className="nfl-opponent-tabs" role="tablist" aria-label="Switch between matchup teams" style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,margin:"14px 0 8px"}}>
        <button type="button" role="tab" aria-selected="true" style={{"--tab-team":(NFL_TEAM_THEMES[(selectedTeam?.abbreviation||"").toLowerCase()]||["#35BCE9","#172639","#FFFFFF"])[0],padding:"10px 8px",borderRadius:9,border:"2px solid var(--tab-team)",background:"color-mix(in srgb,var(--tab-team) 24%,#111827)",color:"#FFFFFF",fontWeight:900,textShadow:"0 1px 2px #000"}}>{selectedTeam?.abbreviation||teamName}</button>
        <button type="button" role="tab" aria-selected="false" onClick={()=>{setTeamId(String(opposingTeam.id));setPlayerId("");setMarket("");setManualLine("");setActivePosition("QB");}} style={{"--tab-team":(NFL_TEAM_THEMES[(opposingTeam?.abbreviation||"").toLowerCase()]||["#35BCE9","#172639","#FFFFFF"])[0],padding:"10px 8px",borderRadius:9,border:"2px solid var(--tab-team)",background:"color-mix(in srgb,var(--tab-team) 18%,#111827)",color:"#FFFFFF",fontWeight:900,textShadow:"0 1px 2px #000"}}>{opposingTeam.abbreviation||opposingTeam.name}</button>
      </div>}
      <div className="nfl-position-tabs" role="tablist" aria-label="Filter players by position and availability" style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:8,margin:"16px 0 12px"}}>{positionTabs.map(position=><button type="button" role="tab" aria-selected={activePosition===position} key={position} onClick={()=>{setActivePosition(position);setPlayerId("");setMarket("");setManualLine("");}} style={{minWidth:0,padding:"11px 5px",borderRadius:10,border:activePosition===position?"2px solid #38bdf8":"1px solid #cbd5e1",background:activePosition===position?"#dbeafe":"#f1f5f9",color:"#075985",fontWeight:900,fontSize:position==="STATUS"?11:13,lineHeight:1.15}}>{position==="STATUS"?"STATUS":position}<span style={{display:"block",fontSize:11,opacity:.9,marginTop:4}}>{positionCount(position)} players</span></button>)}</div>
      <div className="nfl-availability-legend" style={{display:"flex",flexWrap:"wrap",gap:8,margin:"8px 0 12px",fontSize:12,color:"#334155"}}>
        <span>Availability: <b style={{color:"#166534"}}>● ACTIVE</b></span><span><b style={{color:"#b91c1c"}}>● OUT / INACTIVE</b></span><span><b style={{color:"#a16207"}}>● QUESTIONABLE / DOUBTFUL</b></span><span><b style={{color:"#475569"}}>● UNVERIFIED</b></span>
      </div>
      {!rosterFeedFresh&&<div className="nfl-empty" style={{marginBottom:10}}>Current roster feed is stale or unavailable. Player list cannot be fully verified against today's roster.</div>}
      <div className="nfl-roster-player-grid">{visibleRoster.map(p=>{const status=playerAvailability(p);return <button type="button" key={p.playerId} className={"nfl-roster-player"+(String(playerId)===String(p.playerId)?" active":"")} onClick={()=>{setPlayerId(String(p.playerId));setMarket("");setManualLine(""); requestAnimationFrame(()=>document.getElementById("nfl-player-profile")?.scrollIntoView({behavior:"smooth",block:"start"}));}}>
        {playerPhotoUrl(p)&&<img src={playerPhotoUrl(p)} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display="none";}}/>}<span>{p.position}</span><b>{p.player}</b><small>{p.season?.gamesPlayed||0} GP · L5 {fmt(p.windows?.L5?.[p.position==="QB"?"passingYards":p.position==="RB"||p.position==="FB"?"rushingYards":"receivingYards"])}</small>
        <strong style={{display:"inline-flex",alignItems:"center",gap:5,marginTop:6,fontSize:10,fontWeight:900,color:status.kind==="active"?"#166534":status.kind==="out"?"#b91c1c":status.kind==="warning"?"#a16207":"#475569"}}>{status.kind==="active"?"✓":status.kind==="out"?"✕":status.kind==="warning"?"⚠":"●"} {status.label}</strong>
      </button>})}</div>
      {!roster.length&&<div className="nfl-empty">No player records are currently available for this team.</div>}
      {!!roster.length&&!visibleRoster.length&&<div className="nfl-empty">No tracked {activePosition} players are listed for this team.</div>}
    </div>}
    {player&&<div id="nfl-player-profile" className="nfl-player-profile" style={{...sectionCard,background:"#f8fafc",padding:16,scrollMarginTop:18}}>
      <div style={{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap",paddingBottom:14,borderBottom:"1px solid #cbd5e1"}}>
        <img src={playerPhotoUrl(player)} alt="" onError={e=>{e.currentTarget.style.display="none";}} style={{width:76,height:76,objectFit:"contain",borderRadius:12,background:"#e2e8f0"}}/>
        <div style={{flex:"1 1 220px",minWidth:0}}><small style={{fontWeight:900,color:"#0369a1",letterSpacing:".1em"}}>PLAYER PROFILE / NFL {data?.meta?.season||""}</small><h2 style={{margin:"3px 0",fontSize:23,color:"#0f172a"}}>{player.player}</h2><div style={{display:"flex",alignItems:"center",gap:8,color:"#334155",fontWeight:700,flexWrap:"wrap"}}>{teamLogoUrl(selectedTeam)&&<img src={teamLogoUrl(selectedTeam)} alt="" style={{width:25,height:25,objectFit:"contain"}}/>}{teamName} · {player.position}</div><div style={{fontSize:12,color:"#475569",marginTop:3}}>{isHome?"HOME":"AWAY"} · vs {opponentTeam?.name||"Opponent unavailable"} · {player.season?.gamesPlayed||0} games logged</div></div>
        <span style={{background:playerStatus?.kind==="active"?"#dcfce7":playerStatus?.kind==="out"?"#fee2e2":playerStatus?.kind==="warning"?"#fef3c7":"#e2e8f0",color:statusColor,border:"1px solid #cbd5e1",padding:"7px 10px",borderRadius:8,fontWeight:900,fontSize:12}}>{playerStatus?.kind==="active"?"✓ ":playerStatus?.kind==="out"?"✕ ":playerStatus?.kind==="warning"?"⚠ ":"● "}{injuryStatus}</span>
      </div>
      <div style={{margin:"12px 0",padding:"10px 12px",borderRadius:8,background:playerStatus?.kind==="active"?"#12382f":playerStatus?.kind==="warning"?"#45351e":"#26364a",color:"#f8fafc",WebkitTextFillColor:"#f8fafc",border:"1px solid "+(playerStatus?.kind==="active"?"#34a878":playerStatus?.kind==="warning"?"#b88a38":"#64748b"),fontSize:13,fontWeight:650}}>{playerStatus?.detail}{injuryUpdatedAt?" · Injury report updated "+new Date(injuryUpdatedAt).toLocaleString("en-CA",{timeZone:"America/Toronto"}):""}</div>

      <div style={sectionCard}>
        <div><div className="ti-section-heading">MATCHUP SUMMARY &amp; FANDUEL LINE</div></div>
        {(()=>{
          const seasonAvg=getSeason(player,activeMarket);
          const l5Avg=average(windows.L5,activeMarket);
          const l10Avg=average(windows.L10,activeMarket);
          const line=fdLine?.line!=null?Number(fdLine.line):null;
          const odds=fdLine?.odds;
          const allowed=opponentDefense?.windows?.L10?.[activeMarket]??opponentDefense?.[activeMarket]??null;
          const rank=defenseRank;
          const total=rankedDefense.length;
          const matchupLabel=statLabel(activeMarket).toLowerCase();
          const rankText=rank&&total?rank<=10?`one of the ${rank} toughest defenses`:rank>=21?`one of the ${total-rank+1} most generous defenses`:`ranked ${rank} of ${total} in allowance`:"unranked for this market";
          const edgeText=seasonAvg!==null&&line!==null
            ? seasonAvg>line?`Season production is ${(seasonAvg-line).toFixed(1)} above the FanDuel line.`:seasonAvg<line?`Season production is ${(line-seasonAvg).toFixed(1)} below the FanDuel line.`:"Season average is level with the FanDuel line."
            : "FanDuel line or season average unavailable.";
          return <div style={{marginTop:12,padding:"13px 14px",borderRadius:10,border:"1px solid #cbd5e1",background:"#f8fafc",color:"#1e293b"}}>
            <div className="ti-market-banner">{line!==null?`FanDuel Line: OVER ${line} (${Number(odds)>0?"+":""}${odds})`:"FanDuel line unavailable"}{seasonAvg!==null&&line!==null&&<small>Projected: {fmt(seasonAvg)} {matchupLabel} ({seasonAvg>=line?"+":""}{fmt(seasonAvg-line)} vs line)</small>}</div>
            <div style={{fontSize:13,lineHeight:1.65,color:"#334155"}}>
              <b style={{color:"#0f172a"}}>{player.player}</b> averages <b style={{color:"#0f172a"}}>{fmt(seasonAvg)} {matchupLabel} per game</b> this season across {player.season?.gamesPlayed??"—"} games.
              {l5Avg!==null?<span> Recent form: {fmt(l5Avg)} over the last five games.</span>:null}
              {l10Avg!==null?<span> Last 10: {fmt(l10Avg)} per game.</span>:null}
              <span> {opponentTeam?.name||"The opponent"} is {rankText}{allowed!==null?`, allowing ${fmt(allowed)} ${matchupLabel} per game to ${player.position}s over the last 10 games.`:"; recent position-allowance data is unavailable."}</span>
              <div style={{display:"none",marginTop:7,fontWeight:800,color:line!==null?"#0f766e":"#92400e"}}>
                {line!==null?<>{`FanDuel line: OVER ${line}`}{odds!==null&&odds!==undefined?<>{` · ${Number(odds)>0?"+":""}${odds}`}</>:null}{seasonAvg!==null?<span> · {edgeText}</span>:<span> · Season comparison unavailable.</span>}</>: "FanDuel line unavailable. Matchup and season trends are shown for research; no betting-line edge can be calculated."}
              </div>
            </div>
          </div>;       })()}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(105px,1fr))",gap:8,marginTop:12}}>
          {[[ "SEASON AVG",getSeason(player,activeMarket) ],["L5 AVG",average(windows.L5,activeMarket)],["L10 AVG",average(windows.L10,activeMarket)],["L15 AVG",average(windows.L15,activeMarket)],["L20 AVG",average(windows.L20,activeMarket)],["GAMES",player.season?.gamesPlayed]].map(([label,value])=><div key={label} style={metricCard}><small style={{fontSize:10,fontWeight:900,color:"#475569"}}>{label}</small><div style={{fontSize:21,fontWeight:950,color:"#0f172a",marginTop:4}}>{fmt(value)}</div></div>)}
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:8,marginTop:10}}>
          {[["L5 OVER HIT RATE",hitRate(5)],["L10 OVER HIT RATE",hitRate(10)],["H2H OVER HIT RATE",h2hHitRate],["SEASON OVER HIT RATE",hitRate(games.length)]].map(([label,value])=><div key={label} style={metricCard}><small style={{fontSize:10,fontWeight:900,color:"#475569"}}>{label}</small><div style={{fontSize:19,fontWeight:900,color:"#0f172a",marginTop:4}}>{value===null?"—":value+"%"}</div><small style={{fontSize:10,color:"#64748b"}}>{activeLine===null?"Game-log sample unavailable":lineSource+" · "+activeLine}</small></div>)}
        </div>
        <div className="nfl-performance-chart-card ti-performance" style={{marginTop:10,background:"transparent",border:0,borderRadius:0,padding:4}}>
          <div style={{fontWeight:950,color:"#075985",fontSize:16,marginBottom:8}}>PERFORMANCE CHART</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(82px,1fr))",gap:6,marginBottom:10}}>
          {options.map(([key,label])=>{
            const line=(event?.outcomes||[]).find(o=>o.market===key&&(normalizeId(o.playerId)===normalizeId(player?.playerId)||normalize(o.player)===normalize(player?.player))&&String(o.side||"Over").toLowerCase()==="over");
            return <button type="button" key={key} aria-pressed={activeMarket===key} onClick={()=>{setMarket(key);setManualLine("");}} style={{textAlign:"left",padding:"9px 8px",borderRadius:8,border:"1px solid "+(activeMarket===key?"#0369a1":"#cbd5e1"),background:activeMarket===key?"#0369a1":"#eef2f6",color:activeMarket===key?"white":"#1e293b",cursor:"pointer",minWidth:0}}>
              <div style={{fontSize:10,fontWeight:900,textTransform:"uppercase"}}>{label}</div>
              <div style={{fontSize:19,fontWeight:900}}>{fmt(getSeason(player,key))}</div>
              <div style={{fontSize:11,fontWeight:750}}>{line?.line!=null?"O"+line.line:"No line"}</div>
            </button>;
          })}
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:5,marginBottom:10}}>
          {["STREAK","SEASON","L5","L10"].map(w=>{
            const vals=gradedGames.map(g=>Number(g[activeMarket]));
            const sample=w==="SEASON"?vals:vals.slice(0,w==="L5"?5:10);
            const valid=activeLine!==null&&Number.isFinite(activeLine);
            const graded=valid?sample.filter(v=>v!==activeLine):[];
            const hits=graded.filter(v=>v>activeLine).length;
            let streak=0;
            if(valid&&vals.length&&vals[0]!==activeLine){const over=vals[0]>activeLine;for(const v of vals){if(v===activeLine||(v>activeLine)!==over)break;streak++;}if(!over)streak=-streak;}
            return <div key={w} style={{...metricCard,padding:"7px 5px",textAlign:"center"}}>
              <div style={{fontSize:10,fontWeight:900,color:"#475569"}}>{w}</div>
              <div style={{fontSize:19,fontWeight:950,color:"#0f172a"}}>{w==="STREAK"?(valid&&vals.length?(streak>0?"O"+streak:streak<0?"U"+Math.abs(streak):"0"):"—"):graded.length?Math.round(100*hits/graded.length)+"%":"—"}</div>
              {w!=="STREAK"&&<div style={{fontSize:11,color:"#475569"}}>{graded.length?hits+"/"+graded.length:"—"}</div>}
            </div>;
          })}
        </div>
        <div className="nfl-chart-controls" style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) minmax(0,1fr)",gap:8,marginTop:12,alignItems:"stretch"}}>
          <div className="nfl-chart-market" style={{...metricCard,padding:"9px 11px"}}><small style={{fontWeight:900,color:"#0369a1",fontSize:10}}>FANDUEL MARKET</small><div style={{fontSize:19,fontWeight:950,color:"#0f172a",lineHeight:1.2,marginTop:3}}>{fdLine?String(fdLine.line)+" OVER":"Market line unavailable"}</div><b style={{color:"#075985",fontSize:13}}>{fdLine?(Number(fdLine.odds)>0?"+":"")+fdLine.odds:"No current FanDuel line is available for this stat."}</b></div>
          <label className="nfl-chart-line" style={{...metricCard,padding:"9px 11px",fontSize:10,fontWeight:900,color:"#0369a1"}}>YOUR LINE<input type="number" step="0.5" min="0" value={manualLine} onChange={e=>setManualLine(e.target.value)} placeholder={fdLine?.line!=null?String(fdLine.line):"Enter line"} style={{display:"block",width:"100%",boxSizing:"border-box",marginTop:5,padding:"9px",border:"1px solid #94a3b8",borderRadius:7,background:"#fff",color:"#0f172a",fontSize:16}}/><button type="button" onClick={()=>setManualLine("")} style={{display:"block",width:"100%",marginTop:6,padding:"7px 8px",border:"1px solid #93c5fd",borderRadius:7,background:"#eff6ff",color:"#075985",fontWeight:900,fontSize:11}}>USE FANDUEL LINE</button></label>
        </div>

        <NFLPerformancePlot games={chartGames} market={activeMarket} line={activeLine} lineSource={lineSource} label={statLabel(activeMarket)} window={chartWindow} setWindow={setChartWindow} />
        <div style={{marginTop:14}}>
          <AskAnything key={"nfl-"+player.playerId} initialLeague="NFL" nflData={data} nflPropData={propData} nflInjuryData={injuryData} contextPlayer={{name:player.player,team:teamName,id:player.playerId,position:player.position}} compact />
        </div>
      </div>
{similarPosition==="WR" ? <WRCompsCard key={player.playerId+"-"+similarOpponent} rows={similarMatchups?.[similarOpponent]?.WR?.rec_yds||[]} recRows={similarMatchups?.[similarOpponent]?.WR?.receptions||[]} opponent={opponentTeam?.name||opponentTeam?.displayName||"Opponent"} line={activeMarket==="receivingYards"?activeLine:null} /> : <><div className="nfl-similar-players" style={{background:"#e5e7eb",border:"1px solid #cbd5e1",borderRadius:14,padding:14,minWidth:0,boxSizing:"border-box",color:"#111827",marginTop:14}}>
        <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:10,marginBottom:13}}>
          <div style={{minWidth:0}}>
            <div style={{fontWeight:900,color:"#111827",fontSize:16}}>Similar {similarPosition || "Player"} performances vs {opponentTeam?.name || "opponent"}</div>
            <div title="Each player's baseline uses only games played before the matchup being measured." style={{fontSize:11,color:"#64748b",marginTop:4}}>{similarSourceData?.meta?.season || "2026"} Season · Pre-game avg baseline · {similarStatLabel}</div>
          </div>
          <div style={{display:"inline-flex",flexShrink:0,background:"#d1d5db",border:"1px solid #bfc7d2",borderRadius:8,padding:2,gap:1}}>
            {["Season","L10","L5"].map(value=><button key={value} type="button" onClick={()=>setSimilarWindow(value)} aria-pressed={similarWindow===value} style={{border:0,borderRadius:6,padding:"6px 8px",fontSize:11,fontWeight:800,background:similarWindow===value?"#16a34a":"transparent",color:similarWindow===value?"#fff":"#475569"}}>{value}</button>)}
          </div>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8,borderTop:"1px solid #cbd5e1",borderBottom:"1px solid #cbd5e1",padding:"12px 0",marginBottom:8,textAlign:"center"}}>
          {[["AVG DIFF",similarAvgDiff===null?"—":(similarAvgDiff>0?"+":"")+similarAvgDiff.toFixed(1),similarAvgDiff],["AVG DIFF %",similarAvgDiffPct===null?"—":(similarAvgDiffPct>0?"+":"")+Math.round(similarAvgDiffPct)+"%",similarAvgDiffPct],["OVER RATE",similarHitRate===null?"—":Math.round(similarHitRate)+"% ("+similarHits+"/"+similarRows.length+")",similarHitRate===null?null:similarHitRate-50]].map(([label,value,score])=><div key={label} style={{minWidth:0}}>
            <div style={{fontSize:9,fontWeight:800,color:"#64748b",letterSpacing:".06em"}}>{label}</div>
            <div style={{fontSize:17,fontWeight:900,color:score===null?"#111827":score>=0?"#15803d":"#b91c1c",marginTop:4,overflowWrap:"anywhere"}}>{value}</div>
          </div>)}
        </div>
        {similarRows.length ? <div className="nfl-similar-table" style={{width:"100%",overflowX:"auto"}}>
          <table style={{width:"100%",minWidth:0,borderCollapse:"collapse",fontSize:11,color:"#111827",textAlign:"right",fontVariantNumeric:"tabular-nums"}}>
            <thead><tr style={{fontSize:9,color:"#64748b",borderBottom:"1px solid #2b3242"}}>
              {["DATE","TEAM","PLAYER","AVG","RESULT","DIFF %"].map((label,i)=><th key={label} style={{padding:"8px 5px",textAlign:i<3?"left":"right",whiteSpace:"nowrap",fontWeight:700}}>{label}</th>)}
            </tr></thead>
            <tbody>{visibleSimilarRows.map(row=><tr key={row.week+"-"+row.player+"-"+row.team} style={{borderBottom:"1px solid #cbd5e1"}}>
              <td style={{padding:"9px 5px",textAlign:"left",whiteSpace:"nowrap",color:"#475569"}}>{dateFmt(row.date)}</td>
              <td style={{padding:"9px 5px",textAlign:"left",whiteSpace:"nowrap",color:"#475569"}}>{row.team}</td>
              <td style={{padding:"9px 5px",textAlign:"left",fontWeight:750,whiteSpace:"nowrap"}}>{row.player}</td>
              <td style={{padding:"9px 5px",color:"#475569"}}>{row.baseline.toFixed(1)}</td>
              <td style={{padding:"9px 5px",fontWeight:800}}>{Number(row.result).toFixed(1)}</td>
              <td style={{padding:"9px 5px"}}><span className="nfl-similar-diff-value" style={{display:"inline-block",minWidth:48,textAlign:"center",padding:"3px 6px",borderRadius:6,fontSize:10,fontWeight:800,color:"#fff",background:row.diff>=0?"#15803d":"#b91c1c"}}>{row.diff_pct>0?"+":""}{Math.round(row.diff_pct)}%</span></td>
            </tr>)}</tbody>
          </table>
          {similarRows.length>visibleSimilarRows.length&&<div style={{display:"flex",justifyContent:"center",alignItems:"center",gap:10,flexWrap:"wrap",paddingTop:12}}>
            <span style={{fontSize:11,color:"#64748b"}}>Showing {visibleSimilarRows.length} of {similarRows.length} performances</span>
            <button type="button" onClick={()=>setSimilarVisibleCount(count=>Math.min(count+12,similarRows.length))} style={{border:"1px solid #94a3b8",borderRadius:8,background:"#f8fafc",color:"#111827",fontSize:12,fontWeight:850,padding:"8px 14px"}}>Load more</button>
          </div>}
        </div> : <div style={{textAlign:"center",color:"#64748b",padding:"18px 8px",fontSize:12,borderTop:"1px solid #cbd5e1"}}>
          {!opponentTeam ? "Opponent is not available for the selected player." : !similarStat ? "This market is not included in the similar-player dataset." : similarSourceData ? "No qualifying prior performances for this matchup and market." : "Similar-player data is loading."}
        </div>}
      </div>
      </>}
      <NFLFieldZones key={player.playerId} player={player} teamAbbreviation={selectedTeam?.abbreviation} opponentTeam={opponentTeam} />
      <div className="nfl-opportunity-share" style={{background:"#101d30",border:"1px solid #40536d",borderRadius:12,padding:12,color:"#f8fafc",WebkitTextFillColor:"#f8fafc",fontVariantNumeric:"tabular-nums",minWidth:0,boxSizing:"border-box"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
          <div><div style={{fontSize:11,letterSpacing:".12em",color:"#aabbd0",fontWeight:800}}>OPPORTUNITY SHARE</div><div style={{fontSize:17,fontWeight:800}}>{teamName} • Team usage</div></div>
          <span style={{fontSize:11,color:"#cbd5e1",border:"1px solid #40536d",borderRadius:16,padding:"4px 8px"}}>{shareWindow} · {shareData.gameCount} GP</span>
        </div>
        <div style={{marginTop:14,fontSize:12,fontWeight:800,color:"#cbd5e1",letterSpacing:".06em"}}>TEAM TENDENCIES</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:6,marginTop:6}}>
          <div style={{background:"#1b2b40",border:"1px solid #35475e",borderRadius:8,padding:8}}>
            <div style={{fontSize:11,color:"#cbd5e1"}}>Called pass rate</div>
            <div style={{fontSize:16,fontWeight:800,color:"#f8fafc"}}>{teamTendencies?tendencyNumber(teamTendencies.calledPassRate,"%"):"Loading…"}</div>
            <div style={{fontSize:10,color:"#9aacc2"}}>{teamTendencies?teamTendencies.calledPassRateSample+" plays":"nflverse PBP"}</div>
          </div>
          <div style={{background:"#1b2b40",border:"1px solid #35475e",borderRadius:8,padding:8}}>
            <div style={{fontSize:11,color:"#cbd5e1"}}>Motion rate</div>
            <div style={{fontSize:16,fontWeight:800,color:"#f8fafc"}}>{teamTendencies?tendencyNumber(teamTendencies.motionRate,"%"):"Loading…"}</div>
            <div style={{fontSize:10,color:"#9aacc2"}}>{teamTendencies?teamTendencies.motionSample+" charted plays":"FTN charting"}</div>
          </div>
          <div style={{background:"#1b2b40",border:"1px solid #35475e",borderRadius:8,padding:8}}>
            <div style={{fontSize:11,color:"#cbd5e1"}}>Personnel split</div>
            <div style={{fontSize:13,fontWeight:700,color:"#e2e8f0"}}>Postseason feed pending</div>
            <div style={{fontSize:10,color:"#9aacc2"}}>Not yet published for 2026</div>
          </div>
          <div style={{background:"#1b2b40",border:"1px solid #35475e",borderRadius:8,padding:8}}>
            <div style={{fontSize:11,color:"#cbd5e1"}}>Scoring / EPA</div>
            <div style={{fontSize:16,fontWeight:800,color:"#f8fafc"}}>{teamTendencies?tendencyNumber(teamTendencies.epaPerPlay):"Loading…"}</div>
            <div style={{fontSize:10,color:"#9aacc2"}}>{teamTendencies?teamTendencies.epaSample+" plays · EPA/play":"nflverse PBP"}</div>
          </div>
        </div>
        <div style={{fontSize:10,color:"#8fa2b8",marginTop:6}}>Season-to-date · nflverse play-by-play and FTN charting</div>
        <div style={{display:"flex",gap:4,marginTop:14,flexWrap:"wrap"}}>
          {[["targets","Target share"],["rushingAttempts","Carry share"]].map(([v,l])=><button key={v} type="button" aria-pressed={shareMetric===v} onClick={()=>setShareMetric(v)} style={{padding:"7px 12px",borderRadius:16,border:"1px solid #52647d",background:shareMetric===v?"#c2410c":"#24344a",color:"#fff",fontWeight:800,fontSize:12}}>{l}</button>)}
        </div>
        <div style={{display:"flex",gap:4,marginTop:8}}>
          {["All","WR","RB","TE"].map(v=>{const sum=shareData.rows.filter(r=>v==="All"||r.p.position===v||(v==="RB"&&r.p.position==="FB")).reduce((n,r)=>n+(r.share||0),0);return <button key={v} type="button" aria-pressed={sharePosition===v} onClick={()=>setSharePosition(v)} style={{flex:1,minWidth:0,padding:"7px 2px",borderRadius:7,border:"1px solid #40536d",background:sharePosition===v?"#c2410c":"#24344a",color:"#fff",fontSize:11,fontWeight:800}}>{v}{v!=="All"&&shareData.total>0?" "+fmt(sum)+"%":""}</button>})}
        </div>
        <div style={{display:"flex",gap:4,marginTop:6}}>
          {["L3","L6","L10","Season"].map(v=><button key={v} type="button" aria-pressed={shareWindow===v} onClick={()=>setShareWindow(v)} style={{flex:1,padding:"6px 2px",borderRadius:7,border:"1px solid #40536d",background:shareWindow===v?"#334e70":"#24344a",color:"#fff",fontSize:12,fontWeight:700}}>{v}</button>)}
        </div>
        <div style={{marginTop:14,fontSize:13,fontWeight:900,letterSpacing:".05em"}}>{shareMetric==="targets"?"TARGET SHARE":"CARRY SHARE"}</div>
        {shareData.missing>0&&<div style={{fontSize:11,color:"#fcd34d",marginTop:4}}>Shares use recorded opportunities only.</div>}
        {shareData.total>0?<>
          {filteredShareRows.slice(0,shareVisibleCount).map((r,i)=><div key={r.p.playerId} style={{padding:"9px 0",borderBottom:"1px solid #35475e"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6}}>
              <span style={{fontSize:14,fontWeight:800,minWidth:0}}>{r.p.player} <small style={{fontSize:10,color:"#cbd5e1",background:"#24344a",padding:"2px 4px",borderRadius:4}}>{r.p.position}</small></span>
              <span style={{fontSize:13,fontWeight:800,whiteSpace:"nowrap",color:"#fdba74"}}>{fmt(r.share)}% · {r.total} {shareMetric==="targets"?"tgt":"car"}</span>
            </div>
            <div style={{height:8,background:"#293a50",borderRadius:5,margin:"6px 0 3px",overflow:"hidden"}}><div style={{height:"100%",width:Math.max(0,Math.min(100,r.share||0))+"%",background:i===0?"#f97316":"#647f9d",borderRadius:5}}/></div>
            <div style={{fontSize:11,color:"#cbd5e1"}}>{fmt(r.avg)} per game · {r.gp} GP</div>
          </div>)}
          {filteredShareRows.length>shareVisibleCount&&<button type="button" onClick={()=>setShareVisibleCount(n=>Math.min(n+5,filteredShareRows.length))} style={{width:"100%",marginTop:8,padding:8,border:0,borderRadius:7,background:"#24344a",color:"#fff"}}>Show more players</button>}
        </>:<div style={{color:"#cbd5e1",fontSize:13,marginTop:8}}>No recorded opportunities for this selection.</div>}
        <div style={{marginTop:14,borderTop:"1px solid #40536d",paddingTop:10}}>
          <div style={{fontSize:13,fontWeight:900,letterSpacing:".04em"}}>BACKFIELD & SITUATIONAL SPLITS</div>
          <div style={{fontSize:12,color:"#cbd5e1",marginTop:5}}>Situational snap and opportunity data unavailable.</div>
        </div>
      </div>
    </div>}
  </div>}</section></>;
}
// Responsive, single-card game log. No reference line is presented as a sportsbook line.
function NFLPerformancePlot({games,market,line,lineSource,label,window:windowName,setWindow}) {
  const rows=games.filter(g=>g[market]!==null&&g[market]!==undefined&&g[market]!==""&&Number.isFinite(Number(g[market])))
    .slice(0,windowName==="L5"?5:windowName==="L10"?10:games.length).reverse();
  const valid=line!==null&&line!==undefined&&Number.isFinite(Number(line));
  const vals=rows.map(g=>Number(g[market]));
  const peak=Math.max(1,...vals,valid?Number(line):0);
  const raw=peak/4, p=Math.pow(10,Math.floor(Math.log10(raw)));
  const tick=[1,2,2.5,5,10].map(n=>n*p).find(n=>n>=raw)||raw;
  const max=tick*4, width=390, left=38,right=8,top=22,bottom=190,height=230;
  const step=(width-left-right)/Math.max(1,rows.length), y=v=>bottom-v/max*(bottom-top);
  const [selected,setSelected]=useState(null);
  useEffect(()=>{setSelected(null);},[market,windowName]);
  const date=g=>g.gameDate?new Date(g.gameDate).toLocaleDateString("en-US",{month:"numeric",day:"numeric",timeZone:"America/Toronto"}):"";
  const opp=g=>String(g.opponentAbbreviation||g.opponent||g.opponentName||"").slice(0,3).toUpperCase();
  const active=selected===null?null:rows[selected];
  return <section className="nfl-rebuilt-chart" style={{display:"block",width:"100%",minWidth:0,boxSizing:"border-box",background:"#101d30",border:"1px solid #40536d",borderRadius:12,padding:10,color:"#f8fafc",WebkitTextFillColor:"#f8fafc",marginTop:14}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:8}}>
      <div><div style={{fontSize:15,fontWeight:900}}>PERFORMANCE CHART</div><div style={{fontSize:13,color:"#cbd5e1"}}>{label} · {rows.length} games</div></div>
      <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>{["Season","L5","L10","H2H"].map(w=><button key={w} type="button" aria-pressed={windowName===w} onClick={()=>setWindow(w)} style={{border:"1px solid "+(windowName===w?"#60a5fa":"#52647d"),borderRadius:18,padding:"5px 9px",fontSize:12,fontWeight:800,background:windowName===w?"#2563eb":"#1e293b",color:"#fff",WebkitTextFillColor:"#fff"}}>{w.toUpperCase()}</button>)}</div>
    </div>
    {rows.length?<><div style={{width:"100%",minWidth:0,overflow:"hidden",marginTop:10}}>
      <svg role="img" aria-label={label+" game results"} viewBox={`0 0 ${width} ${height}`} style={{display:"block",width:"100%",minWidth:0,height:"auto",background:"#101d30"}}>
        {[0,1,2,3,4].map(i=><g key={i}><line x1={left} x2={width-right} y1={y(i*tick)} y2={y(i*tick)} stroke="#40536d" strokeDasharray="3 3"/><text x={left-5} y={y(i*tick)+4} textAnchor="end" fontSize="11" fill="#cbd5e1">{Number((i*tick).toFixed(2))}</text></g>)}
        {rows.map((g,i)=>{const v=vals[i],x=left+step*i+step*.17,w=step*.66;return <g key={g.gameId||i} onClick={()=>setSelected(i)} style={{cursor:"pointer"}}><title>{date(g)} vs {opp(g)}: {v}</title><rect x={x} y={y(v)} width={w} height={Math.max(1,bottom-y(v))} rx="2" fill="#f97316" stroke={selected===i?"#fff":"none"}/><text x={x+w/2} y={y(v)-5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#f8fafc">{v}</text><text x={x+w/2} y="205" textAnchor="middle" fontSize="10" fill="#cbd5e1">{date(g)}</text></g>})}
        {rows.length>1&&<polyline points={vals.map((v,i)=>`${left+step*(i+.5)},${y(v)}`).join(" ")} fill="none" stroke="#60a5fa" strokeWidth="2" pointerEvents="none"/>}
        {valid&&<line x1={left} x2={width-right} y1={y(Number(line))} y2={y(Number(line))} stroke="#93c5fd" strokeWidth="2" strokeDasharray="5 4" pointerEvents="none"/>}
      </svg>
    </div><div style={{display:"flex",gap:12,flexWrap:"wrap",fontSize:12,color:"#cbd5e1",marginTop:8}}><span><span style={{color:"#f97316"}}>●</span> Game result</span><span><span style={{color:"#60a5fa"}}>━</span> Game trend</span>{valid&&<span>┄ {lineSource}: {line}</span>}</div>
    {active&&<div style={{fontSize:13,marginTop:8}}>{date(active)} · vs {opp(active)} · {active[market]} {label}</div>}</>:<div style={{padding:16,color:"#cbd5e1"}}>No recorded games for this selection.</div>}
  </section>;
}

function WRCompsCard({rows,recRows,opponent,line}) {
  const [windowName,setWindowName]=useState("Season");
  const [visibleCount,setVisibleCount]=useState(12);
  const num=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
  const windowKey=windowName==="L10"?"avg_l10":windowName==="L5"?"avg_l5":"avg_season";
  const comps=(Array.isArray(rows)?rows:[]).filter(r=>r&&r.player&&r.date&&num(r.result)!==null).map(r=>{
    const baseline=num(r[windowKey]) ?? num(r.baseline);
    const result=num(r.result);
    const diffPct=baseline===null||baseline===0?null:(result-baseline)/Math.abs(baseline)*100;
    return {...r,baseline,result,diffPct,team:String(r.team||"").toUpperCase()};
  }).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const shown=comps.slice(0,visibleCount);
  const dateLabel=value=>{const parts=String(value||"").split("-");return parts.length===3?parts[1]+"/"+parts[2]:value||"—";};
  const title=String(opponent||"Opponent").toUpperCase();
  return <section className="nfl-wr-similar-card" style={{background:"#141A24",border:"1px solid rgba(255,255,255,.08)",borderRadius:14,padding:16,minWidth:0,width:"100%",boxSizing:"border-box",color:"#F8FAFC",fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",fontVariantNumeric:"tabular-nums"}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:12,minWidth:0}}>
      <div style={{minWidth:0,flex:"1 1 auto"}}>
        <div style={{fontSize:12,lineHeight:1.35,fontWeight:900,letterSpacing:".045em",color:"#F8FAFC"}}>SIMILAR WR PERFORMANCES VS</div>
        <div style={{fontSize:14,lineHeight:1.3,fontWeight:900,letterSpacing:".025em",color:"#FFFFFF",marginTop:2,overflowWrap:"anywhere"}}>{title}</div>
      </div>
      <div role="group" aria-label="Performance baseline" style={{display:"inline-flex",flexShrink:0,alignItems:"center",gap:2,padding:3,borderRadius:9,background:"#1E293B",border:"1px solid #334155"}}>
        {["Season","L10","L5"].map(value=><button key={value} type="button" onClick={()=>{setWindowName(value);setVisibleCount(12);}} aria-pressed={windowName===value} style={{border:0,borderRadius:7,padding:"7px 8px",fontSize:10,fontWeight:800,background:windowName===value?"#2563EB":"transparent",color:windowName===value?"#FFFFFF":"#94A3B8",whiteSpace:"nowrap"}}>{value}</button>)}
      </div>
    </div>
    {comps.length>0?<div style={{width:"100%",minWidth:0}}>
      <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:8,padding:"0 2px 7px",borderBottom:"1px solid rgba(255,255,255,.12)"}}>
        <div style={{display:"grid",gridTemplateColumns:"43px 38px minmax(0,1fr)",gap:5,fontSize:9,fontWeight:800,letterSpacing:".06em",color:"#94A3B8"}}><span>DATE</span><span>TEAM</span><span>PLAYER</span></div>
        <div style={{display:"grid",gridTemplateColumns:"38px 43px 48px",gap:5,textAlign:"right",fontSize:9,fontWeight:800,letterSpacing:".04em",color:"#94A3B8"}}><span>AVG</span><span>RESULT</span><span>DIFF %</span></div>
      </div>
      {shown.map((row,index)=>{
        const positive=row.diffPct!==null&&row.diffPct>=0;
        const badgeBg=row.diffPct===null?"#334155":positive?"rgba(22,163,74,.18)":"rgba(220,38,38,.18)";
        const badgeColor=row.diffPct===null?"#94A3B8":positive?"#4ADE80":"#F87171";
        return <div key={row.date+"-"+row.team+"-"+row.player+"-"+index} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:8,alignItems:"center",padding:"10px 2px",borderBottom:"1px solid rgba(255,255,255,.07)",minWidth:0}}>
          <div style={{display:"grid",gridTemplateColumns:"43px 38px minmax(0,1fr)",gap:5,alignItems:"center",minWidth:0}}>
            <span style={{fontSize:10,color:"#A8B6C9",whiteSpace:"nowrap"}}>{dateLabel(row.date)}</span>
            <span style={{fontSize:9,fontWeight:850,color:"#CBD5E1",whiteSpace:"nowrap"}}>{row.team||"—"}</span>
            <span style={{fontSize:10.5,fontWeight:750,color:"#FFFFFF",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={row.player}>{row.player}</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"38px 43px 48px",gap:5,alignItems:"center",textAlign:"right"}}>
            <span style={{fontSize:10,color:"#CBD5E1"}}>{row.baseline===null?"—":row.baseline.toFixed(1)}</span>
            <span style={{fontSize:10,fontWeight:850,color:"#FFFFFF"}}>{row.result.toFixed(1)}</span>
            <span style={{display:"inline-block",boxSizing:"border-box",padding:"4px 2px",borderRadius:999,textAlign:"center",fontSize:9,fontWeight:900,background:badgeBg,color:badgeColor,whiteSpace:"nowrap"}}>{row.diffPct===null?"—":(row.diffPct>0?"+":"")+Math.round(row.diffPct)+"%"}</span>
          </div>
        </div>;
      })}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,paddingTop:12}}>
        <span style={{fontSize:10,color:"#A8B6C9"}}>Showing {shown.length} of {comps.length} performances</span>
        {shown.length<comps.length&&<button type="button" onClick={()=>setVisibleCount(count=>Math.min(count+12,comps.length))} style={{border:"1px solid #334155",borderRadius:9,background:"#1E293B",color:"#FFFFFF",fontSize:10,fontWeight:800,padding:"8px 12px",whiteSpace:"nowrap"}}>Load more</button>}
      </div>
    </div>:<div style={{padding:"16px 4px",fontSize:12,color:"#A8B6C9",textAlign:"center"}}>Verified comparable WR logs pending feed.</div>}
  </section>;
}