import type { SessionStatus, SessionType } from './types';

/** What the extension needs to block, meter and show its popup. Returned by state and heartbeat calls. */
export interface ExtState {
  serverNowMs: number;
  user: { username: string | null };
  session: null | {
    id: string;
    status: SessionStatus;
    type: SessionType;
    group: boolean;
    mode: { kind: 'study' | 'focus'; name: string; allowlist: string[] };
    plannedMinutes: number | null;
    startedAtMs: number | null;
    activity: string;
    breakStartedMs: number | null;
    activeSeconds: number;
    curveSeconds: number;
    idleSeconds: number;
    coins: number;
    rate: number;
    endsAtMs: number | null;
    done: boolean;
    expectedPayout: number;
  };
  blocking: {
    distractionSites: string[];
    youtube: { playlists: string[]; videos: string[] };
  };
  leisure: {
    day: string;
    sites: {
      id: string;
      label: string;
      domains: string[];
      balanceSeconds: number;
      usedSeconds: number;
      dailyCapMinutes: number;
      usableSeconds: number;
    }[];
  };
}
