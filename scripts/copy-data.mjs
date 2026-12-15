import { copyFile, mkdir, access } from "node:fs/promises";
import { constants } from "node:fs";
const source = "data/nba.json";
try {
  await access(source, constants.R_OK);
  await mkdir("public/data", { recursive: true });
  await copyFile(source, "public/data/nba.json");
  console.log("Copied ESPN snapshot to public/data/nba.json");
} catch {
  console.warn("No data/nba.json found; app will show data unavailable.");
}