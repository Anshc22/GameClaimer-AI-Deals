import type { ClaimStatus, GameCategory, OfferType, TrustLevel } from '../types/data';

export const decodeHtmlEntities = (input: string): string =>
  input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&trade;/gi, '™')
    .replace(/&reg;/gi, '®');

export const formatInr = (amount: number | null | undefined): string => {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
};

export const formatRelativeTime = (iso: string | null | undefined): string => {
  if (!iso) return 'Never';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffSec = Math.round((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
};

export const formatShortDate = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

export const formatCountdown = (iso: string | null | undefined): string => {
  if (!iso) return 'Limited window';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return iso;
  const diffMs = ts - Date.now();
  if (diffMs <= 0) return 'Ending soon';
  const hours = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days >= 1) return `${days}d ${hours % 24}h left`;
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  return `${hours}h ${mins}m left`;
};

export const categoryLabel = (category: GameCategory): string => {
  switch (category) {
    case 'full_game':
      return 'Full Game';
    case 'dlc':
      return 'Free DLC';
    case 'wishlist_demo':
      return 'Wishlist Demo';
    case 'featured_demo':
      return 'Paid-Game Demo';
  }
};

export const claimStatusLabel = (status: ClaimStatus): string => {
  switch (status) {
    case 'claimed':
      return 'Auto-Claimed';
    case 'queued_for_laptop':
      return 'Queued for Brave';
    case 'base_game_required':
      return 'Base Game Needed';
    case 'demo_cap_reached':
      return 'Daily Demo Cap';
    case 'login_required':
      return 'Login Expired';
    case 'manual_only':
      return 'Manual Claim';
  }
};

export const offerTypeLabel = (offerType: OfferType): string => {
  switch (offerType) {
    case 'price_cut':
      return 'Price Cut';
    case 'bundle':
      return 'Bundle / Partner';
    case 'student':
      return 'Student Offer';
    case 'none':
      return 'Regular Price';
  }
};

export const trustLabel = (trust: TrustLevel): string => {
  switch (trust) {
    case 'verified_official':
      return 'Verified Official';
    case 'community_reported':
      return 'Community / Partner';
    case 'none':
      return 'Baseline INR';
  }
};
