import fs from "node:fs/promises";
import path from "node:path";

const FEED = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries";
const OUTPUT = path.join(process.cwd(), "public", "data", "nfl-injuries.json");

async function getJson(url) {
  const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "SmartProps-free-NFL-availability/1.0" } });
  if (!response.ok) throw new Error("ESPN NFL injury feed failed: HTTP " + response.status);
  return response.json();
}

function statusText(entry) {
  const values = [
    entry?.status,
    entry?.status?.description,
    entry?.status?.name,
    entry?.status?.type?.description,
    entry?.status?.type?.name,
    entry?.availability,
    entry?.injuryStatus,
    entry?.fantasyStatus?.description,
    entry?.details?.fantasyStatus?.description
  ];
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (value && typeof value === "object") {
      for (const nested of [value.description, value.name, value.abbreviation]) {
        if (typeof nested === "string" && nested.trim()) return nested.trim();
      }
    }
  }
  return "";
}

function athleteId(entry, athlete) {
  const direct = athlete?.id || entry?.athleteId || entry?.playerId || entry?.id;
  if (direct && /^\\d+$/.test(String(direct))) return String(direct);
  const ref = athlete?.$ref || entry?.athlete?.$ref || "";
  return String(ref).match(/athletes\\/(\\d+)/)?.[1] || "";
}

function collectInjuries(value, output, seen = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) collectInjuries(item, output, seen);
    return;
  }
  if (!value || typeof value !== "object") return;

  const athlete = value.athlete || value.player || value.athleteDetails || null;
  if (athlete && typeof athlete === "object") {
    const playerId = athleteId(value, athlete);
    const status = statusText(value);
    const player = athlete.displayName || athlete.fullName || athlete.name || value.displayName || "";
    if (playerId && status && player) {
      const key = playerId + "|" + status;
      if (!seen.has(key)) {
        seen.add(key);
        output.push({
          playerId,
          player,
          status,
          injury: value.type?.description || value.injury?.type?.description || value.details?.type || "",
          updatedAt: value.date || value.updated || value.lastUpdated || null
        });
      }
    }
  }
  for ( (const child of Object.values(value)) ) collectInjuries(child, output, seen);
}

export async function refreshNFLInjuries() {
  const payload = await getJson(FEED);
  const players = [];
  collectInjuries(payload, players);
  if (!players.length) {
    throw new Error("ESPN injury feed returned no identifiable player/status records. Existing injury snapshot was preserved.");
  }
  const data = {
    schemaVersion: 1,
    meta: {
      sport: "NFL",
      source: "ESPN public NFL league injury report",
      updatedAt: new Date().toISOString(),
      playerCount: players.length
    },
    players
  };
  await fs.mkdir(path.dirname(OUTPUT), { recursive: true });
  const temp = OUTPUT + ".tmp";
  await fs.writeFile(temp, JSON.stringify(data, null, 2) + "\\n");
  await fs.rename(temp, OUTPUT);
  console.log("NFL injury report saved:", players.length, "player statuses.");
  return data;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  refreshNFLInjuries().catch(error => { console.error(error); process.exitCode = 1; });
}
