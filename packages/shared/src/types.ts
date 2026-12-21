/**
 * Firestore document shapes. Times used by game logic are epoch milliseconds taken from the
 * server clock (`...Ms` fields). `createdAt`/`startedAt` Timestamp fields exist where the spec
 * asks for server timestamps; they are typed loosely so this package stays Firebase-free.
 */

export type TimestampLike = { toMillis(): number } | null | undefined;

// ---- users/{uid} ------------------------------------------------------------

export interface UserProfile {
  username: string;
  displayName: string;
  photoURL?: string | null;
  createdAt: TimestampLike;
}

// ---- users/{uid}/settings/main and settings/fm_<id> -------------------------

export interface YoutubeAllowlist {
  playlists: string[];
  videos: string[];
}

export interface UserSettings {
  timezone: string;
  /** Blocked only during sessions (Study mode). */
  distractionSites: string[];
  youtubeAllowlist: YoutubeAllowlist;
  ui: {
    reduceMotion: 'system' | 'on' | 'off';
  };
}

export type FocusCategory = 'work' | 'hobby';

/**
 * How an activity blocks. `allow`: only the listed sites open, everything else is blocked.
 * `block`: the usual Study blocking plus the listed sites. Missing on older docs means `allow`.
 */
export type FocusRule = 'allow' | 'block';

/** An activity (stored as a "focus mode" doc, settings/fm_*). */
export interface FocusMode {
  name: string;
  category: FocusCategory;
  rule?: FocusRule;
  /** `allow` activities: the only domains that open while it runs. */
  allowlist: string[];
  /** `block` activities: extra domains blocked on top of the Study list. */
  blocklist?: string[];
  /** `block` activities: sites from the Study list this activity leaves open. */
  skip?: string[];
  createdAtMs: number;
}

// ---- wallets/{uid} ----------------------------------------------------------

export interface LeisurePrice {
  /** Minutes you get per purchase. */
  blockMinutes: number;
  /** Coins per purchase. */
  priceCoins: number;
  /** Max minutes per study day (purchases and use). */
  dailyCapMinutes: number;
}

export interface LeisureSite extends LeisurePrice {
  id: string;
  label: string;
  domains: string[];
}

export interface LeisureBalance {
  /** Bought time left, in seconds. */
  balanceSeconds: number;
  /** Study day (YYYY-MM-DD) the `usedSeconds` counter belongs to. */
  day: string;
  usedSeconds: number;
}

export type PendingChange =
  | {
      id: string;
      kind: 'price';
      siteId: string;
      price: LeisurePrice;
      createdAtMs: number;
      effectiveAtMs: number;
    }
  | {
      id: string;
      kind: 'remove-site';
      siteId: string;
      createdAtMs: number;
      effectiveAtMs: number;
    };

export interface Wallet {
  uid: string;
  coins: number;
  /** itemId → quantity (resources, seeds, crafted goods, decorations). */
  inventory: Record<string, number>;
  tools: string[];
  builderSlots: number;
  leisure: Record<string, LeisureSite>;
  leisureBalances: Record<string, LeisureBalance>;
  pendingChanges: PendingChange[];
  /** Progress counters used by quests (e.g. `chop`, `studyMinutes`). */
  counters: Record<string, number>;
  questsClaimed: Record<string, number>;
  activeSessionId: string | null;
  /** Recent leisure-usage batch ids from the extension, so a retried sync isn't counted twice. */
  leisureSyncIds?: string[];
  onboardedAtMs: number;
  updatedAtMs: number;
}

// ---- villages/{uid} ---------------------------------------------------------

export type TerrainKind = 'grass' | 'water' | 'path';

export interface VillageObject {
  id: string;
  /** A building id, a nature id (`tree`, `rock`, `bush`) or a decoration item id. */
  type: string;
  kind: 'nature' | 'building' | 'decoration';
  x: number;
  y: number;
  /** For buildings: false while under construction. */
  built?: boolean;
  /** For farm plots: the crop currently planted. */
  crop?: { cropId: string; jobId: string; ready: boolean } | null;
  /** For production buildings: resource units waiting to be collected. */
  stored?: number;
  /** For production buildings: effort towards the next unit. */
  progress?: number;
}

export type JobKind = 'build' | 'gather' | 'crop' | 'craft' | 'produce';

export interface Job {
  id: string;
  kind: JobKind;
  /** Building id, recipe id, crop id or gather action. */
  refId: string;
  /** Village object this job belongs to (absent for crafts). */
  objectId?: string;
  effortDone: number;
  effortRequired: number;
  /** "minutes": progress is study minutes (gathering), not effort from the coin curve. */
  unit?: 'minutes';
  /** Coins spent to start the job (lost if a fixed session fails while it was started). */
  coinsSpent: number;
  startedAtMs: number;
  /** Set when the job was started while a fixed session was running. */
  startedInSessionId?: string | null;
  /** Builder-slot jobs (builds) count against `wallet.builderSlots`. */
  usesSlot: boolean;
  /** Upgrades: the building this one replaced, restored if a fixed session fails. */
  replaced?: { type: string } | null;
  /** Crafts: how many times the recipe runs (inputs, outputs and effort are multiplied). */
  count?: number;
  /** Crafts: the station the job waits for (`hand` when it needs none). */
  station?: string;
}

