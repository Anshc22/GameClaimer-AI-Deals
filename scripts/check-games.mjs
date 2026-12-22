import fs from 'node:fs';
import path from 'node:path';
import {
  PUBLIC_DATA_DIR,
  fetchWithTimeout,
  loadDotEnv,
  readJsonSafe,
  writeJsonAtomic,
} from './lib/env.mjs';
import {
  applyDemoDailyCap,
  classifyGameCategory,
  deduplicateByKey,
  extractGogSlug,
  extractSteamAppId,
  extractSteamSubId,
  isPermanentFreeToPlayNoise,
  isWeekendOrTimedTrial,
  parseWorthToInr,
  stripHtml,
} from './lib/rules.mjs';

loadDotEnv();

const MAX_FEATURED_DEMOS = Number(process.env.MAX_FEATURED_DEMOS_PER_DAY || 60);
const STEAM_ID = (process.env.STEAM_ID || '').trim();

async function fetchGamerPower(platform) {
  const url = `https://www.gamerpower.com/api/giveaways?platform=${platform}&sort-by=date`;
  try {
    const res = await fetchWithTimeout(url, {}, 12000);
    if (!res.ok) return { items: [], sourceOk: false, note: `HTTP ${res.status}` };
    const data = await res.json();
    if (!Array.isArray(data)) return { items: [], sourceOk: true, note: 'No active giveaways' };

    const items = [];
    for (const entry of data) {
      const text = `${entry.title || ''} ${entry.description || ''} ${entry.instructions || ''} ${entry.type || ''}`;
      if (isWeekendOrTimedTrial(text) || isPermanentFreeToPlayNoise(text)) continue;

      const storeUrl = entry.open_giveaway_url || entry.gamerpower_url || '';
      const category = classifyGameCategory({
        title: entry.title,
        type: entry.type,
        description: entry.description,
      });

      const appId = platform === 'steam' ? extractSteamAppId(storeUrl) : null;
      const subId = platform === 'steam' ? extractSteamSubId(storeUrl) : null;
      const gogSlug = platform === 'gog' ? extractGogSlug(storeUrl) : null;
      const isDirectStoreUrl =
        platform === 'steam'
          ? /store\.steampowered\.com/i.test(storeUrl)
          : /gog\.com/i.test(storeUrl);

      items.push({
        id: `${platform}-gp-${entry.id}`,
        store: platform,
        title: String(entry.title || 'Untitled Giveaway').replace(/\s*\((?:Steam|GOG)\)\s*Giveaway$/i, '').trim(),
        category,
        storeUrl,
        thumbnail: entry.thumbnail || entry.image || null,
        worthOriginal: entry.worth && entry.worth !== 'N/A' ? entry.worth : null,
        worthInr: parseWorthToInr(entry.worth),
        expiresAt: entry.end_date && entry.end_date !== 'N/A' ? entry.end_date : null,
        source: isDirectStoreUrl ? 'GamerPower (Direct Store)' : 'GamerPower (Key Giveaway)',
        steamAppId: appId,
        steamSubId: subId,
        gogSlug,
        requiresBaseGame: category === 'dlc',
        claimStatus: isDirectStoreUrl ? 'queued_for_laptop' : 'manual_only',
        statusNote: isDirectStoreUrl
          ? 'Ready for Brave auto-claimer'
          : 'Third-party key site — click Open Store to redeem',
        detectedAt: new Date().toISOString(),
      });
    }
    return { items, sourceOk: true, note: `${items.length} active` };
  } catch (err) {
    return { items: [], sourceOk: false, note: err.message };
  }
}

