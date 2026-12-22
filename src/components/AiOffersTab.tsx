import { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Clock, Flame, Search, ShieldCheck, SlidersHorizontal, Tag } from 'lucide-react';
import type { AiOffersPayload, AiPlanOffer, OfferHistoryPayload } from '../types/data';
import { formatInr, formatRelativeTime, formatShortDate, offerTypeLabel, trustLabel } from '../utils/format';
import { AiPlatformBadge } from './BrandIcons';

interface AiOffersTabProps {
  aiOffers: AiOffersPayload;
  offerHistory: OfferHistoryPayload;
}

type AiFilter = 'all' | 'active_offers' | 'coding_ai' | 'bundles';
type PriceTier = 'any' | 'under_1000' | '1000_to_2500' | 'over_2500';
type SortMode = 'offers_first' | 'price_asc' | 'price_desc';

const getEffectivePrice = (plan: AiPlanOffer): number =>
  plan.totalPayableInr ?? plan.offerPriceInr ?? plan.regularPriceInr;

export const AiOffersTab = ({ aiOffers, offerHistory }: AiOffersTabProps) => {
  const [filter, setFilter] = useState<AiFilter>('all');
  const [priceTier, setPriceTier] = useState<PriceTier>('any');
  const [maxPriceInput, setMaxPriceInput] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('offers_first');
  const [query, setQuery] = useState<string>('');
  const [showHistory, setShowHistory] = useState<boolean>(false);

  const parsedMaxPrice = useMemo(() => {
    const trimmed = maxPriceInput.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [maxPriceInput]);

  const tierCounts = useMemo(() => {
    let under1000 = 0;
    let mid = 0;
    let over2500 = 0;
    for (const plan of aiOffers.plans) {
      const price = getEffectivePrice(plan);
      if (price < 1000) under1000 += 1;
      else if (price <= 2500) mid += 1;
      else over2500 += 1;
    }
    return { under1000, mid, over2500 };
  }, [aiOffers.plans]);

  const filteredPlans = useMemo(() => {
    const q = query.trim().toLowerCase();
    return aiOffers.plans.filter((plan) => {
      if (filter === 'active_offers' && !plan.hasActiveOffer) return false;
      if (filter === 'coding_ai' && plan.category !== 'coding_ai') return false;
      if (filter === 'bundles' && plan.offerType !== 'bundle' && plan.offerType !== 'student') return false;

      const price = getEffectivePrice(plan);
      if (priceTier === 'under_1000' && price >= 1000) return false;
      if (priceTier === '1000_to_2500' && (price < 1000 || price > 2500)) return false;
      if (priceTier === 'over_2500' && price <= 2500) return false;
      if (parsedMaxPrice !== null && price > parsedMaxPrice) return false;

      if (!q) return true;
      return `${plan.company} ${plan.product} ${plan.plan} ${plan.offerHeadline} ${plan.eligibility}`
        .toLowerCase()
        .includes(q);
    });
  }, [aiOffers.plans, filter, priceTier, parsedMaxPrice, query]);

  const sortedPlans = useMemo(() => {
    return [...filteredPlans].sort((a, b) => {
      if (sortMode === 'price_asc') {
        return getEffectivePrice(a) - getEffectivePrice(b);
      }
      if (sortMode === 'price_desc') {
        return getEffectivePrice(b) - getEffectivePrice(a);
      }
      if (a.hasActiveOffer !== b.hasActiveOffer) return a.hasActiveOffer ? -1 : 1;
      if (a.trustLevel === 'verified_official' && b.trustLevel !== 'verified_official') return -1;
      if (b.trustLevel === 'verified_official' && a.trustLevel !== 'verified_official') return 1;
      return getEffectivePrice(a) - getEffectivePrice(b);
    });
  }, [filteredPlans, sortMode]);

  const hasActiveFilter =
    filter !== 'all' || priceTier !== 'any' || parsedMaxPrice !== null || query.trim().length > 0;

  const resetAllFilters = () => {
    setFilter('all');
    setPriceTier('any');
    setMaxPriceInput('');
    setQuery('');
  };

  return (
    <section className="panel-stack" aria-label="India AI subscription offers">
      <div className="section-toolbar">
        <div>
          <h2 className="section-heading">India AI Subscriptions &amp; Live Offers</h2>
          <p className="section-subcopy">
            Tracking ChatGPT, Claude, Google AI, Grok, Meta AI, Cursor, GitHub Copilot, Codex &amp; Windsurf in INR
            (with 18% GST breakdown) &middot; Last checked <span className="mono">{formatRelativeTime(aiOffers.checkedAt)}</span>
          </p>
        </div>

        <div className="toolbar-controls">
          <div className="search-field">
            <Search size={15} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search plans, offers..."
              aria-label="Search AI subscriptions"
            />
          </div>

          <div className="pill-group" role="group" aria-label="Filter AI subscriptions">
            <button
              type="button"
              className={`filter-pill ${filter === 'all' ? 'filter-pill-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All ({aiOffers.plans.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${filter === 'active_offers' ? 'filter-pill-active' : ''}`}
              onClick={() => setFilter('active_offers')}
            >
              Active Offers ({aiOffers.summary.activeOffers})
            </button>
            <button
              type="button"
              className={`filter-pill ${filter === 'coding_ai' ? 'filter-pill-active' : ''}`}
              onClick={() => setFilter('coding_ai')}
            >
              Coding AI
            </button>
            <button
              type="button"
              className={`filter-pill ${filter === 'bundles' ? 'filter-pill-active' : ''}`}
              onClick={() => setFilter('bundles')}
            >
              Bundles / Student
            </button>
          </div>
        </div>
      </div>

      <div className="price-filter-bar" role="region" aria-label="Filter AI plans by INR price">
        <div className="price-filter-left">
          <span className="price-filter-label">
            <SlidersHorizontal size={14} />
            <span>Price (INR/mo)</span>
          </span>

          <div className="pill-group" role="group" aria-label="INR price brackets">
            <button
              type="button"
              className={`filter-pill ${priceTier === 'any' ? 'filter-pill-active' : ''}`}
              onClick={() => setPriceTier('any')}
            >
              Any Price
            </button>
            <button
              type="button"
              className={`filter-pill ${priceTier === 'under_1000' ? 'filter-pill-active' : ''}`}
              onClick={() => setPriceTier('under_1000')}
            >
              Under ₹1,000 ({tierCounts.under1000})
            </button>
            <button
              type="button"
              className={`filter-pill ${priceTier === '1000_to_2500' ? 'filter-pill-active' : ''}`}
              onClick={() => setPriceTier('1000_to_2500')}
            >
              ₹1,000 – ₹2,500 ({tierCounts.mid})
            </button>
            <button
              type="button"
              className={`filter-pill ${priceTier === 'over_2500' ? 'filter-pill-active' : ''}`}
              onClick={() => setPriceTier('over_2500')}
            >
              ₹2,500+ ({tierCounts.over2500})
            </button>
          </div>
        </div>

        <div className="price-filter-right">
          <label className="max-price-field">
            <span>Max ₹</span>
            <input
              type="number"
              min="0"
              step="100"
              value={maxPriceInput}
              onChange={(e) => setMaxPriceInput(e.target.value)}
              placeholder="e.g. 2000"
              aria-label="Maximum monthly price in INR"
            />
          </label>

          <label className="sort-field">
            <span>Sort</span>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort AI subscriptions"
            >
              <option value="offers_first">Offers First</option>
              <option value="price_asc">Price: Low &rarr; High</option>
              <option value="price_desc">Price: High &rarr; Low</option>
            </select>
          </label>

          {hasActiveFilter && (
            <button type="button" className="btn-clear-inline" onClick={resetAllFilters}>
              Clear filters
            </button>
          )}
        </div>
      </div>

      {sortedPlans.length === 0 ? (
        <div className="empty-card">
          <Tag size={22} />
          <h3>No subscriptions match this price or filter</h3>
          <p>
            Adjust the INR price range or switch back to Any Price to inspect all {aiOffers.plans.length} tracked India
            plans.
          </p>
          <button type="button" className="btn-secondary" onClick={resetAllFilters}>
            Show all plans
          </button>
        </div>
      ) : (
        <div className="ledger-grid">
          {sortedPlans.map((plan) => (
            <article
              key={plan.id}
              className={`offer-card ${plan.hasActiveOffer ? 'offer-card-active' : ''}`}
            >
              <div className="offer-card-head">
                <div className="offer-brand-row">
                  <AiPlatformBadge company={plan.company} product={plan.product} />
                  <div>
                    <div className="card-eyebrow">
                      <span>{plan.company}</span>
                      <span className="dot-sep">&bull;</span>
                      <span>{plan.category === 'coding_ai' ? 'Coding AI' : 'General AI'}</span>
                    </div>
                    <h3 className="card-title">
                      {plan.product} <span className="card-plan-name">{plan.plan}</span>
                    </h3>
                  </div>
                </div>

                <span
                  className={`badge ${
                    plan.trustLevel === 'verified_official'
                      ? 'badge-emerald'
                      : plan.trustLevel === 'community_reported'
                        ? 'badge-amber'
                        : 'badge-slate'
                  }`}
                >
                  {plan.trustLevel === 'verified_official' && <ShieldCheck size={13} />}
                  {plan.trustLevel === 'community_reported' && <Flame size={13} />}
                  {trustLabel(plan.trustLevel)}
                </span>
              </div>

              <div className="price-band">
                <div className="price-primary">
                  <span className="price-label">
                    {plan.hasActiveOffer && plan.offerPriceInr
                      ? 'Offer Total (incl. GST)'
                      : plan.gstMode === 'exclusive'
                        ? 'Est. Total (incl. 18% GST)'
                        : 'India Total (GST incl.)'}
                  </span>
                  <div className="price-figure-row mono">
                    <span className="price-big">
                      {formatInr(plan.totalPayableInr ?? plan.offerPriceInr ?? plan.regularPriceInr)}
                    </span>
                    <span className="price-unit">/mo</span>
                    {plan.offerPriceInr !== null && (
                      <span className="price-strike">{formatInr(plan.regularPriceInr)}</span>
                    )}
                    {plan.savingsPercent !== null && plan.savingsPercent > 0 && (
                      <span className="savings-chip">Save {plan.savingsPercent}%</span>
                    )}
                  </div>
                  {plan.basePriceInr !== undefined && plan.gstAmountInr !== undefined && (
                    <div className="tax-breakdown mono">
                      <span>Base {formatInr(plan.basePriceInr)}</span>
                      <span className="dot-sep">+</span>
                      <span>
                        GST ({plan.gstRatePercent ?? 18}%): {formatInr(plan.gstAmountInr)}
                      </span>
                      <span className="tax-mode-pill">
                        {plan.gstMode === 'exclusive' ? '+GST at checkout' : 'GST included'}
                      </span>
                    </div>
                  )}
                  {plan.annualNote && <div className="annual-note">{plan.annualNote}</div>}
                </div>

                {plan.regularPriceUsd && (
                  <span className="usd-ref mono">Ref ${plan.regularPriceUsd}/mo</span>
                )}
              </div>

              <div className={`offer-callout ${plan.hasActiveOffer ? 'offer-callout-live' : ''}`}>
                <div className="offer-callout-top">
                  <span className="offer-type-tag">{offerTypeLabel(plan.offerType)}</span>
                  <span className="offer-eligibility">{plan.eligibility}</span>
                </div>
                <p className="offer-headline">{plan.offerHeadline}</p>
              </div>

              {plan.communityDeals.length > 1 && (
                <div className="extra-deals">
                  <span className="extra-deals-label">Additional signals:</span>
                  <ul>
                    {plan.communityDeals.slice(1).map((deal) => (
                      <li key={deal.url}>
                        <a href={deal.url} target="_blank" rel="noreferrer">
                          {deal.title}
                        </a>
                        <span className="mono"> ({deal.source})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="card-footer">
                <span className="check-meta mono" title={plan.officialCheckNote}>
                  {plan.officialCheckOk ? <CheckCircle2 size={13} /> : <Clock size={13} />}
                  {plan.officialCheckOk ? 'Official page checked' : 'Baseline + community scan'}
                </span>

                <div className="card-links">
                  <a className="link-inline" href={plan.pricingUrl} target="_blank" rel="noreferrer">
                    Pricing <ArrowUpRight size={13} />
                  </a>
                  {plan.hasActiveOffer && plan.sourceUrl !== plan.pricingUrl && (
                    <a
                      className="link-inline link-inline-strong"
                      href={plan.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Verify offer <ArrowUpRight size={13} />
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="history-accordion">
        <div className="history-accordion-bar">
          <div>
            <h3>Detected AI Offer History</h3>
            <p>
              {offerHistory.entries.length} offer signal{offerHistory.entries.length === 1 ? '' : 's'} logged over
              time
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setShowHistory((prev) => !prev)}
          >
            {showHistory ? 'Hide history' : 'Show history'}
          </button>
        </div>

        {showHistory && (
          <div className="history-table-wrap">
            {offerHistory.entries.length === 0 ? (
              <p className="muted-note">
                No past AI offers logged yet. Whenever the 6-hour monitor spots a price cut or bundle, it is archived
                here permanently.
              </p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Detected</th>
                    <th>Plan</th>
                    <th>Type</th>
                    <th>Price / Savings</th>
                    <th>Signal</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {offerHistory.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="mono">{formatShortDate(entry.detectedAt)}</td>
                      <td>
                        <strong>{entry.product}</strong> {entry.plan}
                      </td>
                      <td>{offerTypeLabel(entry.offerType)}</td>
                      <td className="mono">
                        {entry.offerPriceInr ? `${formatInr(entry.offerPriceInr)} ` : ''}
                        {entry.savingsPercent ? `(${entry.savingsPercent}% off)` : formatInr(entry.regularPriceInr)}
                      </td>
                      <td>{entry.headline}</td>
                      <td>
                        <a href={entry.sourceUrl} target="_blank" rel="noreferrer" className="link-inline">
                          {entry.sourceName} <ArrowUpRight size={13} />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
