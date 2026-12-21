import 'server-only';
import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import type { LedgerEntry, LedgerReason } from '@studyfocus/shared';
import { adminDb } from '@/lib/firebase/admin';

export const db = () => adminDb();

export const refs = {
  user: (uid: string) => db().collection('users').doc(uid),
  settings: (uid: string, id = 'main') =>
    db().collection('users').doc(uid).collection('settings').doc(id),
  friend: (uid: string, friendUid: string) =>
    db().collection('users').doc(uid).collection('friends').doc(friendUid),
  friendRequest: (from: string, to: string) =>
    db().collection('friendRequests').doc(`${from}_${to}`),
  wallet: (uid: string) => db().collection('wallets').doc(uid),
  village: (uid: string) => db().collection('villages').doc(uid),
  stats: (uid: string) => db().collection('stats').doc(uid),
  session: (id: string) => db().collection('sessions').doc(id),
  sessions: () => db().collection('sessions'),
  trade: (id: string) => db().collection('trades').doc(id),
  trades: () => db().collection('trades'),
  ledger: () => db().collection('ledger'),
  config: (id: string) => db().collection('config').doc(id),
  extToken: (hash: string) => db().collection('extensionTokens').doc(hash),
  extTokens: () => db().collection('extensionTokens'),
};

export interface LedgerInput {
  uid: string;
  reason: LedgerReason;
  coins: number;
  items?: Record<string, number>;
  balance: number;
  note?: string;
  sessionId?: string | null;
  tradeId?: string | null;
  nowMs: number;
}

/** Appends a ledger entry inside a transaction. Every coin or item change goes through here. */
export function appendLedger(tx: Transaction, input: LedgerInput): DocumentReference {
  const ref = refs.ledger().doc();
  const entry: Omit<LedgerEntry, 'createdAt'> & { createdAt: FieldValue } = {
    uid: input.uid,
    reason: input.reason,
    coins: Math.round(input.coins * 100) / 100,
    items: input.items ?? {},
    balance: Math.round(input.balance * 100) / 100,
    note: input.note ?? '',
    sessionId: input.sessionId ?? null,
    tradeId: input.tradeId ?? null,
    createdAt: FieldValue.serverTimestamp(),
    createdAtMs: input.nowMs,
  };
  tx.create(ref, entry);
  return ref;
}

export { FieldValue };
