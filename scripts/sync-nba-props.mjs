import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const SOURCE_PATH = path.join(ROOT, "data", "nba.json");
const OUTPUT_PATH = path.join(ROOT, "public", "data", "nba-props.json");
const MAX_SOURCE_AGE_HOURS = Number(process.env.MAX_SOURCE_AGE_HOURS || 48);
const POSITIONS = new Set(["G", "F", "C"]);
const METRICS = ["points", "rebounds", "assists", "threes", "pts_ast", "pts_reb", "reb_ast", "pts_reb_ast", "steals", "blocks", "turnovers", "minutes"];

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function isoDate(value) {
  const ms = Date.parse(value || "");
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
function average(rows, key) {
  const values = rows.map(row => finite(row[key] ?? row.stats?.[key])).filter(v => v !== null);
  return values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2)) : null;
}
function split(rows) {
  const out = {};
  for (const window of [5, 10, 15, 20]) {
    const sample = rows.slice(0, window);
    out["L" + window] = {
      games: sample.length,
      ...Object.fromEntries(METRICS.map(metric => [metric, average(sample, metric)]))
    };
  }
  out.SEASON = {
    games: rows.length,
    ...Object.fromEntries(METRICS.map(metric => [metric, average(rows, metric)]))
  };
  return out;
}
function teamAbbrMap(rosters) {
  const map = new Map();
  for (const p of rosters) {
    if (p.team && p.team_abbreviation) map.set(String(p.team).toLowerCase(), String(p.team_abbreviation).toUpperCase());
  }
  return map;
}
function buildSchedule(scoreboard, abbrByName) {
  const byTeam = new Map();
  for (const event of [...(scoreboard?.events || [])].sort((a,b) => Date.parse(a.date || 0) - Date.parse(b.date || 0))) {
    const competitors = (event.competitions || []).flatMap(c => c.competitors || []);
    if (competitors.length !== 2) continue;
    const [a, b] = competitors;
    const aName = String(a.team || "");
    const bName = String(b.team || "");
    const aAbbr = abbrByName.get(aName.toLowerCase());
    const bAbbr = abbrByName.get(bName.toLowerCase());
    if (!aAbbr || !bAbbr) continue;
    if (!byTeam.has(aAbbr)) byTeam.set(aAbbr, { opponent: bAbbr, gameId: String(event.id || ""), gameDate: isoDate(event.date), homeAway: a.home_away || null });
    if (!byTeam.has(bAbbr)) byTeam.set(bAbbr, { opponent: aAbbr, gameId: String(event.id || ""), gameDate: isoDate(event.date), homeAway: b.home_away || null });
  }
  return byTeam;
}
function buildDvP(positionDefense) {
  const table = {};
  for (const row of positionDefense?.teams || []) {
    const position = String(row.position || "").toUpperCase();
    if (!POSITIONS.has(position)) continue;
    const team = String(row.team || "");
    table[position] ||= {};
    const metrics = {};
    for (const [metric, sourceMetric] of Object.entries({
      points: "points", rebounds: "rebounds", assists: "assists",
      steals: "steals", blocks: "blocks", turnovers: "turnovers"
    })) {
      const rank = finite(row[sourceMetric + "_allowed_rank_l10"]);
      const rankCount = finite(row[sourceMetric + "_allowed_rank_count_l10"]);
      metrics[metric] = {
        allowedPerGame: finite(row[sourceMetric + "_allowed_l10"]),
        sampleGames: finite(row[sourceMetric + "_games_l10"]),
        rank: rank !== null && rank >= 1 && rank <= 30 ? rank : null,
        rankCount: rankCount,
        tier: rank === null ? "UNAVAILABLE" : rank >= 21 ? "SOFT" : rank >= 11 ? "NEUTRAL" : "TOUGH"
      };
    }
    table[position][team] = { gamesSampled: finite(row.games_sampled), metrics };
  }
  return table;
}
function validateSnapshot(source, now = Date.now()) {
  if (!source || typeof source !== "object" || !source.feeds) throw new Error("NBA source snapshot is missing feeds.");
  const updated = Date.parse(source.updated_at || "");
  if (!Number.isFinite(updated)) throw new Error("NBA source updated_at is missing or invalid.");
  const ageHours = (now - updated) / 36e5;
  if (ageHours > MAX_SOURCE_AGE_HOURS) throw new Error("NBA source snapshot is stale (" + ageHours.toFixed(1) + " hours old).");
  const logs = source.feeds.season_gamelogs;
  if (!logs?.ok || !Array.isArray(logs.players) || logs.players.length === 0) throw new Error("Verified ESPN season game logs are unavailable.");
  if (!source.feeds.position_defense?.ok || !Array.isArray(source.feeds.position_defense.teams)) throw new Error("Verified ESPN position-defense feed is unavailable.");
  return { logs, ageHours };
}
export function normalizeSnapshot(source, now = Date.now()) {
  const { logs, ageHours } = validateSnapshot(source, now);
  const rosters = source.feeds.rosters?.players || [];
  const rosterById = new Map(rosters.map(p => [String(p.id), p]));
  const abbrByName = teamAbbrMap(rosters);
  const schedule = buildSchedule(source.feeds.scoreboard, abbrByName);
  const dvp = buildDvP(source.feeds.position_defense);

  const players = [];
  for (const raw of logs.players) {
    const playerId = String(raw.player_id || "");
    const roster = rosterById.get(playerId);
    const position = String(raw.position || roster?.position || "").toUpperCase();
    if (!playerId || !raw.player || !POSITIONS.has(position)) continue;
    const team = String(roster?.team_abbreviation || "");
    const games = (Array.isArray(raw.games) ? raw.games : []).map(g => ({
      gameId: String(g.game_id || ""),
      date: isoDate(g.date),
      opponent: String(g.opponent || ""),
      result: g.result ?? null,
      stats: Object.fromEntries(METRICS.map(metric => [metric, finite(g[metric])]))
    })).filter(g => g.gameId && g.date);
    const nextGame = schedule.get(team);
    const opponentName = nextGame
      ? (rosters.find(p => String(p.team_abbreviation).toUpperCase() === nextGame.opponent)?.team || null)
      : null;
    const opponentDvP = opponentName ? dvp[position]?.[opponentName] || null : null;
    players.push({
      playerId,
      name: raw.player,
      team,
      teamName: roster?.team || null,
      position,
      nextGame: nextGame ? { ...nextGame, opponentName } : null,
      matchup: opponentDvP ? { opponent: opponentName, positionGroup: position, dvp: opponentDvP } : null,
      splits: split(games),
      games: games.slice(0, 25),
      props: []
    });
  }
  players.sort((a, b) => a.name.localeCompare(b.name));
  const body = {
    schemaVersion: 1,
    meta: {
      sport: "NBA",
      source: "ESPN public Web API v3 + ESPN position-defense aggregation",
      sourceUpdatedAt: isoDate(source.updated_at),
      sourceAgeHours: Number(ageHours.toFixed(2)),
      season: logs.season ?? null,
      playerCount: players.length,
      gameLogCount: players.reduce((sum, p) => sum + p.games.length, 0),
      positionGranularity: "G/F/C only; PG/SG/SF/PF/C splits are not supplied by this source",
      propLinesStatus: "separate_verified_fanduel_feed",
      propLinesNote: "Verified FanDuel outcomes are joined from public/data/odds.json in the Daily Slate UI; this normalized ESPN file does not duplicate sportsbook lines.",
      dvpRanking: "#1 toughest (least allowed); #30 softest (most allowed)",
      slipRules: { oversOnly: true, noDuplicatePlayers: true, excludedMarkets: ["3pm"], minimumAmericanOdds: -200 }
    },
    schedule: source.feeds.scoreboard?.events || [],
    dvp,
    players,
    props: []
  };
  const canonical = JSON.stringify(body);
  body.meta.contentHash = crypto.createHash("sha256").update(canonical).digest("hex");
  return body;
}
export async function runSync() {
  const source = JSON.parse(await fs.readFile(SOURCE_PATH, "utf8"));
  const normalized = normalizeSnapshot(source);
  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  const next = JSON.stringify(normalized, null, 2) + "\n";
  let previous = "";
  try { previous = await fs.readFile(OUTPUT_PATH, "utf8"); } catch {}
  if (previous === next) {
    console.log("NBA normalized data unchanged; no file write required.");
    return { changed: false, players: normalized.players.length };
  }
  await fs.writeFile(OUTPUT_PATH, next, "utf8");
  console.log("Wrote normalized NBA data: " + normalized.players.length + " players; " + normalized.meta.gameLogCount + " recent game logs; verified prop lines: 0.");
  return { changed: true, players: normalized.players.length };
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  runSync().catch(error => { console.error(error); process.exitCode = 1; });
}