async function fetchSteamSpecials100Off() {
  const url = 'https://store.steampowered.com/search/results/?query=&maxprice=free&specials=1&cc=in&l=english&json=1&count=30';
  try {
    const res = await fetchWithTimeout(url, {}, 12000);
    if (!res.ok) return { items: [], sourceOk: false, note: `HTTP ${res.status}` };
    const data = await res.json();
    const rawItems = Array.isArray(data?.items) ? data.items : [];
    const items = [];

    for (const raw of rawItems) {
      const name = stripHtml(String(raw.name || '')).trim();
      const logo = raw.logo || '';
      const appMatch = logo.match(/\/(?:apps|bundles)\/(\d+)\//i);
      const appId = appMatch ? Number(appMatch[1]) : null;
      if (!name || !appId) continue;
      if (isWeekendOrTimedTrial(name) || isPermanentFreeToPlayNoise(name)) continue;

      const storeUrl = `https://store.steampowered.com/app/${appId}/`;
      // Verify via Steam appdetails (lightweight batch cap to top 10 to stay fast & polite)
      if (items.length >= 10) break;

      let category = classifyGameCategory({ title: name });
      let worthInr = 0;
      let isPaidFreeToKeep = true;
      let requiresBaseGame = category === 'dlc';
      let baseGameAppId = null;

      try {
        const detailRes = await fetchWithTimeout(
          `https://store.steampowered.com/api/appdetails?appids=${appId}&cc=in&l=english`,
          {},
          9000,
        );
        if (detailRes.ok) {
          const detailJson = await detailRes.json();
          const detail = detailJson?.[String(appId)]?.data;
          if (detail) {
            const descText = `${detail.name || ''} ${detail.short_description || ''}`;
            if (isWeekendOrTimedTrial(descText)) continue;
            if (detail.type === 'dlc') {
              category = 'dlc';
              requiresBaseGame = true;
              baseGameAppId = detail.fullgame?.appid ? Number(detail.fullgame.appid) : null;
            } else if (detail.type === 'demo') {
              category = 'featured_demo';
            }
            const priceOverview = detail.price_overview;
            if (priceOverview) {
              if (priceOverview.discount_percent === 100 && priceOverview.final === 0) {
                worthInr = Math.round((priceOverview.initial || 0) / 100);
              } else if (priceOverview.final > 0) {
                isPaidFreeToKeep = false;
              }
            } else if (detail.is_free && !detail.release_date?.coming_soon) {
              // Permanently free game with no discount_percent=100; skip unless DLC
              if (detail.type !== 'dlc') isPaidFreeToKeep = false;
            }
          }
        }
      } catch {
        // Keep best-effort classification if appdetails times out
      }

      if (!isPaidFreeToKeep) continue;

      items.push({
        id: `steam-app-${appId}`,
        store: 'steam',
        title: name,
        category,
        storeUrl,
        thumbnail: logo || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
        worthOriginal: worthInr > 0 ? `₹${worthInr.toLocaleString('en-IN')}` : null,
        worthInr,
        expiresAt: null,
        source: 'Steam Store 100% Off',
        steamAppId: appId,
        steamSubId: null,
        gogSlug: null,
        requiresBaseGame,
        baseGameAppId,
        claimStatus: 'queued_for_laptop',
        statusNote: 'Ready for Brave auto-claimer',
        detectedAt: new Date().toISOString(),
      });
    }

    return { items, sourceOk: true, note: `${items.length} verified 100%-off` };
  } catch (err) {
    return { items: [], sourceOk: false, note: err.message };
  }
}

async function batchFetchSteamStoreItems(appIds, dataRequest) {
  const results = [];
  const CHUNK_SIZE = 80;
  for (let i = 0; i < appIds.length; i += CHUNK_SIZE) {
    const chunk = appIds.slice(i, i + CHUNK_SIZE);
    const inputJson = JSON.stringify({
      ids: chunk.map((appid) => ({ appid: Number(appid) })),
      context: { language: 'english', country_code: 'IN' },
      data_request: dataRequest,
    });
    try {
      const res = await fetchWithTimeout(
        `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(inputJson)}`,
        {},
        15000,
      );
      if (!res.ok) continue;
      const json = await res.json();
      if (Array.isArray(json?.response?.store_items)) {
        results.push(...json.response.store_items);
      }
    } catch {
      continue;
    }
  }
  return results;
}

function extractSteamReviewMeta(primary, fallback) {
  const r1 = primary?.reviews?.summary_filtered;
  const r2 = fallback?.reviews?.summary_filtered;
  // Prefer whichever has more reviews (typically the full parent game for released games, or the demo itself for upcoming games)
  const chosen =
    (r1?.review_count || 0) >= (r2?.review_count || 0) ? r1 : r2;
  if (!chosen || !chosen.review_count) {
    return { reviewCount: 0, reviewPercent: null, reviewLabel: null };
  }
  return {
    reviewCount: Number(chosen.review_count) || 0,
    reviewPercent: Number.isFinite(Number(chosen.percent_positive)) ? Number(chosen.percent_positive) : null,
    reviewLabel: chosen.review_score_label || null,
  };
}

function unixSecToIsoDate(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return null;
  return new Date(n * 1000).toISOString().slice(0, 10);
}

async function fetchSteamFeaturedPaidDemos() {
  // Scan Popular/Trending (250), Top Rated (150), and Newest (150) Steam demos using batch IStoreBrowseService
  // (~23 total HTTP calls -> scans ~450-520 unique demos safely below Steam's ~150-200 req/5min limit)
  const endpoints = [
    ...[0, 50, 100, 150, 200].map((start) => ({
      label: 'Trending',
      url: `https://store.steampowered.com/search/results/?query=&category1=10&cc=in&l=english&json=1&count=50&start=${start}`,
    })),
    ...[0, 50, 100].map((start) => ({
      label: 'Top Rated',
      url: `https://store.steampowered.com/search/results/?query=&category1=10&sort_by=Reviews_DESC&cc=in&l=english&json=1&count=50&start=${start}`,
    })),
    ...[0, 50, 100].map((start) => ({
      label: 'Newest',
      url: `https://store.steampowered.com/search/results/?query=&category1=10&sort_by=Released_DESC&cc=in&l=english&json=1&count=50&start=${start}`,
    })),
  ];

  const candidateMap = new Map();
  let anyOk = false;

  for (const ep of endpoints) {
    try {
      const res = await fetchWithTimeout(ep.url, {}, 12000);
      if (!res.ok) continue;
      anyOk = true;
      const data = await res.json();
      const rawItems = Array.isArray(data?.items) ? data.items : [];
      for (const raw of rawItems) {
        const name = stripHtml(String(raw.name || '')).trim();
        const logo = raw.logo || '';
        const appMatch = logo.match(/\/apps\/(\d+)\//i);
        const demoAppId = appMatch ? Number(appMatch[1]) : null;
        if (!name || !demoAppId || candidateMap.has(demoAppId)) continue;
        if (isWeekendOrTimedTrial(name)) continue;
        candidateMap.set(demoAppId, { demoAppId, name, feedLabel: ep.label });
      }
    } catch {
      continue;
    }
  }

  if (!anyOk) {
    return { items: [], sourceOk: false, note: 'Steam demo search endpoints unreachable' };
  }

  const demoIds = [...candidateMap.keys()];
  const demoDetails = await batchFetchSteamStoreItems(demoIds, {
    include_basic_info: true,
    include_assets: true,
    include_release: true,
    include_reviews: true,
  });

  // Collect parent appIds to verify they are paid / upcoming non-free games
  const parentIds = [
    ...new Set(
      demoDetails
        .map((d) => Number(d?.related_items?.parent_appid || 0))
        .filter((id) => Number.isFinite(id) && id > 0),
    ),
  ];

  const parentDetails = await batchFetchSteamStoreItems(parentIds, {
    include_basic_info: true,
    include_release: true,
    include_reviews: true,
    include_all_purchase_options: true,
  });
  const parentById = new Map(parentDetails.map((p) => [Number(p.appid), p]));

  const items = [];
  for (const d of demoDetails) {
    const demoAppId = Number(d.appid);
    const cand = candidateMap.get(demoAppId);
    if (!cand) continue;
    if (d.visible === false || d.unlisted === true || d.is_coming_soon === true) continue;

    const parentAppId = Number(d?.related_items?.parent_appid || 0);
    const parent = parentAppId ? parentById.get(parentAppId) : null;

    // Exclude demos whose parent game is already permanently free-to-play
    if (parent && parent.is_free === true && !parent.best_purchase_option) continue;

    const parentPriceCents = Number(parent?.best_purchase_option?.final_price_in_cents || 0);
    const parentPriceInr = parentPriceCents > 0 ? Math.round(parentPriceCents / 100) : 0;
    const parentGameName = parent?.name ? stripHtml(parent.name) : null;
    const demoTitle = stripHtml(String(d.name || cand.name)).trim();
    const reviewMeta = extractSteamReviewMeta(d, parent);
    const releaseDate = unixSecToIsoDate(d?.release?.steam_release_date || parent?.release?.steam_release_date);

    items.push({
      id: `steam-demo-${demoAppId}`,
      store: 'steam',
      title: demoTitle,
      category: 'featured_demo',
      storeUrl: `https://store.steampowered.com/app/${demoAppId}/`,
      thumbnail: buildSteamAssetUrl(d.assets, demoAppId),
      worthOriginal:
        parentPriceInr > 0
          ? `Paid game ₹${parentPriceInr.toLocaleString('en-IN')}`
          : 'Paid / Upcoming Game Demo',
      worthInr: 0,
      priceInr: parentPriceInr,
      reviewCount: reviewMeta.reviewCount,
      reviewPercent: reviewMeta.reviewPercent,
      reviewLabel: reviewMeta.reviewLabel,
      releaseDate,
      expiresAt: null,
      source: parentGameName ? `Steam ${cand.feedLabel} Demo (${parentGameName})` : `Steam ${cand.feedLabel} Demo`,
      steamAppId: demoAppId,
      steamSubId: null,
      gogSlug: null,
      requiresBaseGame: false,
      claimStatus: 'queued_for_laptop',
      statusNote: `Steam ${cand.feedLabel.toLowerCase()} demo queued (within daily cap)`,
      detectedAt: new Date().toISOString(),
    });
  }

  return {
    items,
    sourceOk: true,
    note: `${items.length} paid-game demos scanned (Trending + Top Rated + Newest)`,
  };
}

function buildSteamAssetUrl(assets, fallbackAppId) {
  if (assets?.asset_url_format && assets?.header) {
    return `https://shared.fastly.steamstatic.com/store_item_assets/${assets.asset_url_format.replace('${FILENAME}', assets.header)}`;
  }
  return `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${fallbackAppId}/header.jpg`;
}

async function fetchSteamWishlistDemos() {
  if (!STEAM_ID) {
    return { items: [], sourceOk: true, note: 'STEAM_ID not configured yet (optional)' };
  }
  const url = `https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${encodeURIComponent(STEAM_ID)}`;
  try {
    const res = await fetchWithTimeout(url, {}, 12000);
    if (!res.ok) return { items: [], sourceOk: false, note: `HTTP ${res.status} (ensure Steam wishlist is Public)` };
    const data = await res.json();
    const allAppIds = Array.isArray(data?.response?.items)
      ? data.response.items.map((entry) => Number(entry.appid)).filter((id) => Number.isFinite(id) && id > 0)
      : [];

    if (allAppIds.length === 0) {
      return { items: [], sourceOk: true, note: '0 wishlist items returned (ensure Wishlist is Public)' };
    }

    // Batch-query Steam IStoreBrowseService in chunks of 50 so 388+ wishlist games scan in seconds
    const items = [];
    const CHUNK_SIZE = 50;
    for (let i = 0; i < allAppIds.length; i += CHUNK_SIZE) {
      const chunk = allAppIds.slice(i, i + CHUNK_SIZE);
      const inputJson = JSON.stringify({
        ids: chunk.map((appid) => ({ appid })),
        context: { language: 'english', country_code: 'IN' },
        data_request: {
          include_basic_info: true,
          include_assets: true,
          include_release: true,
          include_reviews: true,
          include_all_purchase_options: true,
        },
      });
      try {
        const batchRes = await fetchWithTimeout(
          `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(inputJson)}`,
          {},
          15000,
        );
        if (!batchRes.ok) continue;
        const batchJson = await batchRes.json();
        const storeItems = Array.isArray(batchJson?.response?.store_items) ? batchJson.response.store_items : [];

        for (const game of storeItems) {
          const demoIds = [
            ...(game?.related_items?.demo_appid || []),
            ...(game?.related_items?.standalone_demo_appid || []),
          ]
            .map((id) => Number(id))
            .filter((id) => Number.isFinite(id) && id > 0);
          if (demoIds.length === 0) continue;

          const demoAppId = demoIds[0];
          const isStandalone = (game?.related_items?.standalone_demo_appid || []).map(Number).includes(demoAppId);
          const gameTitle = stripHtml(String(game.name || `App ${game.appid}`)).trim();
          const priceCents = Number(game?.best_purchase_option?.final_price_in_cents || 0);
          const parentPriceInr = priceCents > 0 ? Math.round(priceCents / 100) : 0;
          const reviewMeta = extractSteamReviewMeta(game, null);
          const releaseDate = unixSecToIsoDate(game?.release?.steam_release_date);

          items.push({
            id: `steam-wishlist-demo-${demoAppId}`,
            store: 'steam',
            title: `${gameTitle} — Demo`,
            category: 'wishlist_demo',
            storeUrl: `https://store.steampowered.com/app/${demoAppId}/`,
            thumbnail: buildSteamAssetUrl(game.assets, demoAppId),
            worthOriginal:
              parentPriceInr > 0
                ? `Wishlist game ₹${parentPriceInr.toLocaleString('en-IN')}`
                : 'Wishlist Game Demo',
            worthInr: 0,
            priceInr: parentPriceInr,
            reviewCount: reviewMeta.reviewCount,
            reviewPercent: reviewMeta.reviewPercent,
            reviewLabel: reviewMeta.reviewLabel,
            releaseDate,
            expiresAt: null,
            source: isStandalone ? 'Steam Wishlist Standalone Demo' : 'Steam Wishlist Sidebar Demo',
            steamAppId: demoAppId,
            steamSubId: null,
            gogSlug: null,
            requiresBaseGame: false,
            claimStatus: 'queued_for_laptop',
            statusNote: isStandalone
              ? 'Wishlist match — uncapped priority demo'
              : 'Wishlist match — Download Demo is in Steam right sidebar',
            detectedAt: new Date().toISOString(),
          });
        }
      } catch {
        continue;
      }
    }

    // Batch-verify every discovered demoAppId is actually visible, listed, and released on Steam
    const validDemoIds = new Set();
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const demoChunk = items.slice(i, i + CHUNK_SIZE).map((it) => ({ appid: Number(it.steamAppId) }));
      const verifyJson = JSON.stringify({
        ids: demoChunk,
        context: { language: 'english', country_code: 'IN' },
        data_request: { include_basic_info: true, include_release: true },
      });
      try {
        const vRes = await fetchWithTimeout(
          `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(verifyJson)}`,
          {},
          15000,
        );
        if (!vRes.ok) continue;
        const vJson = await vRes.json();
        for (const d of vJson?.response?.store_items || []) {
          if (d?.visible !== false && d?.unlisted !== true && d?.is_coming_soon !== true) {
            validDemoIds.add(Number(d.appid));
          }
        }
      } catch {
        for (const c of demoChunk) validDemoIds.add(c.appid);
      }
    }

    const verifiedItems = items.filter((it) => validDemoIds.has(Number(it.steamAppId)));

    return {
      items: verifiedItems,
      sourceOk: true,
      note: `${verifiedItems.length} live demos verified across all ${allAppIds.length} wishlist games`,
    };
  } catch (err) {
    return { items: [], sourceOk: false, note: err.message };
  }
}

async function fetchGogGiveawayAndFreebies() {
  const items = [];
  let sourceOk = false;
  const notes = [];

  // 1. Check GOG homepage for an active timed giveaway banner
  try {
    const homeRes = await fetchWithTimeout('https://www.gog.com/en', {}, 12000);
    if (homeRes.ok) {
      sourceOk = true;
      const html = await homeRes.text();
      const giveawayMatch = html.match(/giveaway-banner[\s\S]{0,1200}/i) || html.match(/\/giveaway\/claim[\s\S]{0,400}/i);
      if (giveawayMatch) {
        const titleMatch = giveawayMatch[0].match(/title="([^"]{3,100})"/i) || giveawayMatch[0].match(/alt="([^"]{3,100})"/i);
        const slugMatch = giveawayMatch[0].match(/\/game\/([a-z0-9_-]+)/i);
        const title = titleMatch ? stripHtml(titleMatch[1]) : 'GOG Limited-Time Giveaway';
        items.push({
          id: `gog-giveaway-${slugMatch ? slugMatch[1] : new Date().toISOString().slice(0, 10)}`,
          store: 'gog',
          title,
          category: 'full_game',
          storeUrl: slugMatch ? `https://www.gog.com/en/game/${slugMatch[1]}` : 'https://www.gog.com/en/#giveaway',
          thumbnail: null,
          worthOriginal: 'GOG Giveaway',
          worthInr: 0,
          expiresAt: null,
          source: 'GOG Storefront Banner',
          steamAppId: null,
          steamSubId: null,
          gogSlug: slugMatch ? slugMatch[1] : 'giveaway',
          requiresBaseGame: false,
          claimStatus: 'queued_for_laptop',
          statusNote: 'Active GOG banner giveaway — auto-claimable',
          detectedAt: new Date().toISOString(),
        });
        notes.push('Active GOG giveaway banner found');
      } else {
        notes.push('No GOG banner giveaway active right now');
      }
    }
  } catch (err) {
    notes.push(`Homepage check failed: ${err.message}`);
  }

  // 2. Check GOG catalog API for newly discounted 100%-off games & free DLCs
  try {
    const catUrl =
      'https://catalog.gog.com/v1/catalog?limit=20&order=desc:releaseDate&price=between:0,0&productType=in:game,dlc&discounted=true&countryCode=IN&currencyCode=INR';
    const catRes = await fetchWithTimeout(catUrl, {}, 12000);
    if (catRes.ok) {
      sourceOk = true;
      const catJson = await catRes.json();
      const products = Array.isArray(catJson?.products) ? catJson.products : [];
      for (const prod of products) {
        const title = String(prod.title || '').trim();
        if (!title || isWeekendOrTimedTrial(title)) continue;
        const category = prod.productType === 'dlc' ? 'dlc' : 'full_game';
        const basePrice = prod.price?.baseMoney?.amount ? Math.round(Number(prod.price.baseMoney.amount)) : 0;
        items.push({
          id: `gog-prod-${prod.id}`,
          store: 'gog',
          title,
          category,
          storeUrl: prod.storeLink || `https://www.gog.com/en/game/${prod.slug}`,
          thumbnail: prod.coverHorizontal || prod.coverVertical || null,
          worthOriginal: basePrice > 0 ? `₹${basePrice.toLocaleString('en-IN')}` : null,
          worthInr: basePrice,
          expiresAt: null,
          source: 'GOG Catalog 100% Off',
          steamAppId: null,
          steamSubId: null,
          gogProductId: String(prod.id),
          gogSlug: prod.slug || null,
          requiresBaseGame: category === 'dlc',
          claimStatus: 'queued_for_laptop',
          statusNote: 'Ready for Brave auto-claimer',
          detectedAt: new Date().toISOString(),
        });
      }
      notes.push(`${products.length} GOG 100%-off catalog items`);
    }
  } catch (err) {
    notes.push(`Catalog API failed: ${err.message}`);
  }

  // 3. Check GOG catalog API for free Demos (bestselling pages 1-2 + newest pages 1-2)
  const gogDemoEndpoints = [
    'https://catalog.gog.com/v1/catalog?limit=48&page=1&price=between:0,0&tags=in:demo&order=desc:bestselling&countryCode=IN&currencyCode=INR',
    'https://catalog.gog.com/v1/catalog?limit=48&page=2&price=between:0,0&tags=in:demo&order=desc:bestselling&countryCode=IN&currencyCode=INR',
    'https://catalog.gog.com/v1/catalog?limit=48&page=1&price=between:0,0&tags=in:demo&order=desc:releaseDate&countryCode=IN&currencyCode=INR',
    'https://catalog.gog.com/v1/catalog?limit=48&page=2&price=between:0,0&tags=in:demo&order=desc:releaseDate&countryCode=IN&currencyCode=INR',
  ];
  let gogDemoCount = 0;
  for (const demoUrl of gogDemoEndpoints) {
    try {
      const dRes = await fetchWithTimeout(demoUrl, {}, 12000);
      if (!dRes.ok) continue;
      sourceOk = true;
      const dJson = await dRes.json();
      const products = Array.isArray(dJson?.products) ? dJson.products : [];
      for (const prod of products) {
        const title = stripHtml(String(prod.title || '')).trim();
        if (!title || isWeekendOrTimedTrial(title)) continue;
        gogDemoCount += 1;
        const gogRating = Number(prod.reviewsRating || 0);
        const gogPercent = gogRating > 0 ? Math.min(100, Math.round(gogRating * 2)) : null;
        const gogRelease = prod.releaseDate ? String(prod.releaseDate).replace(/\./g, '-').slice(0, 10) : null;
        items.push({
          id: `gog-demo-${prod.id}`,
          store: 'gog',
          title,
          category: 'featured_demo',
          storeUrl: prod.storeLink || `https://www.gog.com/en/game/${prod.slug}`,
          thumbnail: prod.coverHorizontal || prod.coverVertical || null,
          worthOriginal: 'GOG Free Demo',
          worthInr: 0,
          priceInr: 0,
          reviewCount: gogRating > 0 ? 1 : 0,
          reviewPercent: gogPercent,
          reviewLabel: gogRating > 0 ? `GOG ${(gogRating / 10).toFixed(1)}/5` : null,
          releaseDate: gogRelease,
          expiresAt: null,
          source: 'GOG Demo Catalog',
          steamAppId: null,
          steamSubId: null,
          gogProductId: String(prod.id),
          gogSlug: prod.slug || null,
          requiresBaseGame: false,
          claimStatus: 'queued_for_laptop',
          statusNote: 'GOG demo queued (within daily cap)',
          detectedAt: new Date().toISOString(),
        });
      }
    } catch {
      continue;
    }
  }
  notes.push(`${gogDemoCount} GOG demo entries scanned`);

  return { items, sourceOk, note: notes.join('; ') };
}

export async function runGamesCheck() {
  const claimedPath = path.join(PUBLIC_DATA_DIR, 'claimed-history.json');
  const claimedData = readJsonSafe(claimedPath, { items: [], lastSyncedAt: null });
  const claimedById = new Map((claimedData.items || []).map((c) => [c.id, c]));
  const claimedByAppId = new Map(
    (claimedData.items || []).filter((c) => c.steamAppId).map((c) => [String(c.steamAppId), c]),
  );

  const [gpSteam, gpGog, steam100, steamWishlistDemos, steamFeaturedDemos, gogDirect] = await Promise.all([
    fetchGamerPower('steam'),
    fetchGamerPower('gog'),
    fetchSteamSpecials100Off(),
    fetchSteamWishlistDemos(),
    fetchSteamFeaturedPaidDemos(),
    fetchGogGiveawayAndFreebies(),
  ]);

  const rawCombined = [
    ...steam100.items,
    ...gogDirect.items,
    ...gpSteam.items,
    ...gpGog.items,
    ...steamWishlistDemos.items,
    ...steamFeaturedDemos.items,
  ];

  // Deduplicate by steamAppId / gogSlug / normalized title+store
  const deduped = deduplicateByKey(rawCombined, (item) => {
    if (item.store === 'steam' && item.steamAppId) return `steam-app-${item.steamAppId}`;
    if (item.store === 'gog' && item.gogSlug) return `gog-slug-${item.gogSlug}`;
    return `${item.store}-${item.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  });

  // Apply daily cap ONLY to featured_demo (wishlist_demo, full_game, dlc remain uncapped)
  const capped = applyDemoDailyCap(deduped, MAX_FEATURED_DEMOS);

  // Overlay already-claimed statuses
  const finalItems = capped.map((item) => {
    const claimedMatch =
      claimedById.get(item.id) || (item.steamAppId ? claimedByAppId.get(String(item.steamAppId)) : null);
    if (claimedMatch) {
      return {
        ...item,
        claimStatus: claimedMatch.status || 'claimed',
        statusNote: claimedMatch.note || `Claimed on ${claimedMatch.claimedAt?.slice(0, 10) || 'previous run'}`,
      };
    }
    return item;
  });

  const payload = {
    checkedAt: new Date().toISOString(),
    config: {
      stores: ['steam', 'gog'],
      excludeWeekendTrials: true,
      includeFreeGames: true,
      includeFreeDlc: true,
      includeWishlistDemos: true,
      maxFeaturedDemosPerDay: MAX_FEATURED_DEMOS,
      steamWishlistConfigured: Boolean(STEAM_ID),
    },
    sources: {
      gamerPowerSteam: { ok: gpSteam.sourceOk, note: gpSteam.note },
      gamerPowerGog: { ok: gpGog.sourceOk, note: gpGog.note },
      steamStoreSpecials: { ok: steam100.sourceOk, note: steam100.note },
      steamWishlistDemos: { ok: steamWishlistDemos.sourceOk, note: steamWishlistDemos.note },
      steamFeaturedDemos: { ok: steamFeaturedDemos.sourceOk, note: steamFeaturedDemos.note },
      gogDirect: { ok: gogDirect.sourceOk, note: gogDirect.note },
    },
    summary: {
      totalActive: finalItems.length,
      fullGames: finalItems.filter((i) => i.category === 'full_game').length,
      dlcs: finalItems.filter((i) => i.category === 'dlc').length,
      wishlistDemos: finalItems.filter((i) => i.category === 'wishlist_demo').length,
      featuredDemos: finalItems.filter((i) => i.category === 'featured_demo').length,
      claimedCount: finalItems.filter((i) => i.claimStatus === 'claimed').length,
    },
    items: finalItems,
  };

  writeJsonAtomic(path.join(PUBLIC_DATA_DIR, 'games.json'), payload);
  if (!fs.existsSync(claimedPath)) {
    writeJsonAtomic(claimedPath, { items: [], lastSyncedAt: null });
  }
  console.log(
    `[check-games] Done: ${payload.summary.totalActive} items (${payload.summary.fullGames} games, ${payload.summary.dlcs} DLC, ${payload.summary.wishlistDemos} wishlist demos, ${payload.summary.featuredDemos} featured demos)`,
  );
  return payload;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  runGamesCheck().catch((err) => {
    console.error('[check-games] Fatal:', err);
    process.exitCode = 1;
  });
}
