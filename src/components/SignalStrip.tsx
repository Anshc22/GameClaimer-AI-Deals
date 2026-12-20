import { Archive, Gamepad2, RefreshCw, Settings2, Sparkles } from 'lucide-react';
import type { ActiveTab, AiOffersPayload, GamesFeedPayload, MonitorStatusPayload } from '../types/data';
import { formatInr, formatRelativeTime } from '../utils/format';

interface SignalStripProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  aiOffers: AiOffersPayload;
  games: GamesFeedPayload;
  status: MonitorStatusPayload;
  syncServerOnline: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenSetup: () => void;
}

export const SignalStrip = ({
  activeTab,
  onSelectTab,
  aiOffers,
  games,
  status,
  syncServerOnline,
  refreshing,
  onRefresh,
  onOpenSetup,
}: SignalStripProps) => {
  const claimableNow = games.items.filter(
    (item) => item.claimStatus !== 'claimed' && item.claimStatus !== 'demo_cap_reached',
  ).length;

  return (
    <header className="signal-header">
      <div className="signal-shell">
        <div className="signal-top-row">
          <div className="brand-block">
            <div className="brand-mark" aria-hidden="true">
              <Gamepad2 size={18} />
            </div>
            <div>
              <h1 className="brand-title">Loot &amp; AI Deals</h1>
              <p className="brand-subtitle">Steam + GOG Auto-Claimer &middot; India AI Offer Ledger</p>
            </div>
          </div>

          <div className="signal-actions">
            <button
              type="button"
              className="btn-signal"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh feed data"
            >
              <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
              <span>{refreshing ? 'Refreshing' : 'Refresh'}</span>
            </button>
            <button type="button" className="btn-signal btn-signal-accent" onClick={onOpenSetup}>
              <Settings2 size={15} />
              <span>Setup &amp; Alerts</span>
            </button>
          </div>
        </div>

        <div className="telemetry-ribbon" role="region" aria-label="Live monitor summary">
          <div className="telemetry-cell">
            <span className="telemetry-label">Cloud Monitor</span>
            <span className="telemetry-value mono">
              <span className="pulse-dot pulse-dot-live" />
              {formatRelativeTime(status.lastMonitorRunAt || aiOffers.checkedAt)}
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-label">Active AI Offers (IN)</span>
            <span className="telemetry-value mono">
              {aiOffers.summary.activeOffers}
              <span className="telemetry-muted"> / {aiOffers.summary.totalPlans} plans</span>
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-label">Free Games / Demos</span>
            <span className="telemetry-value mono">
              {claimableNow}
              <span className="telemetry-muted"> ready &middot; {games.summary.totalActive} total</span>
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-label">Claimed Vault</span>
            <span className="telemetry-value mono">
              {status.claimedTotal}
              <span className="telemetry-muted">
                {status.totalSavedInr > 0 ? ` (${formatInr(status.totalSavedInr)} saved)` : ' logged'}
              </span>
            </span>
          </div>

          <div className="telemetry-cell">
            <span className="telemetry-label">Local Brave Sync</span>
            <span className="telemetry-value mono">
              <span className={`pulse-dot ${syncServerOnline ? 'pulse-dot-live' : 'pulse-dot-idle'}`} />
              {syncServerOnline ? 'Connected' : 'Extension / Offline'}
            </span>
          </div>
        </div>

        <nav className="primary-tabs" aria-label="Dashboard sections">
          <button
            type="button"
            className={`tab-btn ${activeTab === 'ai_offers' ? 'tab-btn-active' : ''}`}
            onClick={() => onSelectTab('ai_offers')}
          >
            <Sparkles size={16} />
            <span>AI Offers (India)</span>
            <span className="tab-count mono">{aiOffers.summary.activeOffers}</span>
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'free_games' ? 'tab-btn-active' : ''}`}
            onClick={() => onSelectTab('free_games')}
          >
            <Gamepad2 size={16} />
            <span>Free Games Now</span>
            <span className="tab-count mono">{games.summary.totalActive}</span>
          </button>

          <button
            type="button"
            className={`tab-btn ${activeTab === 'claimed_history' ? 'tab-btn-active' : ''}`}
            onClick={() => onSelectTab('claimed_history')}
          >
            <Archive size={16} />
            <span>Claimed History</span>
            <span className="tab-count mono">{status.claimedTotal}</span>
          </button>
        </nav>
      </div>
    </header>
  );
};
