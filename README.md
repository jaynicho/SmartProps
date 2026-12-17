# SmartProp

React + Vite rebuild of SmartProp. The existing free ESPN collector remains the primary NBA data source.

## Local setup

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. Production build:

```bash
npm run build
npm run preview
```

The `prebuild` script copies `data/nba.json` into `public/data/nba.json`. Keep the existing Python collector and snapshot.

## Data architecture

- **ESPN snapshot:** schedule, teams, current rosters, injuries, team-level recent defense and season player game logs. Refreshed by `.github/workflows/refresh-nba-data.yml`.
- **Position defense (DvP):** built from the NBA's official season schedule and per-game CDN box scores, relayed through the existing Cloudflare Worker because GitHub-hosted runners receive HTTP 403 from the NBA CDN directly. SmartProps uses the official NBA box score's PG/SG/SF/PF/C starting-lineup slot. The feed assigns these slots to the five starters only; non-starters have no position slot and are excluded rather than assigned a current roster position. A player is matched to a DvP slot only when that same official slot appears in at least three of their last five games played with their current team, and the latest appearance is no more than 14 days old. This is starter-slot DvP, not every player matchup or full-rotation position DvP. Rank bands are fixed: #1–#10 tough, #11–#20 neutral, #21–#30 soft. A rank is published only when all 30 teams have complete scheduled-game coverage for the requested window and meet the stat sample minimum (L10 8, L20 15, season 20). Missing games suppress ranks; ESPN is not used as a silent DvP fallback.
- **FanDuel alternate odds:** `scripts/refresh_odds.py` writes `data/odds.json`. The Odds API key is read only by GitHub Actions and is never embedded in browser JavaScript.
- **BallDontLie:** optional Vercel serverless proxy at `api/balldontlie.js`. The key stays server-side. ESPN remains the fallback. Stats endpoint access depends on the provider plan.
- **Hit rates:** calculated from stored player game logs against the exact line entered. Pushes are excluded from the denominator; missing games are not estimated.

The app keeps PTS, REB and AST separate. It does not offer PRA, unders or 3-point markets.

## Publishing status

SmartProp is being kept private while it is under development. The Pages deployment workflow is manual-only and is not triggered by normal pushes or data refreshes. Do not enable a public Pages deployment until the site is finished and you explicitly decide to publish it.

The CI workflow runs tests and builds the site but does not deploy it.

## Optional FanDuel odds feed

1. Obtain a key from The Odds API.
2. Open **Settings → Secrets and variables → Actions → New repository secret**.
3. Name it `ODDS_API_KEY` and paste the key as its value.
4. Open **Actions → Refresh FanDuel odds → Run workflow**.

The collector requests NBA alternate points, rebounds and assists from FanDuel for up to eight upcoming events. Availability depends on provider coverage, region, account plan and event. Only returned lines are displayed. Check API quota before frequent refreshes.

## Vercel / BallDontLie

1. Import the repository into Vercel and use `npm run build` with output directory `dist`.
2. Add `BALLDONTLIE_API_KEY` under Vercel Project → Settings → Environment Variables. Do not prefix it with `VITE_`.
3. Deploy. Vercel exposes `api/balldontlie.js` as a serverless function.
4. In Player Trends or Matchup Lab, use **Cross-check BDL** to query the secure function. The stats endpoint may require a paid BallDontLie plan.

GitHub Pages is static and cannot run this serverless function. On GitHub Pages, ESPN remains primary and the BDL cross-check is unavailable.

## Data limitations

- ESPN endpoints are unofficial public endpoints and may change.
- Team-defense rows are recent team-level box-score summaries. The separate position-defense feed is based on broad G/F/C groups only and must not be described as five-position DvP.
- No proprietary competitor code, feeds or models are copied.
- Odds are not guaranteed for every player, game or market.
- Hit rates describe historical samples, not predictions or guarantees.
