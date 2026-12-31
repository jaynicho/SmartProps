import "./nfl-workspace.css";
import {ResearchCard, WorkspaceTabs, ResearchWorkspace} from "./SportWorkspace";
import NFLScoutingSheet from "./NFLScoutingSheet.jsx";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Activity, Shield, Clock3, Radio, RefreshCw } from "lucide-react";
import NFLTeamProfiles from "./NFLTeamProfiles.jsx";
import NFLTeamSoftSpots from "./NFLTeamSoftSpots.jsx";

const MARKETS = [
  { key: "passingYards", label: "Passing yards", short: "PASS YDS" },
  { key: "rushingYards", label: "Rushing yards", short: "RUSH YDS" },
  { key: "receivingYards", label: "Receiving yards", short: "REC YDS" },
  { key: "receptions", label: "Receptions", short: "REC" }
];
const SKILL = ["RB", "FB", "WR", "TE"];
const fmt = value => value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : Number(value).toFixed(1);
const impliedTeamPoints = (total, awaySpread, side) => { if(total===null||total===undefined||total===""||awaySpread===null||awaySpread===undefined||awaySpread==="") return null; const t=Number(total), spread=Number(awaySpread); if(!Number.isFinite(t)||!Number.isFinite(spread)) return null; return (t+(side==="away"?-spread:spread))/2; };
const marketGameValues = (games,key) => (games||[]).slice().sort((a,b)=>String(b.gameDate||"").localeCompare(String(a.gameDate||""))).filter(g=>g?.[key]!==null&&g?.[key]!==undefined&&g?.[key]!=="").map(g=>Number(g[key])).filter(Number.isFinite);
const lineHitSummary = (values,line) => { const valid=(values||[]).filter(Number.isFinite); return valid.length ? {hits:valid.filter(v=>v>line).length,total:valid.length,pct:Math.round(valid.filter(v=>v>line).length/valid.length*100)} : null; };
const dateKey = value => value ? new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Toronto" }) : "";
const dateFmt = value => value ? new Date(value).toLocaleDateString("en-CA", { timeZone: "America/Toronto", weekday: "short", month: "short", day: "numeric" }) : "—";
const timeFmt = value => value ? new Date(value).toLocaleTimeString("en-CA", { timeZone: "America/Toronto", hour: "numeric", minute: "2-digit" }) + " ET" : "Time TBA";
const teamId = player => String(player.teamId || player.games?.[0]?.teamId || "");
const latestStatus = game => game.statusState === "in" ? "LIVE" : game.statusState === "post" || game.completed ? "FINAL" : game.status || "SCHEDULED";
const BLOCKED_INJURY_STATUSES = new Set(["OUT","DOUBTFUL","QUESTIONABLE","IR","INJURED RESERVE","RESERVE/INJURED","PUP","PHYSICALLY UNABLE TO PERFORM","NFI","NON-FOOTBALL INJURY","SUSPENDED","SUSPENSION","INACTIVE","NOT PLAYING","NOT EXPECTED TO PLAY","DNP"]);
const normalizeInjuryStatus = value => String(value || "").trim().toUpperCase().replace(/[_-]+/g," ").replace(/\s+/g," ");
const normalizePlayerName = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g,"");
const normalizeProviderPlayerId = value => String(value || "").replace(/\D/g,"");
const findFanDuelOutcome = (outcomes, player, marketKey) => {
  const candidates = (outcomes || []).filter(outcome => outcome.market === marketKey && hasVerifiedFanDuelLine(outcome));
  const playerId = normalizeProviderPlayerId(player.playerId);
  if (playerId) {
    const byId = candidates.find(outcome => normalizeProviderPlayerId(outcome.playerId) === playerId && normalizeProviderPlayerId(outcome.playerId));
    if (byId) return byId;
  }
  const playerName = normalizePlayerName(player.player);
  return candidates.find(outcome => normalizePlayerName(outcome.player) === playerName) || null;
};
const VERIFIED_AVAILABLE_STATUSES = new Set(["ACTIVE","HEALTHY","AVAILABLE"]);
const isVerifiedAvailable = status => VERIFIED_AVAILABLE_STATUSES.has(status);
const hasVerifiedFanDuelLine = line => Boolean(line && String(line.side || "").toLowerCase() === "over" &&
  line.line !== null && line.line !== undefined && Number.isFinite(Number(line.line)) &&
  line.odds !== null && line.odds !== undefined && Number.isFinite(Number(line.odds)) && Number(line.odds) >= -200 && Number(line.odds) !== 0);

const teamLogoUrl = team => { const abbr = String(team?.abbreviation || team?.shortDisplayName || "").toLowerCase(); return abbr ? `https://a.espncdn.com/i/teamlogos/nfl/500/${abbr}.png` : ""; };

const NFL_TEAM_COLORS = {
  ARI:"#97233F", ATL:"#A71930", BAL:"#241773", BUF:"#00338D", CAR:"#0085CA", CHI:"#0B162A", CIN:"#FB4F14", CLE:"#311D00",
  DAL:"#003594", DEN:"#FB4F14", DET:"#0076B6", GB:"#203731", HOU:"#03202F", IND:"#002C5F", JAX:"#006778", KC:"#E31837",
  LAC:"#0080C6", LAR:"#003594", LV:"#A5ACAF", MIA:"#008E97", MIN:"#4F2683", NE:"#002244", NO:"#D3BC8D", NYG:"#0B2265",
  NYJ:"#125740", PHI:"#004C54", PIT:"#FFB612", SF:"#AA0000", SEA:"#002244", TB:"#D50A0A", TEN:"#0C2340", WAS:"#5A1414"
};
const teamColor = value => NFL_TEAM_COLORS[String(value||"").toUpperCase()] || "#24364b";


const STADIUMS = {
  "Lumen Field": { lat:47.5952, lon:-122.3316, roof:"Open-air" },
  "Melbourne Cricket Ground": { lat:-37.8200, lon:144.9834, roof:"Open-air" },
  "Paycor Stadium": { lat:39.0954, lon:-84.5160, roof:"Open-air" },
  "Ford Field": { lat:42.3400, lon:-83.0456, roof:"Closed dome" },
  "Nissan Stadium": { lat:36.1665, lon:-86.7713, roof:"Open-air" },
  "Lucas Oil Stadium": { lat:39.7601, lon:-86.1639, roof:"Retractable" },
  "Acrisure Stadium": { lat:40.4468, lon:-80.0158, roof:"Open-air" },
  "Bank of America Stadium": { lat:35.2258, lon:-80.8528, roof:"Open-air" },
  "EverBank Stadium": { lat:30.3239, lon:-81.6373, roof:"Open-air" },
  "Reliant Stadium": { lat:29.6847, lon:-95.4107, roof:"Retractable" },
  "Allegiant Stadium": { lat:36.0909, lon:-115.1833, roof:"Closed dome" },
  "U.S. Bank Stadium": { lat:44.9738, lon:-93.2581, roof:"Closed dome" },
  "Lincoln Financial Field": { lat:39.9008, lon:-75.1675, roof:"Open-air" },
  "SoFi Stadium": { lat:33.9535, lon:-118.3392, roof:"Covered · open sides" },
  "MetLife Stadium": { lat:40.8135, lon:-74.0745, roof:"Open-air" },
  "Arrowhead Stadium": { lat:39.0489, lon:-94.4839, roof:"Open-air" },
  "Highmark Stadium": { lat:42.7738, lon:-78.7870, roof:"Open-air" },
  "Mercedes-Benz Stadium": { lat:33.7554, lon:-84.4008, roof:"Retractable" },
  "Soldier Field": { lat:41.8623, lon:-87.6167, roof:"Open-air" },
  "Gillette Stadium": { lat:42.0909, lon:-71.2643, roof:"Open-air" },
  "Raymond James Stadium": { lat:27.9759, lon:-82.5033, roof:"Open-air" },
  "M&T Bank Stadium": { lat:39.2780, lon:-76.6227, roof:"Open-air" },
  "Empower Field at Mile High": { lat:39.7439, lon:-105.0201, roof:"Open-air" },
  "AT&T Stadium": { lat:32.7473, lon:-97.0945, roof:"Retractable" },
  "State Farm Stadium": { lat:33.5276, lon:-112.2626, roof:"Retractable" },
  "Levi's Stadium": { lat:37.4030, lon:-121.9700, roof:"Open-air" },
  "Lambeau Field": { lat:44.5013, lon:-88.0622, roof:"Open-air" },
  "Huntington Bank Field": { lat:41.5061, lon:-81.6995, roof:"Open-air" },
  "Hard Rock Stadium": { lat:25.9580, lon:-80.2389, roof:"Open-air · covered canopy" },
  "Northwest Stadium": { lat:38.9077, lon:-76.8645, roof:"Open-air" },
  "Maracanã Stadium": { lat:-22.9121, lon:-43.2302, roof:"Open-air" },
  "Caesars Superdome": { lat:29.9511, lon:-90.0812, roof:"Closed dome" },
  "Tottenham Hotspur Stadium": { lat:51.6043, lon:-0.0665, roof:"Open-air · covered canopy" },
  "Wembley Stadium": { lat:51.5560, lon:-0.2796, roof:"Open-air · covered canopy" },
  "Stade de France": { lat:48.9244, lon:2.3601, roof:"Open-air · covered canopy" },
  "Santiago Bernabéu": { lat:40.4531, lon:-3.6883, roof:"Retractable" },
  "FC Bayern Munich Stadium": { lat:48.2188, lon:11.6247, roof:"Open-air · covered canopy" },
  "Estadio Banorte": { lat:19.3029, lon:-99.1505, roof:"Open-air" }
};
const weatherDescription = code => code == null ? "Conditions unavailable" :
  code === 0 ? "Clear" : [1,2].includes(code) ? "Mainly clear / partly cloudy" :
  code === 3 ? "Overcast" : [45,48].includes(code) ? "Fog" :
  [51,53,55,56,57].includes(code) ? "Drizzle" :
  [61,63,65,66,67,80,81,82].includes(code) ? "Rain" :
  [71,73,75,77,85,86].includes(code) ? "Snow" :
  [95,96,99].includes(code) ? "Thunderstorms" : "Variable";


