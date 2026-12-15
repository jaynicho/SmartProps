# SmartProp on-demand shot charts (Cloudflare Workers)

This Worker keeps the DunkAPI key off GitHub Pages and loads a player chart and the opposing team's defensive chart only when a player profile is opened.

## Cloudflare setup (free tier)

1. In Cloudflare, open **Workers & Pages** and create a **Worker** named `smartprop-shotcharts`.
2. Deploy the starter Worker once, then choose **Edit code**.
3. Replace the starter code with the complete contents of `worker/src/index.js`, then Save and Deploy.
4. Open the Worker **Settings → Bindings**. Add a **KV namespace** binding:
   - Variable name: `SHOTCHART_CACHE`
   - KV namespace: create a namespace named `smartprop-shotchart-cache` and select it.
5. Open **Settings → Variables and Secrets** and add a secret:
   - Name: `DUNKAPI_API_KEY`
   - Value: your DunkAPI API key (enter it only in Cloudflare; never in GitHub code or ChatGPT).
6. Copy the Worker URL. It will look like `https://smartprop-shotcharts.<your-subdomain>.workers.dev`.
7. In GitHub, open **Settings → Secrets and variables → Actions → Variables → New repository variable**:
   - Name: `SHOTCHART_API_URL`
   - Value: the Worker URL from step 6 (no trailing slash).
8. The GitHub Pages deployment workflow reads this variable at build time. Once the next deployment succeeds, player profiles can call the Worker.

## Endpoints

- `GET /api/player-chart?name=Player%20Name&season=2027`
- `GET /api/team-defense-chart?team=SAS&season=2027`

The first uncached player request costs 11 DunkAPI credits (lookup + chart); the first uncached team defense request costs 10. KV caches the response for subsequent requests. Do not bulk-load every player: the free DunkAPI monthly allowance is limited.

## Security notes

- Keep `DUNKAPI_API_KEY` as a Cloudflare Worker secret only.
- The Worker accepts browser requests only from `https://jaynicho.github.io`.
- Never place a GitHub token or DunkAPI key in the React app or a Vite `VITE_*` variable.
- Cloudflare free-plan quotas apply. No paid upgrade or credit top-up is configured.
