import type { ExtState } from '@studyfocus/shared';

export interface UsageEntry {
  id: string;
  siteId: string;
  seconds: number;
}

export interface Stored {
  token: string | null;
  apiBase: string | null;
  state: ExtState | null;
  /** Local clock when `state` was fetched. */
  stateAtMs: number;
  /** Leisure seconds used but not yet accepted by the server. */
  pendingUsage: UsageEntry[];
  /** The leisure site being metered right now. */
  meter: { siteId: string; sinceMs: number } | null;
  /** When a break was last ended because input was detected. */
  breakEndedByInputMs: number | null;
  lastError: string | null;
}

const DEFAULTS: Stored = {
  token: null,
  apiBase: null,
  state: null,
  stateAtMs: 0,
  pendingUsage: [],
  meter: null,
  breakEndedByInputMs: null,
  lastError: null,
};

export async function load(): Promise<Stored> {
  const data = (await chrome.storage.local.get(
    Object.keys(DEFAULTS) as (keyof Stored)[],
  )) as Partial<Stored>;
  return { ...DEFAULTS, ...data };
}

export async function save(patch: Partial<Stored>): Promise<void> {
  await chrome.storage.local.set(patch);
}

export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
