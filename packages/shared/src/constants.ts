import type { LeisureSite, UserSettings } from './types';

/** 1 study hour converts to this many coins when pricing leisure time. */
export const COINS_PER_STUDY_HOUR = 100;

export const DEFAULT_TIMEZONE = 'Europe/Amsterdam';

/** Daily caps and stats reset at this local hour. */
export const DAILY_RESET_HOUR = 4;

export const SESSION = {
  minFixedMinutes: 25,
  maxFixedMinutes: 240,
  /** The extension sends one heartbeat per minute. */
  heartbeatSeconds: 60,
  /** The most time one heartbeat can credit. */
  maxCreditSeconds: 70,
  /** No heartbeat for this long ends (unlimited) or fails (fixed) the session. */
  heartbeatLossSeconds: 180,
  /** chrome.idle detection interval. */
  idleDetectionSeconds: 900,
  /** Total idle time after which a session ends (unlimited) or fails (fixed). */
  idleLimitSeconds: 1800,
  maxBreakSeconds: 900,
  /** Grace after pressing Break before input counts as "back at the screen". */
  breakGraceSeconds: 45,
  /** Group lobbies expire if not everyone is ready in time. */
  lobbyTimeoutMinutes: 30,
  /** Polling interval of the extension (chrome.alarms minimum). */
  pollSeconds: 30,
} as const;

export const LEISURE = {
  /** Cheaper prices and higher caps wait this long before they apply. */
  loosenDelayMs: 7 * 24 * 60 * 60 * 1000,
  maxBlockMinutes: 120,
  maxDailyCapMinutes: 240,
  maxPriceCoins: 5000,
} as const;

export const DEFAULT_LEISURE_SITES: LeisureSite[] = [
  {
    id: 'instagram',
    label: 'Instagram',
    domains: ['instagram.com'],
    blockMinutes: 15,
    priceCoins: 300,
    dailyCapMinutes: 15,
  },
  {
    id: 'tiktok',
    label: 'TikTok',
    domains: ['tiktok.com'],
    blockMinutes: 15,
    priceCoins: 300,
    dailyCapMinutes: 15,
  },
  {
    id: 'youtube',
    label: 'YouTube',
    domains: ['youtube.com', 'youtu.be'],
    blockMinutes: 30,
    priceCoins: 300,
    dailyCapMinutes: 60,
  },
];

export const DEFAULT_DISTRACTION_SITES = [
  'web.whatsapp.com',
  'mail.google.com',
  'linkedin.com',
  'outlook.live.com',
  'outlook.office.com',
  'krillion.io',
];

export const DEFAULT_SETTINGS: UserSettings = {
  timezone: DEFAULT_TIMEZONE,
  distractionSites: DEFAULT_DISTRACTION_SITES,
  youtubeAllowlist: { playlists: [], videos: [] },
  ui: { reduceMotion: 'system' },
};

export const START = {
  coins: 50,
  builderSlots: 1,
} as const;

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
