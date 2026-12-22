import path from 'node:path';
import {
  INTERNAL_DATA_DIR,
  PUBLIC_DATA_DIR,
  fetchWithTimeout,
  loadDotEnv,
  readJsonSafe,
  writeJsonAtomic,
} from './lib/env.mjs';
import { detectPromoSignals, parseRssItems, stripHtml } from './lib/rules.mjs';

loadDotEnv();

async function checkOfficialPage(plan) {
  try {
    const res = await fetchWithTimeout(
      plan.pricingUrl,
      {
        headers: {
          'Accept-Language': 'en-IN,en;q=0.9',
        },
      },
      12000,
    );
    if (!res.ok) {
      return {
        ok: false,
        status: `HTTP ${res.status} (anti-bot or region wall)`,
        signals: { hasPromo: false, hits: [], detectedLowerInr: null },
        excerpt: null,
      };
    }
    const html = await res.text();
    const text = stripHtml(html);
    if (text.length < 120 || /just a moment|enable javascript|cloudflare|access denied/i.test(text.slice(0, 400))) {
      return {
        ok: false,
        status: 'JS/Cloudflare protected — baseline + community feeds active',
        signals: { hasPromo: false, hits: [], detectedLowerInr: null },
        excerpt: null,
      };
    }

    // Look for sentences mentioning product/plan keywords AND explicit promo terms
    const productTokens = [
      plan.product.toLowerCase(),
      ...plan.product.toLowerCase().split(/\s+/).filter((w) => w.length >= 4),
      ...plan.matchKeywords.map((kw) => kw.toLowerCase()),
    ];
    const relevantSnippets = [];
    const sentences = text.split(/(?<=[.!?])\s+/);
    for (const sentence of sentences) {
      const cleaned = sentence
        .replace(/^.*?\b(?:Skip to content|Sign up for free|Log in)\b\s*/i, '')
        .trim();
      if (!cleaned) continue;
      const lower = cleaned.toLowerCase();
      const matchesProduct = productTokens.some((tok) => lower.includes(tok));
      if (matchesProduct && /(?:%\s*off|promo|discount|limited[- ]time|special\s+offer|student|bundle|cashback|free\s+(?:month|year|trial))/i.test(cleaned)) {
        relevantSnippets.push(cleaned.slice(0, 220));
      }
      if (relevantSnippets.length >= 3) break;
    }

    const scanWindow = relevantSnippets.join(' ');
    const signals = detectPromoSignals(scanWindow, plan);
    return {
      ok: true,
      status: 'Live checked',
      signals,
      excerpt: relevantSnippets[0] || null,
    };
  } catch (err) {
    return {
      ok: false,
      status: `Fetch timeout/error (${err.message})`,
      signals: { hasPromo: false, hits: [], detectedLowerInr: null },
      excerpt: null,
    };
  }
}

async function fetchCommunityFeeds(communityFeeds) {
  const allEntries = [];
  const feedStatuses = [];

  await Promise.all(
    communityFeeds.map(async (feed) => {
      try {
        const res = await fetchWithTimeout(feed.url, {}, 12000);
        if (!res.ok) {
          feedStatuses.push({ name: feed.name, ok: false, note: `HTTP ${res.status}` });
          return;
        }
        const xml = await res.text();
        const parsed = parseRssItems(xml).slice(0, 25);
        feedStatuses.push({ name: feed.name, ok: true, note: `${parsed.length} posts scanned` });
        for (const item of parsed) {
          allEntries.push({
            ...item,
            feedName: feed.name,
            region: feed.region,
          });
        }
      } catch (err) {
        feedStatuses.push({ name: feed.name, ok: false, note: err.message });
      }
    }),
  );

  return { allEntries, feedStatuses };
}

