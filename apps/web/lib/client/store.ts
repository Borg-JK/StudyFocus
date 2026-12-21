'use client';

import type { User } from 'firebase/auth';
import { create } from 'zustand';
import type {
  FocusMode,
  Session,
  Stats,
  UserProfile,
  UserSettings,
  Village,
  Wallet,
} from '@studyfocus/shared';

export type Loadable<T> = T | null | undefined; // undefined = loading, null = missing

export type FocusModeWithId = FocusMode & { id: string };

interface AppState {
  authReady: boolean;
  user: User | null;
  profile: Loadable<UserProfile>;
  wallet: Loadable<Wallet>;
  settings: Loadable<UserSettings>;
  focusModes: FocusModeWithId[];
  village: Loadable<Village>;
  stats: Loadable<Stats>;
  activeSession: Loadable<Session>;
  /** The session that most recently ended while this tab was open, for the summary card. */
  lastEndedSessionId: string | null;
  /** Whether the extension content script answered on this page. */
  extension: { present: boolean; paired: boolean; version: string | null };
  set: (patch: Partial<Omit<AppState, 'set'>>) => void;
}

export const useApp = create<AppState>((set) => ({
  authReady: false,
  user: null,
  profile: undefined,
  wallet: undefined,
  settings: undefined,
  focusModes: [],
  village: undefined,
  stats: undefined,
  activeSession: undefined,
  lastEndedSessionId: null,
  extension: { present: false, paired: false, version: null },
  set: (patch) => set(patch),
}));
