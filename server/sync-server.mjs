import http from 'node:http';
import path from 'node:path';
import {
  PUBLIC_DATA_DIR,
  fetchWithTimeout,
  loadDotEnv,
  readJsonSafe,
  writeJsonAtomic,
} from '../scripts/lib/env.mjs';
import { dispatchAlerts } from '../scripts/notify.mjs';

loadDotEnv();

const PORT = Number(process.env.SYNC_PORT || 4179);
const SYNC_SECRET = (process.env.SYNC_SECRET_TOKEN || 'local-dev-token').trim();
const GITHUB_SYNC_REPO = (process.env.GITHUB_SYNC_REPO || '').trim();
const GITHUB_SYNC_BRANCH = (process.env.GITHUB_SYNC_BRANCH || 'main').trim();
const GITHUB_SYNC_TOKEN = (process.env.GITHUB_SYNC_TOKEN || '').trim();

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, x-sync-token',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

async function syncFileToGitHub(repoRelPath, contentObj, commitMessage) {
  if (!GITHUB_SYNC_REPO || !GITHUB_SYNC_TOKEN) return { synced: false, reason: 'GitHub sync not configured' };

  const apiUrl = `https://api.github.com/repos/${GITHUB_SYNC_REPO}/contents/${repoRelPath}`;
  const headers = {
    Authorization: `Bearer ${GITHUB_SYNC_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  let sha = undefined;
  try {
    const getRes = await fetchWithTimeout(`${apiUrl}?ref=${encodeURIComponent(GITHUB_SYNC_BRANCH)}`, { headers }, 10000);
    if (getRes.ok) {
      const existing = await getRes.json();
      sha = existing.sha;
    }
  } catch {
    // New file
  }

  const encoded = Buffer.from(`${JSON.stringify(contentObj, null, 2)}\n`, 'utf8').toString('base64');
  const putRes = await fetchWithTimeout(
    apiUrl,
    {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: commitMessage,
        content: encoded,
        branch: GITHUB_SYNC_BRANCH,
        ...(sha ? { sha } : {}),
      }),
    },
    12000,
  );

  if (!putRes.ok) {
    return { synced: false, reason: `GitHub API HTTP ${putRes.status}` };
  }
  return { synced: true };
}

function checkAuth(req) {
  const token = String(req.headers['x-sync-token'] || '').trim();
  return token === SYNC_SECRET;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    sendJson(res, 200, { ok: true });
    return;
  }

  const urlObj = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);

  if (req.method === 'GET' && urlObj.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'gameclaimer-sync-server', port: PORT });
    return;
  }

  if (req.method === 'GET' && urlObj.pathname === '/api/feed') {
    const games = readJsonSafe(path.join(PUBLIC_DATA_DIR, 'games.json'), { items: [] });
    const aiOffers = readJsonSafe(path.join(PUBLIC_DATA_DIR, 'ai-offers.json'), { plans: [] });
    const claimed = readJsonSafe(path.join(PUBLIC_DATA_DIR, 'claimed-history.json'), { items: [] });
    const status = readJsonSafe(path.join(PUBLIC_DATA_DIR, 'status.json'), {});
    sendJson(res, 200, { games, aiOffers, claimed, status });
    return;
  }

  if (req.method === 'POST' && urlObj.pathname === '/api/claims') {
    if (!checkAuth(req)) {
      sendJson(res, 401, { ok: false, error: 'Invalid x-sync-token' });
      return;
    }

    try {
      const body = await readBody(req);
      const incoming = Array.isArray(body.claims) ? body.claims : [];
      const claimedPath = path.join(PUBLIC_DATA_DIR, 'claimed-history.json');
      const gamesPath = path.join(PUBLIC_DATA_DIR, 'games.json');
      const statusPath = path.join(PUBLIC_DATA_DIR, 'status.json');

      const existing = readJsonSafe(claimedPath, { items: [], lastSyncedAt: null });
      const byId = new Map((existing.items || []).map((item) => [item.id, item]));
      const newlyClaimed = [];

      for (const claim of incoming) {
        if (!claim?.id || !claim?.title || !claim?.store) continue;
        const prev = byId.get(claim.id);
        const record = {
          id: claim.id,
          store: claim.store,
          title: claim.title,
          category: claim.category || 'full_game',
          storeUrl: claim.storeUrl || '',
          steamAppId: claim.steamAppId || null,
          worthInr: Number(claim.worthInr) || 0,
          status: claim.status || 'claimed',
          note: claim.note || 'Auto-claimed by Brave extension',
          claimedAt: claim.claimedAt || new Date().toISOString(),
        };
        if (!prev && record.status === 'claimed') {
          newlyClaimed.push(record);
        }
        byId.set(claim.id, record);
      }

      const now = new Date().toISOString();
      const updatedHistory = {
        lastSyncedAt: now,
        items: [...byId.values()].sort((a, b) => Date.parse(b.claimedAt || 0) - Date.parse(a.claimedAt || 0)),
      };
      writeJsonAtomic(claimedPath, updatedHistory);

      // Update statuses inside games.json too
      const games = readJsonSafe(gamesPath, { items: [] });
      if (Array.isArray(games.items)) {
        games.items = games.items.map((item) => {
          const match = byId.get(item.id);
          if (!match) return item;
          return {
            ...item,
            claimStatus: match.status,
            statusNote: match.note,
          };
        });
        writeJsonAtomic(gamesPath, games);
      }

      const status = readJsonSafe(statusPath, {});
      status.lastClaimerSyncAt = now;
      status.claimedTotal = updatedHistory.items.filter((i) => i.status === 'claimed').length;
      status.totalSavedInr = updatedHistory.items
        .filter((i) => i.status === 'claimed')
        .reduce((sum, i) => sum + (Number(i.worthInr) || 0), 0);
      writeJsonAtomic(statusPath, status);

      // Push to GitHub if configured so hosted Vercel/GitHub Pages dashboard updates automatically
      const ghSync = await syncFileToGitHub(
        'public/data/claimed-history.json',
        updatedHistory,
        `chore(sync): log ${incoming.length} claim update(s)`,
      );

      // Alert user if new games/DLCs were freshly claimed
      if (newlyClaimed.length > 0) {
        await dispatchAlerts({
          title: `Auto-Claimed ${newlyClaimed.length} item${newlyClaimed.length === 1 ? '' : 's'}`,
          lines: newlyClaimed.map(
            (c) => `[${c.store.toUpperCase()}] ${c.title} (${c.category.replace('_', ' ')}) — ${c.storeUrl}`,
          ),
        });
      }

      sendJson(res, 200, {
        ok: true,
        totalLogged: updatedHistory.items.length,
        newlyClaimed: newlyClaimed.length,
        githubSync: ghSync,
      });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && urlObj.pathname === '/api/session-alert') {
    if (!checkAuth(req)) {
      sendJson(res, 401, { ok: false, error: 'Invalid x-sync-token' });
      return;
    }
    try {
      const body = await readBody(req);
      const store = String(body.store || 'Store').toUpperCase();
      const loginUrl = store === 'STEAM' ? 'https://store.steampowered.com/login/' : 'https://www.gog.com/';
      const result = await dispatchAlerts({
        title: `Action Needed: ${store} login expired`,
        lines: [
          `Your ${store} browser session expired in Brave, so auto-claiming paused.`,
          `Log in once here to resume hands-free claiming: ${loginUrl}`,
        ],
      });
      sendJson(res, 200, { ok: true, result });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[sync-server] Listening on http://127.0.0.1:${PORT}`);
});
