import { useCallback, useEffect, useState } from 'react';
import type {
  AiOffersPayload,
  ClaimedGameRecord,
  ClaimedHistoryPayload,
  GameDealItem,
  GamesFeedPayload,
  LocalSettings,
  MonitorStatusPayload,
  OfferHistoryPayload,
} from '../types/data';

const LOCAL_CLAIMS_KEY = 'loot_ai_local_claims_v1';
const LOCAL_SETTINGS_KEY = 'loot_ai_settings_v1';

const DEFAULT_SETTINGS: LocalSettings = {
  syncServerUrl: 'http://127.0.0.1:4179',
  syncToken: 'local-dev-token',
  steamWishlistId: '',
};

const EMPTY_GAMES: GamesFeedPayload = {
  checkedAt: null,
  config: {
    stores: ['steam', 'gog'],
    excludeWeekendTrials: true,
    includeFreeGames: true,
    includeFreeDlc: true,
    includeWishlistDemos: true,
    maxFeaturedDemosPerDay: 8,
    steamWishlistConfigured: false,
  },
  sources: {},
  summary: {
    totalActive: 0,
    fullGames: 0,
    dlcs: 0,
    wishlistDemos: 0,
    featuredDemos: 0,
    claimedCount: 0,
  },
  items: [],
};

const EMPTY_AI: AiOffersPayload = {
  checkedAt: null,
  region: 'India',
  currency: 'INR',
  summary: {
    totalPlans: 0,
    activeOffers: 0,
    verifiedOfficial: 0,
    communityReported: 0,
    officialPagesReachable: 0,
  },
  feeds: [],
  plans: [],
};

const EMPTY_OFFER_HISTORY: OfferHistoryPayload = {
  updatedAt: null,
  entries: [],
};

const EMPTY_CLAIMED: ClaimedHistoryPayload = {
  lastSyncedAt: null,
  items: [],
};

const EMPTY_STATUS: MonitorStatusPayload = {
  lastMonitorRunAt: null,
  lastClaimerSyncAt: null,
  claimedTotal: 0,
  totalSavedInr: 0,
  alertsConfigured: {
    email: false,
    whatsappCallMeBot: false,
  },
  lastNotifySent: 0,
};

const readLocalJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