export default function NFLDashboard({ view = "home", onNavigate } = {}) {
  const [data, setData] = useState(null), [propData, setPropData] = useState(null), [injuryData, setInjuryData] = useState(null), [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const [query, setQuery] = useState(""), [position, setPosition] = useState("All skill positions"), [defensePosition, setDefensePosition] = useState("RB"), [market, setMarket] = useState("rushingYards"), [defenseSort, setDefenseSort] = useState("TOUGHEST");
  const [filter, setFilter] = useState(()=>{try{return localStorage.getItem("smartprops-nfl-game-filter")||"Today";}catch{return "Today";}});
  const [researchGame, setResearchGame] = useState("All matchups");
  const [researchMarket, setResearchMarket] = useState("All markets");
  const [researchTeam, setResearchTeam] = useState("All teams");
  const [researchSort, setResearchSort] = useState("Matchup");
  const [pricedOnly, setPricedOnly] = useState(true);
  const [matchupTeamView, setMatchupTeamView] = useState("Both");
  const [selectedGameId, setSelectedGameId] = useState(()=>{try{return localStorage.getItem("smartprops-nfl-game")||"";}catch{return "";}});
  const [researchProfileOpen, setResearchProfileOpen] = useState(false);
  const [selectedProfileTeamId, setSelectedProfileTeamId] = useState(()=>{try{return localStorage.getItem("smartprops-nfl-team")||"";}catch{return "";}});

  const [weatherByGame, setWeatherByGame] = useState({});
  useEffect(()=>{const refreshNFL=()=>load();window.addEventListener("smartprops:nfl-refresh",refreshNFL);return()=>window.removeEventListener("smartprops:nfl-refresh",refreshNFL);},[]);

  async function load() {
    setLoading(true);
    try {
      const [response, propsResponse, injuryResponse] = await Promise.all([
        fetch(`${import.meta.env.BASE_URL}data/nfl-analytics.json?t=${Date.now()}`),
        fetch(`${import.meta.env.BASE_URL}data/nfl-player-props.json?t=${Date.now()}`).catch(() => null),
        fetch(`${import.meta.env.BASE_URL}data/nfl-injuries.json?t=${Date.now()}`).catch(() => null)
      ]);
      if (!response.ok) throw new Error("NFL analytics file is unavailable.");
      setData(await response.json());
      if (propsResponse?.ok) setPropData(await propsResponse.json());
      else setPropData(null);
      if (injuryResponse?.ok) setInjuryData(await injuryResponse.json());
      else setInjuryData(null);
      setError("");
    } catch (e) { setError(e.message || "NFL data could not be loaded."); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") load(); }, 15 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);

  const allGames = data?.slateGames || [];
  const today = dateKey(new Date().toISOString());
  const todayGames = allGames.filter(game => dateKey(game.date) === today);
  const nextGames = allGames.filter(game => game.date && new Date(game.date).getTime() >= Date.now() && !game.completed).sort((a,b) => new Date(a.date)-new Date(b.date)).slice(0,16);
  const effectiveFilter = filter === "Today" && todayGames.length === 0 ? "Next" : filter;
  const visibleGames = effectiveFilter === "Next" ? nextGames : todayGames;
  useEffect(() => {
    if (!visibleGames.some(game => String(game.id) === String(selectedGameId))) {
      setSelectedGameId(visibleGames[0] ? String(visibleGames[0].id) : "");
    }
  }, [filter, visibleGames.map(game => String(game.id)).join("|")]);
  useEffect(() => {
    if (!selectedGameId) return;
    try { localStorage.setItem("smartprops-nfl-game",selectedGameId); localStorage.setItem("smartprops-nfl-game-filter",filter); } catch {}
  }, [selectedGameId, filter]);
  const displayedGames = visibleGames.filter(game => String(game.id) === String(selectedGameId));
  const gameTimeGroups = visibleGames.reduce((groups, game) => {
    const label = dateFmt(game.date);
    const existing = groups.find(group => group.label === label);
    if (existing) existing.games.push(game);
    else groups.push({ label, games: [game] });
    return groups;
  }, []);
  const weatherGameKey = visibleGames.map(game => String(game.id)+":"+String(game.date)+":"+String(game.venue)).join("|");
  useEffect(() => {
    let cancelled = false;
    const now = Date.now();
    const eligible = visibleGames.filter(game => {
      const kickoff = Date.parse(game.date || "");
      return Number.isFinite(kickoff) && kickoff >= now - 3 * 60 * 60 * 1000 &&
        kickoff <= now + 16 * 24 * 60 * 60 * 1000 && STADIUMS[game.venue];
    });
    if (!eligible.length) { setWeatherByGame({}); return () => { cancelled = true; }; }
    setWeatherByGame({});
    Promise.all(eligible.map(async game => {
      const stadium = STADIUMS[game.venue];
      try {
        const params = new URLSearchParams({
          latitude:String(stadium.lat), longitude:String(stadium.lon),
          hourly:"temperature_2m,apparent_temperature,precipitation_probability,rain,snowfall,weather_code,wind_speed_10m,wind_gusts_10m",
          temperature_unit:"celsius", wind_speed_unit:"kmh", precipitation_unit:"mm",
          timezone:"GMT", forecast_days:"16"
        });
        const response = await fetch("https://api.open-meteo.com/v1/forecast?"+params.toString());
        if (!response.ok) throw new Error("Weather service unavailable");
        const json = await response.json();
        const times = json.hourly?.time || [];
        const kickoff = Date.parse(game.date);
        let index = -1, closest = Infinity;
        times.forEach((time,i) => {
          const distance = Math.abs(Date.parse(time + "Z") - kickoff);
          if (distance < closest) { closest = distance; index = i; }
        });
        if (index < 0 || closest > 90 * 60 * 1000) throw new Error("Forecast time unavailable");
        const h = json.hourly;
        return [String(game.id), {
          temperature:h.temperature_2m?.[index], feelsLike:h.apparent_temperature?.[index],
          precipChance:h.precipitation_probability?.[index], rain:h.rain?.[index],
          snow:h.snowfall?.[index], wind:h.wind_speed_10m?.[index],
          gusts:h.wind_gusts_10m?.[index], code:h.weather_code?.[index],
          updatedAt:json.current?.time || json.hourly?.time?.[0], timezone:json.timezone,
          roof:game.roofStatus || game.venueRoofStatus || null, stadium
        }];
      } catch (error) {
        return [String(game.id), { error:error.message, stadium }];
      }
    })).then(entries => { if (!cancelled) setWeatherByGame(Object.fromEntries(entries)); });
    return () => { cancelled = true; };
  }, [weatherGameKey]);

  const players = useMemo(() => (data?.players || []).filter(player =>
    SKILL.includes(player.position) &&
    (position === "All skill positions" || player.position === position) &&
    (!query || (player.player + " " + player.team).toLowerCase().includes(query.toLowerCase()))
  ).sort((a,b) => a.player.localeCompare(b.player)), [data, position, query]);
  const marketInfo = MARKETS.find(item => item.key === market) || MARKETS[0];
  const defenseMarkets = defensePosition === "QB" ? MARKETS.filter(item => item.key === "passingYards") : defensePosition === "RB" ? MARKETS.filter(item => item.key !== "passingYards") : MARKETS.filter(item => item.key === "receivingYards" || item.key === "receptions");
  const injuryUpdatedAt = injuryData?.meta?.updatedAt;
  const injuryFeedFresh = Boolean(injuryUpdatedAt && Number.isFinite(Date.parse(injuryUpdatedAt)) && Date.now() - Date.parse(injuryUpdatedAt) <= 6 * 60 * 60 * 1000);
  const rosterUpdatedAt = data?.meta?.currentRosterUpdatedAt || data?.meta?.generatedAt;
  const currentRosterPlayerIds = new Set(data?.meta?.currentRosterPlayerIds || []);
  const rosterFeedFresh = currentRosterPlayerIds.size > 100 && Number.isFinite(Date.parse(rosterUpdatedAt || "")) && Date.now() - Date.parse(rosterUpdatedAt) <= 48 * 60 * 60 * 1000;
  const availabilityFeedFresh = injuryFeedFresh && rosterFeedFresh;
  // ESPN injury report player IDs do not match the IDs in the player-game analytics feed.
  // Join by normalized player name so verified injury statuses are applied to the correct player.
  const injuryStatusByPlayerName = new Map((injuryData?.players || []).map(item => [normalizePlayerName(item.player), normalizeInjuryStatus(item.status)]));
  const gameDiagnostics = useMemo(() => {
    const diagnostics = new Map();
    for (const game of visibleGames) {
      let rosterCandidates = 0, explicitlyAvailable = 0, softMatchups = 0, roleQualified = 0;
      for (const [offense, defense] of [[game.awayTeam, game.homeTeam], [game.homeTeam, game.awayTeam]]) {
        if (!offense?.id || !defense?.id) continue;
        const offensePlayers = (data?.players || []).filter(player =>
          teamId(player) === String(offense.id) && SKILL.includes(player.position)
        );
        for (const player of offensePlayers) {
          if (!currentRosterPlayerIds.has(String(player.playerId))) continue;
          rosterCandidates++;
          const status = injuryStatusByPlayerName.get(normalizePlayerName(player.player));
          if (availabilityFeedFresh && isVerifiedAvailable(status)) explicitlyAvailable++;
          if (!availabilityFeedFresh || !isVerifiedAvailable(status)) continue;
          const markets = player.position === "RB" || player.position === "FB"
            ? MARKETS : MARKETS.filter(item => item.key !== "rushingYards");
          for (const item of markets) {
            const defenseRows = (data?.defenses || []).filter(row =>
              row.position === player.position && Number.isFinite(Number(row[item.key]))
            );
            const ordered = defenseRows.slice().sort((a,b) => Number(a[item.key])-Number(b[item.key]));
            const rank = ordered.findIndex(row => String(row.teamId) === String(defense.id)) + 1;
            if (ordered.length !== 32 || rank < 21) continue;
            softMatchups++;
            const l5 = player.windows?.L5?.[item.key], season = player.season?.[item.key];
            const games = player.windows?.L5?.gamesPlayed || 0;
            const usageKey = ["RB","FB"].includes(player.position) && item.key === "rushingYards" ? "rushingAttempts" : "targets";
            const usageAvg = player.windows?.L5?.[usageKey];
            const minimumUsage = item.key === "rushingYards" ? 8 : ["RB","FB"].includes(player.position) ? 2 : 4;
            const roleOk = games >= 3 && Number.isFinite(Number(l5)) && Number.isFinite(Number(season)) &&
              Number(l5) > 0 && Number(l5) >= Number(season) * 0.85 &&
              Number.isFinite(Number(usageAvg)) && Number(usageAvg) >= minimumUsage;
            if (roleOk) roleQualified++;
          }
        }
      }
      let reason = "";
      if (!availabilityFeedFresh || !rosterFeedFresh || explicitlyAvailable === 0) {
        reason = "Unverified injury status: no current-roster player has a fresh, explicit Active / Healthy / Available confirmation.";
      } else if (softMatchups === 0) {
        reason = "No soft defensive matchup: no verified-available player faces a soft defense for an eligible market.";
      } else if (roleQualified === 0) {
        reason = "Insufficient recent usage: soft defensive matchups exist, but no player meets the L5 game-sample, production and role-volume requirements.";
      }
      diagnostics.set(String(game.id), { rosterCandidates, explicitlyAvailable, softMatchups, roleQualified, reason });
    }
    return diagnostics;
  }, [visibleGames, data, availabilityFeedFresh, rosterFeedFresh, currentRosterPlayerIds, injuryStatusByPlayerName]);

  const matchupResearch = useMemo(() => {
    if (!data || !availabilityFeedFresh) return [];
    const rows = [];
    for (const game of visibleGames) {
      const propEvent = (propData?.events || []).find(event => String(event.gameId) === String(game.id));
      for (const [offense, defense] of [[game.awayTeam, game.homeTeam], [game.homeTeam, game.awayTeam]]) {
        if (!offense?.id || !defense?.id) continue;
        const offensePlayers = (data.players || []).filter(player => teamId(player) === String(offense.id) && SKILL.includes(player.position));
        for (const player of offensePlayers) {
          if (!currentRosterPlayerIds.has(String(player.playerId))) continue;
          const injuryStatus = injuryStatusByPlayerName.get(normalizePlayerName(player.player));
          // A missing or unfamiliar injury status is not proof that a player is healthy.
          // Only an explicit ESPN Active/Healthy/Available status may enter matchup recommendations.
          if (!injuryStatus || BLOCKED_INJURY_STATUSES.has(injuryStatus) || !isVerifiedAvailable(injuryStatus)) continue;
          const markets = player.position === "RB" || player.position === "FB" ? MARKETS.filter(item=>item.key!=="passingYards") : MARKETS.filter(item => item.key === "receivingYards" || item.key === "receptions");
          for (const item of markets) {
            const defenseRows = (data.defenses || []).filter(row => row.position === player.position && Number.isFinite(Number(row[item.key])));
            const ordered = defenseRows.slice().sort((a,b) => Number(a[item.key])-Number(b[item.key]));
            const allowance = ordered.find(row => String(row.teamId) === String(defense.id));
            if (!allowance) continue;
            const rank = ordered.findIndex(row => String(row.teamId) === String(defense.id)) + 1;
            const l5 = player.windows?.L5?.[item.key], season = player.season?.[item.key];
            const hasProduction = l5 !== null && l5 !== undefined && season !== null && season !== undefined && Number.isFinite(Number(l5)) && Number.isFinite(Number(season));
            const games = player.windows?.L5?.gamesPlayed || 0;
            const usageKey = ["RB","FB"].includes(player.position) && item.key === "rushingYards" ? "rushingAttempts" : "targets";
            const usageAvg = player.windows?.L5?.[usageKey];
            const minimumUsage = item.key === "rushingYards" ? 8 : ["RB","FB"].includes(player.position) ? 2 : 4;
            const l3 = player.windows?.L3 || player.last3 || {};
            const recentGames = (player.games || []).slice().sort((a,b)=>String(b.gameDate||"").localeCompare(String(a.gameDate||""))).slice(0,3);
            const recentAverage = key => {
              const values = recentGames.map(g=>g?.[key]).filter(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))).map(Number);
              return values.length ? values.reduce((sum,v)=>sum+v,0)/values.length : undefined;
            };
            const readMetric = (...values) => {
              const value = values.find(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v)));
              return value===undefined ? NaN : Number(value);
            };
            const snapShare = readMetric(l3.snapShare,player.snapShareL3,player.snapShare);
            const touches = readMetric(l3.touches,player.touchesL3);
            const derivedCarries = readMetric(l3.rushingAttempts,recentAverage("rushingAttempts"));
            const derivedReceptions = readMetric(l3.receptions,recentAverage("receptions"));
            const derivedTouches = Number.isFinite(derivedCarries)||Number.isFinite(derivedReceptions) ? (Number.isFinite(derivedCarries)?derivedCarries:0)+(Number.isFinite(derivedReceptions)?derivedReceptions:0) : NaN;
            const targetShare = readMetric(l3.targetShare,player.targetShareL3,player.targetShare,recentAverage("targetShare"));
            const routeParticipation = readMetric(l3.routeParticipation,player.routeParticipationL3,player.routeParticipation);
            const touchShare = readMetric(l3.touchShare,player.touchShareL3,player.touchShare,recentAverage("touchShare"));
            const isBack = ["RB","FB"].includes(player.position);
            const targetsPerGame = Number(player.windows?.L5?.targets ?? player.season?.targets ?? player.windows?.L5?.targetsPerGame ?? 0);
            const receptionsPerGame = Number(player.windows?.L5?.receptions ?? player.season?.receptions ?? player.windows?.L5?.receptionsPerGame ?? 0);
            const carriesPerGame = Number(player.windows?.L5?.rushingAttempts ?? player.season?.rushingAttempts ?? player.windows?.L5?.carriesPerGame ?? 0);
            const safeNumber = value => Number.isFinite(value) ? value : 0;
            const trackedTouches = player.windows?.L5?.touches ?? player.season?.touches;
            const touchesPerGame = trackedTouches !== null && trackedTouches !== undefined && trackedTouches !== "" && Number.isFinite(Number(trackedTouches)) ? Number(trackedTouches) : safeNumber(carriesPerGame) + safeNumber(receptionsPerGame);
            const asPercent = value => Number.isFinite(value) ? (Math.abs(value) <= 1 ? value * 100 : value) : NaN;
            const snapSharePct = asPercent(snapShare), targetSharePct = asPercent(targetShare), routeParticipationPct = asPercent(routeParticipation), touchSharePct = asPercent(touchShare);
            const roleMetricAvailable = isBack
              ? Number.isFinite(snapSharePct) || Number.isFinite(touchSharePct) || Number.isFinite(touches) || Number.isFinite(derivedTouches)
              : Number.isFinite(targetSharePct) || Number.isFinite(routeParticipationPct);
            const rolePass = isBack
              ? snapSharePct >= 55 || touchSharePct >= 20 || touches >= 12 || derivedTouches >= 12
              : targetSharePct >= 18 || routeParticipationPct >= 70;
            const environmentPass = isBack || (game.startingQbVerified === true && game.weatherVerified === true && game.weatherRisk !== true);
            const qualified = ordered.length === 32 && rank >= 21 && roleMetricAvailable && rolePass && environmentPass;
            const missReason = ordered.length !== 32 ? "Incomplete defense sample" : rank < 21 ? "DvP #" + rank + "/32" :
              !roleMetricAvailable ? "L3 share N/A" :
              !rolePass ? "Low L3 role share" :
              !environmentPass ? "Starting QB / weather risk not verified" : "";
            const hasL3Data = Number.isFinite(snapSharePct) || Number.isFinite(targetSharePct) || Number.isFinite(routeParticipationPct) || Number.isFinite(touchSharePct);
            const volumeScore = isBack ? Math.max(0, Math.min(1, touchesPerGame / 18)) : Math.max(0, Math.min(1, safeNumber(targetsPerGame) / 8));
            const dvpPct = Math.max(0, Math.min(1, (rank - 1) / 31));
            const l5Form = player.windows?.L5?.[item.key + "HitRate"] != null
              ? Math.max(0, Math.min(1, Number(player.windows.L5[item.key + "HitRate"])))
              : Math.max(0, Math.min(1, (Number(l5) || 0) / 70));
            const shareScore = isBack
              ? Math.max(0, Math.min(1, Math.max(safeNumber(snapSharePct), safeNumber(touchSharePct)) / 100))
              : Math.max(0, Math.min(1, Math.max(safeNumber(targetSharePct) / 100, safeNumber(routeParticipationPct) / 100 * 0.35)));
            const fallbackScore = hasL3Data
              ? 0.40 * dvpPct + 0.40 * shareScore + 0.20 * l5Form
              : 0.35 * dvpPct + 0.45 * volumeScore + 0.20 * l5Form;
            const fallbackEligible = isBack
              ? safeNumber(carriesPerGame) >= 10 || touchesPerGame >= 12
              : safeNumber(targetsPerGame) >= 4;
            rows.push({
              gameId: game.id, gameDate: game.date, player: player.player, position: player.position,
              team: offense.abbreviation || offense.name, opponent: defense.abbreviation || defense.name,
              market: item.label, marketKey: item.key, l5: hasProduction ? Number(l5) : null, season: Number.isFinite(Number(season)) ? Number(season) : null,
              l10: player.windows?.L10?.[item.key] ?? null, recentGameValues: marketGameValues(player.games,item.key), l5Games: games, usageKey, usageAvg: Number.isFinite(Number(usageAvg)) ? Number(usageAvg) : null,
              defenseAllowed: Number(allowance[item.key]), defenseRank: rank, defenseGames: allowance.gamesPlayed || 0, playerId: player.playerId,
              qualified, missReason, fallbackScore, fallbackEligible, l3Share: isBack ? (Number.isFinite(touchSharePct) ? touchSharePct : null) : (Number.isFinite(targetSharePct) ? targetSharePct : null), l3ShareLabel: isBack ? "L3 touch share" : "L3 target share", targetsPerGame: safeNumber(targetsPerGame), receptionsPerGame: safeNumber(receptionsPerGame), carriesPerGame: safeNumber(carriesPerGame), touchesPerGame,
              fanDuelLine: findFanDuelOutcome(propEvent?.outcomes, player, item.key)
            });
          }
        }
      }
    }
    return rows.sort((a,b) => Number(b.qualified)-Number(a.qualified) || b.fallbackScore-a.fallbackScore);
  }, [data, visibleGames, propData, availabilityFeedFresh, injuryData, currentRosterPlayerIds]);

  const visibleMatchupResearch = matchupResearch;

  const rankedDefenses = useMemo(() => {
    // Standard DvP convention: #1 allows the fewest (toughest); the highest rank allows the most (softest).
    const rows = (data?.defenses || []).filter(row => row.position === defensePosition && row[market] !== null && row[market] !== undefined && Number.isFinite(Number(row[market])));
    const ranked = rows.slice().sort((a,b) => Number(a[market])-Number(b[market])).map((row,index)=>({
      ...row,
      defenseRank:index+1,
      total:rows.length,
      tier:index<10?"TOUGH":index<20?"NEUTRAL":"SOFT"
    }));
    return defenseSort==="SOFTEST" ? ranked.slice().reverse() : ranked;
  }, [data, defensePosition, market, defenseSort]);

  if (loading && !data) return <div className="empty">Loading NFL schedule and player analytics…</div>;
  if (!data) return <section className="panel"><div className="eyebrow">NFL DATA</div><h2>NFL dashboard</h2><div className="note-box">{error || "NFL analytics are not available."}</div><button className="btn" onClick={load}><RefreshCw size={14}/> Retry</button></section>;

