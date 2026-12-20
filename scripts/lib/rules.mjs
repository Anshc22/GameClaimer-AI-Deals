const WEEKEND_TRIAL_PATTERNS = [
  /\bfree\s+weekend\b/i,
  /\bweekend\s+trial\b/i,
  /\bplay\s+(?:for\s+)?free\s+(?:this\s+weekend|until|for\s+\d+\s+days?)\b/i,
  /\bfree\s+to\s+play\s+(?:for\s+the\s+weekend|until|for\s+\d+\s+days?)\b/i,
  /\btimed\s+trial\b/i,
  /\bfree\s+trial\s+weekend\b/i,
  /\btry\s+free\s+for\s+\d+\s+days?\b/i,
];

const PERMANENT_F2P_PATTERNS = [
  /\bfree[- ]to[- ]play\s+starter\b/i,
  /\balways\s+free\b/i,
];

const PROMO_SIGNAL_PATTERNS = [
  { regex: /(\d{1,2})\s*%\s*off/i, type: 'percent_off' },
  { regex: /\b(?:first|1st)\s+(?:\d+\s+)?months?\s+(?:free|at\s+[₹$]\d+|off)/i, type: 'intro_promo' },
  { regex: /\bfree\s+(?:for\s+)?(?:\d+\s+(?:months?|year)|1\s+year)\b/i, type: 'free_period' },
  { regex: /\b(?:jio|airtel|vi\b|vodafone|upi|rupay|hdfc|icici|axis|sbi|paytm|phonepe|play\s+store)\b/i, type: 'india_bundle' },
  { regex: /\b(?:student\s+(?:offer|discount|free|pack)|campus\s+offer|edu\s+free)\b/i, type: 'student_offer' },
  { regex: /\b(?:limited[- ]time\s+(?:offer|deal|discount|promo)|special\s+offer|festive\s+offer|diwali|black\s+friday|cyber\s+monday|new\s+year\s+sale|holiday\s+sale)\b/i, type: 'seasonal_promo' },
  { regex: /\b(?:coupon|promo\s+code|voucher|cashback|bundle)\b/i, type: 'bundle_or_coupon' },
];

export function isWeekendOrTimedTrial(text) {
  if (!text) return false;
  return WEEKEND_TRIAL_PATTERNS.some((pattern) => pattern.test(text));
}

export function isPermanentFreeToPlayNoise(text) {
  if (!text) return false;
  return PERMANENT_F2P_PATTERNS.some((pattern) => pattern.test(text));
}

export function extractSteamAppId(url) {
  if (!url) return null;
  const match = String(url).match(/store\.steampowered\.com\/(?:app|sub)\/(\d+)/i);
  return match ? Number(match[1]) : null;
}

export function extractSteamSubId(url) {
  if (!url) return null;
  const match = String(url).match(/store\.steampowered\.com\/sub\/(\d+)/i);
  return match ? Number(match[1]) : null;
}

export function extractGogSlug(url) {
  if (!url) return null;
  const match = String(url).match(/gog\.com\/(?:[a-z]{2}\/)?game\/([a-z0-9_-]+)/i);
  return match ? match[1] : null;
}

export function parseWorthToInr(worthStr, fxUsdToInr = 86) {
  if (!worthStr || worthStr === 'N/A') return 0;
  const str = String(worthStr).trim();
  const inrMatch = str.match(/(?:₹|INR\s*)([\d,]+(?:\.\d+)?)/i);
  if (inrMatch) {
    return Math.round(Number(inrMatch[1].replace(/,/g, '')));
  }
  const usdMatch = str.match(/(?:\$|USD\s*)([\d,]+(?:\.\d+)?)/i);
  if (usdMatch) {
    return Math.round(Number(usdMatch[1].replace(/,/g, '')) * fxUsdToInr);
  }
  const eurMatch = str.match(/(?:€|EUR\s*)([\d,]+(?:\.\d+)?)/i);
  if (eurMatch) {
    return Math.round(Number(eurMatch[1].replace(/,/g, '')) * (fxUsdToInr * 1.08));
  }
  return 0;
}

