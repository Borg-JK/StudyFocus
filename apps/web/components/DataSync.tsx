'use client';

import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { useEffect } from 'react';
import type {
  FocusMode,
  Session,
  Stats,
  UserProfile,
  UserSettings,
  Village,
  Wallet,
} from '@studyfocus/shared';
import { DEFAULT_CONTENT_INDEX, DEFAULT_SETTINGS, upgradeLegacyGather } from '@studyfocus/shared';
import { clientAuth, clientDb, firebaseConfigured } from '@/lib/firebase/client';
import {
  notifySessionChanged,
  pingExtension,
  startExtensionListener,
} from '@/lib/client/extension';
import { useApp, type FocusModeWithId } from '@/lib/client/store';

/** Keeps the signed-in user's documents in the store via Firestore snapshots. */
export function DataSync() {
  const set = useApp((s) => s.set);
  const uid = useApp((s) => s.user?.uid ?? null);
  const activeSessionId = useApp((s) => (s.wallet ? s.wallet.activeSessionId : null));
  const reduceMotion = useApp((s) => s.settings?.ui?.reduceMotion ?? 'system');

  useEffect(() => {
    startExtensionListener();
    void pingExtension(3);
    if (!firebaseConfigured) {
      set({ authReady: true, user: null });
      return;
    }
    return onAuthStateChanged(clientAuth(), (user) => {
      set({
        authReady: true,
        user,
        ...(user
          ? {}
          : {
              profile: undefined,
              wallet: undefined,
              settings: undefined,
              focusModes: [],
              village: undefined,
              stats: undefined,
              activeSession: undefined,
            }),
      });
    });
  }, [set]);

  useEffect(() => {
    if (!uid) return;
    const db = clientDb();
    const subs: Unsubscribe[] = [];
    const onErr = (what: string) => (err: Error) => console.warn(`[sync] ${what}:`, err.message);

    subs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (s) => set({ profile: s.exists() ? (s.data() as UserProfile) : null }),
        onErr('profile'),
      ),
      onSnapshot(
        doc(db, 'wallets', uid),
        (s) => {
          const wallet = s.exists() ? (s.data() as Wallet) : null;
          const prev = useApp.getState().wallet?.activeSessionId ?? null;
          const next = wallet?.activeSessionId ?? null;
          set({ wallet, ...(prev && prev !== next ? { lastEndedSessionId: prev } : {}) });
        },
        onErr('wallet'),
      ),
      onSnapshot(
        doc(db, 'villages', uid),
        (s) => {
          const village = s.exists() ? (s.data() as Village) : null;
          // Show old effort-based gather jobs in study minutes until the server saves them so.
          if (village) upgradeLegacyGather(village, DEFAULT_CONTENT_INDEX);
          set({ village });
        },
        onErr('village'),
      ),
      onSnapshot(
        doc(db, 'stats', uid),
        (s) => set({ stats: s.exists() ? (s.data() as Stats) : null }),
        onErr('stats'),
      ),
      onSnapshot(
        collection(db, 'users', uid, 'settings'),
        (snap) => {
          let settings: UserSettings | null = null;
          const focusModes: FocusModeWithId[] = [];
          snap.forEach((d) => {
            if (d.id === 'main')
              settings = { ...DEFAULT_SETTINGS, ...(d.data() as Partial<UserSettings>) };
            else if (d.id.startsWith('fm_'))
              focusModes.push({ ...(d.data() as FocusMode), id: d.id });
          });
          focusModes.sort((a, b) => a.createdAtMs - b.createdAtMs);
          set({ settings, focusModes });
        },
        onErr('settings'),
      ),
    );
    return () => subs.forEach((u) => u());
  }, [uid, set]);

  useEffect(() => {
    if (!uid || !activeSessionId) {
      set({ activeSession: null });
      return;
    }
    return onSnapshot(
      doc(clientDb(), 'sessions', activeSessionId),
      (s) =>
        set({
          activeSession: s.exists() ? ({ ...(s.data() as Session), id: s.id } as Session) : null,
        }),
      (err) => console.warn('[sync] session:', err.message),
    );
  }, [uid, activeSessionId, set]);

  // A group lobby turns active (or a session ends) without this tab doing anything: tell the
  // extension so it starts or stops blocking right away instead of at its next poll.
  const sessionState = useApp((s) =>
    s.activeSession ? `${s.activeSession.id}:${s.activeSession.status}` : 'none',
  );
  useEffect(() => {
    if (uid) notifySessionChanged();
  }, [uid, sessionState]);

  useEffect(() => {
    document.documentElement.dataset.reduceMotion = reduceMotion;
  }, [reduceMotion]);

  return null;
}
