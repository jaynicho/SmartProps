# SmartProp on-demand shot charts (Cloudflare Workers)

This Worker keeps the DunkAPI key off GitHub Pages and loads a player chart and the opposing team's defensive chart only when a player profile is opened.

## Cloudflare setup (Git-connected deployment)

The Worker is deployed from this repository using Cloudflare Workers Builds. The Wrangler configuration is `worker/wrangler.toml`, and the Worker entry point is `worker/src/index.js`.

Cloudflare build settings:
- Production branch: `main`
- Build command: leave blank
- Deploy command: `npx wrangler deploy --config worker/wrangler.toml`
- Preview command: `npx wrangler deploy --config worker/wrangler.toml`
- Root directory: repository root (`/`)

## Required runtime configuration

1. In the Worker **Settings → Bindings**, add a **KV namespace** binding:
   - Variable name: `SHOTCHART_CACHE`
   - KV namespace: create a namespace named `smartprop-shotchart-cache` and select it.
2. In **Settings → Variables and Secrets**, add a secret:
   - Name: `DUNKAPI_API_KEY`
   - Value: your DunkAPI API key (enter it only in Cloudflare; never in GitHub code or ChatGPT).
3. Copy the Worker URL. It will look like `https://smartprop-shotcharts.<your-subdomain>.workers.dev`.
4. In GitHub, open **Settings → Secrets and variables → Actions → Variables → New repository variable**:
   - Name: `SHOTCHART_API_URL`
   - Value: the Worker URL from step 3 (no trailing slash).
5. The GitHub Pages deployment workflow reads this variable at build time. Once the next Pages deployment succeeds, player profiles can call the Worker.

## Endpoints

- `GET /api/nba-schedule` — cached, read-only relay of the official NBA current-season schedule.
- `GET /api/nba-boxscore?game_id=0022600001` — cached, read-only relay of one completed official NBA game box score. Only regular-season game IDs are accepted.
- `GET /api/player-chart?name=Player%20Name&season=2027`
- `GET /api/team-defense-chart?team=SAS&season=2027`

The first uncached player request costs 11 DunkAPI credits (lookup + chart); the first uncached team defense request costs 10. KV caches the response for subsequent requests. Do not bulk-load every player: the free DunkAPI monthly allowance is limited.

## Security notes

- Keep `DUNKAPI_API_KEY` as a Cloudflare Worker secret only.
- NBA schedule/box-score proxy routes use fixed upstream URLs only; they do not accept arbitrary URLs or expose the DunkAPI key.
- Browser requests with an Origin header are accepted only from `https://jaynicho.github.io`. The NBA relay routes are fixed, read-only endpoints for the official schedule and validated regular-season game IDs; they are not arbitrary URL proxies.
- Never place a GitHub token or DunkAPI key in the React app or a Vite `VITE_*` variable.
- Cloudflare free-plan quotas apply. No paid upgrade or credit top-up is configured.
