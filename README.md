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
- **FanDuel alternate odds:** `scripts/refresh_odds.py` writes `data/odds.json`. The Odds API key is read only by GitHub Actions and is never embedded in browser JavaScript.
- **BallDontLie:** optional Vercel serverless proxy at `api/balldontlie.js`. The key stays server-side. ESPN remains the fallback. Stats endpoint access depends on the provider plan.
- **Hit rates:** calculated from stored player game logs against the exact line entered. Pushes are excluded from the denominator; missing games are not estimated.

The app keeps PTS, REB and AST separate. It does not offer PRA, unders or 3-point markets.

## GitHub Pages

1. Open **Settings → Pages** in the GitHub repository.
2. Under **Build and deployment → Source**, select **GitHub Actions** (not Deploy from a branch).
3. Save. `.github/workflows/deploy-pages.yml` builds `dist/` and publishes it.
4. Vite is configured for the repository path `/SmartProps/`.

If Pages remains configured to deploy from the `main` branch, GitHub's automatic Pages build can conflict with the Actions deployment.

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
- Current defense rows are team-level recent box-score summaries, not true defense-vs-position (DvP).
- No proprietary competitor code, feeds or models are copied.
- Odds are not guaranteed for every player, game or market.
- Hit rates describe historical samples, not predictions or guarantees.
