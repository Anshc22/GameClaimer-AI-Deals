const ALARM_NAME = 'loot-ai-auto-claim';
const CHECK_PERIOD_MINUTES = 60;
const SESSION_ALERT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_STEAM_CLAIMS_PER_RUN = 20;

const DEFAULT_CONFIG = {
  dashboardUrl: 'https://anshc22.github.io/GameClaimer-AI-Deals',
  syncServerUrl: 'http://127.0.0.1:4179',
  syncToken: 'local-dev-token',
  maxFeaturedDemosPerDay: 60,
  autoClaimEnabled: true,
};

async function getConfig() {
  const stored = await chrome.storage.local.get(['config']);
  return { ...DEFAULT_CONFIG, ...(stored.config || {}) };
}

async function getState() {
  const stored = await chrome.storage.local.get(['state']);
  return (
    stored.state || {
      lastRunAt: null,
      steamConnected: null,
      gogConnected: null,
      activeAiOffersCount: 0,
      dailyDemoCounter: { date: '', count: 0 },
      lastSessionAlerts: {},
      claimedLog: [],
    }
  );
}

async function saveState(state) {
  await chrome.storage.local.set({ state });
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

async function notifySessionExpired(store, config, state) {
  const now = Date.now();
  const prevTs = state.lastSessionAlerts?.[store] || 0;
  if (now - prevTs < SESSION_ALERT_COOLDOWN_MS) return;

  state.lastSessionAlerts = { ...(state.lastSessionAlerts || {}), [store]: now };
  chrome.notifications.create(`session-${store}-${now}`, {
    type: 'basic',
    iconUrl: 'icons/icon-128.png',
    title: `${store.toUpperCase()} Login Expired`,
    message: `Sign into ${store.toUpperCase()} once in Brave to resume hands-free game claiming.`,
  });

  try {
    await fetch(`${config.syncServerUrl.replace(/\/$/, '')}/api/session-alert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sync-token': config.syncToken,
      },
      body: JSON.stringify({ store }),
    });
  } catch {
    // Local sync server may not be running right now
  }
}

async function fetchActiveFeed(config) {
  // 1. Prefer local sync server if running
  try {
    const res = await fetch(`${config.syncServerUrl.replace(/\/$/, '')}/api/feed`, { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      return {
        games: data.games?.items || [],
        aiOffersCount: data.aiOffers?.summary?.activeOffers || 0,
        source: 'sync-server',
      };
    }
  } catch {
    // Fall through
  }

  // 2. Try hosted dashboard static JSON
  if (config.dashboardUrl) {
    try {
      const base = config.dashboardUrl.replace(/\/$/, '');
      const [gRes, aRes] = await Promise.all([
        fetch(`${base}/data/games.json?t=${Date.now()}`, { cache: 'no-store' }),
        fetch(`${base}/data/ai-offers.json?t=${Date.now()}`, { cache: 'no-store' }),
      ]);
      if (gRes.ok) {
        const gamesJson = await gRes.json();
        const aiJson = aRes.ok ? await aRes.json() : null;
        return {
          games: gamesJson.items || [],
          aiOffersCount: aiJson?.summary?.activeOffers || 0,
          source: 'dashboard',
        };
      }
    } catch {
      // Fall through
    }
  }

  // 3. Direct fallback to public GamerPower Steam + GOG giveaways
  const games = [];
  for (const platform of ['steam', 'gog']) {
    try {
      const res = await fetch(`https://www.gamerpower.com/api/giveaways?platform=${platform}`);
      if (!res.ok) continue;
      const list = await res.json();
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        if (/weekend|timed trial|play free until/i.test(`${entry.title} ${entry.description}`)) continue;
        games.push({
          id: `${platform}-gp-${entry.id}`,
          store: platform,
          title: entry.title,
          category: /dlc|pack|expansion/i.test(`${entry.title} ${entry.type}`) ? 'dlc' : 'full_game',
          storeUrl: entry.open_giveaway_url,
          worthInr: 0,
          claimStatus: 'queued_for_laptop',
        });
      }
    } catch {
      // Continue
    }
  }
  return { games, aiOffersCount: 0, source: 'gamerpower-fallback' };
}

