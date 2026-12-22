import 'server-only';
import type { Transaction } from 'firebase-admin/firestore';
import {
  SessionError,
  settle,
  type MemberWorld,
  type Session,
  type Stats,
  type Village,
  type World,
  upgradeLegacyGather,
} from '@studyfocus/shared';
import { contentIndex } from './content';
import { appendLedger, db, FieldValue, refs } from './db';
import { HttpError, notFound } from './http';
import { getSettings, maintainWallet } from './wallet';
import type { Wallet } from '@studyfocus/shared';

/** Villages whose old gather jobs were converted on load: saved even if nothing else changes. */
const upgraded = new WeakSet<Village>();

function emptyStats(uid: string, now: number): Stats {
  return {
    uid,
    days: {},
    weeks: {},
    totalMinutes: 0,
    streak: 0,
    lastStudyDay: null,
    updatedAtMs: now,
  };
}

/** Loads one participant's documents inside a transaction. */
export async function loadMember(
  tx: Transaction,
  uid: string,
  nowMs: number,
): Promise<MemberWorld> {
  const [walletSnap, villageSnap, statsSnap] = await tx.getAll(
    refs.wallet(uid),
    refs.village(uid),
    refs.stats(uid),
  );
  if (!walletSnap?.exists || !villageSnap?.exists) {
    throw new HttpError(409, 'no_wallet', 'Finish onboarding first.');
  }
  const settings = await getSettings(tx, uid);
  const wallet = walletSnap.data() as Wallet;
  wallet.pendingChanges ??= [];
  wallet.leisureBalances ??= {};
  wallet.counters ??= {};
  wallet.questsClaimed ??= {};
  wallet.inventory ??= {};
  wallet.tools ??= [];
  maintainWallet(wallet, nowMs);
  const village = villageSnap.data() as Village;
  village.jobs ??= [];
  village.objects ??= [];
  village.terrain ??= {};
  if (upgradeLegacyGather(village, await contentIndex())) upgraded.add(village);
  return {
    uid,
    wallet,
    village,
    stats: statsSnap?.exists ? (statsSnap.data() as Stats) : emptyStats(uid, nowMs),
    timezone: settings.timezone,
  };
}

/** Writes a member's documents and the world's ledger entries. Skips unchanged villages and stats. */
export function saveMembers(
  tx: Transaction,
  world: Pick<World, 'members' | 'ledger' | 'nowMs'>,
  before: Map<string, string>,
) {
  for (const mw of Object.values(world.members)) {
    mw.wallet.updatedAtMs = world.nowMs;
    tx.set(refs.wallet(mw.uid), mw.wallet);
    const villageJson = JSON.stringify(mw.village);
    if (before.get(`village:${mw.uid}`) !== villageJson || upgraded.has(mw.village)) {
      mw.village.updatedAtMs = world.nowMs;
      tx.set(refs.village(mw.uid), mw.village);
    }
    if (before.get(`stats:${mw.uid}`) !== JSON.stringify(mw.stats))
      tx.set(refs.stats(mw.uid), mw.stats);
  }
  for (const entry of world.ledger) {
    appendLedger(tx, { ...entry, nowMs: world.nowMs });
  }
}

export function snapshotMembers(members: Record<string, MemberWorld>): Map<string, string> {
  const map = new Map<string, string>();
  for (const mw of Object.values(members)) {
    map.set(`village:${mw.uid}`, JSON.stringify(mw.village));
    map.set(`stats:${mw.uid}`, JSON.stringify(mw.stats));
  }
  return map;
}

function toHttp(err: unknown): never {
  if (err instanceof SessionError) throw new HttpError(409, err.code, err.message);
  throw err;
}

/**
 * Runs an engine step on a session inside one transaction: loads the session and every
 * participant's wallet, village, stats and settings, applies `fn`, and writes it all back.
 */
export async function withSessionWorld<T>(
  sessionId: string,
  fn: (world: World) => T,
  opts: { extraUids?: string[] } = {},
): Promise<{ session: Session; result: T }> {
  const idx = await contentIndex();
  try {
    return await db().runTransaction(async (tx) => {
      const nowMs = Date.now();
      const snap = await tx.get(refs.session(sessionId));
      if (!snap.exists) throw notFound('That session does not exist.');
      const session = { ...(snap.data() as Session), id: snap.id };
      const uids = [...new Set([...session.participants, ...(opts.extraUids ?? [])])];
      const loaded = await Promise.all(uids.map((uid) => loadMember(tx, uid, nowMs)));
      const members = Object.fromEntries(loaded.map((m) => [m.uid, m]));
      const before = snapshotMembers(members);
      const world: World = { session, members, nowMs, idx, ledger: [] };
      const result = fn(world);
      const { id: _id, createdAt: _c, startedAt: _s, ...rest } = world.session;
      tx.set(refs.session(sessionId), {
        ...rest,
        id: sessionId,
        createdAt: snap.get('createdAt') ?? FieldValue.serverTimestamp(),
        // Group sessions get their server start time when the lobby turns active.
        startedAt:
          snap.get('startedAt') ??
          (world.session.startedAtMs ? FieldValue.serverTimestamp() : null),
      });
      saveMembers(tx, world, before);
      return { session: world.session, result };
    });
  } catch (err) {
    return toHttp(err);
  }
}

/** Settles the user's active session (if any) so stale sessions end before we look at them. */
export async function settleActive(uid: string): Promise<Session | null> {
  const wallet = await refs.wallet(uid).get();
  const id = wallet.get('activeSessionId') as string | null | undefined;
  if (!id) return null;
  const { session } = await withSessionWorld(id, (w) => settle(w));
  return session.status === 'active' || session.status === 'lobby' ? session : null;
}
