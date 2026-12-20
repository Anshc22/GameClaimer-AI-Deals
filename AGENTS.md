# AGENTS.md - GameClaimer-AI-Deals

## Stack
- Dashboard: Vite 6, React 19 (functional arrow components), TypeScript 5.8 (strict mode, no `any`), Lucide icons, custom CSS design tokens (`src/styles/theme.css`).
- Monitor & Sync scripts: Node.js 22 ESM (`scripts/*.mjs`, `server/sync-server.mjs`), Nodemailer (Gmail SMTP), CallMeBot WhatsApp API.
- Browser extension: Chrome/Brave Manifest V3 (`extension/`).
- Automation: GitHub Actions 24/7 cron (`.github/workflows/monitor.yml`), GitHub Pages deploy (`.github/workflows/deploy-pages.yml`), Windows Task Scheduler scripts (`windows-scheduler/`).
- Tests: Vitest (`tests/rules.test.mjs`).

## Entry points
- Dashboard UI: `index.html`, `src/main.tsx`, `src/App.tsx`
- Live monitor orchestrator: `scripts/run-monitor.mjs` (`npm run monitor`)
- Individual fetchers: `scripts/check-games.mjs`, `scripts/check-ai-offers.mjs`, `scripts/notify.mjs`
- Local claim sync server: `server/sync-server.mjs` (`npm run sync-server`, `http://127.0.0.1:4179`)
- Brave extension: `extension/manifest.json`, `extension/background.js`, `extension/popup.html`
- Windows scheduler: `windows-scheduler/run-claimer-task.ps1`, `windows-scheduler/install-scheduled-task.ps1`

## Build outputs
- Static dashboard bundle: `dist/` (built via `npm run build`)
- Live generated data snapshots: `public/data/games.json`, `public/data/ai-offers.json`, `public/data/offer-history.json`, `public/data/claimed-history.json`, `public/data/status.json`

## Test profile
- Browser: Brave (`C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe`) via Playwright
- Unit tests: `npm test` (Vitest)
- Quality gates: `npm run lint`, `npm run typecheck`, `npm run build`

## Project Notes

### Workflows
- `npm run monitor` fetches live Steam + GOG free games/DLC/demos and India AI offers into `public/data/*.json`.
- `npm run dev` serves the dashboard at `http://localhost:5178`; `npm run build` compiles `dist/`.
- `npm run sync-server` listens on `127.0.0.1:4179` so the Brave extension can log claimed history locally and optionally push to GitHub.
- `node scripts/notify.mjs --test` sends a test Email + CallMeBot WhatsApp message using `.env`.

### Environment
- Project lives at `C:\Users\ansht\OneDrive\Desktop\MyPythonScripts\Webpage\GameClaimer-AI-Deals`.
- Root `favicon.svg` + `public/` PNG favicons (`16`, `32`, `180`, `192`, `512`) and `extension/icons/` (`16`, `32`, `48`, `128`) were generated from the project's identity (`favicon.svg`).
- Local `.env` and `windows-scheduler/claimer-brave-profile/` are gitignored to keep credentials and Brave cookies out of version control.

### Automation
- Live GitHub repo: `https://github.com/Anshc22/GameClaimer-AI-Deals`; live GitHub Pages dashboard: `https://anshc22.github.io/GameClaimer-AI-Deals/`.
- `.github/workflows/monitor.yml` runs every 4 hours on GitHub Actions (24/7 even when laptop is off) and commits refreshed `public/data/*.json`; `DASHBOARD_URL` secret is configured.
- `windows-scheduler/install-scheduled-task.ps1` registers `LootAndAIDeals-AutoClaimer` on Windows Task Scheduler every 4 hours using a dedicated Brave profile.

### Open items
- User one-time setup still pending: add alert secrets (`SMTP_USER`, `SMTP_PASS`, `ALERT_EMAIL_TO`, `CALLMEBOT_PHONE`, `CALLMEBOT_APIKEY`, optional `STEAM_ID`) to GitHub Secrets / local `.env`, load `extension/` in Brave, and sign into Steam & GOG once.
