# Loot & AI Deals — Personal Steam, GOG & India AI Offer Tracker

Personal ₹0/month hybrid system:
- **24/7 Cloud Monitor** (GitHub Actions): Checks **India AI subscription offers & bundles** (ChatGPT, Claude & Claude Code, Meta AI One/Muse, Cursor, GitHub Copilot, OpenAI Codex, Windsurf) and watches **Steam + GOG free games, free DLCs, and paid-game demos** (Wishlist + daily-capped featured demos; Free Weekends excluded). Sends **Email + WhatsApp (CallMeBot)** alerts even when your laptop is off.
- **Brave Auto-Claimer Extension + Windows Scheduled Task**: Reuses your logged-in Steam & GOG browser sessions (zero passwords stored) to auto-claim games, eligible DLCs, and demos and sync your claimed archive back to the website.
- **Personal Unlisted Web Dashboard**: View live India AI offers, currently free games/demos, and your full past claimed games vault from phone or laptop.

## Quick Local Run

```powershell
npm install
npm run monitor        # Fetch live Steam/GOG freebies + India AI offers right now
npm run dev            # Open personal dashboard at http://localhost:5178
npm run sync-server    # Optional: start local sync endpoint at http://127.0.0.1:4179 for extension claim logging
```

## One-Time Setup Guide

### 1. Alerts (Email + CallMeBot WhatsApp)
1. Copy `.env.example` to `.env`.
2. **Email (Gmail App Password):** Create an App Password at Google Account → Security → App Passwords, then fill `SMTP_USER`, `SMTP_PASS`, and `ALERT_EMAIL_TO`.
3. **WhatsApp (CallMeBot — free, no spare SIM):**
   - Save `+34 644 97 54 14` in your phone contacts.
   - Send WhatsApp message: `I allow callmebot to send me messages`
   - Paste your phone (`+91...`) and returned API key into `CALLMEBOT_PHONE` and `CALLMEBOT_APIKEY`.
4. Test both channels:
   ```powershell
   node scripts/notify.mjs --test
   ```

### 2. Steam Wishlist Demos (Optional)
- Make sure your Steam Wishlist privacy is set to **Public** and set `STEAM_ID` (your 17-digit Steam64 ID) in `.env` and GitHub Secrets.

### 3. Load Brave Auto-Claimer Extension
1. Open `brave://extensions` in Brave.
2. Turn on **Developer mode** (top right) → click **Load unpacked** → select this project's `extension/` folder.
3. Log into [Steam](https://store.steampowered.com/) and [GOG](https://www.gog.com/) once in Brave.
4. Click the extension icon → verify both show **Connected** → click **Run Auto-Claim Now**.

### 4. Optional: Windows Scheduled Task (Auto-Claim Even When Brave Is Closed)
1. One-time login into the dedicated claimer profile:
   ```powershell
   .\windows-scheduler\run-claimer-task.ps1 -InteractiveLogin
   ```
2. Install the 4-hour background task:
   ```powershell
   .\windows-scheduler\install-scheduled-task.ps1
   ```
3. To remove later: `.\windows-scheduler\uninstall-scheduled-task.ps1`.

### 5. Deploy 24/7 Cloud Monitor + Personal Unlisted Website (₹0/mo)
1. Push this folder to a GitHub repository.
2. Add your secrets in **Settings → Secrets and variables → Actions** (`ALERT_EMAIL_TO`, `SMTP_USER`, `SMTP_PASS`, `CALLMEBOT_PHONE`, `CALLMEBOT_APIKEY`, `STEAM_ID`, `DASHBOARD_URL`).
3. Enable **Settings → Pages → Source: GitHub Actions**.
4. Both `.github/workflows/monitor.yml` (every 4h) and `.github/workflows/deploy-pages.yml` will run automatically 24/7.