export function classifyStoreFromText(text) {
  const lower = String(text || '').toLowerCase();
  if (lower.includes('steam')) return 'steam';
  if (lower.includes('gog')) return 'gog';
  return null;
}

export function classifyGameCategory(raw) {
  const combined = `${raw.title || ''} ${raw.type || ''} ${raw.description || ''}`;
  if (raw.explicitCategory) return raw.explicitCategory;
  if (/\bdlc\b|\bexpansion\b|\bsoundtrack\b|\bpack\b|\badd-?on\b|\bloot\b/i.test(combined)) {
    return 'dlc';
  }
  if (/\bdemo\b|\bprologue\b/i.test(combined)) {
    return raw.isWishlist ? 'wishlist_demo' : 'featured_demo';
  }
  return 'full_game';
}

export function applyDemoDailyCap(items, maxFeaturedDemosPerDay = 8) {
  let featuredDemoCount = 0;
  return items.map((item) => {
    if (item.category !== 'featured_demo') {
      return item;
    }
    featuredDemoCount += 1;
    if (featuredDemoCount <= maxFeaturedDemosPerDay) {
      return item;
    }
    return {
      ...item,
      claimStatus: 'demo_cap_reached',
      statusNote: `Daily featured demo cap (${maxFeaturedDemosPerDay}/day) reached; queued for next cycle.`,
    };
  });
}

export function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#8377;|&#x20b9;/gi, '₹')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractInrPricesFromText(text) {
  const matches = [];
  const regex = /(?:₹|Rs\.?\s*|INR\s*)([\d,]{2,6})(?:\s*\/\s*(?:mo|month|yr|year))?/gi;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const amount = Number(match[1].replace(/,/g, ''));
    if (Number.isFinite(amount) && amount >= 50 && amount <= 50000) {
      matches.push(amount);
    }
  }
  return [...new Set(matches)];
}

export function detectPromoSignals(text, plan) {
  const haystack = String(text || '');
  const hits = [];

  for (const rule of PROMO_SIGNAL_PATTERNS) {
    const match = haystack.match(rule.regex);
    if (match) {
      hits.push({
        type: rule.type,
        matched: match[0],
        percent: rule.type === 'percent_off' ? Number(match[1]) : null,
      });
    }
  }

  // Check if an explicit lower INR price appears alongside actual promo/discount language
  // (prevents matching a lower-tier plan's regular price on a multi-tier pricing page)
  const prices = extractInrPricesFromText(haystack);
  let detectedLowerInr = null;
  if (hits.length > 0 && plan?.regularPriceInr && prices.length > 0) {
    const discounted = prices.find(
      (price) => price < plan.regularPriceInr * 0.92 && price >= plan.regularPriceInr * 0.15,
    );
    if (discounted) {
      detectedLowerInr = discounted;
    }
  }

  return {
    hasPromo: hits.length > 0,
    hits,
    detectedLowerInr,
  };
}

export function parseRssItems(xmlText) {
  const items = [];
  const raw = String(xmlText || '');
  const entryRegex = /<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi;
  let match;
  while ((match = entryRegex.exec(raw)) !== null) {
    const block = match[1];
    const titleMatch = block.match(/<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
    const linkHrefMatch = block.match(/<link[^>]*href=["']([^"']+)["'][^>]*\/?>/i);
    const linkTagMatch = block.match(/<link[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
    const dateMatch = block.match(/<(?:pubDate|updated|published)[^>]*>([\s\S]*?)<\/(?:pubDate|updated|published)>/i);
    const descMatch = block.match(/<(?:description|summary|content)[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/(?:description|summary|content)>/i);

    const title = stripHtml(titleMatch ? titleMatch[1] : '');
    const url = (linkHrefMatch ? linkHrefMatch[1] : linkTagMatch ? linkTagMatch[1] : '').trim();
    const publishedAt = dateMatch ? dateMatch[1].trim() : null;
    const summary = stripHtml(descMatch ? descMatch[1] : '').slice(0, 320);

    if (title && url) {
      items.push({ title, url, publishedAt, summary });
    }
  }
  return items;
}

export function deduplicateByKey(items, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
