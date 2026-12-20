import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { ActiveTab } from './types/data';
import { useDashboardData } from './hooks/useDashboardData';
import { SignalStrip } from './components/SignalStrip';
import { AiOffersTab } from './components/AiOffersTab';
import { FreeGamesTab } from './components/FreeGamesTab';
import { ClaimedHistoryTab } from './components/ClaimedHistoryTab';
import { SetupDrawer } from './components/SetupDrawer';

export const App = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('ai_offers');
  const [setupOpen, setSetupOpen] = useState<boolean>(false);

  const {
    games,
    aiOffers,
    offerHistory,
    claimedHistory,
    status,
    settings,
    loading,
    refreshing,
    syncServerOnline,
    lastError,
    refresh,
    markGameClaimed,
    unmarkGameClaimed,
    addManualClaim,
    checkSyncServer,
    saveSettings,
  } = useDashboardData();

  return (
    <div className="app-shell">
      <SignalStrip
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        aiOffers={aiOffers}
        games={games}
        status={status}
        syncServerOnline={syncServerOnline}
        refreshing={refreshing}
        onRefresh={() => void refresh()}
        onOpenSetup={() => setSetupOpen(true)}
      />

      <main className="main-workspace">
        {lastError && (
          <div className="error-banner" role="alert">
            <AlertTriangle size={16} />
            <span>{lastError}</span>
          </div>
        )}

        {loading ? (
          <div className="loading-state">
            <div className="loading-bar" />
            <p>Loading live India AI prices and Steam + GOG feeds...</p>
          </div>
        ) : (
          <>
            {activeTab === 'ai_offers' && <AiOffersTab aiOffers={aiOffers} offerHistory={offerHistory} />}
            {activeTab === 'free_games' && (
              <FreeGamesTab
                games={games}
                onMarkClaimed={markGameClaimed}
                onUnmarkClaimed={unmarkGameClaimed}
              />
            )}
            {activeTab === 'claimed_history' && (
              <ClaimedHistoryTab
                claimedHistory={claimedHistory}
                onAddManualClaim={addManualClaim}
                onRemoveClaim={unmarkGameClaimed}
              />
            )}
          </>
        )}
      </main>

      <footer className="app-footer">
        <span>Personal Loot &amp; AI Deals Desk &middot; Steam + GOG + India AI INR Monitor</span>
        <span className="mono">Zero-password Brave extension &middot; 24/7 Cloud Cron</span>
      </footer>

      <SetupDrawer
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        settings={settings}
        onSaveSettings={saveSettings}
        onCheckSyncServer={checkSyncServer}
        status={status}
        games={games}
        aiOffers={aiOffers}
        syncServerOnline={syncServerOnline}
      />
    </div>
  );
};
