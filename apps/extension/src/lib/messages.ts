import type { ExtState } from '@studyfocus/shared';
import type { Decision } from './policy';

/** Messages sent to the background service worker. */
export type Request =
  | { type: 'ping' }
  | { type: 'pair'; token: string; appUrl: string }
  | { type: 'session-changed' }
  | { type: 'popup-state' }
  | { type: 'break'; action: 'start' | 'end' }
  | { type: 'blocked-page'; url: string; noViolation: boolean }
  | { type: 'open-app'; path: string };

export interface PopupState {
  paired: boolean;
  apiBase: string | null;
  state: ExtState | null;
  /** Local estimate of usable leisure seconds per site. */
  usable: Record<string, number>;
  /** Milliseconds between the server clock and ours (server − local). */
  clockOffsetMs: number;
  breakEndedByInputMs: number | null;
  lastError: string | null;
}

export interface BlockedInfo {
  decision: Decision;
  state: ExtState | null;
  usable: Record<string, number>;
  violation: 'reset' | 'failed' | 'ignored' | 'none';
  /** The session as it was when the page was opened, before any violation ended it. */
  sessionBefore: NonNullable<ExtState['session']> | null;
  clockOffsetMs: number;
  apiBase: string | null;
}

export type PingReply = { ok: boolean; paired: boolean; version: string };
