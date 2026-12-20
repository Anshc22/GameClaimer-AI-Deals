import path from 'node:path';
import { PUBLIC_DATA_DIR, loadDotEnv, readJsonSafe, writeJsonAtomic } from './lib/env.mjs';
import { runGamesCheck } from './check-games.mjs';
import { runAiOffersCheck } from './check-ai-offers.mjs';
import { runNotify } from './notify.mjs';

loadDotEnv();

async function main() {
  const startedAt = new Date().toISOString();
  console.log(`[monitor] Starting cycle at ${startedAt}`);

  const [games, aiOffers] = await Promise.all([runGamesCheck(), runAiOffersCheck()]);
  const notifyResult = await runNotify({ isTest: false });
  const claimedHistory = readJsonSafe(path.join(PUBLIC_DATA_DIR, 'claimed-history.json'), {
    items: [],
    lastSyncedAt: null,
  });

  const status = {
    lastMonitorRunAt: new Date().toISOString(),
    lastClaimerSyncAt: claimedHistory.lastSyncedAt || null,
    gamesSummary: games.summary,
    aiSummary: aiOffers.summary,
    claimedTotal: (claimedHistory.items || []).length,
    totalSavedInr: (claimedHistory.items || []).reduce((sum, item) => sum + (Number(item.worthInr) || 0), 0),
    alertsConfigured: {
      email: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS),
      whatsappCallMeBot: Boolean(process.env.CALLMEBOT_PHONE && process.env.CALLMEBOT_APIKEY),
    },
    lastNotifySent: notifyResult.sent || 0,
  };

  writeJsonAtomic(path.join(PUBLIC_DATA_DIR, 'status.json'), status);
  console.log('[monitor] Cycle complete. Status saved to public/data/status.json');
}

main().catch((err) => {
  console.error('[monitor] Fatal error:', err);
  process.exitCode = 1;
});
