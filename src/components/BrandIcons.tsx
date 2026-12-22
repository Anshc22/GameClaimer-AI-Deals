import type { GameStore } from '../types/data';

interface IconProps {
  size?: number;
  className?: string;
}

export const SteamIcon = ({ size = 14, className }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M12 2a10 10 0 0 0-9.95 8.95l5.35 2.21a2.84 2.84 0 0 1 1.6-.49l2.4-3.47v-.05a3.75 3.75 0 1 1 3.75 3.75h-.09l-3.41 2.44a2.85 2.85 0 0 1-5.67.27l-3.83-1.58A10 10 0 1 0 12 2Zm-3.16 14.9-1.22-.5a2.14 2.14 0 1 0 3.09-2.54l1.26.52a1.57 1.57 0 1 1-3.13 2.52Zm6.31-5.25a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm0-1.15a1.35 1.35 0 1 1 0-2.7 1.35 1.35 0 0 1 0 2.7Z" />
  </svg>
);

export const GogIcon = ({ size = 14, className }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <rect x="2" y="2" width="20" height="20" rx="5" fill="currentColor" fillOpacity="0.22" />
    <path
      d="M7.2 8.2h3.4v1.6H8.8v4.4h1.8v-1.5H9.5v-1.4h2.7v4.5H7.2V8.2Zm5.6 0h4v7.6h-4V8.2Zm1.6 1.6v4.4h.8V9.8h-.8Z"
      fill="currentColor"
    />
  </svg>
);

export const StoreIcon = ({ store, size = 14 }: { store: GameStore; size?: number }) =>
  store === 'steam' ? <SteamIcon size={size} /> : <GogIcon size={size} />;

interface AiPlatformBadgeProps {
  company: string;
  product: string;
}

export const AiPlatformBadge = ({ company, product }: AiPlatformBadgeProps) => {
  const key = `${company} ${product}`.toLowerCase();

  if (key.includes('openai') || key.includes('chatgpt') || key.includes('codex')) {
    return (
      <span className="platform-badge platform-openai" title={product} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3.2c2.1 0 3.9 1.2 4.7 3 1.9.4 3.4 2.1 3.4 4.2 0 1.4-.6 2.6-1.6 3.5.3 1.9-.6 3.9-2.4 4.9-1.2.7-2.6.8-3.8.3-1.5 1.3-3.7 1.5-5.5.5-1.3-.7-2.1-2-2.3-3.4-1.7-.9-2.7-2.8-2.4-4.8.2-1.4 1-2.6 2.1-3.3-.2-2 .8-4 2.6-4.9 1.3-.7 2.8-.6 4 .1.4-.1.8-.1 1.2-.1Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.8" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </span>
    );
  }

  if (key.includes('anthropic') || key.includes('claude')) {
    return (
      <span className="platform-badge platform-claude" title={product} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2.4" fill="currentColor" />
        </svg>
      </span>
    );
  }

  if (key.includes('meta')) {
    return (
      <span className="platform-badge platform-meta" title={product} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M4.2 14.8c0-3.1 2.2-6.6 4.4-6.6 1.5 0 2.5 1.3 3.4 2.9.9-1.6 1.9-2.9 3.4-2.9 2.2 0 4.4 3.5 4.4 6.6 0 1.9-1.2 3-2.6 3-1.6 0-2.7-1.4-4.2-4l-1-1.7-1 1.7c-1.5 2.6-2.6 4-4.2 4-1.4 0-2.6-1.1-2.6-3Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  if (key.includes('cursor') || key.includes('anysphere')) {
    return (
      <span className="platform-badge platform-cursor" title={product} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            d="M12 3 20 7.6v8.8L12 21l-8-4.6V7.6L12 3Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path d="M12 3v9l8 4.4M12 12l-8 4.4" stroke="currentColor" strokeWidth="1.7" />
        </svg>
      </span>
    );
  }

  if (key.includes('github') || key.includes('copilot')) {
    return (
      <span className="platform-badge platform-github" title={product} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <rect x="3.5" y="7" width="17" height="10" rx="5" stroke="currentColor" strokeWidth="1.9" />
          <circle cx="9.2" cy="12" r="1.8" fill="currentColor" />
          <circle cx="14.8" cy="12" r="1.8" fill="currentColor" />
        </svg>
      </span>
    );
  }

  if (key.includes('grok') || key.includes('xai')) {
    return (
      <span className="platform-badge platform-grok" title={product} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.9" />
          <path d="M7.5 16.5 17.5 6.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (key.includes('google') || key.includes('gemini')) {
    return (
      <span className="platform-badge platform-google" title={product} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2.5c.8 5.2 4.3 8.7 9.5 9.5-5.2.8-8.7 4.3-9.5 9.5-.8-5.2-4.3-8.7-9.5-9.5 5.2-.8 8.7-4.3 9.5-9.5Z" />
        </svg>
      </span>
    );
  }

  // Windsurf / Codeium & fallback
  return (
    <span className="platform-badge platform-windsurf" title={product} aria-hidden="true">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <path
          d="M4 15.5c2.2-4.8 5.2-7.5 8.5-7.5 2.4 0 3.7 1.4 3.7 3.2 0 1.4-.9 2.3-2.2 2.3-1.2 0-2-.8-2-1.8"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M6.5 18.5c2.6-2 6.3-2.4 13.5-2.2"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
};