export interface Village {
  uid: string;
  /** Owned plots as "px,py" keys. Plot (0,0) is the starting plot. */
  plots: string[];
  /** Tile overrides keyed by "x,y" in world tile coordinates. Missing = grass. */
  terrain: Record<string, TerrainKind>;
  objects: VillageObject[];
  jobs: Job[];
  seed: number;
  updatedAtMs: number;
}

// ---- stats/{uid} ------------------------------------------------------------

export interface Stats {
  uid: string;
  /** Study day (YYYY-MM-DD, 04:00 reset) → minutes. */
  days: Record<string, number>;
  /** ISO week (YYYY-Www) → minutes. */
  weeks: Record<string, number>;
  totalMinutes: number;
  streak: number;
  lastStudyDay: string | null;
  updatedAtMs: number;
}

// ---- sessions/{id} ----------------------------------------------------------

export type SessionType = 'unlimited' | 'fixed';

export type SessionMode =
  | { kind: 'study' }
  | {
      kind: 'focus';
      focusModeId: string;
      name: string;
      category: FocusCategory;
      allowlist: string[];
      /** Absent on sessions from before activities could block: treat as `allow`. */
      rule?: FocusRule;
      blocklist?: string[];
      skip?: string[];
    };

export type SessionStatus = 'lobby' | 'active' | 'completed' | 'ended' | 'failed' | 'cancelled';

export type MemberActivity = 'active' | 'idle' | 'break';

export type EndReason =
  | 'stopped'
  | 'finished'
  | 'quit-early'
  | 'violation'
  | 'idle-limit'
  | 'heartbeat-lost'
  | 'group-member-failed'
  | 'cancelled';

export interface SessionMember {
  ready: boolean;
  activity: MemberActivity;
  lastHeartbeatMs: number;
  /** Credited active seconds (only `active` time). */
  activeSeconds: number;
  /** Position on the earning curve, in seconds. Reset to 0 by a violation (unlimited). */
  curveSeconds: number;
  idleSeconds: number;
  breakSeconds: number;
  breakStartedMs: number | null;
  /** Unlimited: coins already banked. Fixed: coins held in escrow. */
  coins: number;
  /** Total effort generated this session (shown in the UI). */
  effort: number;
  /** Fixed sessions: effort held in escrow per job id. */
  escrowEffort: Record<string, number>;
  violations: number;
  /** Fixed sessions: when this member finishes (moves back with paused time). */
  endsAtMs: number | null;
  /** Fixed group sessions: this member reached the end and waits for the others. */
  done: boolean;
  /** Coins paid out at the end (fixed) or total banked (unlimited). */
  payout: number;
}

export interface Session {
  id: string;
  hostUid: string;
  participants: string[];
  /** Users invited to a group session who have not joined yet are still in `participants`. */
  group: boolean;
  type: SessionType;
  mode: SessionMode;
  modeMultiplier: number;
  /** Fixed sessions only. */
  plannedMinutes: number | null;
  status: SessionStatus;
  createdAt: TimestampLike;
  startedAt: TimestampLike;
  createdAtMs: number;
  startedAtMs: number | null;
  endedAtMs: number | null;
  endReason: EndReason | null;
  /** Who caused a failure, for group sessions. */
  failedBy: string | null;
  members: Record<string, SessionMember>;
}

// ---- trades/{id} ------------------------------------------------------------

export type TradeKind = 'gift' | 'sale';
export type TradeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'done';

export interface Trade {
  id: string;
  kind: TradeKind;
  from: string;
  to: string;
  /** Gift of coins. */
  coins: number;
  /** Items given (gift) or offered (sale). */
  items: Record<string, number>;
  /** Sale price, paid by `to`. */
  priceCoins: number;
  status: TradeStatus;
  note: string;
  createdAt: TimestampLike;
  createdAtMs: number;
  resolvedAtMs: number | null;
}

// ---- ledger/{id} ------------------------------------------------------------

export type LedgerReason =
  | 'onboarding'
  | 'session-earn'
  | 'session-payout'
  | 'session-failed'
  | 'leisure-buy'
  | 'leisure-use'
  | 'bank-buy'
  | 'bank-sell'
  | 'action'
  | 'job-complete'
  | 'harvest'
  | 'collect'
  | 'craft'
  | 'plot'
  | 'builder-slot'
  | 'quest'
  | 'gift-sent'
  | 'gift-received'
  | 'sale-offered'
  | 'sale-returned'
  | 'sale-sold'
  | 'sale-bought';

export interface LedgerEntry {
  uid: string;
  reason: LedgerReason;
  /** Coin delta (can be 0 when only items moved). */
  coins: number;
  /** Item deltas. */
  items: Record<string, number>;
  /** Coin balance after the change. */
  balance: number;
  note: string;
  sessionId?: string | null;
  tradeId?: string | null;
  createdAt: TimestampLike;
  createdAtMs: number;
}

// ---- extensionTokens/{sha256} -----------------------------------------------

export interface ExtensionToken {
  uid: string;
  label: string;
  createdAt: TimestampLike;
  lastSeenAt: TimestampLike;
}
