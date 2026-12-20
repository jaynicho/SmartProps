# SmartProps — Gemini development instructions

## Project
- Repository: jaynicho/SmartProps
- Production site: https://jaynicho.github.io/SmartProps/
- Stack: React 18 + Vite; GitHub Pages deployment via GitHub Actions.
- Personal sports player-prop research platform.

## Non-negotiable workflow and safety
- Never commit directly to main.
- Never merge a pull request or deploy a production change. Create a feature branch and pull request only; the owner reviews and merges.
- Inspect relevant files, data contracts, tests, and existing UI patterns before proposing changes.
- For code changes, propose a concise plan and wait for explicit owner approval before editing.
- Keep changes narrowly scoped. Do not rewrite unrelated components or workflows.
- Do not remove existing features, data sources, refresh jobs, or secrets.
- Never print, expose, or commit API keys, tokens, .env contents, or secrets.
- Do not add paid services, subscriptions, or paid APIs without explicit owner approval.
- Preserve mobile Safari usability.

## Sports-data integrity
- Never invent odds, lines, availability, injuries, statistics, projections, or source freshness.
- Preserve source attribution and timestamps; show stale-data warnings when appropriate.
- Prefer existing free data sources and pipelines.
- Keep Points, Rebounds, and Assists separate; do not replace with combined PRA unless explicitly requested.
- Research order: defensive weakness first, then player advantage, then actual line. Never force picks.

## UI preferences
- Maintain existing SmartProps visual language and readable contrast.
- Court visuals should use a realistic light hardwood half-court; avoid decorative overlays or unrelated labels.
- Avoid broad redesigns unless specifically requested.

## Validation and reporting
- Run existing tests and production build when feasible.
- Inspect GitHub Actions results for proposed branch/PR.
- PR description must list files changed, behavior changed, tests run, and limitations.
- Never claim a change is live until the owner merges it and GitHub Pages deployment succeeds.
