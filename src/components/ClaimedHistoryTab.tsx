import { useMemo, useState } from 'react';
import { ArrowUpRight, Download, Plus, Search, Trash2 } from 'lucide-react';
import type { ClaimedGameRecord, ClaimedHistoryPayload, GameCategory, GameStore } from '../types/data';
import { categoryLabel, formatInr, formatShortDate } from '../utils/format';
import { GogIcon, SteamIcon, StoreIcon } from './BrandIcons';

interface ClaimedHistoryTabProps {
  claimedHistory: ClaimedHistoryPayload;
  onAddManualClaim: (record: Omit<ClaimedGameRecord, 'id' | 'claimedAt' | 'status'>) => Promise<void>;
  onRemoveClaim: (id: string) => Promise<void>;
}

export const ClaimedHistoryTab = ({
  claimedHistory,
  onAddManualClaim,
  onRemoveClaim,
}: ClaimedHistoryTabProps) => {
  const [storeFilter, setStoreFilter] = useState<'all' | GameStore>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | GameCategory>('all');
  const [query, setQuery] = useState<string>('');
  const [showAddForm, setShowAddForm] = useState<boolean>(false);

  const [title, setTitle] = useState<string>('');
  const [store, setStore] = useState<GameStore>('steam');
  const [category, setCategory] = useState<GameCategory>('full_game');
  const [storeUrl, setStoreUrl] = useState<string>('');
  const [worthInr, setWorthInr] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return claimedHistory.items.filter((item) => {
      if (storeFilter !== 'all' && item.store !== storeFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return `${item.title} ${item.store} ${item.note}`.toLowerCase().includes(q);
    });
  }, [claimedHistory.items, storeFilter, categoryFilter, query]);

  const stats = useMemo(() => {
    const claimedOnly = claimedHistory.items.filter((i) => i.status === 'claimed');
    return {
      total: claimedOnly.length,
      steam: claimedOnly.filter((i) => i.store === 'steam').length,
      gog: claimedOnly.filter((i) => i.store === 'gog').length,
      fullGames: claimedOnly.filter((i) => i.category === 'full_game').length,
      dlcs: claimedOnly.filter((i) => i.category === 'dlc').length,
      demos: claimedOnly.filter((i) => i.category === 'wishlist_demo' || i.category === 'featured_demo').length,
      savedInr: claimedOnly.reduce((sum, i) => sum + (Number(i.worthInr) || 0), 0),
    };
  }, [claimedHistory.items]);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(claimedHistory, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `claimed-games-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onAddManualClaim({
        title: title.trim(),
        store,
        category,
        storeUrl: storeUrl.trim() || (store === 'steam' ? 'https://store.steampowered.com/' : 'https://www.gog.com/'),
        steamAppId: null,
        worthInr: Number(worthInr) || 0,
        note: 'Logged manually from dashboard',
      });
      setTitle('');
      setStoreUrl('');
      setWorthInr('');
      setShowAddForm(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel-stack" aria-label="Claimed games archive">
      <div className="section-toolbar">
        <div>
          <h2 className="section-heading">Claimed Games Vault</h2>
          <p className="section-subcopy">
            Permanent log of Steam &amp; GOG games, free DLCs, and paid-game demos synced from your Brave extension
          </p>
        </div>

        <div className="toolbar-actions">
          <button type="button" className="btn-secondary" onClick={() => setShowAddForm((prev) => !prev)}>
            <Plus size={15} />
            <span>Log past claim</span>
          </button>
          <button type="button" className="btn-secondary" onClick={handleExport}>
            <Download size={15} />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      <div className="vault-metrics">
        <div className="metric-tile">
          <span className="metric-label">Total Claimed</span>
          <span className="metric-val mono">{stats.total}</span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Steam / GOG</span>
          <span className="metric-val mono">
            {stats.steam} / {stats.gog}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Games &middot; DLC &middot; Demos</span>
          <span className="metric-val mono">
            {stats.fullGames} &middot; {stats.dlcs} &middot; {stats.demos}
          </span>
        </div>
        <div className="metric-tile">
          <span className="metric-label">Estimated Saved</span>
          <span className="metric-val mono metric-val-emerald">{formatInr(stats.savedInr)}</span>
        </div>
      </div>

      {showAddForm && (
        <form className="manual-form" onSubmit={(e) => void handleSubmitManual(e)}>
          <h3>Log a previously claimed game</h3>
          <div className="manual-form-grid">
            <label>
              <span>Title</span>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Half-Life 2"
              />
            </label>
            <label>
              <span>Store</span>
              <select value={store} onChange={(e) => setStore(e.target.value as GameStore)}>
                <option value="steam">Steam</option>
                <option value="gog">GOG</option>
              </select>
            </label>
            <label>
              <span>Category</span>
              <select value={category} onChange={(e) => setCategory(e.target.value as GameCategory)}>
                <option value="full_game">Full Game</option>
                <option value="dlc">Free DLC</option>
                <option value="wishlist_demo">Wishlist Demo</option>
                <option value="featured_demo">Paid-Game Demo</option>
              </select>
            </label>
            <label>
              <span>Regular Value (INR, optional)</span>
              <input
                type="number"
                min="0"
                value={worthInr}
                onChange={(e) => setWorthInr(e.target.value)}
                placeholder="480"
              />
            </label>
            <label className="span-2">
              <span>Store URL (optional)</span>
              <input
                type="url"
                value={storeUrl}
                onChange={(e) => setStoreUrl(e.target.value)}
                placeholder="https://store.steampowered.com/app/..."
              />
            </label>
          </div>
          <div className="manual-form-actions">
            <button type="submit" className="btn-primary-sm" disabled={saving}>
              {saving ? 'Saving...' : 'Save to vault'}
            </button>
            <button type="button" className="btn-secondary-sm" onClick={() => setShowAddForm(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="toolbar-controls">
        <div className="search-field">
          <Search size={15} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search claimed archive..."
            aria-label="Search claimed archive"
          />
        </div>

        <div className="pill-group">
          <button
            type="button"
            className={`filter-pill ${storeFilter === 'all' ? 'filter-pill-active' : ''}`}
            onClick={() => setStoreFilter('all')}
          >
            All Stores
          </button>
          <button
            type="button"
            className={`filter-pill filter-pill-icon ${storeFilter === 'steam' ? 'filter-pill-active' : ''}`}
            onClick={() => setStoreFilter('steam')}
          >
            <SteamIcon size={13} /> Steam
          </button>
          <button
            type="button"
            className={`filter-pill filter-pill-icon ${storeFilter === 'gog' ? 'filter-pill-active' : ''}`}
            onClick={() => setStoreFilter('gog')}
          >
            <GogIcon size={13} /> GOG
          </button>
        </div>

        <div className="pill-group">
          <button
            type="button"
            className={`filter-pill ${categoryFilter === 'all' ? 'filter-pill-active' : ''}`}
            onClick={() => setCategoryFilter('all')}
          >
            All Types
          </button>
          <button
            type="button"
            className={`filter-pill ${categoryFilter === 'full_game' ? 'filter-pill-active' : ''}`}
            onClick={() => setCategoryFilter('full_game')}
          >
            Full Games
          </button>
          <button
            type="button"
            className={`filter-pill ${categoryFilter === 'dlc' ? 'filter-pill-active' : ''}`}
            onClick={() => setCategoryFilter('dlc')}
          >
            DLC
          </button>
          <button
            type="button"
            className={`filter-pill ${categoryFilter === 'wishlist_demo' ? 'filter-pill-active' : ''}`}
            onClick={() => setCategoryFilter('wishlist_demo')}
          >
            Wishlist Demos
          </button>
          <button
            type="button"
            className={`filter-pill ${categoryFilter === 'featured_demo' ? 'filter-pill-active' : ''}`}
            onClick={() => setCategoryFilter('featured_demo')}
          >
            Paid Demos
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-card">
          <h3>Your claimed vault is ready</h3>
          <p>
            Load the Brave extension from the <code>extension/</code> folder and run a claim check — every Steam and GOG
            item it claims will appear here automatically, or click &ldquo;Log past claim&rdquo; above.
          </p>
        </div>
      ) : (
        <div className="table-card">
          <table className="data-table">
            <thead>
              <tr>
                <th>Claimed On</th>
                <th>Store</th>
                <th>Title</th>
                <th>Type</th>
                <th>Value</th>
                <th>Note</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr key={item.id}>
                  <td className="mono">{formatShortDate(item.claimedAt)}</td>
                  <td>
                    <span className={`store-inline ${item.store === 'steam' ? 'store-steam' : 'store-gog'}`}>
                      <StoreIcon store={item.store} size={12} />
                      <span>{item.store.toUpperCase()}</span>
                    </span>
                  </td>
                  <td>
                    <strong>{item.title}</strong>
                  </td>
                  <td>{categoryLabel(item.category)}</td>
                  <td className="mono">{item.worthInr > 0 ? formatInr(item.worthInr) : 'Free'}</td>
                  <td>{item.note}</td>
                  <td>
                    <div className="table-row-actions">
                      {item.storeUrl && (
                        <a href={item.storeUrl} target="_blank" rel="noreferrer" className="link-inline">
                          Store <ArrowUpRight size={13} />
                        </a>
                      )}
                      <button
                        type="button"
                        className="btn-icon-danger"
                        title="Remove from vault"
                        aria-label={`Remove ${item.title}`}
                        onClick={() => void onRemoveClaim(item.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