async function getSteamSession() {
  const cookies = await chrome.cookies.getAll({ domain: 'steampowered.com' });
  const loginCookie = cookies.find((c) => c.name === 'steamLoginSecure' && c.value);
  let sessionId = cookies.find((c) => c.name === 'sessionid' && c.value)?.value || null;
  let username = null;
  let accountId = 0;

  const ownedApps = new Set();
  const ownedPackages = new Set();

  try {
    const res = await fetch('https://store.steampowered.com/dynamicstore/userdata/', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      for (const id of data.rgOwnedApps || []) ownedApps.add(Number(id));
      for (const id of data.rgOwnedPackages || []) ownedPackages.add(Number(id));
    }
  } catch {
    // Continue to storefront HTML probe
  }

  // Fallback & username / sessionid verification directly from Steam Store HTML
  try {
    const pageRes = await fetch('https://store.steampowered.com/account/', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (pageRes.ok) {
      const html = await pageRes.text();
      const accMatch = html.match(/g_AccountID\s*=\s*(\d+)/i);
      if (accMatch) accountId = Number(accMatch[1]);
      if (!sessionId) {
        const sidMatch = html.match(/g_sessionID\s*=\s*["']([^"']+)["']/i);
        if (sidMatch) sessionId = sidMatch[1];
      }
      const userMatch = html.match(/id="account_pulldown"[^>]*>([^<]+)</i);
      if (userMatch) username = userMatch[1].trim();
    }
  } catch {
    // Best-effort probe
  }

  if (!sessionId) {
    const refreshed = await chrome.cookies.getAll({ domain: 'steampowered.com', name: 'sessionid' });
    sessionId = refreshed.find((c) => c.value)?.value || null;
  }

  const loggedIn = Boolean(loginCookie?.value || accountId > 0 || username || ownedApps.size > 0);
  return { loggedIn, sessionId, username, ownedApps, ownedPackages };
}

async function resolveSteamFreeSubId(item) {
  if (item.steamSubId) return Number(item.steamSubId);
  if (!item.steamAppId && !item.storeUrl) return null;

  const targetUrl = item.steamAppId
    ? `https://store.steampowered.com/app/${item.steamAppId}/`
    : item.storeUrl;

  try {
    const res = await fetch(targetUrl, { credentials: 'include' });
    if (res.ok) {
      const html = await res.text();
      const freeMatch =
        html.match(/addFreeLicense\(\s*(\d+)/i) ||
        html.match(/name="subid"\s+value="(\d+)"[\s\S]{0,250}addfreelicense/i) ||
        html.match(/AddFreeLicense\(\s*(\d+)/i) ||
        html.match(/data-ds-packageid="(\d+)"/i) ||
        html.match(/addToCart\(\s*(\d+)/i);
      if (freeMatch) return Number(freeMatch[1]);
    }
  } catch {
    // Fall through to appdetails package lookup
  }

  // Fallback: query Steam appdetails for free app / demo package ID
  if (item.steamAppId) {
    try {
      const apiRes = await fetch(
        `https://store.steampowered.com/api/appdetails?appids=${item.steamAppId}&cc=in&l=english`,
      );
      if (apiRes.ok) {
        const json = await apiRes.json();
        const detail = json?.[String(item.steamAppId)]?.data;
        if (detail?.is_free && Array.isArray(detail.packages) && detail.packages.length > 0) {
          return Number(detail.packages[0]);
        }
      }
    } catch {
      // Ignore fallback error
    }
  }

  return null;
}

async function claimSteamItem(item, steam) {
  if (item.steamAppId && steam.ownedApps.has(Number(item.steamAppId))) {
    return {
      status: 'claimed',
      note: 'Already owned in Steam library',
      freshlyClaimed: false,
    };
  }

  if (item.category === 'dlc' && item.baseGameAppId && !steam.ownedApps.has(Number(item.baseGameAppId))) {
    return {
      status: 'base_game_required',
      note: `Skipped DLC — base game #${item.baseGameAppId} not owned`,
      freshlyClaimed: false,
    };
  }

  const subId = await resolveSteamFreeSubId(item);
  if (!subId) {
    return {
      status: 'manual_only',
      note: 'Could not resolve free Steam package ID automatically',
      freshlyClaimed: false,
    };
  }

  if (steam.ownedPackages.has(subId)) {
    return {
      status: 'claimed',
      note: 'Package already in Steam library',
      freshlyClaimed: false,
    };
  }

  const form = new URLSearchParams();
  form.set('action', 'add_to_cart');
  form.set('sessionid', steam.sessionId);

  const res = await fetch(`https://store.steampowered.com/checkout/addfreelicense/${subId}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: form.toString(),
  });

  const text = await res.text();
  if (res.ok && !/error|cannot add|must own/i.test(text)) {
    steam.ownedPackages.add(subId);
    if (item.steamAppId) steam.ownedApps.add(Number(item.steamAppId));
    return {
      status: 'claimed',
      note: `Auto-claimed on Steam (sub ${subId})`,
      freshlyClaimed: true,
    };
  }

  if (/must own|requires the base game/i.test(text)) {
    return {
      status: 'base_game_required',
      note: 'Steam requires owning the base game for this DLC',
      freshlyClaimed: false,
    };
  }

  return {
    status: 'manual_only',
    note: `Steam returned HTTP ${res.status} — claim from store link`,
    freshlyClaimed: false,
  };
}

async function getGogSession() {
  const ownedProducts = new Set();
  let loggedIn = false;
  let username = null;

  try {
    const res = await fetch('https://www.gog.com/userData.json', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = await res.json();
      for (const id of data.ownedGames || []) ownedProducts.add(String(id));
      if (data.username) username = String(data.username);
      if (data.isLoggedIn === true || (data.userId && String(data.userId).trim() !== '') || username) {
        loggedIn = true;
      }
    }
  } catch {
    // Try secondary GOG account endpoint
  }

  if (!loggedIn) {
    try {
      const res = await fetch('https://menu.gog.com/v1/account/basic', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.username) username = String(data.username);
        if (data.isLoggedIn === true || data.userId || username) {
          loggedIn = true;
        }
      }
    } catch {
      // Fallback to cookie check
    }
  }

  if (!loggedIn) {
    const cookies = await chrome.cookies.getAll({ domain: 'gog.com' });
    if (cookies.some((c) => c.name === 'gog-al' && c.value)) {
      loggedIn = true;
    }
  }

  return { loggedIn, username, ownedProducts };
}

async function claimGogItem(item, gog) {
  if (item.gogProductId && gog.ownedProducts.has(String(item.gogProductId))) {
    return {
      status: 'claimed',
      note: 'Already owned in GOG library',
      freshlyClaimed: false,
    };
  }

  // Primary GOG giveaway claim endpoint
  if (item.source === 'GOG Storefront Banner' || item.gogSlug === 'giveaway') {
    const res = await fetch('https://www.gog.com/giveaway/claim', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (res.ok || res.status === 409) {
      return {
        status: 'claimed',
        note: res.status === 409 ? 'GOG giveaway already claimed' : 'Auto-claimed GOG giveaway',
        freshlyClaimed: res.status !== 409,
      };
    }
  }

  if (item.gogProductId) {
    const res = await fetch(
      `https://www.gog.com/account/addFreeProduct/${encodeURIComponent(item.gogProductId)}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      },
    );
    if (res.ok) {
      gog.ownedProducts.add(String(item.gogProductId));
      return {
        status: 'claimed',
        note: 'Auto-claimed free GOG item',
        freshlyClaimed: true,
      };
    }
  }

  return {
    status: 'manual_only',
    note: 'Open GOG store page once to finish claiming',
    freshlyClaimed: false,
  };
}

async function pushClaimsToSyncServer(claims, config) {
  if (!claims.length) return;
  try {
    await fetch(`${config.syncServerUrl.replace(/\/$/, '')}/api/claims`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sync-token': config.syncToken,
      },
      body: JSON.stringify({ claims }),
    });
  } catch {
    // Sync server offline; claims remain saved locally in chrome.storage.local
  }
}

export async function runAutoClaimCycle({ manual = false } = {}) {
  const config = await getConfig();
  const state = await getState();
  if (!config.autoClaimEnabled && !manual) return state;

  const today = todayIsoDate();
  if (state.dailyDemoCounter?.date !== today) {
    state.dailyDemoCounter = { date: today, count: 0 };
  }

  const [{ games, aiOffersCount }, steam, gog] = await Promise.all([
    fetchActiveFeed(config),
    getSteamSession(),
    getGogSession(),
  ]);

  state.steamConnected = steam.loggedIn;
  state.steamUsername = steam.username || null;
  state.gogConnected = gog.loggedIn;
  state.gogUsername = gog.username || null;
  state.activeAiOffersCount = aiOffersCount;
  state.lastRunAt = new Date().toISOString();

  if (!steam.loggedIn) await notifySessionExpired('steam', config, state);
  if (!gog.loggedIn) await notifySessionExpired('gog', config, state);

  const existingById = new Map((state.claimedLog || []).map((c) => [c.id, c]));
  const syncBatch = [];
  let steamClaimsThisRun = 0;

  for (const item of games) {
    if (item.claimStatus === 'claimed' || existingById.get(item.id)?.status === 'claimed') continue;
    if (item.claimStatus === 'demo_cap_reached') continue;

    if (item.category === 'featured_demo' && state.dailyDemoCounter.count >= config.maxFeaturedDemosPerDay) {
      continue;
    }

    let outcome = null;
    if (item.store === 'steam') {
      if (!steam.loggedIn || steamClaimsThisRun >= MAX_STEAM_CLAIMS_PER_RUN) continue;
      outcome = await claimSteamItem(item, steam);
      if (outcome.freshlyClaimed) steamClaimsThisRun += 1;
    } else if (item.store === 'gog') {
      if (!gog.loggedIn) continue;
      outcome = await claimGogItem(item, gog);
    }

    if (!outcome) continue;

    if (item.category === 'featured_demo' && outcome.freshlyClaimed) {
      state.dailyDemoCounter.count += 1;
    }

    const record = {
      id: item.id,
      store: item.store,
      title: item.title,
      category: item.category,
      storeUrl: item.storeUrl,
      steamAppId: item.steamAppId || null,
      worthInr: item.worthInr || 0,
      status: outcome.status,
      note: outcome.note,
      claimedAt: new Date().toISOString(),
    };

    existingById.set(record.id, record);
    syncBatch.push(record);

    if (outcome.freshlyClaimed) {
      chrome.notifications.create(`claimed-${record.id}`, {
        type: 'basic',
        iconUrl: 'icons/icon-128.png',
        title: `Claimed on ${record.store.toUpperCase()}`,
        message: `${record.title} added to your library.`,
      });
    }
  }

  state.claimedLog = [...existingById.values()]
    .sort((a, b) => Date.parse(b.claimedAt || '0') - Date.parse(a.claimedAt || '0'))
    .slice(0, 200);

  await saveState(state);
  await pushClaimsToSyncServer(syncBatch, config);

  // Update extension badge with active AI offers count or warning
  if (!steam.loggedIn || !gog.loggedIn) {
    await chrome.action.setBadgeText({ text: '!' });
    await chrome.action.setBadgeBackgroundColor({ color: '#B45309' });
  } else if (aiOffersCount > 0) {
    await chrome.action.setBadgeText({ text: String(aiOffersCount) });
    await chrome.action.setBadgeBackgroundColor({ color: '#0B6E4F' });
  } else {
    await chrome.action.setBadgeText({ text: '' });
  }

  return state;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: CHECK_PERIOD_MINUTES });
  void runAutoClaimCycle({ manual: false });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: CHECK_PERIOD_MINUTES });
  void runAutoClaimCycle({ manual: false });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    void runAutoClaimCycle({ manual: false });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'RUN_NOW') {
    runAutoClaimCycle({ manual: true })
      .then((state) => sendResponse({ ok: true, state }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  if (message?.type === 'GET_STATUS') {
    Promise.all([getConfig(), getState()])
      .then(([config, state]) => sendResponse({ ok: true, config, state }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  if (message?.type === 'SAVE_CONFIG') {
    chrome.storage.local
      .set({ config: { ...DEFAULT_CONFIG, ...(message.config || {}) } })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  return false;
});
