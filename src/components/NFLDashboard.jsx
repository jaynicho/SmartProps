import "./nfl-workspace.css";
import {ResearchCard, WorkspaceTabs, ResearchWorkspace} from "./SportWorkspace";
import NFLScoutingSheet from "./NFLScoutingSheet.jsx";
import { useEffect, useMemo, useState } from "react";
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
      .sp-nfl-home-v2 .nfl-studio-header{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;padding:22px;margin:12px 0 18px;background:linear-gradient(120deg,#eaf3ff,#f8fafc);border:1px solid #c9d9ed;border-radius:18px;color:#102b4e}
      .nfl-studio-kicker{font-size:11px;letter-spacing:.14em;font-weight:800;color:#35679d}
      .nfl-studio-header h1{font-size:clamp(28px,6vw,44px);line-height:1.1;margin:5px 0;color:#102b4e}
      .nfl-studio-header p{margin:4px 0;color:#405a75;font-size:14px}
      .nfl-studio-actions{display:flex;flex-wrap:wrap;gap:8px}
      .nfl-studio-actions button{background:white;border:1px solid #c5d5e8;border-radius:9px;color:#17477d;font-weight:700;padding:9px 12px}
      .sp-nfl-home-v2 .nfl-game-card{border:1px solid #cbd9e9;border-radius:16px;background:#fff;overflow:hidden;padding:14px;box-shadow:0 4px 16px #163b6310}
      .sp-nfl-home-v2 .nfl-matchup-title{background:linear-gradient(110deg,#edf4ff,#f8fafc);border:1px solid #dbe5f1;border-radius:12px;padding:12px;margin:8px 0 12px}
      .sp-nfl-home-v2 .nfl-team-prop-group{border:1px solid #d8e2ee;border-radius:12px;background:#f8fafc;padding:10px;margin:10px 0;min-width:0}
      .sp-nfl-home-v2 .nfl-card-lead{background:#fff;border:1px solid #cbdced;border-radius:10px;padding:12px;display:grid;gap:5px;color:#183452}
      .sp-nfl-home-v2 .nfl-card-lead>b{font-size:19px;color:#102b4e}
      .sp-nfl-home-v2 .nfl-prop-line{font-size:16px;font-weight:800;color:#1656a0}
      .sp-nfl-home-v2 .nfl-detail{margin:9px 0 0;border:1px solid #d6e1ed;border-radius:9px;background:white;padding:9px;min-width:0}
      .sp-nfl-home-v2 .nfl-detail summary{cursor:pointer;font-weight:750;color:#23517f;font-size:13px}
      .sp-nfl-home-v2 .nfl-detail[open] summary{margin-bottom:10px}
      .sp-nfl-home-v2 .nfl-market-head,.sp-nfl-home-v2 .nfl-market-team{display:grid;grid-template-columns:minmax(0,1fr) repeat(3,minmax(42px,.5fr));gap:5px;align-items:center}
      .sp-nfl-home-v2 .nfl-market-head{font-size:10px;color:#52677d;font-weight:800}
      .sp-nfl-home-v2 .nfl-market-team strong{font-size:13px;text-align:center;color:#173f69}
      .sp-nfl-home-v2 .nfl-game-grid{display:block}
      .sp-nfl-home-v2 .nfl-studio-teams{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}
      .sp-nfl-home-v2 .nfl-card-team-heading{display:flex;justify-content:space-between;align-items:center;gap:6px;margin:10px 0 6px}
      .sp-nfl-home-v2 .nfl-game-meta{display:flex;justify-content:space-between;align-items:center;color:#34536e;font-weight:750;font-size:12px}
      .sp-nfl-home-v2 .nfl-matchup-title b{justify-content:center}
      .sp-nfl-home-v2 .nfl-matchup-title small{display:block;text-align:center;margin-top:6px}
      .sp-nfl-home-v2 .nfl-game-picker button{transition:background .15s,border-color .15s;min-height:48px;touch-action:manipulation}
      .sp-nfl-home-v2,.sp-nfl-home-v2 *{box-sizing:border-box}
      .sp-nfl-home-v2 .nfl-section,.sp-nfl-home-v2 .nfl-game-card,.sp-nfl-home-v2 .nfl-game-grid{min-width:0;max-width:100%}
      .sp-nfl-home-v2 .nfl-team-open-profile{min-height:44px;touch-action:manipulation}
      @media(max-width:600px){.sp-nfl-home-v2 .nfl-game-picker{grid-template-columns:repeat(2,minmax(0,1fr))}.sp-nfl-home-v2 .nfl-game-picker button{padding:6px 4px!important;gap:5px!important}.sp-nfl-home-v2 .nfl-market-head,.sp-nfl-home-v2 .nfl-market-team{grid-template-columns:minmax(0,1fr) repeat(3,minmax(0,.5fr))}.sp-nfl-home-v2 .nfl-market-team strong{overflow-wrap:anywhere}.sp-nfl-home-v2 .nfl-section{padding-left:8px;padding-right:8px}}
      .sp-nfl-home-v2 .nfl-section-head h2{color:#102b4e}
      @media(max-width:700px){.sp-nfl-home-v2 .nfl-studio-teams{grid-template-columns:minmax(0,1fr);gap:2px}}
      .sp-nfl-home-v2 .nfl-game-picker{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,100px),1fr));gap:7px}
      @media(max-width:600px){.sp-nfl-home-v2 .nfl-game-card{padding:9px}.nfl-studio-header{padding:15px}.sp-nfl-home-v2 .nfl-team-prop-group{padding:8px}}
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
        // One primary eligible player per skill group; never promote an unqualified pool.
        const gameLeads=[away,home].map(team=>{
          const teamRows=gameRows.filter(row=>row.team===(team.abbreviation||team.name) && ["receivingYards","receptions","rushingYards"].includes(row.marketKey) && hasVerifiedFanDuelLine(row.fanDuelLine) && (row.qualified || row.fallbackEligible));
          const ranked=teamRows.slice().sort((a,b)=>Number(b.qualified)-Number(a.qualified) || b.fallbackScore-a.fallbackScore);
          const seenPlayers=new Set();
          return ranked.filter(row=>{const id=String(row.playerId);if(seenPlayers.has(id))return false;seenPlayers.add(id);return true;}).slice(0,4);
        });
        return <article className="nfl-game-card nfl-matchup-card sp-nfl-matchup sp-v2-game-card" key={game.id}>
          <div className="nfl-game-meta"><span>{timeFmt(game.date)} · {dateFmt(game.date)} · {game.venue||"Venue unavailable"}{game.broadcast?.length?" · "+game.broadcast.join(", "):""}</span></div>
          <div className="nfl-matchup-title"><b style={{display:"flex",alignItems:"center",gap:8}}><button type="button" className="nfl-team-open-profile" onClick={()=>{setSelectedProfileTeamId(String(away.id));window.scrollTo({top:0,behavior:"instant"});}}>{teamLogoUrl(away)&&<img src={teamLogoUrl(away)} alt="" style={{width:64,height:64,minWidth:64,objectFit:"contain"}} onError={e=>{e.currentTarget.style.display="none";}}/>}{away.abbreviation||away.name||"AWAY"}</button><span>@</span><button type="button" className="nfl-team-open-profile" onClick={()=>{setSelectedProfileTeamId(String(home.id));window.scrollTo({top:0,behavior:"instant"});}}>{teamLogoUrl(home)&&<img src={teamLogoUrl(home)} alt="" style={{width:64,height:64,minWidth:64,objectFit:"contain"}} onError={e=>{e.currentTarget.style.display="none";}}/>}{home.abbreviation||home.name||"HOME"}</button></b></div>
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
          <div className="nfl-matchup-team-toggle" role="group" aria-label="Matchup filters">{[{key:"Both",label:"Both Teams"},{key:away.abbreviation||"Away",label:(away.name||"Away")+" ("+(away.abbreviation||"—")+")"},{key:home.abbreviation||"Home",label:(home.name||"Home")+" ("+(home.abbreviation||"—")+")"},{key:"Intel",label:"Matchup Intel"}].map(option=><button type="button" key={option.key} aria-pressed={matchupTeamView===option.key} onClick={()=>setMatchupTeamView(option.key)}>{option.label}</button>)}</div>
          <div className="nfl-market-table"><div className="nfl-market-head"><span>TEAM</span><span>SPREAD</span><span>ML</span><span>TOTAL</span><span>IMPLIED</span></div>{[[away,true,awayImplied],[home,false,homeImplied]].map(([club,isAway,implied])=><div className="nfl-market-team" key={club.id}><b>{club.abbreviation||club.name}</b><span>{isAway?(markets?.awaySpread??"—"):(markets?.homeSpread??"—")}</span><span>{isAway?(markets?.awayMoneyline??"—"):(markets?.homeMoneyline??"—")}</span><span>{markets?.total?(isAway?"O ":"U ")+markets.total:"—"}</span><strong>{fmt(implied)} PTS</strong></div>)}</div>
          <div className="nfl-card-team-heading nfl-primary-opportunities-heading"><b>PRIMARY OPPORTUNITIES · BEST VALUE PROPS</b><label className="nfl-verified-toggle"><input type="checkbox" checked={pricedOnly} onChange={e=>setPricedOnly(e.target.checked)}/> Verified FanDuel only</label></div>
          <div className="nfl-studio-teams">
          {[away,home].map((team,index)=>{
            if(matchupTeamView==="Intel" || (matchupTeamView!=="Both" && matchupTeamView!==(index===0?(away.abbreviation||"Away"):(home.abbreviation||"Home")))) return null;
            const rows=gameLeads[index] || [];
            const isAway=index===0;
            return <div className="nfl-team-prop-group" key={team.id||team.abbreviation||team.name}>
              
              <div className="nfl-card-team-slot">
                
                {rows.length ? rows.map(row=>{const playerValues=row.recentGameValues||[];const line=Number(row.fanDuelLine?.line);const l5=lineHitSummary(playerValues.slice(0,5),line);const l10=lineHitSummary(playerValues.slice(0,10),line);const seasonHits=lineHitSummary(playerValues,line);const chartValues=playerValues.slice(0,5).reverse();const chartMax=Math.max(1,line,...chartValues);const lineTop=100-(line/chartMax*100);const openProfile=()=>{try{localStorage.setItem("smartprops-nfl-player",String(row.playerId));localStorage.setItem("smartprops-nfl-market",row.marketKey);localStorage.setItem("smartprops-nfl-team",String(team.id));}catch{}setSelectedProfileTeamId(String(team.id));window.scrollTo({top:0,behavior:"instant"});};return <article className="nfl-pro-opportunity" key={row.playerId+"-"+row.marketKey}><div className="nfl-pro-player-head"><img className="nfl-pro-player-avatar" src={"https://a.espncdn.com/i/headshots/nfl/players/full/"+row.playerId+".png"} alt="" onError={e=>{e.currentTarget.onerror=null;e.currentTarget.src=teamLogoUrl(team);}}/><div className="nfl-pro-player-identity"><b>{row.player}</b><small>{row.position==="FB"?"RB":row.position} · {row.team} vs {row.opponent}</small></div><span className="nfl-market-pill">{row.market}</span><span className="nfl-dvp-badge" data-tier={row.defenseRank>=21?"soft":row.defenseRank>=11?"neutral":"tough"}>DvP #{row.defenseRank}/32 · {row.defenseRank>=21?"SOFT":row.defenseRank>=11?"MODERATE":"TOUGH"}</span></div><div className="nfl-pro-main-row"><div className="nfl-pro-main-values"><span className="nfl-pro-line-pill">OVER {row.fanDuelLine.line} · {Number(row.fanDuelLine.odds)>0?"+":""}{row.fanDuelLine.odds} <small>FANDUEL</small></span><div className="nfl-pro-hit-rates">{l5&&<b>{l5.pct}% ({l5.hits}/{l5.total} L5)</b>}{l10&&<b>{l10.pct}% ({l10.hits}/{l10.total} L10)</b>}{seasonHits&&<b>{seasonHits.pct}% Season</b>}</div></div><div className="nfl-pro-chart" data-prop-line={row.fanDuelLine.line} role="img" aria-label={"Last five game values versus this FanDuel line of "+row.fanDuelLine.line}><div className="nfl-pro-chart-bars">{chartValues.map((value,i)=><span key={i} title={String(value)} data-hit={value>line?"hit":"miss"} style={{height:Math.max(5,value/chartMax*100)+"%"}}/>)}</div><span className="nfl-pro-chart-line" data-prop-line={row.fanDuelLine.line} title={"FanDuel line "+row.fanDuelLine.line} style={{top:lineTop+"%"}}/></div></div><div className="nfl-pro-usage">{(row.position==="RB"||row.position==="FB")?row.l3Share!==null&&<span>{row.l3Share.toFixed(1)}% Touch Share</span>:row.l3Share!==null&&<span>{row.l3Share.toFixed(1)}% Target Share</span>}{(row.position==="RB"||row.position==="FB")?<>{Number.isFinite(row.touchesPerGame)&&row.touchesPerGame>0&&<span>{fmt(row.touchesPerGame)} Touches/G</span>}{Number.isFinite(row.carriesPerGame)&&row.carriesPerGame>0&&<span>{fmt(row.carriesPerGame)} Rush/G</span>}</>:<>{Number.isFinite(row.targetsPerGame)&&row.targetsPerGame>0&&<span>{fmt(row.targetsPerGame)} Tgts/G</span>}{Number.isFinite(row.receptionsPerGame)&&row.receptionsPerGame>0&&<span>{fmt(row.receptionsPerGame)} Rec/G</span>}</>}</div><button type="button" className="nfl-pro-analyze" onClick={openProfile}>Tap to Analyze This Play →</button></article>;}) : <div className="nfl-card-unavailable">No eligible FanDuel Over at -200 or better is available.</div>}
              </div>
              <details className="nfl-detail"><summary>Defensive matchup · {((index===0?home:away).abbreviation)||"Opponent"}</summary><NFLTeamSoftSpots team={team} opponent={index===0?home:away} data={data} injuryData={injuryData} /></details>
            </div>;
          })}
          </div>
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
    <section className="nfl-section" aria-label="NFL player research" style={view==="props"?{background:"#f1f5f9",border:"1px solid #cbd5e1",borderRadius:16,padding:14}:undefined}>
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
          <div style={{display:"grid",gap:10,margin:"12px 0 16px",padding:14,border:"1px solid #cbd5e1",borderRadius:12,background:"#ffffff",color:"#1e293b"}}>
            <div style={{display:"grid",gap:8}}>
            <div style={{fontSize:11,fontWeight:800,letterSpacing:".09em",color:"#475569"}}>MATCHUP SELECTOR</div>
            <div style={{display:"flex",flexWrap:"wrap",gap:7}}>
              <button type="button" aria-pressed={researchGame==="All matchups"} onClick={()=>setResearchGame("All matchups")} style={{padding:"9px 12px",borderRadius:8,border:"1px solid #94a3b8",background:researchGame==="All matchups"?"#1d4ed8":"#fff",color:researchGame==="All matchups"?"#fff":"#334155",fontWeight:700}}>All matchups</button>
              {visibleGames.map(g=><button type="button" key={g.id} aria-pressed={researchGame===String(g.id)} onClick={()=>setResearchGame(String(g.id))} style={{display:"flex",alignItems:"center",gap:5,padding:"6px 9px",borderRadius:8,border:"1px solid #94a3b8",background:researchGame===String(g.id)?"#dbeafe":"#fff",color:"#1e3a5f",fontWeight:700}}>
                <img src={teamLogoUrl(g.awayTeam)} alt="" width="23" height="23" style={{objectFit:"contain"}}/>{g.awayTeam?.abbreviation} @ {g.homeTeam?.abbreviation}<img src={teamLogoUrl(g.homeTeam)} alt="" width="23" height="23" style={{objectFit:"contain"}}/>
              </button>)}
            </div></div>
            <label style={{display:"grid",gap:4,fontWeight:700,fontSize:13}}>Search player or team<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Player, team or opponent" style={{padding:10,border:"1px solid #94a3b8",borderRadius:8,background:"#fff",color:"#0f172a",fontSize:16}}/></label>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(125px,1fr))",gap:8}}>
              {[
                ["Position",position,setPosition,["All skill positions",...SKILL]],
                ["Market",researchMarket,setResearchMarket,["All markets",...MARKETS.map(m=>m.key)]],
                ["Team",researchTeam,setResearchTeam,["All teams",...teams]],
                ["Sort",researchSort,setResearchSort,["Matchup","L5 production","Defensive rank"]]
              ].map(([label,value,set,options])=><label key={label} style={{display:"grid",gap:4,fontSize:13,fontWeight:700}}>{label}<select value={value} onChange={e=>set(e.target.value)} style={{minWidth:0,width:"100%",padding:9,border:"1px solid #94a3b8",borderRadius:8,background:"#fff",color:"#0f172a",fontSize:14}}>{options.map(o=><option key={o} value={o}>{MARKETS.find(m=>m.key===o)?.label||o}</option>)}</select></label>)}
            </div>
            <label className="nfl-search-verified"><input type="checkbox" checked={pricedOnly} onChange={e=>setPricedOnly(e.target.checked)}/> Verified FanDuel lines only</label>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}><small>{filtered.length} active player markets · {effectiveFilter==="Next"?"Upcoming":"Today"}</small><button type="button" onClick={()=>{setQuery("");setResearchGame("All matchups");setPosition("All skill positions");setResearchMarket("All markets");setResearchTeam("All teams");setResearchSort("Matchup");setPricedOnly(true);}}>Reset filters</button></div>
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
