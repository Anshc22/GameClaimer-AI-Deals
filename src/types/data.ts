export type GameStore = 'steam' | 'gog';

export type GameCategory = 'full_game' | 'dlc' | 'wishlist_demo' | 'featured_demo';

export type ClaimStatus =
  | 'claimed'
  | 'queued_for_laptop'
  | 'base_game_required'
  | 'demo_cap_reached'
  | 'login_required'
  | 'manual_only';

export interface GameDealItem {
  id: string;
  store: GameStore;
  title: string;
  category: GameCategory;
  storeUrl: string;
  thumbnail: string | null;
  worthOriginal: string | null;
  worthInr: number;
  priceInr?: number;
  reviewCount?: number;
  reviewPercent?: number | null;
  reviewLabel?: string | null;
  releaseDate?: string | null;
  expiresAt: string | null;
  source: string;
  steamAppId: number | null;
  steamSubId: number | null;
  gogProductId?: string | null;
  gogSlug: string | null;
  requiresBaseGame: boolean;
  baseGameAppId?: number | null;
  claimStatus: ClaimStatus;
  statusNote: string;
  detectedAt: string;
}

export interface SourceHealth {
  ok: boolean;
  note: string;
}

export interface GamesFeedPayload {
  checkedAt: string | null;
  config: {
    stores: GameStore[];
    excludeWeekendTrials: boolean;
    includeFreeGames: boolean;
    includeFreeDlc: boolean;
    includeWishlistDemos: boolean;
    maxFeaturedDemosPerDay: number;
    steamWishlistConfigured: boolean;
  };
  sources: Record<string, SourceHealth>;
  summary: {
    totalActive: number;
    fullGames: number;
    dlcs: number;
    wishlistDemos: number;
    featuredDemos: number;
    claimedCount: number;
  };
  items: GameDealItem[];
}

export type AiPlanCategory = 'general_ai' | 'coding_ai';
export type OfferType = 'none' | 'price_cut' | 'bundle' | 'student';
export type TrustLevel = 'none' | 'verified_official' | 'community_reported';

export interface CommunityDealLink {
  title: string;
  url: string;
  source: string;
  publishedAt: string | null;
}

export interface AiPlanOffer {
  id: string;
  company: string;
  product: string;
  plan: string;
  category: AiPlanCategory;
  region: string;
  regularPriceInr: number;
  regularPriceUsd: number | null;
  annualNote?: string | null;
  gstMode?: 'inclusive' | 'exclusive';
  gstRatePercent?: number;
  basePriceInr?: number;
  gstAmountInr?: number;
  totalPayableInr?: number;
  billingCycle: string;
  pricingUrl: string;
  hasActiveOffer: boolean;
  offerType: OfferType;
  trustLevel: TrustLevel;
  offerHeadline: string;
  offerPriceInr: number | null;
  savingsPercent: number | null;
  eligibility: string;
  sourceName: string;
  sourceUrl: string;
  officialCheckOk: boolean;
  officialCheckNote: string;
  communitySignalsCount: number;
  communityDeals: CommunityDealLink[];
  checkedAt: string;
}

export interface AiOffersPayload {
  checkedAt: string | null;
  region: string;
  currency: string;
  summary: {
    totalPlans: number;
    activeOffers: number;
    verifiedOfficial: number;
    communityReported: number;
    officialPagesReachable: number;
  };
  feeds: Array<{ name: string; ok: boolean; note: string }>;
  plans: AiPlanOffer[];
}

export interface OfferHistoryEntry {
  id: string;
  planId: string;
  product: string;
  plan: string;
  regularPriceInr: number;
  offerPriceInr: number | null;
  savingsPercent: number | null;
  offerType: OfferType;
  trustLevel: TrustLevel;
  headline: string;
  sourceName: string;
  sourceUrl: string;
  detectedAt: string;
}

export interface OfferHistoryPayload {
  updatedAt: string | null;
  entries: OfferHistoryEntry[];
}

export interface ClaimedGameRecord {
  id: string;
  store: GameStore;
  title: string;
  category: GameCategory;
  storeUrl: string;
  steamAppId: number | null;
  worthInr: number;
  status: ClaimStatus;
  note: string;
  claimedAt: string;
}

export interface ClaimedHistoryPayload {
  lastSyncedAt: string | null;
  items: ClaimedGameRecord[];
}

export interface MonitorStatusPayload {
  lastMonitorRunAt: string | null;
  lastClaimerSyncAt: string | null;
  claimedTotal: number;
  totalSavedInr: number;
  alertsConfigured: {
    email: boolean;
    whatsappCallMeBot: boolean;
  };
  lastNotifySent: number;
}

export interface LocalSettings {
  syncServerUrl: string;
  syncToken: string;
  steamWishlistId: string;
}

export type ActiveTab = 'ai_offers' | 'free_games' | 'claimed_history';
