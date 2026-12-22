import { useMemo, useState } from 'react';
import { ArrowUpRight, Check, CheckCircle2, Clock, Gamepad2, RotateCcw, Search, Star } from 'lucide-react';
import type { GameCategory, GameDealItem, GameStore, GamesFeedPayload } from '../types/data';
import {
  categoryLabel,
  claimStatusLabel,
  decodeHtmlEntities,
  formatCountdown,
  formatInr,
  formatRelativeTime,
} from '../utils/format';
import { GogIcon, SteamIcon, StoreIcon } from './BrandIcons';

interface FreeGamesTabProps {
  games: GamesFeedPayload;
  onMarkClaimed: (item: GameDealItem) => Promise<void>;
  onUnmarkClaimed: (id: string) => Promise<void>;
}

interface GameThumbnailProps {
  item: GameDealItem;
  eager: boolean;
}

const GameThumbnail = ({ item, eager }: GameThumbnailProps) => {
  const fallbackSteamThumb = item.steamAppId
    ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.steamAppId}/header.jpg`
    : null;

  const [src, setSrc] = useState<string | null>(item.thumbnail || fallbackSteamThumb);
  const [failed, setFailed] = useState<boolean>(false);

  const handleError = () => {
    if (fallbackSteamThumb && src !== fallbackSteamThumb) {
      setSrc(fallbackSteamThumb);
      return;
    }
    setFailed(true);
  };

  if (!src || failed) {
    return (
      <div className="game-thumb-placeholder">
        <Gamepad2 size={28} />
        <span>{item.store.toUpperCase()}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={item.title}
      className="game-thumb"
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={handleError}
    />
  );
};

type StoreFilter = 'all' | GameStore;
type CategoryFilter = 'all' | GameCategory;
type StatusFilter = 'all' | 'auto_claimable' | 'manual_only' | 'claimed';
type GameSortMode =
  | 'recommended'
  | 'reviews_desc'
  | 'rating_desc'
  | 'price_desc'
  | 'price_asc'
  | 'newest'
  | 'expiring_soon'
  | 'title_asc';

const PAGE_SIZE = 24;

const getGamePrice = (item: GameDealItem): number => item.priceInr || item.worthInr || 0;

export const FreeGamesTab = ({ games, onMarkClaimed, onUnmarkClaimed }: FreeGamesTabProps) => {
  const [storeFilter, setStoreFilter] = useState<StoreFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<GameSortMode>('recommended');
  const [query, setQuery] = useState<string>('');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const statusCounts = useMemo(() => {
    let autoClaimable = 0;
    let manualOnly = 0;
    let claimed = 0;
    for (const item of games.items) {
      if (item.claimStatus === 'queued_for_laptop') autoClaimable += 1;
      else if (item.claimStatus === 'manual_only') manualOnly += 1;
      else if (item.claimStatus === 'claimed') claimed += 1;
    }
    return { autoClaimable, manualOnly, claimed };
  }, [games.items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const statusRank: Record<GameDealItem['claimStatus'], number> = {
      queued_for_laptop: 0,
      manual_only: 1,
      login_required: 2,
      base_game_required: 3,
      demo_cap_reached: 4,
      claimed: 5,
    };
    const catRank: Record<GameDealItem['category'], number> = {
      full_game: 0,
      dlc: 1,
      wishlist_demo: 2,
      featured_demo: 3,
    };
    return games.items
      .filter((item) => {
        if (storeFilter !== 'all' && item.store !== storeFilter) return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (statusFilter === 'auto_claimable' && item.claimStatus !== 'queued_for_laptop') return false;
        if (statusFilter === 'manual_only' && item.claimStatus !== 'manual_only') return false;
        if (statusFilter === 'claimed' && item.claimStatus !== 'claimed') return false;
        if (!q) return true;
        return `${item.title} ${item.store} ${item.source} ${item.statusNote}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sortMode === 'reviews_desc') {
          const diff = (b.reviewCount || 0) - (a.reviewCount || 0);
          if (diff !== 0) return diff;
          return (b.reviewPercent || 0) - (a.reviewPercent || 0);
        }
        if (sortMode === 'rating_desc') {
          const diff = (b.reviewPercent ?? -1) - (a.reviewPercent ?? -1);
          if (diff !== 0) return diff;
          return (b.reviewCount || 0) - (a.reviewCount || 0);
        }
        if (sortMode === 'price_desc') {
          const diff = getGamePrice(b) - getGamePrice(a);
          if (diff !== 0) return diff;
          return (b.reviewCount || 0) - (a.reviewCount || 0);
        }
        if (sortMode === 'price_asc') {
          const pa = getGamePrice(a);
          const pb = getGamePrice(b);
          if (pa === 0 && pb > 0) return 1;
          if (pb === 0 && pa > 0) return -1;
          return pa - pb;
        }
        if (sortMode === 'newest') {
          const da = a.releaseDate ? Date.parse(a.releaseDate) : 0;
          const db = b.releaseDate ? Date.parse(b.releaseDate) : 0;
          return db - da;
        }
        if (sortMode === 'expiring_soon') {
          const ea = a.expiresAt ? Date.parse(a.expiresAt) : Number.MAX_SAFE_INTEGER;
          const eb = b.expiresAt ? Date.parse(b.expiresAt) : Number.MAX_SAFE_INTEGER;
          return ea - eb;
        }
        if (sortMode === 'title_asc') {
          return decodeHtmlEntities(a.title).localeCompare(decodeHtmlEntities(b.title));
        }
        const sDiff = statusRank[a.claimStatus] - statusRank[b.claimStatus];
        if (sDiff !== 0) return sDiff;
        return catRank[a.category] - catRank[b.category];
      });
  }, [games.items, storeFilter, categoryFilter, statusFilter, sortMode, query]);

  const displayedItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount],
  );
  const remainingCount = Math.max(0, filteredItems.length - displayedItems.length);

  const updateStoreFilter = (next: StoreFilter) => {
    setStoreFilter(next);
    setVisibleCount(PAGE_SIZE);
  };
  const updateCategoryFilter = (next: CategoryFilter) => {
    setCategoryFilter(next);
    setVisibleCount(PAGE_SIZE);
  };
  const updateStatusFilter = (next: StatusFilter) => {
    setStatusFilter(next);
    setVisibleCount(PAGE_SIZE);
  };
  const updateQuery = (next: string) => {
    setQuery(next);
    setVisibleCount(PAGE_SIZE);
  };

  const handleMarkClaimed = async (item: GameDealItem) => {
    setClaimingId(item.id);
    try {
      await onMarkClaimed(item);
    } finally {
      setClaimingId(null);
    }
  };

  const handleUnmark = async (id: string) => {
    setClaimingId(id);
    try {
      await onUnmarkClaimed(id);
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <section className="panel-stack" aria-label="Active Steam and GOG free games">
      <div className="section-toolbar">
        <div>
          <h2 className="section-heading">Free Games, DLC &amp; Paid-Game Demos Now</h2>
          <p className="section-subcopy">
            Steam + GOG only &middot; Free Weekends excluded &middot; Featured demo cap:{' '}
            <span className="mono">{games.config.maxFeaturedDemosPerDay}/day</span> (Wishlist demos uncapped)
            &middot; Updated <span className="mono">{formatRelativeTime(games.checkedAt)}</span>
          </p>
        </div>

        <div className="toolbar-controls">
          <div className="search-field">
            <Search size={15} />
            <input
              type="search"
              value={query}
              onChange={(e) => updateQuery(e.target.value)}
              placeholder="Search game, DLC, or demo..."
              aria-label="Search free games"
            />
          </div>

          <div className="pill-group" role="group" aria-label="Filter by store">
            <button
              type="button"
              className={`filter-pill ${storeFilter === 'all' ? 'filter-pill-active' : ''}`}
              onClick={() => updateStoreFilter('all')}
            >
              Both Stores
            </button>
            <button
              type="button"
              className={`filter-pill filter-pill-icon ${storeFilter === 'steam' ? 'filter-pill-active' : ''}`}
              onClick={() => updateStoreFilter('steam')}
            >
              <SteamIcon size={13} /> Steam
            </button>
            <button
              type="button"
              className={`filter-pill filter-pill-icon ${storeFilter === 'gog' ? 'filter-pill-active' : ''}`}
              onClick={() => updateStoreFilter('gog')}
            >
              <GogIcon size={13} /> GOG
            </button>
          </div>

          <div className="pill-group" role="group" aria-label="Filter by claim status">
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'all' ? 'filter-pill-active' : ''}`}
              onClick={() => updateStatusFilter('all')}
            >
              All Status
            </button>
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'auto_claimable' ? 'filter-pill-active' : ''}`}
              onClick={() => updateStatusFilter('auto_claimable')}
            >
              Auto-Claimable ({statusCounts.autoClaimable})
            </button>
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'manual_only' ? 'filter-pill-active' : ''}`}
              onClick={() => updateStatusFilter('manual_only')}
            >
              Manual Key ({statusCounts.manualOnly})
            </button>
            <button
              type="button"
              className={`filter-pill ${statusFilter === 'claimed' ? 'filter-pill-active' : ''}`}
              onClick={() => updateStatusFilter('claimed')}
            >
              Claimed ({statusCounts.claimed})
            </button>
          </div>

          <div className="pill-group" role="group" aria-label="Filter by category">
            <button
              type="button"
              className={`filter-pill ${categoryFilter === 'all' ? 'filter-pill-active' : ''}`}
              onClick={() => updateCategoryFilter('all')}
            >
              All ({games.summary.totalActive})
            </button>
            <button
              type="button"
              className={`filter-pill ${categoryFilter === 'full_game' ? 'filter-pill-active' : ''}`}
              onClick={() => updateCategoryFilter('full_game')}
            >
              Full Games ({games.summary.fullGames})
            </button>
            <button
              type="button"
              className={`filter-pill ${categoryFilter === 'dlc' ? 'filter-pill-active' : ''}`}
              onClick={() => updateCategoryFilter('dlc')}
            >
              Free DLC ({games.summary.dlcs})
            </button>
            <button
              type="button"
              className={`filter-pill ${categoryFilter === 'wishlist_demo' ? 'filter-pill-active' : ''}`}
              onClick={() => updateCategoryFilter('wishlist_demo')}
            >
              Wishlist Demos ({games.summary.wishlistDemos})
            </button>
            <button
              type="button"
              className={`filter-pill ${categoryFilter === 'featured_demo' ? 'filter-pill-active' : ''}`}
              onClick={() => updateCategoryFilter('featured_demo')}
            >
              Paid Demos ({games.summary.featuredDemos})
            </button>
          </div>

          <label className="sort-field">
            <span>Sort</span>
            <select
              value={sortMode}
              onChange={(e) => {
                setSortMode(e.target.value as GameSortMode);
                setVisibleCount(PAGE_SIZE);
              }}
              aria-label="Sort games and demos"
            >
              <option value="recommended">Recommended</option>
              <option value="reviews_desc">Most Reviews</option>
              <option value="rating_desc">Highest Rated (%)</option>
              <option value="price_desc">Game Price: High &rarr; Low</option>
              <option value="price_asc">Game Price: Low &rarr; High</option>
              <option value="newest">Newest Released</option>
              <option value="expiring_soon">Expiring Soonest</option>
              <option value="title_asc">Title: A &rarr; Z</option>
            </select>
          </label>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="empty-card">
          <Gamepad2 size={24} />
          <h3>No active items match this filter</h3>
          <p>
            Steam and GOG giveaways drop sporadically. Your cloud monitor checks every 2–4 hours and sends WhatsApp +
            Email alerts the moment one goes live.
          </p>
          {(storeFilter !== 'all' || categoryFilter !== 'all' || statusFilter !== 'all' || query) && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setStoreFilter('all');
                setCategoryFilter('all');
                setStatusFilter('all');
                setQuery('');
              }}
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="games-grid">
            {displayedItems.map((item, idx) => {
            const isClaimed = item.claimStatus === 'claimed';
            return (
              <article key={item.id} className={`game-card ${isClaimed ? 'game-card-claimed' : ''}`}>
                <div className="game-thumb-wrap">
                  <GameThumbnail item={item} eager={idx < 9} />
                  <span className={`store-chip ${item.store === 'steam' ? 'store-steam' : 'store-gog'}`}>
                    <StoreIcon store={item.store} size={13} />
                    <span>{item.store.toUpperCase()}</span>
                  </span>
                  <span className="cat-chip">{categoryLabel(item.category)}</span>
                </div>

                <div className="game-card-body">
                  <h3 className="game-title">{decodeHtmlEntities(item.title)}</h3>
                  <div className="game-meta-row mono">
                    <span>
                      {getGamePrice(item) > 0
                        ? `${item.category === 'full_game' || item.category === 'dlc' ? 'Worth' : 'Game'} ${formatInr(getGamePrice(item))}`
                        : item.worthOriginal || 'Free to keep'}
                    </span>
                    <span className="dot-sep">&bull;</span>
                    <span>
                      <Clock size={12} /> {item.expiresAt ? formatCountdown(item.expiresAt) : item.releaseDate || 'Limited window'}
                    </span>
                  </div>

                  {(item.reviewPercent !== null && item.reviewPercent !== undefined) || (item.reviewCount && item.reviewCount > 0) ? (
                    <div className="review-meta-row mono">
                      <Star size={12} className="star-icon" />
                      {item.reviewPercent !== null && item.reviewPercent !== undefined && (
                        <strong>{item.reviewPercent}%</strong>
                      )}
                      {item.reviewLabel && <span>{item.reviewLabel}</span>}
                      {item.reviewCount && item.reviewCount > 1 && (
                        <span className="review-count">({item.reviewCount.toLocaleString('en-IN')} reviews)</span>
                      )}
                    </div>
                  ) : null}

                  <div className="status-row">
                    <span
                      className={`badge ${
                        isClaimed
                          ? 'badge-emerald'
                          : item.claimStatus === 'queued_for_laptop'
                            ? 'badge-cobalt'
                            : 'badge-amber'
                      }`}
                    >
                      {isClaimed && <CheckCircle2 size={13} />}
                      {claimStatusLabel(item.claimStatus)}
                    </span>
                    <span className="status-note">{item.statusNote}</span>
                  </div>

                  <div className="game-actions">
                    <a
                      href={item.storeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-primary-sm"
                    >
                      Open Store <ArrowUpRight size={14} />
                    </a>

                    {!isClaimed ? (
                      <button
                        type="button"
                        className="btn-secondary-sm"
                        disabled={claimingId === item.id}
                        onClick={() => void handleMarkClaimed(item)}
                      >
                        <Check size={14} />
                        {claimingId === item.id ? 'Saving...' : 'Mark Claimed'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary-sm"
                        disabled={claimingId === item.id}
                        onClick={() => void handleUnmark(item.id)}
                      >
                        <RotateCcw size={13} />
                        Undo
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          </div>

          {remainingCount > 0 && (
            <div className="pagination-bar">
              <span className="pagination-meta mono">
                Showing {displayedItems.length} of {filteredItems.length} items
              </span>
              <div className="pagination-actions">
                <button
                  type="button"
                  className="btn-primary-sm"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                >
                  Load {Math.min(PAGE_SIZE, remainingCount)} more ({remainingCount} left)
                </button>
                <button
                  type="button"
                  className="btn-secondary-sm"
                  onClick={() => setVisibleCount(filteredItems.length)}
                >
                  Show all ({filteredItems.length})
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
