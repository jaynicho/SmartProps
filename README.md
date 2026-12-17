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
- **Position defense (DvP):** opponent production is grouped by ESPN's broad G/F/C roster labels from recorded season game logs, with L5/L10/L20 and season samples. Rank bands are fixed: #1–#10 tough, #11–#20 neutral, #21–#30 soft. A rank is published only when all 30 NBA teams have at least 8 L10, 15 L20, or 20 season stat samples for that position/stat. Partial league rankings are withheld, never stretched to a 30-team scale. This free feed is unofficial and currently supports broad G/F/C groups, not five-position PG/SG/SF/PF/C DvP.
- **Higher-quality DvP upgrade path:** NBA.com Stats BoxScoreTraditionalV3 provides per-game player positions alongside points, rebounds, assists and other box-score stats. It is the preferred target for a future five-position DvP collector, with ESPN retained as a free fallback. It will not become the primary feed until automated collection is reliable and passes full 30-team coverage checks.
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