async function fetchJsonOrFallback<T>(path: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

export interface DashboardState {
  games: GamesFeedPayload;
  aiOffers: AiOffersPayload;
  offerHistory: OfferHistoryPayload;
  claimedHistory: ClaimedHistoryPayload;
  status: MonitorStatusPayload;
  settings: LocalSettings;
  loading: boolean;
  refreshing: boolean;
  syncServerOnline: boolean;
  lastError: string | null;
  refresh: () => Promise<void>;
  markGameClaimed: (item: GameDealItem) => Promise<void>;
  unmarkGameClaimed: (id: string) => Promise<void>;
  addManualClaim: (record: Omit<ClaimedGameRecord, 'id' | 'claimedAt' | 'status'>) => Promise<void>;
  checkSyncServer: () => Promise<boolean>;
  saveSettings: (next: LocalSettings) => void;
}

export const useDashboardData = (): DashboardState => {
  const [games, setGames] = useState<GamesFeedPayload>(EMPTY_GAMES);
  const [aiOffers, setAiOffers] = useState<AiOffersPayload>(EMPTY_AI);
  const [offerHistory, setOfferHistory] = useState<OfferHistoryPayload>(EMPTY_OFFER_HISTORY);
  const [claimedHistory, setClaimedHistory] = useState<ClaimedHistoryPayload>(EMPTY_CLAIMED);
  const [status, setStatus] = useState<MonitorStatusPayload>(EMPTY_STATUS);
  const [settings, setSettings] = useState<LocalSettings>(() =>
    readLocalJson<LocalSettings>(LOCAL_SETTINGS_KEY, DEFAULT_SETTINGS),
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [syncServerOnline, setSyncServerOnline] = useState<boolean>(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const mergeWithLocalClaims = useCallback(
    (
      remoteGames: GamesFeedPayload,
      remoteClaimed: ClaimedHistoryPayload,
      localOverrides: ClaimedGameRecord[],
    ): { mergedGames: GamesFeedPayload; mergedClaimed: ClaimedHistoryPayload } => {
      const byId = new Map<string, ClaimedGameRecord>();
      for (const item of remoteClaimed.items) {
        byId.set(item.id, item);
      }
      for (const item of localOverrides) {
        if (!byId.has(item.id)) {
          byId.set(item.id, item);
        }
      }

      const sortedClaims = [...byId.values()].sort(
        (a, b) => Date.parse(b.claimedAt || '0') - Date.parse(a.claimedAt || '0'),
      );

      const mergedItems = remoteGames.items.map((game) => {
        const match = byId.get(game.id);
        if (!match) return game;
        return {
          ...game,
          claimStatus: match.status,
          statusNote: match.note,
        };
      });

      return {
        mergedGames: {
          ...remoteGames,
          items: mergedItems,
          summary: {
            ...remoteGames.summary,
            claimedCount: mergedItems.filter((i) => i.claimStatus === 'claimed').length,
          },
        },
        mergedClaimed: {
          lastSyncedAt: remoteClaimed.lastSyncedAt || sortedClaims[0]?.claimedAt || null,
          items: sortedClaims,
        },
      };
    },
    [],
  );

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setLastError(null);

      try {
        const [gamesRes, aiRes, historyRes, claimedRes, statusRes] = await Promise.all([
          fetchJsonOrFallback<GamesFeedPayload>('./data/games.json', EMPTY_GAMES),
          fetchJsonOrFallback<AiOffersPayload>('./data/ai-offers.json', EMPTY_AI),
          fetchJsonOrFallback<OfferHistoryPayload>('./data/offer-history.json', EMPTY_OFFER_HISTORY),
          fetchJsonOrFallback<ClaimedHistoryPayload>('./data/claimed-history.json', EMPTY_CLAIMED),
          fetchJsonOrFallback<MonitorStatusPayload>('./data/status.json', EMPTY_STATUS),
        ]);

        const localClaims = readLocalJson<ClaimedGameRecord[]>(LOCAL_CLAIMS_KEY, []);
        const { mergedGames, mergedClaimed } = mergeWithLocalClaims(gamesRes, claimedRes, localClaims);

        setGames(mergedGames);
        setAiOffers(aiRes);
        setOfferHistory(historyRes);
        setClaimedHistory(mergedClaimed);
        setStatus({
          ...statusRes,
          claimedTotal: mergedClaimed.items.filter((i) => i.status === 'claimed').length,
          totalSavedInr: mergedClaimed.items
            .filter((i) => i.status === 'claimed')
            .reduce((sum, i) => sum + (Number(i.worthInr) || 0), 0),
        });
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'Failed to load dashboard data');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [mergeWithLocalClaims],
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const persistClaim = useCallback(
    async (record: ClaimedGameRecord) => {
      const existing = readLocalJson<ClaimedGameRecord[]>(LOCAL_CLAIMS_KEY, []);
      const filtered = existing.filter((item) => item.id !== record.id);
      const nextLocal = [record, ...filtered];
      window.localStorage.setItem(LOCAL_CLAIMS_KEY, JSON.stringify(nextLocal));

      // Push to local sync server only when online
      if (syncServerOnline) {
        try {
          const res = await fetch(`${settings.syncServerUrl.replace(/\/$/, '')}/api/claims`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-sync-token': settings.syncToken,
            },
            body: JSON.stringify({ claims: [record] }),
          });
          if (!res.ok) {
            setSyncServerOnline(false);
          }
        } catch {
          setSyncServerOnline(false);
        }
      }

      await loadAll(true);
    },
    [loadAll, settings.syncServerUrl, settings.syncToken, syncServerOnline],
  );

  const markGameClaimed = useCallback(
    async (item: GameDealItem) => {
      const record: ClaimedGameRecord = {
        id: item.id,
        store: item.store,
        title: item.title,
        category: item.category,
        storeUrl: item.storeUrl,
        steamAppId: item.steamAppId,
        worthInr: item.worthInr,
        status: 'claimed',
        note: 'Marked claimed from dashboard',
        claimedAt: new Date().toISOString(),
      };
      await persistClaim(record);
    },
    [persistClaim],
  );

  const addManualClaim = useCallback(
    async (input: Omit<ClaimedGameRecord, 'id' | 'claimedAt' | 'status'>) => {
      const slug = input.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32);
      const record: ClaimedGameRecord = {
        ...input,
        id: `${input.store}-manual-${slug}-${Date.now()}`,
        status: 'claimed',
        claimedAt: new Date().toISOString(),
      };
      await persistClaim(record);
    },
    [persistClaim],
  );

  const saveSettings = useCallback((next: LocalSettings) => {
    setSettings(next);
    window.localStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(next));
  }, []);

  const unmarkGameClaimed = useCallback(
    async (id: string) => {
      const existing = readLocalJson<ClaimedGameRecord[]>(LOCAL_CLAIMS_KEY, []);
      const nextLocal = existing.filter((item) => item.id !== id);
      window.localStorage.setItem(LOCAL_CLAIMS_KEY, JSON.stringify(nextLocal));
      await loadAll(true);
    },
    [loadAll],
  );

  const checkSyncServer = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch(`${settings.syncServerUrl.replace(/\/$/, '')}/api/health`);
      const ok = res.ok;
      setSyncServerOnline(ok);
      return ok;
    } catch {
      setSyncServerOnline(false);
      return false;
    }
  }, [settings.syncServerUrl]);

  return {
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
    refresh: () => loadAll(true),
    markGameClaimed,
    unmarkGameClaimed,
    addManualClaim,
    checkSyncServer,
    saveSettings,
  };
};