if (selectedProfileTeamId && (view !== "props" || researchProfileOpen)) return <div className="nfl-dashboard nfl-team-profile-page"><NFLTeamProfiles data={data} propData={propData} injuryData={injuryData} selectedTeamId={selectedProfileTeamId} selectedGameId={selectedGameId} onSelectTeam={setSelectedProfileTeamId} standalone onBackToMatchups={()=>{setResearchProfileOpen(false);setSelectedProfileTeamId("");try{localStorage.removeItem("smartprops-nfl-team");localStorage.removeItem("smartprops-nfl-player");}catch{}}} /></div>;

  return <div className="nfl-dashboard sp-nfl-home-v2 sp-home-v2">
    <ResearchWorkspace sport="NFL">
    <style>{`
      .sp-nfl-home-v2{color:#172638;background:#f4f6f9;overflow-x:clip}
      .sp-nfl-home-v2 .nfl-section{background:transparent;border:0;box-shadow:none;padding:0;margin:10px 0 16px}
      .sp-nfl-home-v2 .nfl-section-head{margin:0 0 9px}
      .sp-nfl-home-v2 .nfl-game-centre-head{display:flex;align-items:center;justify-content:space-between;background:#fff;border:1px solid #d6dce5;border-radius:11px;padding:10px 12px;box-shadow:0 1px 3px #152b4510}
      .sp-nfl-home-v2 .nfl-game-centre-head h2{font-size:16px;line-height:1.2;margin:0;color:#182638}
      .sp-nfl-home-v2 .nfl-game-centre-head .sp-v2-kicker{display:none}
      .sp-nfl-home-v2 .nfl-week-pill{font-size:9px;padding:4px 7px;border-radius:6px;background:#f1f4f8;border:1px solid #dce2e9;color:#425166}
      .sp-nfl-home-v2 .nfl-game-picker{display:flex;gap:6px;overflow-x:auto;padding:0 0 5px;scrollbar-width:thin}
      .sp-nfl-home-v2 .nfl-game-picker button{flex:0 0 auto!important;display:flex!important;flex-direction:row!important;gap:7px!important;min-height:42px!important;padding:5px 9px!important;border:1px solid #d3dbe5!important;border-radius:9px!important;background:#fff!important;color:#28384c!important;font-size:10px!important;box-shadow:none!important}
      .sp-nfl-home-v2 .nfl-game-picker button[aria-selected=true]{border-color:#2868df!important;background:#edf3ff!important;color:#174eaa!important;box-shadow:inset 0 -2px #2868df!important}
      .sp-nfl-home-v2 .nfl-game-picker button>span{display:flex!important;flex-direction:row!important;align-items:center!important;gap:4px!important}
      .sp-nfl-home-v2 .nfl-game-picker img{width:22px!important;height:22px!important}
      .sp-nfl-home-v2 .nfl-game-grid{display:block}
      .sp-nfl-home-v2 .nfl-game-card{background:#fff;border:1px solid #d3dbe5;border-radius:12px;padding:10px;box-shadow:0 2px 6px #172b430c;overflow:hidden}
      .sp-nfl-home-v2 .nfl-game-meta{display:block;padding:0 2px 7px;color:#344256;font-size:10px;font-weight:650;line-height:1.35}
      .sp-nfl-home-v2 .nfl-matchup-title{display:flex;align-items:center;justify-content:center;background:#fff;border:0;border-radius:0;padding:7px 2px 9px;margin:0;border-bottom:1px solid #e7ebf0}
      .sp-nfl-home-v2 .nfl-matchup-title>b{width:100%;display:flex;align-items:center;justify-content:space-between!important;gap:8px!important}
      .sp-nfl-home-v2 .nfl-team-open-profile{display:flex;align-items:center;gap:6px;min-height:46px;padding:0;border:0;background:transparent;color:#182638;font-size:14px;font-weight:900;line-height:1.1}
      .sp-nfl-home-v2 .nfl-matchup-title img{width:40px!important;height:40px!important;min-width:40px!important}
      .sp-nfl-home-v2 .nfl-matchup-title small{display:block;text-align:left;margin-top:3px;color:#7b8795;font-size:9px}
      .sp-nfl-home-v2 .nfl-weather-strip{display:flex;align-items:center;gap:5px 9px;flex-wrap:wrap;margin:7px 0;padding:6px 8px;border:1px solid #e0e5eb;border-radius:8px;background:#f7f9fb;color:#526174;font-size:9px;line-height:1.25}
      .sp-nfl-home-v2 .nfl-weather-strip span{font-size:9px!important}
      .sp-nfl-home-v2 .nfl-weather-roof{font-weight:800;color:#3d5065}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:8px 0}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle button{white-space:nowrap;min-width:0;min-height:31px;padding:5px 3px;border:1px solid #d7dfe8;border-radius:7px;background:#fff;color:#3d4d60;font-size:9px;font-weight:800;line-height:1.15}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle button[aria-pressed=true]{border-color:#8db3ef;background:#edf4ff;color:#1d4f9a}
      .sp-nfl-home-v2 .nfl-market-table{margin:7px 0 8px;padding:6px 8px;border:1px solid #e0e5eb;border-radius:8px;background:#fff}
      .sp-nfl-home-v2 .nfl-market-head,.sp-nfl-home-v2 .nfl-market-team{display:grid;grid-template-columns:minmax(0,1.25fr) repeat(4,minmax(0,.7fr));gap:3px;align-items:center}
      .sp-nfl-home-v2 .nfl-market-head{font-size:8px;letter-spacing:.03em;color:#7a8795;font-weight:850}
      .sp-nfl-home-v2 .nfl-market-team{padding:6px 0;border-top:1px solid #edf0f3;font-size:9px;color:#334357}
      .sp-nfl-home-v2 .nfl-market-team strong{font-size:9px;text-align:center;color:#172638}
      .sp-nfl-home-v2 .nfl-market-team span{text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}
      .sp-nfl-home-v2 .nfl-primary-opportunities-heading{display:flex;align-items:center;justify-content:space-between;gap:7px;margin:10px 0 7px;padding:0 1px;color:#172638}
      .sp-nfl-home-v2 .nfl-primary-opportunities-heading>b{font-size:11px;font-weight:950;letter-spacing:.025em}
      .sp-nfl-home-v2 .nfl-primary-opportunities-heading .nfl-verified-toggle{font-size:9px;white-space:nowrap;color:#536276}
      .sp-nfl-home-v2 .nfl-verified-toggle input{width:13px;height:13px;margin:0;accent-color:#2868df}
      .sp-nfl-home-v2 .nfl-studio-teams{display:block!important}
      .sp-nfl-home-v2 .nfl-team-prop-group,.sp-nfl-home-v2 .nfl-card-team-slot{display:contents!important}
      .sp-nfl-home-v2 .nfl-card-team-heading{display:none!important}
      .sp-nfl-home-v2 .nfl-pro-opportunity{display:grid;gap:6px;margin:7px 0;padding:10px;border:1px solid #d7dfe8;border-radius:10px;background:#fff;box-shadow:0 1px 3px #172b430b;min-width:0}
      .sp-nfl-home-v2 .nfl-pro-player-head{display:grid;grid-template-columns:36px minmax(0,1fr) auto;align-items:center;gap:7px}
      .sp-nfl-home-v2 .nfl-pro-player-avatar{width:36px;height:36px;border-radius:50%;object-fit:cover;background:#edf1f5}
      .sp-nfl-home-v2 .nfl-pro-player-identity{display:grid;min-width:0}
      .sp-nfl-home-v2 .nfl-pro-player-identity>b{font-size:14px;font-weight:900;color:#172638;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .sp-nfl-home-v2 .nfl-pro-player-identity>small{font-size:9px;color:#748193}
      .sp-nfl-home-v2 .nfl-market-pill{padding:4px 7px;border:1px solid #dce2e9;border-radius:6px;background:#f8fafc;color:#394a5e;font-size:9px;font-weight:800;white-space:nowrap}
      .sp-nfl-home-v2 .nfl-pro-player-head .nfl-dvp-badge{grid-column:2/4;justify-self:start;font-size:8px;padding:3px 6px;border-radius:5px;font-weight:850}
      .sp-nfl-home-v2 .nfl-dvp-badge[data-tier="soft"]{background:#e6f5ec;color:#267349}
      .sp-nfl-home-v2 .nfl-dvp-badge[data-tier="neutral"]{background:#fff4d8;color:#92650e}
      .sp-nfl-home-v2 .nfl-dvp-badge[data-tier="tough"]{background:#fdebea;color:#ad413d}
      .sp-nfl-home-v2 .nfl-pro-main-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(92px,.72fr);align-items:center;gap:8px}
      .sp-nfl-home-v2 .nfl-pro-main-values{display:grid;gap:5px;min-width:0}
      .sp-nfl-home-v2 .nfl-pro-line-pill{display:inline-flex;align-items:baseline;gap:5px;width:max-content;max-width:100%;padding:2px 0;border:0;border-radius:0;background:transparent;color:#101d2c;font-size:18px;font-weight:950;white-space:nowrap}
      .sp-nfl-home-v2 .nfl-pro-line-pill small{font-size:9px;color:#637083;font-weight:600}
      .sp-nfl-home-v2 .nfl-pro-hit-rates{display:flex;flex-wrap:nowrap;gap:3px;white-space:nowrap;min-width:0}
      .sp-nfl-home-v2 .nfl-pro-hit-rates b{padding:3px 4px;border:1px solid #d5eadd;border-radius:5px;background:#eff8f1;color:#267349;font-size:7px;font-weight:800;white-space:nowrap;flex:0 0 auto}
      .sp-nfl-home-v2 .nfl-pro-chart{position:relative;height:42px;min-width:0;padding:3px 2px;border-bottom:1px solid #e1e6ec;overflow:hidden}
      .sp-nfl-home-v2 .nfl-pro-chart-bars{height:100%;display:flex;align-items:flex-end;justify-content:space-around;gap:4px}
      .sp-nfl-home-v2 .nfl-pro-chart-bars span{display:block;flex:1;max-width:17px;min-height:3px;border-radius:2px 2px 0 0;background:#cbd5e1}
      .sp-nfl-home-v2 .nfl-pro-chart-bars span[data-hit="hit"]{background:#35ad79}
      .sp-nfl-home-v2 .nfl-pro-chart-bars span[data-hit="miss"]{background:#d95b58}
      .sp-nfl-home-v2 .nfl-pro-chart-line{position:absolute!important;left:0;right:0;flex:none!important;width:auto!important;height:0!important;max-width:none!important;border-top:1px dashed #64748b;z-index:3;pointer-events:none}
      .sp-nfl-home-v2 .nfl-pro-usage{display:flex;flex-wrap:wrap;gap:4px 8px;color:#5f6e80;font-size:9px}
      .sp-nfl-home-v2 .nfl-pro-analyze{width:100%;padding:6px 8px;border:1px solid #d5dce5;border-radius:6px;background:#f6f8fa;color:#27384b;font-size:9px;font-weight:850;text-align:center}
      .sp-nfl-home-v2 .nfl-detail{margin:6px 0 0;border:1px solid #e0e5eb;border-radius:8px;background:#fff;padding:7px}
      .sp-nfl-home-v2 .nfl-detail summary{cursor:pointer;font-size:10px;font-weight:800;color:#43546a}
      .sp-nfl-home-v2 .nfl-intel-panels{display:grid;gap:8px}
      .sp-nfl-home-v2 .nfl-intel-panels>div{padding:8px;border:1px solid #e0e5eb;border-radius:8px;background:#fff}
      .sp-nfl-home-v2 .nfl-section[aria-label="NFL player research"] .nfl-section-head{margin:14px 0 7px}
      .sp-nfl-home-v2 .nfl-section[aria-label="NFL player research"] .nfl-section-head .eyebrow{font-size:9px;color:#5b6a7b;font-weight:850}
      .sp-nfl-home-v2 .nfl-section[aria-label="NFL player research"] .nfl-section-head h3{font-size:13px;margin:2px 0;color:#172638}
      .sp-nfl-home-v2 .nfl-research-controls{display:grid;gap:7px;margin:8px 0 10px;padding:0;border:0;background:transparent}
      .sp-nfl-home-v2 .nfl-research-matchup-selector{display:none!important}
      .sp-nfl-home-v2 .nfl-research-controls>label{font-size:0!important;display:block!important}
      .sp-nfl-home-v2 .nfl-research-controls input:not([type=checkbox]){width:100%;padding:9px 10px!important;border:1px solid #d3dbe5!important;border-radius:7px!important;background:#fff!important;color:#172638!important;font-size:13px!important}
      .sp-nfl-home-v2 .nfl-research-filters{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
      .sp-nfl-home-v2 .nfl-research-filters label{display:block;min-width:0;font-size:0!important}
      .sp-nfl-home-v2 .nfl-research-filters select{width:100%;min-width:0;padding:6px 4px!important;border:1px solid #d6dde6!important;border-radius:6px!important;background:#f8fafc!important;color:#3c4c60!important;font-size:9px!important}
      .sp-nfl-home-v2 .nfl-research-count{display:flex;justify-content:space-between;align-items:center;color:#637184;font-size:9px}
      .sp-nfl-home-v2 .nfl-research-count button{border:0;background:transparent;color:#2868c8;font-size:9px}
      .sp-nfl-home-v2 .nfl-research-list{display:grid;grid-template-columns:minmax(0,1fr)!important;gap:7px!important} .sp-nfl-home-v2 .nfl-research-list .sp-research-card{display:grid;gap:7px;padding:11px 12px;border:1px solid #dce3eb;border-radius:10px;background:#fff;box-shadow:0 1px 3px #172b430b;min-width:0} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-head strong{font-size:15px;color:#172638} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-head small{display:block;font-size:10px;color:#64748b;margin-top:2px} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-head>span{font-size:8px;font-weight:800;padding:4px 6px;border-radius:5px;background:#eef4fb;color:#315b8b;white-space:nowrap} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-metrics>div{min-width:0;padding:6px;border-radius:6px;background:#f6f8fa} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-metrics small{display:block;font-size:8px;color:#64748b;line-height:1.2} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-metrics b{display:block;font-size:12px;color:#172638;margin:3px 0} .sp-nfl-home-v2 .nfl-research-list .sp-research-card p{margin:0;font-size:10px;line-height:1.35;color:#526174} .sp-nfl-home-v2 .nfl-research-list .sp-research-card-action{padding:7px;border:1px solid #d5dce5;border-radius:6px;background:#f6f8fa;color:#27384b;font-size:10px;font-weight:800}
      @media(max-width:600px){
        .sp-nfl-home-v2 .nfl-section{padding:0 2px}
        .sp-nfl-home-v2 .nfl-matchup-team-toggle button{font-size:8px}
        .sp-nfl-home-v2 .nfl-market-head,.sp-nfl-home-v2 .nfl-market-team{grid-template-columns:minmax(0,1.15fr) repeat(4,minmax(0,.7fr));gap:2px}
        .sp-nfl-home-v2 .nfl-pro-player-head{grid-template-columns:32px minmax(0,1fr) auto}
        .sp-nfl-home-v2 .nfl-pro-player-avatar{width:32px;height:32px}
        .sp-nfl-home-v2 .nfl-pro-player-identity>b{font-size:14px}
        .sp-nfl-home-v2 .nfl-pro-main-row{grid-template-columns:minmax(0,1fr) minmax(82px,.72fr)}
        .sp-nfl-home-v2 .nfl-pro-line-pill{font-size:17px}
        .sp-nfl-home-v2 .nfl-pro-hit-rates b{font-size:7px}
      }

      /* Reference-matched NFL Game Centre: compact, light, iPhone-first. */
      .sp-nfl-home-v2{background:#f7f8fa!important;color:#182333!important}
      .sp-nfl-home-v2 .sp-shared-tabs{display:flex;gap:5px;padding:3px;background:#e9edf3;border:1px solid #d3d9e2;border-radius:8px}
      .sp-nfl-home-v2 .sp-shared-tabs button{flex:1;min-height:27px;padding:5px 8px;border:1px solid transparent;border-radius:6px;background:transparent;color:#455365;font-size:11px;font-weight:650}
      .sp-nfl-home-v2 .sp-shared-tabs button[aria-selected=true]{background:#fff;border-color:#cbd5e1;color:#1b4f9a;box-shadow:0 1px 2px #172b4314}
      .sp-nfl-home-v2 .nfl-game-picker{display:grid;grid-template-columns:minmax(0,1fr);gap:5px;overflow:visible;padding:0}
      .sp-nfl-home-v2 .nfl-game-picker button{width:100%;min-height:38px!important;justify-content:flex-start!important;padding:5px 9px!important}
      .sp-nfl-home-v2 .nfl-game-picker button>span{display:flex!important;align-items:center!important;gap:5px!important}
      .sp-nfl-home-v2 .nfl-game-picker button>span img{width:25px!important;height:25px!important}
      .sp-nfl-home-v2 .nfl-game-picker button>span:nth-of-type(2){margin-left:auto}
      .sp-nfl-home-v2 .nfl-game-card{padding:9px!important;border-radius:11px!important}
      .sp-nfl-home-v2 .nfl-matchup-title{padding:7px 1px 8px!important}
      .sp-nfl-home-v2 .nfl-team-open-profile{font-size:13px!important;gap:5px!important}
      .sp-nfl-home-v2 .nfl-matchup-title img{width:37px!important;height:37px!important;min-width:37px!important}
      .sp-nfl-home-v2 .nfl-market-table{padding:5px 7px!important;margin:6px 0!important}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle button{font-size:9px!important;min-height:30px!important}
      .sp-nfl-home-v2 .nfl-pro-opportunity{gap:6px!important;padding:10px!important;margin:7px 0!important;border-radius:10px!important}
      .sp-nfl-home-v2 .nfl-pro-player-head{grid-template-columns:36px minmax(0,1fr) auto!important;column-gap:7px!important;row-gap:2px!important}
      .sp-nfl-home-v2 .nfl-pro-player-avatar,.sp-nfl-home-v2 .nfl-pro-avatar-fallback{grid-column:1;grid-row:1 / span 2;width:36px;height:36px;border-radius:50%;object-fit:cover;background:#e9eef5}
      .sp-nfl-home-v2 .nfl-pro-avatar-fallback{display:none;place-items:center;background:#e8eef7;color:#315477;font-size:12px;font-weight:850;border:1px solid #d4dfeb}
      .sp-nfl-home-v2 .nfl-pro-player-identity{grid-column:2;grid-row:1}
      .sp-nfl-home-v2 .nfl-market-pill{grid-column:3;grid-row:1}
      .sp-nfl-home-v2 .nfl-pro-player-head .nfl-dvp-badge{grid-column:2 / 4;grid-row:2}
      .sp-nfl-home-v2 .nfl-pro-player-identity>b{font-size:15px!important}
      .sp-nfl-home-v2 .nfl-pro-player-identity>small{font-size:10px!important}
      .sp-nfl-home-v2 .nfl-pro-line-pill{font-size:18px!important}
      .sp-nfl-home-v2 .nfl-pro-line-pill small{font-size:9px!important}
      .sp-nfl-home-v2 .nfl-pro-hit-rates b{font-size:8px!important}
      
      .sp-nfl-home-v2 .nfl-pro-chart{height:68px!important;min-width:112px!important;padding:4px 4px 14px!important;overflow:visible!important;border-bottom:0!important}
      .sp-nfl-home-v2 .nfl-pro-chart-bars{position:relative;height:100%!important;display:flex!important;align-items:stretch!important;justify-content:space-between!important;gap:7px!important;border-bottom:1px solid #d7dde5}
      .sp-nfl-home-v2 .nfl-pro-chart-column{position:relative;display:flex;flex:1 1 0;min-width:0;height:100%;align-items:center;justify-content:flex-end}
      .sp-nfl-home-v2 .nfl-pro-chart-bar{display:block!important;flex:0 0 auto!important;width:68%!important;max-width:20px;min-height:6px!important;border-radius:4px 4px 0 0;background:#35ad79}
      .sp-nfl-home-v2 .nfl-pro-chart-bar[data-hit="miss"]{background:#d95b58}
      .sp-nfl-home-v2 .nfl-pro-chart-column small{position:absolute;bottom:-12px;left:0;right:0;text-align:center;font-size:8px;line-height:10px;color:#536173;font-weight:600}
      .sp-nfl-home-v2 .nfl-pro-chart-line{position:absolute;left:0;right:0;border-top:1px dashed #25384d;z-index:2;pointer-events:none}
      .sp-nfl-home-v2 .nfl-pro-player-identity small .nfl-team-color-name{font-weight:850}

      .sp-nfl-home-v2 .nfl-pro-usage{font-size:9px!important;gap:4px 8px!important}
      .sp-nfl-home-v2 .nfl-pro-analyze{min-height:25px!important;font-size:10px!important}
      .sp-nfl-home-v2 .nfl-section[aria-label="NFL player research"] .nfl-section-head h3{display:none}
      .sp-nfl-home-v2 .nfl-research-controls{gap:6px!important}
      .sp-nfl-home-v2 .nfl-research-filters{grid-template-columns:repeat(4,minmax(0,1fr))!important}
      .sp-nfl-home-v2 .nfl-research-count small{font-size:10px}
      @media(max-width:600px){
        .sp-nfl-home-v2 .nfl-game-picker button{min-height:34px!important}
        .sp-nfl-home-v2 .nfl-pro-main-row{grid-template-columns:minmax(0,1fr) minmax(90px,.68fr)!important}
        .sp-nfl-home-v2 .nfl-pro-player-identity>b{font-size:15px!important}
        .sp-nfl-home-v2 .nfl-pro-line-pill{font-size:18px!important}
      }
      /* Single-layer NFL cards: remove the nested matchup shell and let each content card breathe. */
      .sp-nfl-home-v2{background:#f4f6f9!important;padding-inline:8px!important;box-sizing:border-box!important}
      .sp-nfl-home-v2 .nfl-section{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:0!important;margin:12px 0 18px!important}
      .sp-nfl-home-v2 .nfl-game-grid{padding:0!important;margin:0!important}
      .sp-nfl-home-v2 .nfl-game-card{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:0!important;margin:0 0 14px!important;overflow:visible!important}
      .sp-nfl-home-v2 .nfl-game-meta{padding:0 2px 6px!important;margin:0!important}
      .sp-nfl-home-v2 .nfl-matchup-title{display:flex!important;flex-wrap:wrap!important;align-items:center!important;justify-content:center!important;gap:5px!important;margin:0 0 8px!important;padding:8px 10px!important;background:#fff!important;border:1px solid #d8e0e9!important;border-radius:10px!important;box-shadow:0 1px 2px #172b4308!important}
      .sp-nfl-home-v2 .nfl-matchup-title>b{flex:1 1 100%!important;min-width:0!important}
      .sp-nfl-home-v2 .nfl-matchup-title .nfl-weather-strip{flex:1 1 100%!important;margin:0!important;padding:6px 2px 0!important;border:0!important;border-top:1px solid #edf0f3!important;border-radius:0!important;background:transparent!important;justify-content:center!important}
      .sp-nfl-home-v2 .nfl-market-table{margin:0 0 8px!important;padding:8px 10px!important;background:#fff!important;border:1px solid #d8e0e9!important;border-radius:10px!important;box-shadow:0 1px 2px #172b4308!important}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:6px!important;margin:8px 0!important}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle button{min-width:0!important;min-height:34px!important;padding:6px 5px!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;font-size:10px!important;line-height:1.1!important}
      .sp-nfl-home-v2 .nfl-primary-opportunities-heading{margin:10px 0 7px!important;padding:0 2px!important;background:transparent!important;border:0!important}
      .sp-nfl-home-v2 .nfl-pro-opportunity{margin:7px 0!important;padding:10px!important;background:#fff!important;border:1px solid #d8e0e9!important;border-radius:10px!important;box-shadow:0 1px 2px #172b4308!important}
      .sp-nfl-home-v2 .nfl-detail{margin:7px 0 0!important;background:#fff!important;border:1px solid #d8e0e9!important;border-radius:9px!important}
      .sp-nfl-home-v2 .nfl-search-verified{display:flex!important;align-items:center!important;gap:7px!important;padding:0 2px!important;font-size:12px!important;font-weight:700!important;color:#40516a!important;white-space:nowrap!important}
      .sp-nfl-home-v2 .nfl-search-verified input{display:inline-block!important;flex:0 0 14px!important;width:14px!important;height:14px!important;margin:0!important;accent-color:#2868df!important}
      .sp-nfl-home-v2 .nfl-research-list{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:7px!important;padding:0!important;margin:0!important}
      .sp-nfl-home-v2 .nfl-research-list .sp-research-card{display:grid!important;gap:6px!important;padding:10px!important;margin:0!important;background:#fff!important;border:1px solid #d8e0e9!important;border-radius:10px!important;box-shadow:0 1px 2px #172b4308!important;min-width:0!important}
      .sp-nfl-home-v2 .nfl-research-list .sp-research-card-metrics>div{border:0!important;border-radius:6px!important;background:#f5f7fa!important;padding:6px!important}
      .sp-nfl-home-v2 .nfl-research-list .sp-research-card-action{border:0!important;border-radius:6px!important;background:#f1f5f9!important}
      @media(max-width:600px){
        .sp-nfl-home-v2{padding-inline:8px!important}
        .sp-nfl-home-v2 .nfl-section{padding:0!important}
        .sp-nfl-home-v2 .nfl-matchup-team-toggle button{font-size:10px!important}
        .sp-nfl-home-v2 .nfl-pro-opportunity{padding:9px!important}
        .sp-nfl-home-v2 .nfl-research-list .sp-research-card{padding:9px!important}
      }

      /* Blueprint pass: one hairline border per standalone NFL card. */
      .sp-nfl-home-v2{
        --bg-canvas:#f3f5f8;--bg-surface:#fff;--bg-subtle:#f8fafc;
        --border-hairline:#e2e6ec;--text-primary:#0f172a;--text-secondary:#475569;
        --text-muted:#64748b;--accent-blue:#1d6feb;--accent-blue-soft:#eff6ff;
        background:var(--bg-canvas)!important;padding:12px!important;box-sizing:border-box!important;
        color:var(--text-primary)!important;overflow-x:clip!important;
      }
      .sp-nfl-home-v2 .nfl-section,.sp-nfl-home-v2 .nfl-game-card,
      .sp-nfl-home-v2 .nfl-team-prop-group,.sp-nfl-home-v2 .nfl-card-team-slot,
      .sp-nfl-home-v2 .nfl-studio-teams,.sp-nfl-home-v2 .nfl-intel-panels{
        background:transparent!important;border:0!important;border-radius:0!important;
        box-shadow:none!important;outline:0!important;padding:0!important;overflow:visible!important;
      }
      .sp-nfl-home-v2 .nfl-game-grid{display:grid!important;gap:14px!important}
      .sp-nfl-home-v2 .nfl-game-meta{font-size:12px!important;color:var(--text-secondary)!important;line-height:1.3!important;padding:0 2px 7px!important}
      .sp-nfl-home-v2 .nfl-matchup-title,.sp-nfl-home-v2 .nfl-market-table,
      .sp-nfl-home-v2 .nfl-pro-opportunity,.sp-nfl-home-v2 .nfl-research-list .sp-research-card,
      .sp-nfl-home-v2 .nfl-detail{
        background:var(--bg-surface)!important;border:1px solid var(--border-hairline)!important;
        border-radius:14px!important;box-shadow:none!important;
      }
      .sp-nfl-home-v2 .nfl-matchup-title{padding:12px!important;margin:0 0 10px!important}
      .sp-nfl-home-v2 .nfl-matchup-title .nfl-weather-strip{
        background:var(--bg-subtle)!important;border:0!important;border-radius:999px!important;
        padding:5px 9px!important;margin:3px 0 0!important;gap:5px 9px!important;
      }
      .sp-nfl-home-v2 .nfl-market-table{padding:10px 12px!important;margin:0 0 10px!important}
      .sp-nfl-home-v2 .nfl-market-head,.sp-nfl-home-v2 .nfl-market-team{
        grid-template-columns:minmax(0,1.2fr) repeat(4,minmax(0,.72fr))!important;gap:4px!important;
      }
      .sp-nfl-home-v2 .nfl-matchup-team-toggle{
        display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:5px!important;margin:9px 0!important;
      }
      .sp-nfl-home-v2 .nfl-matchup-team-toggle button{
        min-width:0!important;min-height:32px!important;padding:6px 3px!important;
        white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;
        border:1px solid var(--border-hairline)!important;border-radius:8px!important;
        font-size:9px!important;
      }
      .sp-nfl-home-v2 .nfl-pro-opportunity{gap:9px!important;padding:12px!important;margin:0 0 9px!important}
      .sp-nfl-home-v2 .nfl-pro-player-head{grid-template-columns:38px minmax(0,1fr) auto!important;gap:7px 9px!important}
      .sp-nfl-home-v2 .nfl-pro-player-avatar,.sp-nfl-home-v2 .nfl-pro-avatar-fallback{width:38px!important;height:38px!important}
      .sp-nfl-home-v2 .nfl-pro-main-row{grid-template-columns:minmax(0,1.15fr) minmax(112px,1fr)!important;gap:10px!important}
      .sp-nfl-home-v2 .nfl-pro-chart{height:72px!important;min-width:0!important;padding:14px 3px 14px!important;overflow:visible!important}
      .sp-nfl-home-v2 .nfl-pro-chart-bars{position:relative!important;height:100%!important;display:flex!important;align-items:stretch!important;justify-content:space-between!important;gap:5px!important}
      .sp-nfl-home-v2 .nfl-pro-chart-column{position:relative!important;display:flex!important;flex:1 1 0!important;min-width:0!important;height:100%!important;align-items:center!important;justify-content:flex-end!important}
      .sp-nfl-home-v2 .nfl-pro-chart-bar{width:72%!important;max-width:20px!important;min-height:6px!important;border-radius:4px 4px 2px 2px!important}
      .sp-nfl-home-v2 .nfl-pro-chart-line{border-top:1.5px dashed #64748b!important;z-index:3!important}
      .sp-nfl-home-v2 .nfl-pro-chart-line-label{position:absolute!important;right:0!important;top:-13px!important;padding:0 3px!important;background:#fff!important;color:var(--text-secondary)!important;font-size:9px!important;font-weight:800!important;line-height:11px!important;z-index:4!important}
      .sp-nfl-home-v2 .nfl-pro-hit-rates{display:flex!important;flex-wrap:nowrap!important;gap:6px!important;overflow-x:auto!important;scrollbar-width:none!important}
      .sp-nfl-home-v2 .nfl-pro-hit-rates b{font-size:10px!important;padding:4px 7px!important;border-radius:999px!important}
      .sp-nfl-home-v2 .nfl-pro-usage{margin-top:1px!important;font-size:11px!important;gap:5px 9px!important}
      .sp-nfl-home-v2 .nfl-pro-analyze{margin-top:1px!important;width:100%!important;padding:8px 10px!important;border:1px solid #dbeafe!important;border-radius:10px!important;background:var(--accent-blue-soft)!important;color:var(--accent-blue)!important;font-size:12px!important}
      .sp-nfl-home-v2 .nfl-detail{padding:9px 11px!important;margin:8px 0 0!important}
      .sp-nfl-home-v2 .nfl-search-verified{font-size:12px!important;white-space:nowrap!important}
      .sp-nfl-home-v2 .nfl-research-list{gap:9px!important}
      .sp-nfl-home-v2 .nfl-research-list .sp-research-card{padding:12px!important;gap:8px!important}
      .sp-nfl-home-v2 .nfl-research-list .sp-research-card-metrics>div{background:var(--bg-subtle)!important;border:0!important}
      .sp-nfl-home-v2 .nfl-research-list .sp-research-card-action{background:var(--bg-subtle)!important;border:0!important}
      @media(max-width:600px){
        .sp-nfl-home-v2{padding:12px!important}
        .sp-nfl-home-v2 .nfl-pro-main-row{grid-template-columns:minmax(0,1.05fr) minmax(108px,.95fr)!important}
        .sp-nfl-home-v2 .nfl-pro-player-identity>b{font-size:14px!important}
        .sp-nfl-home-v2 .nfl-pro-line-pill{font-size:16px!important}
        .sp-nfl-home-v2 .nfl-matchup-team-toggle button{font-size:8px!important}
      }

      /* Flat NFL card structure: the game article is a layout group, not a visual card. */
      .sp-nfl-home-v2,.sp-nfl-home-v2 *{box-sizing:border-box;min-width:0}
      .sp-nfl-home-v2{width:100%;max-width:100%;overflow-x:hidden!important}
      .sp-nfl-home-v2 .nfl-game-grid{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:16px!important;width:100%;min-width:0}
      .sp-nfl-home-v2 .nfl-game-card{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:9px!important;width:100%;min-width:0;background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:0!important;overflow:visible!important}
      .sp-nfl-home-v2 .nfl-game-meta{padding:0 2px 5px!important;margin:0!important}
      .sp-nfl-home-v2 .nfl-matchup-title,.sp-nfl-home-v2 .nfl-market-table,.sp-nfl-home-v2 .nfl-pro-opportunity,.sp-nfl-home-v2 .nfl-research-list .sp-research-card{width:100%;max-width:100%;min-width:0}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:6px!important}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle button{min-width:0!important;white-space:normal!important;overflow-wrap:anywhere!important}
      .sp-nfl-home-v2 .nfl-pro-opportunity{margin:0!important;padding:10px!important;overflow:hidden!important}
      .sp-nfl-home-v2 .nfl-pro-main-row{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(104px,.82fr)!important;gap:8px!important}
      .sp-nfl-home-v2 .nfl-pro-main-values,.sp-nfl-home-v2 .nfl-pro-chart,.sp-nfl-home-v2 .nfl-pro-chart-bars{min-width:0!important;width:100%!important}
      .sp-nfl-home-v2 .nfl-pro-hit-rates{display:flex!important;flex-wrap:wrap!important;white-space:normal!important;overflow:visible!important;gap:4px!important;max-width:100%!important}
      .sp-nfl-home-v2 .nfl-pro-hit-rates b{flex:0 1 auto!important;white-space:nowrap!important;font-size:9px!important;padding:4px 6px!important}
      .sp-nfl-home-v2 .nfl-pro-chart{height:76px!important;min-width:0!important;padding:15px 2px 14px!important;overflow:hidden!important}
      .sp-nfl-home-v2 .nfl-pro-chart-bars{height:100%!important;display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:4px!important;position:relative!important}
      .sp-nfl-home-v2 .nfl-pro-chart-column{min-width:0!important;width:100%!important}
      .sp-nfl-home-v2 .nfl-pro-chart-bar{width:70%!important;max-width:18px!important}
      .sp-nfl-home-v2 .nfl-pro-chart-line{left:0!important;right:0!important}
      .sp-nfl-home-v2 .nfl-pro-chart-line-label{right:0!important;top:-13px!important;font-size:8px!important;white-space:nowrap!important}
      .sp-nfl-home-v2 .nfl-research-list{display:grid!important;grid-template-columns:minmax(0,1fr)!important;width:100%;min-width:0;gap:9px!important}
      .sp-nfl-home-v2 .nfl-research-list .sp-research-card{min-width:0!important}
      @media(max-width:430px){
        .sp-nfl-home-v2{padding:8px!important}
        .sp-nfl-home-v2 .nfl-market-head,.sp-nfl-home-v2 .nfl-market-team{grid-template-columns:minmax(0,1.1fr) repeat(4,minmax(0,.7fr))!important;gap:3px!important}
        .sp-nfl-home-v2 .nfl-market-head{font-size:8px!important}
        .sp-nfl-home-v2 .nfl-market-team{font-size:10px!important}
        .sp-nfl-home-v2 .nfl-pro-main-row{grid-template-columns:minmax(0,1fr) 108px!important;gap:6px!important}
        .sp-nfl-home-v2 .nfl-pro-player-head{grid-template-columns:34px minmax(0,1fr) auto!important}
        .sp-nfl-home-v2 .nfl-pro-player-avatar,.sp-nfl-home-v2 .nfl-pro-avatar-fallback{width:34px!important;height:34px!important}
        .sp-nfl-home-v2 .nfl-pro-line-pill{font-size:14px!important}
        .sp-nfl-home-v2 .nfl-research-list .sp-research-card-metrics{grid-template-columns:repeat(2,minmax(0,1fr))!important}
      }

      /* SmartProps NFL reference blueprint: final mobile presentation layer. */
      .sp-nfl-home-v2{
        --sp-canvas:#f3f5f8;--sp-surface:#fff;--sp-subtle:#f8fafc;--sp-border:#e2e6ec;
        --sp-ink:#0f172a;--sp-ink-2:#475569;--sp-muted:#64748b;--sp-blue:#1d6feb;
        --sp-blue-bg:#eff6ff;--sp-green-bg:#dcfce7;--sp-green-fg:#15803d;
        --sp-amber-bg:#fef3c7;--sp-amber-fg:#b45309;--sp-red-bg:#fee2e2;--sp-red-fg:#b91c1c;
        background:var(--sp-canvas)!important;color:var(--sp-ink)!important;
        padding:12px!important;max-width:100%;overflow-x:clip!important
      }
      .sp-nfl-home-v2,.sp-nfl-home-v2 *{box-sizing:border-box;min-width:0}
      /* Layout wrappers are transparent; only the actual content cards get borders. */
      .sp-nfl-home-v2 .nfl-game-card,.sp-nfl-home-v2 .nfl-team-prop-group,
      .sp-nfl-home-v2 .nfl-card-team-slot,.sp-nfl-home-v2 .nfl-intel-panels{
        background:transparent!important;border:0!important;border-radius:0!important;
        box-shadow:none!important;padding:0!important;outline:0!important
      }
      .sp-nfl-home-v2 .nfl-game-grid{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:16px!important}
      .sp-nfl-home-v2 .nfl-game-card{display:grid!important;gap:9px!important;margin:0 0 8px!important}
      .sp-nfl-home-v2 .nfl-matchup-title,.sp-nfl-home-v2 .nfl-market-table,
      .sp-nfl-home-v2 .nfl-pro-opportunity,.sp-nfl-home-v2 .nfl-research-list .sp-research-card{
        background:var(--sp-surface)!important;border:1px solid var(--sp-border)!important;
        border-radius:14px!important;box-shadow:none!important
      }
      .sp-nfl-home-v2 .nfl-matchup-title{padding:10px 12px!important;margin:0!important}
      .sp-nfl-home-v2 .nfl-market-table{padding:10px 12px!important;margin:0!important}
      .sp-nfl-home-v2 .nfl-market-head,.sp-nfl-home-v2 .nfl-market-team{
        grid-template-columns:minmax(0,1.1fr) repeat(4,minmax(0,.7fr))!important;gap:4px!important
      }
      .sp-nfl-home-v2 .nfl-matchup-team-toggle{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:6px!important}
      .sp-nfl-home-v2 .nfl-matchup-team-toggle button{min-width:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important}
      .sp-nfl-home-v2 .nfl-primary-opportunities-heading{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:8px!important;margin:4px 0!important;padding:0 2px!important}
      .sp-nfl-home-v2 .nfl-verified-toggle,.sp-nfl-home-v2 .nfl-search-verified{display:flex!important;align-items:center!important;gap:6px!important;white-space:nowrap!important;font-size:11px!important;color:var(--sp-ink-2)!important}
      .sp-nfl-home-v2 .nfl-pro-opportunity{display:flex!important;flex-direction:column!important;gap:10px!important;margin:0 0 9px!important;padding:12px!important;overflow:hidden!important}
      .sp-nfl-home-v2 .nfl-pro-player-head{display:grid!important;grid-template-columns:38px minmax(0,1fr) auto!important;column-gap:9px!important;row-gap:3px!important;align-items:start!important}
      .sp-nfl-home-v2 .nfl-pro-player-avatar,.sp-nfl-home-v2 .nfl-pro-avatar-fallback{grid-column:1;grid-row:1 / span 2;width:38px!important;height:38px!important;border-radius:50%!important;object-fit:cover!important}
      .sp-nfl-home-v2 .nfl-pro-player-identity{grid-column:2;grid-row:1;min-width:0}
      .sp-nfl-home-v2 .nfl-pro-player-identity>b{font-size:14px!important;font-weight:850!important;color:var(--sp-ink)!important}
      .sp-nfl-home-v2 .nfl-pro-player-identity>small{font-size:11px!important;color:var(--sp-muted)!important}
      .sp-nfl-home-v2 .nfl-market-pill{grid-column:3;grid-row:1;white-space:nowrap!important}
      .sp-nfl-home-v2 .nfl-pro-player-head .nfl-dvp-badge{grid-column:2 / 4;grid-row:2;width:max-content!important;margin:2px 0 0!important}
      .sp-nfl-home-v2 .nfl-dvp-badge[data-tier=soft]{background:var(--sp-green-bg)!important;color:var(--sp-green-fg)!important}
      .sp-nfl-home-v2 .nfl-dvp-badge[data-tier=neutral]{background:var(--sp-amber-bg)!important;color:var(--sp-amber-fg)!important}
      .sp-nfl-home-v2 .nfl-dvp-badge[data-tier=tough]{background:var(--sp-red-bg)!important;color:var(--sp-red-fg)!important}
      .sp-nfl-home-v2 .nfl-pro-main-row{display:grid!important;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr)!important;gap:10px!important;align-items:end!important}
      .sp-nfl-home-v2 .nfl-pro-line-pill{font-size:16px!important;font-weight:900!important;color:var(--sp-ink)!important}
      .sp-nfl-home-v2 .nfl-pro-line-pill small{font-size:10px!important;color:var(--sp-muted)!important}
      .sp-nfl-home-v2 .nfl-pro-chart{height:66px!important;min-width:0!important;padding:14px 2px 12px!important;overflow:visible!important}
      .sp-nfl-home-v2 .nfl-pro-chart-bars{position:relative!important;display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;align-items:stretch!important;gap:5px!important;height:100%!important}
      .sp-nfl-home-v2 .nfl-pro-chart-column{position:relative!important;display:flex!important;align-items:center!important;justify-content:flex-end!important;min-width:0!important;height:100%!important}
      .sp-nfl-home-v2 .nfl-pro-chart-bar{display:block!important;width:72%!important;max-width:18px!important;min-height:6px!important;border-radius:4px 4px 2px 2px!important;background:#16a34a!important}
      .sp-nfl-home-v2 .nfl-pro-chart-bar[data-hit=miss]{background:#ef4444!important}
      .sp-nfl-home-v2 .nfl-pro-chart-column small{position:absolute!important;bottom:-12px!important;left:0!important;right:0!important;text-align:center!important;font-size:9px!important;color:var(--sp-ink-2)!important}
      .sp-nfl-home-v2 .nfl-pro-chart-line{position:absolute!important;left:0!important;right:0!important;border-top:1.5px dashed #64748b!important;z-index:2!important}
      .sp-nfl-home-v2 .nfl-pro-chart-line-label{position:absolute!important;right:0!important;top:-13px!important;background:#fff!important;padding:0 3px!important;font-size:9px!important;font-weight:800!important;color:var(--sp-muted)!important}
      .sp-nfl-home-v2 .nfl-pro-hit-rates{display:flex!important;flex-wrap:nowrap!important;gap:6px!important;overflow-x:auto!important;scrollbar-width:none!important}
      .sp-nfl-home-v2 .nfl-pro-hit-rates b{flex:0 0 auto!important;padding:4px 8px!important;border-radius:999px!important;background:var(--sp-green-bg)!important;color:var(--sp-green-fg)!important;font-size:10px!important;white-space:nowrap!important}
      .sp-nfl-home-v2 .nfl-pro-usage{display:flex!important;flex-wrap:wrap!important;gap:5px 9px!important;font-size:11px!important;color:var(--sp-ink-2)!important}
      .sp-nfl-home-v2 .nfl-pro-analyze{width:100%!important;min-height:34px!important;margin-top:0!important;border:1px solid #dbeafe!important;border-radius:10px!important;background:var(--sp-blue-bg)!important;color:var(--sp-blue)!important;font-size:12px!important;font-weight:800!important}
      .sp-nfl-home-v2 .nfl-research-controls{display:grid!important;gap:8px!important;background:transparent!important;border:0!important;padding:0!important}
      .sp-nfl-home-v2 .nfl-research-filters{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px!important}
      .sp-nfl-home-v2 .nfl-research-list{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:9px!important}
      .sp-nfl-home-v2 .nfl-research-list .sp-research-card{padding:12px!important;min-width:0!important}
      @media(max-width:390px){
        .sp-nfl-home-v2{padding:10px!important}
        .sp-nfl-home-v2 .nfl-pro-main-row{grid-template-columns:minmax(0,1fr) minmax(96px,.9fr)!important;gap:7px!important}
        .sp-nfl-home-v2 .nfl-pro-line-pill{font-size:14px!important}
        .sp-nfl-home-v2 .nfl-pro-hit-rates b{font-size:9px!important;padding:4px 6px!important}
        .sp-nfl-home-v2 .nfl-research-filters{grid-template-columns:repeat(2,minmax(0,1fr))!important}
      }

    `}</style>
    {view !== "props" && <section className="nfl-section sp-nfl-schedule-section sp-home-section">
      <div className="nfl-section-head sp-v2-section-head nfl-game-centre-head"><div><span className="sp-v2-kicker">NFL GAME DAY</span><h2>NFL Game Centre</h2></div>{(displayedGames[0]?.week ?? data?.meta?.week ?? data?.week) != null && <span className="nfl-week-pill">WEEK {displayedGames[0]?.week ?? data?.meta?.week ?? data?.week}</span>}</div>
      <WorkspaceTabs label="NFL schedule" items={[{key:"Today",label:"Today"},{key:"Next",label:"Upcoming"}]} value={effectiveFilter} onChange={setFilter}/>
      <div style={{display:"grid",gap:12,padding:"8px 0 12px"}}>
        {gameTimeGroups.map(group=><section key={group.label} style={{minWidth:0}}>
          <div style={{fontSize:11,fontWeight:900,letterSpacing:".07em",color:"#475569",margin:"0 0 7px",textTransform:"uppercase"}}>{group.label}</div>
          <div role="tablist" aria-label={`NFL games at ${group.label}`} className="nfl-game-picker">
            {group.games.map(game=>{
              const away=game.awayTeam?.abbreviation||game.awayTeam?.name||"Away";
              const home=game.homeTeam?.abbreviation||game.homeTeam?.name||"Home";
              const active=String(selectedGameId)===String(game.id);
              return <button type="button" role="tab" aria-label={`${away} at ${home}`} title={`${away} at ${home}`} aria-selected={active} key={game.id} onClick={()=>setSelectedGameId(String(game.id))} style={{minWidth:0,minHeight:48,padding:"7px 12px",display:"flex",alignItems:"center",justifyContent:"center",gap:10,borderRadius:10,border:active?"2px solid #0284c7":"1px solid #94a3b8",background:active?"#e8f0ff":"#ffffff",color:active?"#1d4ed8":"#334155",fontWeight:900,fontSize:11,textAlign:"center",boxShadow:active?"0 0 0 2px rgba(2,132,199,.18)":"0 1px 2px rgba(15,23,42,.12)"}}>
                <span style={{display:"grid",justifyItems:"center",gap:2,minWidth:0}}>
                  <img src={teamLogoUrl(game.awayTeam)} alt="" style={{width:34,height:34,objectFit:"contain"}} onError={e=>{e.currentTarget.style.display="none";}}/>
                  <span>{away}</span>
                </span>
                <span style={{fontSize:10,opacity:.75}}>@</span>
                <span style={{display:"grid",justifyItems:"center",gap:2,minWidth:0}}>
                  <img src={teamLogoUrl(game.homeTeam)} alt="" style={{width:34,height:34,objectFit:"contain"}} onError={e=>{e.currentTarget.style.display="none";}}/>
                  <span>{home}</span>
                </span>
              </button>;
            })}
          </div>
        </section>)}
      </div>
      {displayedGames.length ? <div className="nfl-game-grid sp-v2-game-grid">{displayedGames.map(game=>{
        const away=game.awayTeam||{},home=game.homeTeam||{},markets=game.odds||null;
        const awayImplied=impliedTeamPoints(markets?.total,markets?.awaySpread,"away");
        const homeImplied=impliedTeamPoints(markets?.total,markets?.awaySpread,"home");
        const gameRows=matchupResearch.filter(row=>String(row.gameId)===String(game.id));
        // Show the three strongest distinct verified opportunities across both teams.
        const rankedLeads=[away,home].flatMap(team=>{
          const teamRows=gameRows.filter(row=>row.team===(team.abbreviation||team.name) && ["receivingYards","receptions","rushingYards"].includes(row.marketKey) && hasVerifiedFanDuelLine(row.fanDuelLine) && (row.qualified || row.fallbackEligible));
          return teamRows.map(row=>({...row,_teamId:String(team.id)}));
        }).sort((a,b)=>Number(b.qualified)-Number(a.qualified) || Number(b.fallbackScore||0)-Number(a.fallbackScore||0));
        const seenLeadPlayers=new Set();
        const topLeads=rankedLeads.filter(row=>{const id=String(row.playerId);if(seenLeadPlayers.has(id))return false;seenLeadPlayers.add(id);return true;}).slice(0,3);
        const gameLeads=[away,home].map(team=>topLeads.filter(row=>row._teamId===String(team.id)));
        return <article className="nfl-game-card" key={game.id}>
          <div className="nfl-game-meta"><span>{timeFmt(game.date)} · {dateFmt(game.date)} · {game.venue||"Venue unavailable"}{game.broadcast?.length?" · "+game.broadcast.join(", "):""}</span></div>
          <div className="nfl-matchup-title"><b style={{display:"flex",alignItems:"center",gap:8}}><button type="button" className="nfl-team-open-profile" style={{color:teamColor(away.abbreviation)}} onClick={()=>{setSelectedProfileTeamId(String(away.id));window.scrollTo({top:0,behavior:"instant"});}}>{teamLogoUrl(away)&&<img src={teamLogoUrl(away)} alt="" style={{width:64,height:64,minWidth:64,objectFit:"contain"}} onError={e=>{e.currentTarget.style.display="none";}}/>}{away.abbreviation||away.name||"AWAY"}</button><span>@</span><button type="button" className="nfl-team-open-profile" style={{color:teamColor(home.abbreviation)}} onClick={()=>{setSelectedProfileTeamId(String(home.id));window.scrollTo({top:0,behavior:"instant"});}}>{teamLogoUrl(home)&&<img src={teamLogoUrl(home)} alt="" style={{width:64,height:64,minWidth:64,objectFit:"contain"}} onError={e=>{e.currentTarget.style.display="none";}}/>}{home.abbreviation||home.name||"HOME"}</button></b>
          {(() => {
            const stadium = STADIUMS[game.venue];
            const weather = weatherByGame[String(game.id)];
            const roofStatus = weather?.roof || game.roofStatus || game.venueRoofStatus;
            const roofText = !stadium ? "Roof unavailable" :
              stadium.roof === "Retractable" ? "Retractable roof · " + (roofStatus ? String(roofStatus).replace(/^./,c=>c.toUpperCase()) : "status unknown") :
              stadium.roof;
            return <div className="nfl-weather-strip">
              <span className="nfl-weather-roof">{roofText}</span>
              {!weather ? <span style={{fontSize:13,color:"#475569"}}>{Date.parse(game.date||"") > Date.now()+16*86400000 ? "Forecast not available yet" : "Loading forecast…"}</span> :
                weather.error ? <span style={{fontSize:13,color:"#64748b"}}>Weather unavailable</span> :
                <>
                  <span>{weather.temperature == null ? "—" : Math.round(weather.temperature)+"°C"}</span><span>{weather.wind == null ? "—" : Math.round(weather.wind)+" km/h wind"}</span><span>{weather.precipChance == null ? "—" : Math.round(weather.precipChance)+"% rain"}</span>
                </>}
              
            </div>;
          })()}
          </div>
          <div className="nfl-market-table"><div className="nfl-market-head"><span>TEAM</span><span>SPREAD</span><span>ML</span><span>TOTAL</span><span>IMPLIED</span></div>{[[away,true,awayImplied],[home,false,homeImplied]].map(([club,isAway,implied])=><div className="nfl-market-team" key={club.id}><b>{club.abbreviation||club.name}</b><span>{isAway?(markets?.awaySpread??"—"):(markets?.homeSpread??"—")}</span><span>{isAway?(markets?.awayMoneyline??"—"):(markets?.homeMoneyline??"—")}</span><span>{markets?.total?(isAway?"O ":"U ")+markets.total:"—"}</span><strong>{fmt(implied)} PTS</strong></div>)}</div>
          <div className="nfl-matchup-team-toggle" role="group" aria-label="Matchup filters">{[{key:"Both",label:"Both Teams"},{key:away.abbreviation||"Away",label:(away.name||"Away").split(" ").slice(-1)[0]+" ("+(away.abbreviation||"—")+")"},{key:home.abbreviation||"Home",label:(home.name||"Home").split(" ").slice(-1)[0]+" ("+(home.abbreviation||"—")+")"},{key:"Intel",label:"Matchup Intel"}].map(option=><button type="button" key={option.key} title={option.label} aria-pressed={matchupTeamView===option.key} onClick={()=>setMatchupTeamView(option.key)}>{option.label}</button>)}</div>
          <div className="nfl-card-team-heading nfl-primary-opportunities-heading"><b>PRIMARY OPPORTUNITIES · BEST VALUE PROPS</b><label className="nfl-verified-toggle"><input type="checkbox" checked={pricedOnly} onChange={e=>setPricedOnly(e.target.checked)}/> Verified FanDuel lines only</label></div>
          {[away,home].map((team,index)=>{
            if(matchupTeamView==="Intel" || (matchupTeamView!=="Both" && matchupTeamView!==(index===0?(away.abbreviation||"Away"):(home.abbreviation||"Home")))) return null;
            const rows=gameLeads[index] || [];
            const isAway=index===0;
            return <Fragment key={team.id||team.abbreviation||team.name}>
              
              {rows.length ? rows.map(row=>{const playerValues=row.recentGameValues||[];const line=Number(row.fanDuelLine?.line);const l5=lineHitSummary(playerValues.slice(0,5),line);const l10=lineHitSummary(playerValues.slice(0,10),line);const seasonHits=lineHitSummary(playerValues,line);const chartValues=playerValues.slice(0,5).reverse();const chartMax=Math.max(1,line,...chartValues)*1.12;const lineTop=100-(line/chartMax*100);const openProfile=()=>{try{localStorage.setItem("smartprops-nfl-player",String(row.playerId));localStorage.setItem("smartprops-nfl-market",row.marketKey);localStorage.setItem("smartprops-nfl-team",String(team.id));}catch{}setSelectedProfileTeamId(String(team.id));window.scrollTo({top:0,behavior:"instant"});};return <article className="nfl-pro-opportunity" key={row.playerId+"-"+row.marketKey}><div className="nfl-pro-player-head"><span className="nfl-pro-avatar-fallback" aria-hidden="true">{String(row.player||"").trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join("").toUpperCase()||"—"}</span><img className="nfl-pro-player-avatar" src={"https://a.espncdn.com/i/headshots/nfl/players/full/"+row.playerId+".png"} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display="none";const fallback=e.currentTarget.previousElementSibling;if(fallback)fallback.style.display="grid";}}/><div className="nfl-pro-player-identity"><b>{row.player}</b><small>{row.position==="FB"?"RB":row.position} · <span className="nfl-team-color-name" style={{color:teamColor(row.team)}}>{row.team}</span> vs {row.opponent}</small></div><span className="nfl-market-pill">{row.market}</span><span className="nfl-dvp-badge" data-tier={row.defenseRank>=21?"soft":row.defenseRank>=11?"neutral":"tough"}>DvP #{row.defenseRank}/32 · {row.defenseRank>=21?"SOFT":row.defenseRank>=11?"MODERATE":"TOUGH"}</span></div><div className="nfl-pro-main-row"><div className="nfl-pro-main-values"><span className="nfl-pro-line-pill">OVER {row.fanDuelLine.line} · {Number(row.fanDuelLine.odds)>0?"+":""}{row.fanDuelLine.odds} <small>FANDUEL</small></span><div className="nfl-pro-hit-rates">{l5&&<b>{l5.pct}% ({l5.hits}/{l5.total} L5)</b>}{l10&&<b>{l10.pct}% ({l10.hits}/{l10.total} L10)</b>}{seasonHits&&<b>{seasonHits.pct}% Season</b>}</div></div><div className="nfl-pro-chart" data-prop-line={row.fanDuelLine.line} role="img" aria-label={"Last five game values versus this FanDuel line of "+row.fanDuelLine.line}><div className="nfl-pro-chart-bars">{chartValues.map((value,i)=><div className="nfl-pro-chart-column" key={i}><span className="nfl-pro-chart-bar" title={String(value)} data-hit={value>line?"hit":"miss"} style={{height:Math.max(6,value/chartMax*100)+"%"}}/><small>{fmt(value).replace(/\\.0$/,"")}</small></div>)}<span className="nfl-pro-chart-line" data-prop-line={row.fanDuelLine.line} title={"FanDuel line "+row.fanDuelLine.line} style={{top:lineTop+"%"}}/><span className="nfl-pro-chart-line-label" aria-hidden="true">LINE {row.fanDuelLine.line}</span></div></div></div><div className="nfl-pro-usage">{(row.position==="RB"||row.position==="FB")?row.l3Share!==null&&<span>{row.l3Share.toFixed(1)}% Touch Share</span>:row.l3Share!==null&&<span>{row.l3Share.toFixed(1)}% Target Share</span>}{(row.position==="RB"||row.position==="FB")?<>{Number.isFinite(row.touchesPerGame)&&row.touchesPerGame>0&&<span>{fmt(row.touchesPerGame)} Touches/G</span>}{Number.isFinite(row.carriesPerGame)&&row.carriesPerGame>0&&<span>{fmt(row.carriesPerGame)} Rush/G</span>}</>:<>{Number.isFinite(row.targetsPerGame)&&row.targetsPerGame>0&&<span>{fmt(row.targetsPerGame)} Tgts/G</span>}{Number.isFinite(row.receptionsPerGame)&&row.receptionsPerGame>0&&<span>{fmt(row.receptionsPerGame)} Rec/G</span>}</>}</div><button type="button" className="nfl-pro-analyze" onClick={openProfile}>Tap to Analyze This Play →</button></article>;}) : <div className="nfl-card-unavailable">No eligible FanDuel Over at -200 or better is available.</div>}
              <details className="nfl-detail"><summary>Defensive matchup · {((index===0?home:away).abbreviation)||"Opponent"}</summary><NFLTeamSoftSpots team={team} opponent={index===0?home:away} data={data} injuryData={injuryData} /></details>
            </Fragment>;
           })}
           {matchupTeamView==="Intel"&&<div className="nfl-intel-panels">{[[away,home],[home,away]].map(([club,opponent])=><div key={club.id}><b>{club.abbreviation} DEFENSIVE MATCHUP</b><NFLTeamSoftSpots team={club} opponent={opponent} data={data} injuryData={injuryData}/></div>)}</div>}
         </article>;
      })}</div> : <div className="nfl-empty">{effectiveFilter==="Today"?"No NFL game is scheduled today in the current slate feed.":"No upcoming NFL games are available in the current schedule snapshot."}</div>}
    </section>}

    {view==="props"&&<>
      <header style={{background:"linear-gradient(115deg,#102747,#164d82)",color:"#fff",borderRadius:18,padding:"22px 18px",margin:"12px 0 16px",boxShadow:"0 8px 22px #10274720"}}>
<div className="nfl-studio-kicker">SMARTPROPS / NFL · RESEARCH DESK</div>
<h1>Player prop research</h1>
<p>Compare player usage, defensive matchups and verified markets.</p></header>
      <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:10,margin:"12px 0 18px"}}>
{[["Matchups",visibleGames.length],["Players",new Set(visibleMatchupResearch.map(r=>r.playerId)).size],["Qualified",visibleMatchupResearch.filter(r=>r.qualified).length],["Priced markets",visibleMatchupResearch.filter(r=>hasVerifiedFanDuelLine(r.fanDuelLine)).length]].map(([label,value])=><div key={label} style={{background:"#fff",border:"1px solid #dbe3ee",borderLeft:"4px solid #2563eb",borderRadius:12,padding:14,color:"#0f172a",boxShadow:"0 2px 8px #0f172a0a"}}><div style={{fontSize:12,fontWeight:700,color:"#475569"}}>{label.toUpperCase()}</div><strong style={{fontSize:30,color:"#174e9b"}}>{value}</strong></div>)}
</div>
      <div style={{display:"flex",gap:8,marginBottom:12}}>{["Today","Next"].map(value=><button type="button" key={value} aria-pressed={effectiveFilter===value} onClick={()=>setFilter(value)} style={{padding:"9px 15px",borderRadius:8,border:"1px solid #cbd5e1",background:effectiveFilter===value?"#dbeafe":"#fff",color:"#1e40af",fontWeight:700}}>{value==="Next"?"Upcoming":"Today"}</button>)}</div>
    </>}
    <section className="nfl-section" aria-label="NFL player research">
      <div className="nfl-section-head"><div><div className="eyebrow">MATCHUP RESEARCH & PROPS SEARCH</div><h3>{view==="props"?"Player evidence board":"Player markets"}</h3></div></div>
      {(() => {
        const teams = [...new Set(visibleMatchupResearch.map(r=>r.team))].sort();
        const featuredPlayerIds = new Set(visibleGames.flatMap(game => {
          const gameRows = matchupResearch.filter(row => String(row.gameId) === String(game.id));
          return [game.awayTeam, game.homeTeam].flatMap(team => {
            const rows = gameRows.filter(row =>
              row.team === (team?.abbreviation || team?.name) &&
              ["receivingYards","receptions","rushingYards"].includes(row.marketKey) &&
              hasVerifiedFanDuelLine(row.fanDuelLine) && (row.qualified || row.fallbackEligible)
            ).slice().sort((a,b) => Number(b.qualified)-Number(a.qualified) || b.fallbackScore-a.fallbackScore);
            const seen = new Set();
            return rows.filter(row => {
              const id = String(row.playerId);
              if (seen.has(id)) return false;
              seen.add(id);
              return true;
            }).slice(0,4).map(row => String(row.playerId));
          });
        }));
        const filtered = visibleMatchupResearch.filter(r => !featuredPlayerIds.has(String(r.playerId)) &&
          (researchGame==="All matchups" || String(r.gameId)===researchGame) &&
          (researchMarket==="All markets" || r.marketKey===researchMarket) &&
          (researchTeam==="All teams" || r.team===researchTeam) &&
          (position==="All skill positions" || r.position===position) &&
          (!pricedOnly || hasVerifiedFanDuelLine(r.fanDuelLine)) &&
          (!query || (r.player+" "+r.team+" "+r.opponent).toLowerCase().includes(query.toLowerCase()))
        ).slice().sort((a,b)=>researchSort==="L5 production" ? (b.l5??-Infinity)-(a.l5??-Infinity) : researchSort==="Defensive rank" ? b.defenseRank-a.defenseRank : Number(b.qualified)-Number(a.qualified)||b.fallbackScore-a.fallbackScore);
        return <>
          <div className="nfl-research-controls">
            <div className="nfl-research-matchup-selector" style={{display:"grid",gap:8}}>
            <div style={{fontSize:11,fontWeight:800,letterSpacing:".09em",color:"#475569"}}>MATCHUP SELECTOR</div>
            <div style={{display:"flex",flexWrap:"wrap",gap:7}}>
              <button type="button" aria-pressed={researchGame==="All matchups"} onClick={()=>setResearchGame("All matchups")} style={{padding:"9px 12px",borderRadius:8,border:"1px solid #94a3b8",background:researchGame==="All matchups"?"#1d4ed8":"#fff",color:researchGame==="All matchups"?"#fff":"#334155",fontWeight:700}}>All matchups</button>
              {visibleGames.map(g=><button type="button" key={g.id} aria-pressed={researchGame===String(g.id)} onClick={()=>setResearchGame(String(g.id))} style={{display:"flex",alignItems:"center",gap:5,padding:"6px 9px",borderRadius:8,border:"1px solid #94a3b8",background:researchGame===String(g.id)?"#dbeafe":"#fff",color:"#1e3a5f",fontWeight:700}}>
                <img src={teamLogoUrl(g.awayTeam)} alt="" width="23" height="23" style={{objectFit:"contain"}}/>{g.awayTeam?.abbreviation} @ {g.homeTeam?.abbreviation}<img src={teamLogoUrl(g.homeTeam)} alt="" width="23" height="23" style={{objectFit:"contain"}}/>
              </button>)}
            </div></div>
            <label style={{display:"grid",gap:4,fontWeight:700,fontSize:13}}>Search player or team<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Player, team or opponent" style={{padding:10,border:"1px solid #94a3b8",borderRadius:8,background:"#fff",color:"#0f172a",fontSize:16}}/></label>
            <div className="nfl-research-filters">
              {[
                ["Position",position,setPosition,["All skill positions",...SKILL]],
                ["Market",researchMarket,setResearchMarket,["All markets",...MARKETS.map(m=>m.key)]],
                ["Team",researchTeam,setResearchTeam,["All teams",...teams]],
                ["Sort",researchSort,setResearchSort,["Matchup","L5 production","Defensive rank"]]
              ].map(([label,value,set,options])=><label key={label} style={{display:"grid",gap:4,fontSize:13,fontWeight:700}}>{label}<select value={value} onChange={e=>set(e.target.value)} style={{minWidth:0,width:"100%",padding:9,border:"1px solid #94a3b8",borderRadius:8,background:"#fff",color:"#0f172a",fontSize:14}}>{options.map(o=><option key={o} value={o}>{MARKETS.find(m=>m.key===o)?.label||o}</option>)}</select></label>)}
            </div>
            <label className="nfl-search-verified"><input type="checkbox" checked={pricedOnly} onChange={e=>setPricedOnly(e.target.checked)}/> Verified FanDuel lines only</label>
            <div className="nfl-research-count"><small>{filtered.length} active player markets · {effectiveFilter==="Next"?"Upcoming":"Today"}</small><button type="button" onClick={()=>{setQuery("");setResearchGame("All matchups");setPosition("All skill positions");setResearchMarket("All markets");setResearchTeam("All teams");setResearchSort("Matchup");setPricedOnly(true);}}>Reset</button></div>
          </div>
          {filtered.length ? <div className="nfl-research-list" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,310px),1fr))",gap:12,alignItems:"start"}}>{filtered.slice(0,48).map((row,index)=><ResearchCard key={row.gameId+"-"+row.playerId+"-"+row.marketKey} sport="NFL" title={row.player} subtitle={row.position+" · "+row.team+" vs "+row.opponent+" · "+row.market} tag={row.qualified?"QUALIFIED":"RESEARCH"} metrics={[{label:"DEFENSE VS POSITION",value:"#"+row.defenseRank+"/32",detail:fmt(row.defenseAllowed)+" allowed / game"},{label:"L5 "+row.market.toUpperCase(),value:fmt(row.l5),detail:row.l5Games+" games"},{label:"SEASON AVG",value:fmt(row.season),detail:"L10 "+fmt(row.l10)},{label:"FANDUEL LINE / ODDS",value:row.fanDuelLine?String(row.fanDuelLine.line)+" · "+(Number(row.fanDuelLine.odds)>0?"+":"")+row.fanDuelLine.odds:"—",detail:row.fanDuelLine?"Over · source snapshot":"No eligible line (Over, -200 or better)"}]} evidence={row.opponent+" ranks #"+row.defenseRank+" of 32 for "+row.market.toLowerCase()+" allowed to "+row.position+". L5 usage: "+fmt(row.usageAvg)+" "+(row.usageKey==="rushingAttempts"?"carries":"targets")+" per game."} onAction={()=>{try{localStorage.setItem("smartprops-nfl-player",String(row.playerId));localStorage.setItem("smartprops-nfl-market",row.marketKey);}catch{} const team=visibleGames.flatMap(g=>[g.awayTeam,g.homeTeam]).find(t=>t&&(t.abbreviation===row.team||t.name===row.team));if(team){try{localStorage.setItem("smartprops-nfl-team",String(team.id));}catch{}setResearchProfileOpen(true);setSelectedProfileTeamId(String(team.id));window.scrollTo({top:0,behavior:"instant"});}}}/>)}</div> : <div className="nfl-empty">No matching research. Adjust filters or check the latest availability feed.</div>}
          {filtered.length>48&&<small>Showing the first 48 of {filtered.length} markets. Narrow filters to see more.</small>}
        </>;
      })()}
      {!matchupResearch.length && <div className="nfl-research-list">{visibleGames.map(game => {
        const reason = gameDiagnostics.get(String(game.id))?.reason;
        return reason ? <div className="nfl-empty" key={game.id}><b>{game.awayTeam?.abbreviation || game.awayTeam?.name} @ {game.homeTeam?.abbreviation || game.homeTeam?.name}</b><br/>{reason}</div> : null;
      })}</div>}
    </section>

    {view==="props"&&<section className="nfl-section">
      <div className="nfl-section-head"><div><div className="eyebrow">DEFENSIVE ALLOWANCES</div><h3>Position matchup rankings</h3></div><Shield size={18}/></div>
      <div className="nfl-defence-controls" style={{display:"grid",gap:12,margin:"12px 0 14px"}}><div><div style={{fontSize:11,fontWeight:900,letterSpacing:".08em",color:"#64748b",marginBottom:7}}>POSITION</div><div role="tablist" aria-label="Defensive allowance position" style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:7}}>{["QB","RB","WR","TE"].map(value=><button type="button" role="tab" aria-selected={defensePosition===value} key={value} onClick={()=>{setDefensePosition(value);setMarket(value==="QB"?"passingYards":value==="RB"?"rushingYards":"receivingYards");}} style={{minWidth:0,padding:"10px 6px",borderRadius:9,border:defensePosition===value?"2px solid #0284c7":"1px solid #cbd5e1",background:defensePosition===value?"#dbeafe":"#f1f5f9",color:"#075985",fontWeight:900,fontSize:13}}>{value}</button>)}</div></div><div><div style={{fontSize:11,fontWeight:900,letterSpacing:".08em",color:"#64748b",marginBottom:7}}>PROP</div><div role="tablist" aria-label="Defensive allowance prop" style={{display:"flex",flexWrap:"wrap",gap:7}}>{defenseMarkets.map(item=><button type="button" role="tab" aria-selected={market===item.key} key={item.key} onClick={()=>setMarket(item.key)} style={{padding:"9px 12px",borderRadius:9,border:market===item.key?"2px solid #0284c7":"1px solid #cbd5e1",background:market===item.key?"#dbeafe":"#f1f5f9",color:"#075985",fontWeight:850,fontSize:12}}>{item.label}</button>)}</div></div></div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",margin:"0 0 10px"}}><div style={{fontSize:11,fontWeight:900,letterSpacing:".06em",color:"#64748b"}}>SHOW FIRST</div><div role="group" aria-label="Sort defensive allowances" style={{display:"flex",gap:7,flexWrap:"wrap"}}>{[{value:"TOUGHEST",label:"TOUGH FIRST"},{value:"SOFTEST",label:"SOFT FIRST"}].map(item=><button type="button" key={item.value} aria-pressed={defenseSort===item.value} onClick={()=>setDefenseSort(item.value)} style={{padding:"9px 12px",borderRadius:9,border:defenseSort===item.value?"2px solid #0284c7":"1px solid #cbd5e1",background:defenseSort===item.value?"#dbeafe":"#f1f5f9",color:"#075985",fontWeight:900,fontSize:11}}>{item.label}</button>)}</div></div><div className="nfl-evidence" style={{margin:"0 0 10px"}}>#1–#10 tough · #11–#20 neutral · #21–#32 soft</div><div className="table-wrap nfl-defensive-allowances"><table><thead><tr><th>Defense</th><th>Position</th><th>GP</th><th>{marketInfo.label} allowed / G</th><th>DvP rank</th></tr></thead><tbody>{rankedDefenses.map(row=><tr key={row.teamId+"-"+row.position}><td className="player-name">{row.team}</td><td>{row.position}</td><td>{row.gamesPlayed}</td><td>{fmt(row[market])}</td><td><span className="nfl-rank-pill">#{row.defenseRank}/{row.total} · {row.tier}</span></td></tr>)}</tbody></table>{!rankedDefenses.length&&<div className="nfl-empty">No verified defensive allowance sample is available for this position and market.</div>}</div>
    </section>}
    </ResearchWorkspace>
  </div>;
}
