'use client';

import {
  collection,
  deleteDoc,
  doc,
  documentId,
  endAt,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAt,
  where,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';
import type { Stats, Trade, UserProfile } from '@studyfocus/shared';
import { clientDb } from '@/lib/firebase/client';
import { api } from './api';
import { useApp } from './store';

export interface Person {
  uid: string;
  username: string;
  displayName: string;
  photoURL: string | null;
}

// Profiles change rarely and are public to signed-in users, so one read per page load is enough.
const profiles = new Map<string, Promise<Person>>();

export function personOf(uid: string): Promise<Person> {
  let p = profiles.get(uid);
  if (!p) {
    p = getDoc(doc(clientDb(), 'users', uid)).then((s) => {
      const d = s.data() as UserProfile | undefined;
      return {
        uid,
        username: d?.username ?? 'unknown',
        displayName: d?.displayName ?? 'Someone',
        photoURL: d?.photoURL ?? null,
      };
    });
    p.catch(() => profiles.delete(uid));
    profiles.set(uid, p);
  }
  return p;
}

/** Resolves a list of uids to profiles, keeping the order. */
export function usePeople(uids: string[]): Record<string, Person> {
  const [people, setPeople] = useState<Record<string, Person>>({});
  const key = uids.join(',');
  useEffect(() => {
    let live = true;
    const list = key ? key.split(',') : [];
    void Promise.all(list.map((u) => personOf(u).catch(() => null))).then((found) => {
      if (!live) return;
      const next: Record<string, Person> = {};
      for (const p of found) if (p) next[p.uid] = p;
      setPeople(next);
    });
    return () => {
      live = false;
    };
  }, [key]);
  return people;
}

export interface FriendRequest {
  id: string;
  from: string;
  to: string;
  createdAtMs: number;
}

export interface SocialState {
  loading: boolean;
  friends: { uid: string; sinceMs: number }[];
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}

/** Live friends list and friend requests for the signed-in user. */
export function useSocial(): SocialState {
  const uid = useApp((s) => s.user?.uid ?? null);
  const [state, setState] = useState<SocialState>({
    loading: true,
    friends: [],
    incoming: [],
    outgoing: [],
  });

  useEffect(() => {
    if (!uid) return;
    const db = clientDb();
    const seen = { friends: false, incoming: false, outgoing: false };
    const patch = (key: keyof typeof seen, value: Partial<SocialState>) => {
      seen[key] = true;
      setState((s) => ({
        ...s,
        ...value,
        loading: !(seen.friends && seen.incoming && seen.outgoing),
      }));
    };
    const toRequest = (id: string, d: Record<string, unknown>): FriendRequest => ({
      id,
      from: String(d.from),
      to: String(d.to),
      createdAtMs: (d.createdAt as { toMillis?: () => number } | null)?.toMillis?.() ?? Date.now(),
    });
    const warn = (what: string) => (err: Error) => console.warn(`[social] ${what}:`, err.message);
    const subs = [
      onSnapshot(
        collection(db, 'users', uid, 'friends'),
        (snap) =>
          patch('friends', {
            friends: snap.docs
              .map((d) => ({ uid: d.id, sinceMs: Number(d.data().sinceMs ?? 0) }))
              .sort((a, b) => a.sinceMs - b.sinceMs),
          }),
        warn('friends'),
      ),
      onSnapshot(
        query(collection(db, 'friendRequests'), where('to', '==', uid)),
        (snap) =>
          patch('incoming', {
            incoming: snap.docs
              .map((d) => toRequest(d.id, d.data()))
              .sort((a, b) => b.createdAtMs - a.createdAtMs),
          }),
        warn('incoming'),
      ),
      onSnapshot(
        query(collection(db, 'friendRequests'), where('from', '==', uid)),
        (snap) =>
          patch('outgoing', {
            outgoing: snap.docs
              .map((d) => toRequest(d.id, d.data()))
              .sort((a, b) => b.createdAtMs - a.createdAtMs),
          }),
        warn('outgoing'),
      ),
    ];
    return () => subs.forEach((u) => u());
  }, [uid]);

  return state;
}

/** Live stats for a set of users (own and friends' are readable). */
export function useStatsOf(uids: string[]): Record<string, Stats | null> {
  const [stats, setStats] = useState<Record<string, Stats | null>>({});
  const key = uids.join(',');
  useEffect(() => {
    const list = key ? key.split(',') : [];
    const db = clientDb();
    const subs = list.map((u) =>
      onSnapshot(
        doc(db, 'stats', u),
        (s) => setStats((prev) => ({ ...prev, [u]: s.exists() ? (s.data() as Stats) : null })),
        () => setStats((prev) => ({ ...prev, [u]: null })),
      ),
    );
    return () => subs.forEach((u) => u());
  }, [key]);
  return stats;
}

/** Trades the user is part of, newest first. */
export function useTrades(max = 40): { loading: boolean; trades: Trade[] } {
  const uid = useApp((s) => s.user?.uid ?? null);
  const [state, setState] = useState<{ loading: boolean; from: Trade[]; to: Trade[] }>({
    loading: true,
    from: [],
    to: [],
  });
  useEffect(() => {
    if (!uid) return;
    const db = clientDb();
    const got = { from: false, to: false };
    const sub = (side: 'from' | 'to') =>
      onSnapshot(
        query(
          collection(db, 'trades'),
          where(side, '==', uid),
          orderBy('createdAt', 'desc'),
          limit(max),
        ),
        (snap) => {
          got[side] = true;
          const list = snap.docs.map((d) => ({ ...(d.data() as Trade), id: d.id }));
          setState((s) => ({ ...s, [side]: list, loading: !(got.from && got.to) }));
        },
        (err) => console.warn(`[social] trades ${side}:`, err.message),
      );
    const subs = [sub('from'), sub('to')];
    return () => subs.forEach((u) => u());
  }, [uid, max]);
  const trades = [...state.from, ...state.to].sort((a, b) => b.createdAtMs - a.createdAtMs);
  return { loading: state.loading, trades };
}

/** Finds users whose username starts with `prefix`. */
export async function searchUsers(prefix: string): Promise<Person[]> {
  const clean = prefix.trim().toLowerCase().replace(/^@/, '');
  if (clean.length < 2 || !/^[a-z0-9_]+$/.test(clean)) return [];
  const snap = await getDocs(
    query(
      collection(clientDb(), 'usernames'),
      orderBy(documentId()),
      startAt(clean),
      endAt(`${clean}\uf8ff`),
      limit(8),
    ),
  );
  return Promise.all(snap.docs.map((d) => personOf(String(d.data().uid))));
}

export async function sendFriendRequest(me: string, them: string): Promise<void> {
  await setDoc(doc(clientDb(), 'friendRequests', `${me}_${them}`), {
    from: me,
    to: them,
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}

/** Declines an incoming request or withdraws an outgoing one. */
export async function dropFriendRequest(id: string): Promise<void> {
  await deleteDoc(doc(clientDb(), 'friendRequests', id));
}

export function acceptFriendRequest(from: string) {
  return api<{ ok: true }>('/api/friends/accept', { from });
}

export function removeFriend(uid: string) {
  return api<{ ok: true }>('/api/friends/remove', { uid });
}

export function sendGift(input: {
  to: string;
  coins: number;
  items: Record<string, number>;
  note: string;
}) {
  return api<{ ok: true; message: string }>('/api/gifts', input);
}

export function offerSale(input: {
  to: string;
  items: Record<string, number>;
  priceCoins: number;
  note: string;
}) {
  return api<{ ok: true; message: string }>('/api/trades/offer', input);
}

export function respondToTrade(tradeId: string, action: 'accept' | 'decline' | 'cancel') {
  return api<{ ok: true; message?: string }>('/api/trades/respond', { tradeId, action });
}
