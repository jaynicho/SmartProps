import fs from "node:fs/promises";
import path from "node:path";

const SITE = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";
const OUT = path.join(process.cwd(), "public", "data", "nfl-analytics.json");
const YEAR = Number(process.env.NFL_SEASON || (new Date().getUTCMonth() >= 7 ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1));
const WEEKS = 18;
const CONCURRENCY = 5;

const num = value => {
  if (value === undefined || value === null || value === "" || value === "--") return null;
  const parsed = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
};
const first = (object, keys) => {
  for (const key of keys) if (object[key] !== undefined && object[key] !== null) return object[key];
  return null;
};
const statKey = label => String(label || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const teamInfo = t => ({ id: String(t?.id || ""), name: t?.displayName || t?.name || "", abbreviation: t?.abbreviation || "" });

async function getJson(url) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "SmartProps-free-NFL-data/1.0" } });
      if (!response.ok) throw new Error("ESPN NFL request failed: HTTP " + response.status + " (" + url + ")");
      return await response.json();
    } catch (error) {
      last = error;
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw last;
}

export function parseNFLBoxscore(summary, game, positionByPlayer = new Map()) {
  const rows = [];
  const groups = summary?.boxscore?.players || [];
  const competitors = game?.competitors || [];
  for (const group of groups) {
    const team = teamInfo(group.team);
    const competitor = competitors.find(c => String(c.team?.id || "") === team.id);
    for (const category of group.statistics || []) {
      const categoryName = String(category.name || category.displayName || "").toLowerCase();
      const labels = category.labels || category.keys || [];
      for (const entry of category.athletes || []) {
        const athlete = entry.athlete || {};
        const raw = entry.stats || [];
        const values = {};
        if (Array.isArray(raw)) labels.forEach((label, index) => { values[statKey(label)] = raw[index]; });
        else if (raw && typeof raw === "object") Object.assign(values, Object.fromEntries(Object.entries(raw).map(([k,v]) => [statKey(k),v])));
        const get = (...keys) => num(first(values, keys.map(statKey)));
        const completionAttempt = first(values, ["catt", "cmpatt", "completionsattempts"]);
        const completionAttemptMatch = typeof completionAttempt === "string" ? completionAttempt.match(/(\d+)\s*\/\s*(\d+)/) : null;
        const passAttempts = get("ATT") ?? (completionAttemptMatch ? Number(completionAttemptMatch[2]) : null);
        const passCompletions = get("CMP", "COMP") ?? (completionAttemptMatch ? Number(completionAttemptMatch[1]) : null);
        const position = athlete.position?.abbreviation || athlete.position?.name || athlete.position || positionByPlayer.get(String(athlete.id || "")) || "";
        const row = {
          playerId: String(athlete.id || ""), player: athlete.displayName || athlete.fullName || athlete.name || "",
          position: String(position).toUpperCase(), team: team.name, teamId: team.id, teamAbbreviation: team.abbreviation,
          opponent: competitor?.opponent?.name || competitor?.opponent?.displayName || "", opponentId: String(competitor?.opponent?.id || ""),
          gameId: String(game.id), gameDate: game.date || null, gameStatus: game.status || "",
          passingYards: null, passingTD: null, interceptions: null, completions: null, attempts: null,
          rushingYards: null, rushingAttempts: null, rushingTD: null,
          receivingYards: null, receptions: null, targets: null, receivingTD: null
        };
        if (categoryName.includes("pass")) Object.assign(row, {
          passingYards: get("YDS","YDS"), passingTD: get("TD"), interceptions: get("INT"),
          completions: passCompletions, attempts: passAttempts
        });
        if (categoryName.includes("rush")) Object.assign(row, {
          rushingYards: get("YDS"), rushingAttempts: get("CAR","ATT"), rushingTD: get("TD")
        });
        if (categoryName.includes("receiv")) Object.assign(row, {
          receivingYards: get("YDS"), receptions: get("REC"), targets: get("TGTS","TGT"), receivingTD: get("TD")
        });
        if (row.playerId && row.player && ["QB","RB","FB","WR","TE"].includes(row.position)) {
          const existing = rows.find(x => x.playerId === row.playerId && x.gameId === row.gameId);
          if (existing) {
            for (const key of ["passingYards","passingTD","interceptions","completions","attempts","rushingYards","rushingAttempts","rushingTD","receivingYards","receptions","targets","receivingTD"]) if (row[key] !== null) existing[key] = row[key];
          } else rows.push(row);
        }
      }
    }
  }
  return rows;
}

