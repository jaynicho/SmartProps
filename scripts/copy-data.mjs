import { copyFile, mkdir, access } from "node:fs/promises";
import { constants } from "node:fs";

await mkdir("public/data", { recursive: true });

// Keep every frontend data dependency in the public build output.
// Generated ESPN zone and rebound/assist data must be copied here or
// GitHub Pages will return 404 for browser requests.
for (const name of [
  "nba.json",
  "odds.json",
  "shotcharts.json",
  "zone_defense.json",
  "player_zone_profiles.json",
  "rebound_assist_events.json",
]) {
  const source = `data/${name}`;
  try {
    await access(source, constants.R_OK);
    await copyFile(source, `public/data/${name}`);
    console.log(`Copied ${source} to public/data/${name}`);
  } catch {
    console.warn(`No ${source} found; app will handle missing data.`);
  }
}
