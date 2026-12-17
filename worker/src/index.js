const API = "https://mcp.dunkapi.com/v1";
const SEASON = 2027;
const ALLOWED_ORIGIN = "https://jaynicho.github.io";

const json = (body, status = 200, origin = ALLOWED_ORIGIN) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  }
});

const normalize = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const teamAliases = { SA: "SAS", GS: "GSW", NO: "NOP", NY: "NYK", UTAH: "UTA", WSH: "WAS" };
async function dunkPost(tool, payload, env) {
  const response = await fetch(`${API}/${tool}`, {
    method: "POST",
    headers: { "x-api-key": env.DUNKAPI_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.error) {
    throw new Error(body.message || body.error || `DunkAPI ${tool} returned HTTP ${response.status}`);
  }
  return body.data ?? body;
}

async function playerChart(url, env) {
  const name = (url.searchParams.get("name") || "").trim();
  const season = Number(url.searchParams.get("season") || SEASON);
  if (!name || name.length > 100 || !Number.isInteger(season)) return json({ error: "A valid player name and season are required." }, 400);
  const key = `player:${season}:${normalize(name)}`;
  const cached = await env.SHOTCHART_CACHE.get(key, "json");
  if (cached) return json({ ...cached, cached: true });

  const found = await dunkPost("search_players", { name, limit: 10, league: "nba" }, env);
  const candidates = found.players || [];
  const exact = candidates.filter(p => normalize(p.name) === normalize(name));
  if (!exact.length) return json({ error: `No exact DunkAPI player match found for ${name}.` }, 404);
  exact.sort((a, b) => Number(b.last_season || 0) - Number(a.last_season || 0));
  const match = exact[0];
  const chart = await dunkPost("get_shot_chart", {
    player_id: String(match.player_id), season, season_type: "regular", include_shots: true, league: "nba"
  }, env);
  const result = { player_id: String(match.player_id), name: match.name || name, team: match.team || null, season, ...chart, source: "DunkAPI" };
  await env.SHOTCHART_CACHE.put(key, JSON.stringify(result));
  return json({ ...result, cached: false });
}

async function teamChart(url, env) {
  const raw = (url.searchParams.get("team") || "").trim().toUpperCase();
  const team = teamAliases[raw] || raw;
  const season = Number(url.searchParams.get("season") || SEASON);
  if (!/^[A-Z]{2,4}$/.test(team) || !Number.isInteger(season)) return json({ error: "A valid NBA team code and season are required." }, 400);
  const key = `team:${season}:${team}`;
  const cached = await env.SHOTCHART_CACHE.get(key, "json");
  if (cached) return json({ ...cached, cached: true });
  const chart = await dunkPost("get_shot_chart", {
    team, opponent: true, season, season_type: "regular", include_shots: true, league: "nba"
  }, env);
  const result = { team, season, opponent: true, ...chart, source: "DunkAPI" };
  await env.SHOTCHART_CACHE.put(key, JSON.stringify(result));
  return json({ ...result, cached: false });
}


const NBA_TEAMS = ["ATL","BOS","BKN","CHA","CHI","CLE","DAL","DEN","DET","GSW","HOU","IND","LAC","LAL","MEM","MIA","MIL","MIN","NOP","NYK","OKC","ORL","PHI","PHX","POR","SAC","SAS","TOR","UTA","WAS"];

async function leagueDefenseZones(url, env) {
  const season = Number(url.searchParams.get("season") || SEASON);
  if (!Number.isInteger(season) || season < 2000 || season > 2100) return json({ error: "A valid season is required." }, 400);
  const key = `league-defense-zones:${season}`;
  const cached = await env.SHOTCHART_CACHE.get(key, "json");
  if (cached) return json({ ...cached, cached: true });

  const teams = [];
  for (let i = 0; i < NBA_TEAMS.length; i += 5) {
    const batch = NBA_TEAMS.slice(i, i + 5);
    const results = await Promise.all(batch.map(async team => {
      const chart = await dunkPost("get_shot_chart", {
        team, opponent: true, season, season_type: "regular", include_shots: false, league: "nba"
      }, env);
      return { team, zones: (chart.zones || []).map(z => ({
        zone: String(z.zone || "").toLowerCase(),
        attempts: Number(z.attempts) || 0,
        made: Number(z.made) || 0,
        pct: Number.isFinite(Number(z.pct)) ? Number(z.pct) : null
      })) };
    }));
    teams.push(...results);
  }

  const zoneNames = [...new Set(teams.flatMap(t => t.zones.map(z => z.zone)))];
  const rankings = {};
  for (const zone of zoneNames) {
    const eligible = teams.map(t => {
      const z = t.zones.find(x => x.zone === zone);
      return z && z.attempts > 0 && z.pct !== null ? { team: t.team, attempts: z.attempts, made: z.made, pct: z.pct } : null;
    }).filter(Boolean).sort((a, b) => b.pct - a.pct);
    rankings[zone] = eligible.map((row, index) => ({ ...row, rank: index + 1 }));
  }
  const result = {
    season, season_type: "regular", source: "DunkAPI",
    teams_loaded: teams.length, teams_expected: NBA_TEAMS.length,
    ranking_method: "Opponent field-goal percentage allowed by zone; rank 1 allows the highest percentage.",
    minimum_attempts: 1,
    zones: rankings,
    updated_at: new Date().toISOString(),
    credits_estimated: NBA_TEAMS.length * 10
  };
  if (teams.length !== NBA_TEAMS.length) throw new Error("League defense refresh was incomplete; partial results were not cached.");
  await env.SHOTCHART_CACHE.put(key, JSON.stringify(result), { expirationTtl: 86400 });
  return json({ ...result, cached: false });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const corsOrigin = origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : "null";
    if (request.method === "OPTIONS") return new Response(null, {
      headers: { "Access-Control-Allow-Origin": corsOrigin, "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" }
    });
    if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "Origin not allowed." }, 403, "null");
    if (!env.SHOTCHART_CACHE) return json({ error: "Shot chart cache is not configured." }, 503, corsOrigin);
    const url = new URL(request.url);
    try {
      if (request.method !== "GET") return json({ error: "Method not allowed." }, 405, corsOrigin);
      if (!env.DUNKAPI_API_KEY) return json({ error: "DunkAPI key is not configured on the server." }, 503, corsOrigin);
      if (url.pathname === "/api/player-chart") return await playerChart(url, env);
      if (url.pathname === "/api/team-defense-chart") return await teamChart(url, env);
      if (url.pathname === "/api/league-defense-zones") return await leagueDefenseZones(url, env);
      return json({ error: "Not found." }, 404, corsOrigin);
    } catch (error) {
      return json({ error: error.message || "DunkAPI request failed." }, 502, corsOrigin);
    }
  }
};