function parseNFLDepthChart(payload) {
  const units = payload?.depthCharts || payload?.depthchart || payload?.depthChart || [];
  const unitList = Array.isArray(units) ? units : Object.values(units || {});
  const byPosition = new Map();
  for (const unit of unitList) {
    const positions = unit?.positions || {};
    for (const [key, value] of Object.entries(positions)) {
      const position = String(value?.position?.abbreviation || value?.position?.name || key).toUpperCase();
      const athletes = value?.athletes || value?.items || [];
      const ranked = athletes.map((entry, index) => {
        const athlete = entry?.athlete || entry?.player || entry || {};
        return { id: String(athlete.id || ""), name: athlete.displayName || athlete.fullName || athlete.name || "", rank: Number(entry?.rank ?? entry?.depth ?? index + 1), position };
      }).filter(player => player.name).sort((a,b) => a.rank-b.rank);
      if (ranked.length) byPosition.set(position, ranked);
    }
  }
  const get = (...keys) => keys.map(key => byPosition.get(key)).find(list => list?.length) || [];
  const qb = get("QB","QUARTERBACK").slice(0,1);
  const rb = get("RB","HB","RUNNING BACK").slice(0,1);
  const te = get("TE","TIGHT END").slice(0,1);
  const wr = get("WR","WIDE RECEIVER").slice(0,2);
  const fb = get("FB","FULLBACK").slice(0,1);
  return [...qb,...rb,...wr,...te,...fb].map(player => ({ ...player, label: player.position + (player.position === "WR" ? String(player.rank) : "1") }));
}

function summarizeGames(games) {
  const keys = ["passingYards","rushingYards","rushingAttempts","receivingYards","receptions","targets","passingTD","rushingTD","receivingTD","targetShare","touchShare"];
  const result = {};
  for (const key of keys) {
    const values = games.map(g => g[key]).filter(Number.isFinite);
    const average = values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
    const precision = key === "targetShare" || key === "touchShare" ? 4 : 2;
    result[key] = average === null ? null : Number(average.toFixed(precision));
  }
  result.gamesPlayed = games.length;
  return result;
}