function matchCommunityDealsForPlan(plan, entries) {
  const matched = [];
  const nowMs = Date.now();
  const maxAgeMs = 21 * 24 * 60 * 60 * 1000; // 21 days freshness window

  for (const entry of entries) {
    if (entry.publishedAt) {
      const ts = Date.parse(entry.publishedAt);
      if (Number.isFinite(ts) && nowMs - ts > maxAgeMs) continue;
    }

    const combined = `${entry.title} ${entry.summary}`;
    const lower = combined.toLowerCase();
    const hitsPlan =
      lower.includes(plan.product.toLowerCase()) ||
      plan.matchKeywords.some((kw) => lower.includes(kw.toLowerCase()));
    if (!hitsPlan) continue;

    const signals = detectPromoSignals(combined, plan);
    if (!signals.hasPromo) continue;

    // Require strong commercial offer phrasing so random discussion threads don't create false alarms
    if (!/(?:off|discount|promo|coupon|free\s+(?:month|year|trial|plan|subscription|pro|plus|go)|bundle|jio|airtel|upi|student|cashback|deal|offer)/i.test(combined)) {
      continue;
    }

    matched.push({
      title: entry.title,
      url: entry.url,
      source: entry.feedName,
      publishedAt: entry.publishedAt,
      signals,
    });
  }

  return matched.slice(0, 3);
}

