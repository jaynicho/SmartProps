import { copyFile, mkdir, access } from "node:fs/promises";
import { constants } from "node:fs";

await mkdir("public/data", { recursive: true });

for (const name of ["nba.json", "odds.json", "shotcharts.json"]) {
  const source = `data/${name}`;
  try {
    await access(source, constants.R_OK);
    await copyFile(source, `public/data/${name}`);
    console.log(`Copied ${source} to public/data/${name}`);
  } catch {
    console.warn(`No ${source} found; app will handle missing data.`);
  }
}
