import { describe, expect, it } from 'vitest';
import {
  applyDemoDailyCap,
  classifyGameCategory,
  deduplicateByKey,
  detectPromoSignals,
  extractInrPricesFromText,
  isWeekendOrTimedTrial,
  parseRssItems,
  parseWorthToInr,
} from '../scripts/lib/rules.mjs';

describe('Game deal filtering rules', () => {
  it('excludes Free Weekends and timed trials', () => {
    expect(isWeekendOrTimedTrial('Call of Duty Free Weekend on Steam')).toBe(true);
    expect(isWeekendOrTimedTrial('Play free until Sunday at 10 AM')).toBe(true);
    expect(isWeekendOrTimedTrial('Try free for 3 days — weekend trial')).toBe(true);
    expect(isWeekendOrTimedTrial('Half-Life 2 — 100% off Free to Keep forever')).toBe(false);
    expect(isWeekendOrTimedTrial('Hades II — Official Playable Demo')).toBe(false);
  });

  it('classifies full games, DLCs, wishlist demos, and featured demos', () => {
    expect(classifyGameCategory({ title: 'Portal 2', type: 'Game' })).toBe('full_game');
    expect(classifyGameCategory({ title: 'Stellaris Soundtrack DLC', type: 'DLC' })).toBe('dlc');
    expect(classifyGameCategory({ title: 'Silksong Demo', isWishlist: true })).toBe('wishlist_demo');
    expect(classifyGameCategory({ title: 'Indie RPG Demo', isWishlist: false })).toBe('featured_demo');
  });

  it('caps only featured demos while leaving full games, DLCs, and wishlist demos uncapped', () => {
    const items = [
      { id: 'g1', category: 'full_game', claimStatus: 'queued_for_laptop', statusNote: 'ready' },
      { id: 'd1', category: 'dlc', claimStatus: 'queued_for_laptop', statusNote: 'ready' },
      { id: 'w1', category: 'wishlist_demo', claimStatus: 'queued_for_laptop', statusNote: 'ready' },
      { id: 'f1', category: 'featured_demo', claimStatus: 'queued_for_laptop', statusNote: 'ready' },
      { id: 'f2', category: 'featured_demo', claimStatus: 'queued_for_laptop', statusNote: 'ready' },
      { id: 'f3', category: 'featured_demo', claimStatus: 'queued_for_laptop', statusNote: 'ready' },
    ];

    const capped = applyDemoDailyCap(items, 2);
    expect(capped.find((i) => i.id === 'g1')?.claimStatus).toBe('queued_for_laptop');
    expect(capped.find((i) => i.id === 'd1')?.claimStatus).toBe('queued_for_laptop');
    expect(capped.find((i) => i.id === 'w1')?.claimStatus).toBe('queued_for_laptop');
    expect(capped.find((i) => i.id === 'f1')?.claimStatus).toBe('queued_for_laptop');
    expect(capped.find((i) => i.id === 'f2')?.claimStatus).toBe('queued_for_laptop');
    expect(capped.find((i) => i.id === 'f3')?.claimStatus).toBe('demo_cap_reached');
  });

  it('parses USD and INR worth strings cleanly', () => {
    expect(parseWorthToInr('$19.99', 86)).toBe(1719);
    expect(parseWorthToInr('₹1,499')).toBe(1499);
    expect(parseWorthToInr('N/A')).toBe(0);
  });

  it('deduplicates items by stable key', () => {
    const res = deduplicateByKey(
      [
        { id: '1', appId: 400 },
        { id: '2', appId: 400 },
        { id: '3', appId: 620 },
      ],
      (x) => String(x.appId),
    );
    expect(res).toHaveLength(2);
    expect(res[0].id).toBe('1');
  });
});

describe('India AI offer detection rules', () => {
  it('detects official percentage discounts and lower INR pricing', () => {
    const plan = { regularPriceInr: 1999 };
    const result = detectPromoSignals('Limited-time India offer: ChatGPT Plus 50% off at ₹999/month', plan);
    expect(result.hasPromo).toBe(true);
    expect(result.detectedLowerInr).toBe(999);
    expect(result.hits.some((h) => h.percent === 50)).toBe(true);
  });

  it('detects India telecom/UPI bundles and student offers', () => {
    const plan = { regularPriceInr: 1720 };
    const bundleRes = detectPromoSignals('Jio Recharge Bundle gives 3 months free AI Pro access', plan);
    expect(bundleRes.hasPromo).toBe(true);
    expect(bundleRes.hits.some((h) => h.type === 'india_bundle')).toBe(true);

    const studentRes = detectPromoSignals('Cursor Pro Student Offer — free for 1 year', plan);
    expect(studentRes.hasPromo).toBe(true);
    expect(studentRes.hits.some((h) => h.type === 'student_offer')).toBe(true);
  });

  it('does not false-positive when a multi-tier page lists a cheaper tier without promo terms', () => {
    const plan = { regularPriceInr: 19900 };
    const result = detectPromoSignals('Compare ChatGPT Plus ₹1,999/mo, Business ₹10,699/mo, and Pro ₹19,900/mo.', plan);
    expect(result.hasPromo).toBe(false);
    expect(result.detectedLowerInr).toBeNull();
  });

  it('extracts valid INR prices while ignoring noise', () => {
    expect(extractInrPricesFromText('Now ₹399/mo or Rs. 1,999/month (₹10 fee)')).toEqual([399, 1999]);
  });

  it('parses RSS and Atom feeds cleanly', () => {
    const xml = `
      <feed>
        <entry>
          <title><![CDATA[Cursor Pro Student Free 1 Year Offer]]></title>
          <link href="https://example.com/cursor-deal" />
          <updated>2026-12-20T10:00:00Z</updated>
          <summary>Verified student deal</summary>
        </entry>
      </feed>
    `;
    const parsed = parseRssItems(xml);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].title).toBe('Cursor Pro Student Free 1 Year Offer');
    expect(parsed[0].url).toBe('https://example.com/cursor-deal');
  });
});