export async function runAiOffersCheck() {
  const baselinesPath = path.join(INTERNAL_DATA_DIR, 'ai-baselines.json');
  const baselines = readJsonSafe(baselinesPath, { plans: [], communityFeeds: [], region: 'India', currency: 'INR' });
  const historyPath = path.join(PUBLIC_DATA_DIR, 'offer-history.json');
  const historyData = readJsonSafe(historyPath, { entries: [] });

  const checkedAt = new Date().toISOString();
  const [officialResults, community] = await Promise.all([
    Promise.all(baselines.plans.map((plan) => checkOfficialPage(plan))),
    fetchCommunityFeeds(baselines.communityFeeds || []),
  ]);

  const plans = baselines.plans.map((plan, index) => {
    const official = officialResults[index];
    const communityMatches = matchCommunityDealsForPlan(plan, community.allEntries);

    let hasActiveOffer = false;
    let offerType = 'none';
    let trustLevel = 'none';
    let offerHeadline = 'Regular India price — no special offer detected';
    let offerPriceInr = null;
    let savingsPercent = null;
    let eligibility = 'Standard plan';
    let sourceName = 'Official Pricing';
    let sourceUrl = plan.pricingUrl;

    if (official.ok && official.signals.hasPromo) {
      hasActiveOffer = true;
      trustLevel = 'verified_official';
      const pctHit = official.signals.hits.find((h) => h.percent);
      const bundleHit = official.signals.hits.find((h) => h.type === 'india_bundle' || h.type === 'bundle_or_coupon');
      const studentHit = official.signals.hits.find((h) => h.type === 'student_offer');

      offerType = bundleHit ? 'bundle' : studentHit ? 'student' : 'price_cut';
      offerPriceInr = official.signals.detectedLowerInr;
      if (offerPriceInr && plan.regularPriceInr > 0) {
        savingsPercent = Math.round(((plan.regularPriceInr - offerPriceInr) / plan.regularPriceInr) * 100);
      } else if (pctHit?.percent) {
        savingsPercent = pctHit.percent;
      }
      offerHeadline = official.excerpt || `Promo signal detected: ${official.signals.hits.map((h) => h.matched).join(', ')}`;
      eligibility = studentHit ? 'Students (.edu / verified)' : bundleHit ? 'India partner / payment offer' : 'Check official terms';
      sourceName = `${plan.company} Official`;
      sourceUrl = plan.pricingUrl;
    } else if (communityMatches.length > 0) {
      const top = communityMatches[0];
      hasActiveOffer = true;
      trustLevel = 'community_reported';
      const pctHit = top.signals.hits.find((h) => h.percent);
      const bundleHit = top.signals.hits.find((h) => h.type === 'india_bundle' || h.type === 'bundle_or_coupon');
      const studentHit = top.signals.hits.find((h) => h.type === 'student_offer');

      offerType = bundleHit ? 'bundle' : studentHit ? 'student' : 'price_cut';
      offerPriceInr = top.signals.detectedLowerInr;
      if (offerPriceInr && plan.regularPriceInr > 0) {
        savingsPercent = Math.round(((plan.regularPriceInr - offerPriceInr) / plan.regularPriceInr) * 100);
      } else if (pctHit?.percent) {
        savingsPercent = pctHit.percent;
      }
      offerHeadline = top.title;
      eligibility = bundleHit ? 'Partner / Telecom / Bank bundle (verify link)' : studentHit ? 'Student / eligible users' : 'Community deal (verify link)';
      sourceName = top.source;
      sourceUrl = top.url;
    }

    const gstRatePercent = Number(baselines.gstRatePercent || 18);
    const gstMode = plan.gstMode || 'inclusive';
    const activeStickerInr = offerPriceInr ?? plan.regularPriceInr;
    const basePriceInr =
      gstMode === 'inclusive'
        ? Math.round(activeStickerInr / (1 + gstRatePercent / 100))
        : Math.round(activeStickerInr);
    const gstAmountInr =
      gstMode === 'inclusive'
        ? Math.round(activeStickerInr - basePriceInr)
        : Math.round((activeStickerInr * gstRatePercent) / 100);
    const totalPayableInr =
      gstMode === 'inclusive' ? Math.round(activeStickerInr) : Math.round(basePriceInr + gstAmountInr);

    return {
      id: plan.id,
      company: plan.company,
      product: plan.product,
      plan: plan.plan,
      category: plan.category,
      region: 'India',
      regularPriceInr: plan.regularPriceInr,
      regularPriceUsd: plan.regularPriceUsd || null,
      annualNote: plan.annualNote || null,
      gstMode,
      gstRatePercent,
      basePriceInr,
      gstAmountInr,
      totalPayableInr,
      billingCycle: plan.billingCycle,
      pricingUrl: plan.pricingUrl,
      hasActiveOffer,
      offerType,
      trustLevel,
      offerHeadline,
      offerPriceInr,
      savingsPercent,
      eligibility,
      sourceName,
      sourceUrl,
      officialCheckOk: official.ok,
      officialCheckNote: official.status,
      communitySignalsCount: communityMatches.length,
      communityDeals: communityMatches.map((m) => ({
        title: m.title,
        url: m.url,
        source: m.source,
        publishedAt: m.publishedAt,
      })),
      checkedAt,
    };
  });

  // Record any newly seen active offers in offer-history.json (deduped by plan + sourceUrl)
  const existingKeys = new Set((historyData.entries || []).map((e) => `${e.planId}::${e.sourceUrl}`));
  const newHistoryEntries = [];
  for (const p of plans) {
    if (!p.hasActiveOffer) continue;
    const key = `${p.id}::${p.sourceUrl}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    newHistoryEntries.push({
      id: `${p.id}-${Date.now()}`,
      planId: p.id,
      product: p.product,
      plan: p.plan,
      regularPriceInr: p.regularPriceInr,
      offerPriceInr: p.offerPriceInr,
      savingsPercent: p.savingsPercent,
      offerType: p.offerType,
      trustLevel: p.trustLevel,
      headline: p.offerHeadline,
      sourceName: p.sourceName,
      sourceUrl: p.sourceUrl,
      detectedAt: checkedAt,
    });
  }

  const updatedHistory = {
    updatedAt: checkedAt,
    entries: [...newHistoryEntries, ...(historyData.entries || [])].slice(0, 150),
  };

  const payload = {
    checkedAt,
    region: baselines.region || 'India',
    currency: baselines.currency || 'INR',
    summary: {
      totalPlans: plans.length,
      activeOffers: plans.filter((p) => p.hasActiveOffer).length,
      verifiedOfficial: plans.filter((p) => p.trustLevel === 'verified_official').length,
      communityReported: plans.filter((p) => p.trustLevel === 'community_reported').length,
      officialPagesReachable: plans.filter((p) => p.officialCheckOk).length,
    },
    feeds: community.feedStatuses,
    plans,
  };

  writeJsonAtomic(path.join(PUBLIC_DATA_DIR, 'ai-offers.json'), payload);
  writeJsonAtomic(historyPath, updatedHistory);
  console.log(
    `[check-ai-offers] Done: ${payload.summary.totalPlans} India plans checked, ${payload.summary.activeOffers} active offers (${payload.summary.verifiedOfficial} official, ${payload.summary.communityReported} community)`,
  );
  return payload;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  runAiOffersCheck().catch((err) => {
    console.error('[check-ai-offers] Fatal:', err);
    process.exitCode = 1;
  });
}