export function buildNFLAnalytics(games, meta = {}, slateGames = [], prior = {}) {
  const season = Number(meta.season ?? YEAR);
  // Derive per-game opportunity shares from ESPN box-score counts, then average the last three games.
  // WR/TE: player targets divided by all recorded team targets. RB/FB: player carries + receptions divided by team carries + receptions.
  const teamGameTotals = new Map();
  for (const game of games) {
    const key = String(game.teamId) + "|" + String(game.gameId);
    if (!teamGameTotals.has(key)) teamGameTotals.set(key, { targets: 0, targetRows: 0, touches: 0, touchRows: 0 });
    const totals = teamGameTotals.get(key);
    if (Number.isFinite(game.targets)) { totals.targets += game.targets; totals.targetRows++; }
    const hasRush = Number.isFinite(game.rushingAttempts), hasRec = Number.isFinite(game.receptions);
    if (hasRush || hasRec) { totals.touches += (hasRush ? game.rushingAttempts : 0) + (hasRec ? game.receptions : 0); totals.touchRows++; }
  }
  const enrichedGames = games.map(game => {
    const totals = teamGameTotals.get(String(game.teamId) + "|" + String(game.gameId)) || {};
    const next = { ...game };
    if (Number.isFinite(game.targets) && totals.targets > 0) next.targetShare = game.targets / totals.targets;
    if ((Number.isFinite(game.rushingAttempts) || Number.isFinite(game.receptions)) && totals.touches > 0) {
      next.touchShare = ((Number.isFinite(game.rushingAttempts) ? game.rushingAttempts : 0) + (Number.isFinite(game.receptions) ? game.receptions : 0)) / totals.touches;
    }
    return next;
  });
  const byPlayer = new Map();
  for (const game of enrichedGames) {
    const key = String(game.playerId);
    if (!byPlayer.has(key)) byPlayer.set(key, []);
    byPlayer.get(key).push(game);
  }
  const players = [];
  for (const [playerId, rows] of byPlayer) {
    rows.sort((a,b) => String(b.gameDate).localeCompare(String(a.gameDate)));
    const latest = rows[0];
    const windows = {};
    for (const n of [3,5,10,15,20]) windows["L"+n] = summarizeGames(rows.slice(0,n));
    players.push({
      playerId, player: latest.player, position: latest.position, team: latest.team, teamId: latest.teamId, teamAbbreviation: latest.teamAbbreviation,
      opponent: latest.opponent, games: rows, historicalGames: prior[playerId] || [], season: summarizeGames(rows), windows
    });
  }
  players.sort((a,b) => a.player.localeCompare(b.player));
  const defenseMap = new Map();
  for (const game of games) {
    const key = game.opponentId + "|" + game.position;
    if (!defenseMap.has(key)) defenseMap.set(key, { team: game.opponent, teamId: game.opponentId, position: game.position, games: [] });
    defenseMap.get(key).games.push(game);
  }
  const defenses = [...defenseMap.values()].map(group => {
    const byGame = new Map();
    for (const row of group.games) {
      if (!byGame.has(row.gameId)) byGame.set(row.gameId, { gameId: row.gameId, gameDate: row.gameDate, passingYards: null, rushingYards: null, rushingAttempts: null, receivingYards: null, receptions: null, targets: null, passingTD: null, rushingTD: null, receivingTD: null });
      const game = byGame.get(row.gameId);
      for (const key of ["passingYards","rushingYards","rushingAttempts","receivingYards","receptions","targets","passingTD","rushingTD","receivingTD"]) {
        if (row[key] !== null && row[key] !== undefined) game[key] = (game[key] ?? 0) + row[key];
      }
    }
    const gameRows = [...byGame.values()].sort((a,b) => String(b.gameDate||"").localeCompare(String(a.gameDate||"")));
    const aggregate = summarizeGames(gameRows);
    const windows = { L10: summarizeGames(gameRows.slice(0,10)), L20: summarizeGames(gameRows.slice(0,20)), Season: aggregate };
    return { team: group.team, teamId: group.teamId, position: group.position, playerGames: group.games.length, ...aggregate, windows };
  });
  return {
    schemaVersion: 1,
    meta: { sport: "NFL", season, priorSeason: season - 1, source: "ESPN public NFL game summaries", generatedAt: new Date().toISOString(),
      completedGames: new Set(games.map(g=>g.gameId)).size, playerGameRows: games.length, playerCount: players.length,
      propsLinesStatus: "unavailable", depthChartsStatus: "ESPN public team depth charts", limitations: "Historical player game logs and opponent-position allowances; projected starters are based on ESPN team depth-chart rank and are not official game-day confirmations. No verified FanDuel player prop lines are included.", ...meta },
    priorSeasonGames: prior, players, defenses, slateGames
  };
}

async function mapLimit(items, limit, worker) {
  const output = new Array(items.length);
  let cursor = 0;
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, async () => {
    while (cursor < items.length) { const index = cursor++; output[index] = await worker(items[index], index); }
  }));
  return output;
}

async function getNFLGameOdds(eventId, homeTeam, awayTeam) {
  const url = "https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/" +
    encodeURIComponent(eventId) + "/competitions/" + encodeURIComponent(eventId) + "/odds?limit=100";
  try {
    const payload = await getJson(url);
    const providers = (payload.items || []).filter(item =>
      item?.provider?.name &&
      Number(item.provider.priority || 0) > 0 &&
      Number.isFinite(Number(item.overUnder)) &&
      item.awayTeamOdds && item.homeTeamOdds
    );
    const sportsbookNames = /fanduel|draftkings|caesars|betmgm|espn bet|bet365|pointsbet|wynnbet|fanatics|hard rock|betrivers/i;
    const ranked = providers.sort((a, b) => {
      const af = /fanduel/i.test(a.provider.name) ? 0 : sportsbookNames.test(a.provider.name) ? 1 : 2;
      const bf = /fanduel/i.test(b.provider.name) ? 0 : sportsbookNames.test(b.provider.name) ? 1 : 2;
      return af - bf || Number(a.provider.priority || 999) - Number(b.provider.priority || 999);
    });
    const selected = ranked.find(item => sportsbookNames.test(item.provider.name)) || ranked[0];
    if (!selected) return null;
    const details = String(selected.details || "");
    const spreadMatch = details.match(/([A-Z]{2,4})\s+([+-]\d+(?:\.\d+)?)/);
    const spreadTeam = spreadMatch?.[1] || "";
    const spreadValue = spreadMatch ? Number(spreadMatch[2]) : null;
    const homeAbbr = String(homeTeam?.abbreviation || "").toUpperCase();
    const awayAbbr = String(awayTeam?.abbreviation || "").toUpperCase();
    let homeSpread = null, awaySpread = null;
    if (spreadValue !== null && spreadTeam === homeAbbr) {
      homeSpread = spreadValue; awaySpread = -spreadValue;
    } else if (spreadValue !== null && spreadTeam === awayAbbr) {
      awaySpread = spreadValue; homeSpread = -spreadValue;
    }
    const asNumber = value => value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
    return {
      homeSpread, awaySpread,
      homeMoneyline: asNumber(selected.homeTeamOdds.moneyLine),
      awayMoneyline: asNumber(selected.awayTeamOdds.moneyLine),
      total: asNumber(selected.overUnder),
      sportsbook: selected.provider.name,
      source: "ESPN public odds feed",
      updatedAt: selected.lastUpdated || selected.provider?.lastUpdated || new Date().toISOString(),
      details: details || null
    };
  } catch (error) {
    console.warn("NFL game odds unavailable for event", eventId, error.message);
    return null;
  }
}

export async function syncNFLAnalytics({ season = YEAR, output = OUT } = {}) {
  const boards = await Promise.all(Array.from({length: WEEKS}, (_, i) =>
    getJson(SITE + "/scoreboard?seasontype=2&week=" + (i + 1) + "&limit=100&season=" + season)
  ));
  const events = [...new Map(boards.flatMap(x => x.events || []).map(e => [String(e.id), e])).values()];
  console.log("NFL ESPN diagnostic:", JSON.stringify({ season, boardCount: boards.length, eventCounts: boards.map(x => (x.events || []).length), sampleBoardKeys: Object.keys(boards[0] || {}), sampleEvent: events[0] ? { id: events[0].id, date: events[0].date, status: events[0].status, season: events[0].season, week: events[0].week } : null }));
  const completed = events.filter(e => e.status?.type?.completed === true);
  const teamIds = [...new Set(completed.flatMap(event => (event.competitions?.[0]?.competitors || []).map(c => String(c.team?.id || "")).filter(Boolean)))];
  const rosterResults = await mapLimit(teamIds, CONCURRENCY, teamId => getJson(SITE + "/teams/" + teamId + "/roster?season=" + season));
  const positionByPlayer = new Map();
  const currentRosterPlayerIds = new Set();
  for (const roster of rosterResults) {
    for (const group of roster.athletes || []) {
      for (const athlete of group.items || []) {
        const position = athlete.position?.abbreviation || athlete.position?.name || "";
        if (athlete.id) currentRosterPlayerIds.add(String(athlete.id));
        if (athlete.id && position) positionByPlayer.set(String(athlete.id), String(position).toUpperCase());
      }
    }
  }
  console.log("NFL roster positions loaded:", positionByPlayer.size, "players across", teamIds.length, "teams.");
  const depthChartResults = await mapLimit(teamIds, CONCURRENCY, async id => {
    try { return [id, parseNFLDepthChart(await getJson(SITE + "/teams/" + id + "/depthcharts"))]; }
    catch (error) { console.warn("NFL depth chart unavailable for team", id, error.message); return [id, []]; }
  });
  const depthChartsByTeam = new Map(depthChartResults);
  const games = await mapLimit(completed, CONCURRENCY, async event => {
    const summary = await getJson(SITE + "/summary?event=" + encodeURIComponent(event.id));
    const competition = event.competitions?.[0];
    const competitors = (competition?.competitors || []).map(c => ({
      team: teamInfo(c.team), opponent: teamInfo((competition?.competitors || []).find(o => o.id !== c.id)?.team)
    }));
    const game = { id: String(event.id), date: event.date, status: event.status?.type?.detail || "", competitors: competitors.map(c => ({team:c.team,opponent:c.opponent})) };
    return parseNFLBoxscore(summary, game, positionByPlayer);
  });
  // Keep prior-season logs separate from current-season form and defense rankings.
  // Reuse the previous snapshot after the first successful historical backfill.
  let prior = {};
  try {
    const saved = JSON.parse(await fs.promises.readFile(output, "utf8"));
    if (Number(saved.meta?.priorSeason) === season - 1 && saved.priorSeasonGames) prior = saved.priorSeasonGames;
  } catch {}
  if (!Object.keys(prior).length) {
    const priorBoards = await Promise.all(Array.from({length: WEEKS}, (_, i) =>
      getJson(SITE + "/scoreboard?seasontype=2&week=" + (i + 1) + "&limit=100&season=" + (season - 1))
    ));
    const priorEvents = [...new Map(priorBoards.flatMap(b => b.events || []).filter(e => e.status?.type?.completed === true).map(e => [String(e.id), e])).values()];
    const priorRows = await mapLimit(priorEvents, CONCURRENCY, async event => {
      const summary = await getJson(SITE + "/summary?event=" + encodeURIComponent(event.id));
      const cs = event.competitions?.[0]?.competitors || [];
      const competitors = cs.map(c => ({team:teamInfo(c.team), opponent:teamInfo(cs.find(o => String(o.id) !== String(c.id))?.team)}));
      return parseNFLBoxscore(summary, {id:String(event.id), date:event.date, status:event.status?.type?.detail || "", competitors}, positionByPlayer);
    });
    for (const row of priorRows.flat()) (prior[row.playerId] ||= []).push(row);
  }
  const rows = games.flat();
  if (!completed.length || !rows.length) throw new Error("NFL analytics validation failed: ESPN returned no completed games or no parsed player statistics. Existing output was preserved.");
  const weekByEvent = new Map(boards.flatMap((board, i) => (board.events || []).map(event => [String(event.id), i + 1])));
  const slateGames = events.map(event => {
    const competition = event.competitions?.[0] || {};
    const competitors = competition.competitors || [];
    const mapTeam = competitor => ({
      id: String(competitor.team?.id || ""),
      name: competitor.team?.displayName || competitor.team?.name || "",
      abbreviation: competitor.team?.abbreviation || "",
      homeAway: competitor.homeAway || "",
      score: competitor.score ?? null,
      record: (competitor.records || []).find(record => record.type === "total")?.summary || competitor.records?.[0]?.summary || ""
    });
    const status = event.status?.type || {};
    return {
      id: String(event.id), date: event.date || null, week: weekByEvent.get(String(event.id)) ?? null,
      name: event.name || event.shortName || "",
      status: status.detail || status.description || "Scheduled",
      statusState: status.state || "pre",
      completed: status.completed === true,
      homeTeam: mapTeam(competitors.find(team => team.homeAway === "home") || {}),
      awayTeam: mapTeam(competitors.find(team => team.homeAway === "away") || {}),
      venue: competition.venue?.fullName || "",
      broadcast: (competition.broadcasts || []).flatMap(item => item.names || []).filter(Boolean),
      expectedStarters: {
        away: depthChartsByTeam.get(String(competitors.find(team => team.homeAway === "away")?.team?.id || "")) || [],
        home: depthChartsByTeam.get(String(competitors.find(team => team.homeAway === "home")?.team?.id || "")) || []
      },
      depthChartSource: "ESPN team depth charts",
      depthChartUpdatedAt: new Date().toISOString()
    };
  });
  const oddsTargets = slateGames
    .filter(game => !game.completed && game.statusState !== "post" && game.date && (game.statusState === "in" || new Date(game.date).getTime() >= Date.now()))
    .sort((a, b) => new Date(a.date) - new Date(b.date))
    .slice(0, 20);
  const oddsResults = await mapLimit(oddsTargets, CONCURRENCY, async game =>
    [String(game.id), await getNFLGameOdds(game.id, game.homeTeam, game.awayTeam)]
  );
  const oddsByGame = new Map(oddsResults);
  for (const game of slateGames) game.odds = oddsByGame.get(String(game.id)) || null;
  const oddsCoverage = oddsTargets.filter(game => oddsByGame.get(String(game.id))).length;
  console.log("NFL game odds:", oddsCoverage, "of", slateGames.length, "games have verified sportsbook markets.");

  const data = buildNFLAnalytics(rows, {
    season, scheduledGames: events.length,
    gameOddsSource: "ESPN public odds feed",
    gameOddsCoverage: oddsCoverage,
    gameOddsUpdatedAt: new Date().toISOString(),
    currentRosterPlayerIds: [...currentRosterPlayerIds],
    currentRosterUpdatedAt: new Date().toISOString()
  }, slateGames, prior);
  if (data.players.length < 10 || data.meta.completedGames < 5) throw new Error("NFL analytics validation failed: insufficient player/game coverage. Existing output was preserved.");
  await fs.mkdir(path.dirname(output), { recursive: true });
  const temp = output + ".tmp";
  await fs.writeFile(temp, JSON.stringify(data, null, 2) + "\n");
  await fs.rename(temp, output);
  console.log("NFL analytics saved: " + data.meta.playerCount + " players, " + data.meta.completedGames + " games, " + data.meta.playerGameRows + " player-game rows.");
  return data;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  syncNFLAnalytics().catch(error => { console.error(error); process.exitCode = 1; });
}
