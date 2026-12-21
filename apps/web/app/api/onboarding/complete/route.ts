import { z } from 'zod';
import {
  DEFAULT_LEISURE_SITES,
  START,
  createVillage,
  validateLeisurePrice,
  type LeisureSite,
  type Stats,
  type Wallet,
} from '@studyfocus/shared';
import { appendLedger, db, refs } from '@/lib/server/db';
import { badRequest, json, readJson, withAuth } from '@/lib/server/http';

const Price = z.object({
  blockMinutes: z.number().int(),
  priceCoins: z.number().int(),
  dailyCapMinutes: z.number().int(),
});

const Body = z.object({
  leisure: z.record(z.string(), Price),
});

/**
 * Finishes onboarding: creates the wallet (50 coins, leisure prices), the starting village and
 * the stats doc. Idempotent: a second call changes nothing.
 */
export const POST = withAuth(async (req, { uid }) => {
  const body = await readJson(req, Body);

  const sites: Record<string, LeisureSite> = {};
  for (const site of DEFAULT_LEISURE_SITES) {
    const price = body.leisure[site.id] ?? site;
    const problem = validateLeisurePrice(price);
    if (problem) throw badRequest(`${site.label}: ${problem}`);
    sites[site.id] = { ...site, ...price };
  }

  const result = await db().runTransaction(async (tx) => {
    const [user, wallet] = await Promise.all([tx.get(refs.user(uid)), tx.get(refs.wallet(uid))]);
    if (!user.exists) throw badRequest('Pick a username first.', 'no_profile');
    if (wallet.exists) return { created: false };

    const now = Date.now();
    const newWallet: Wallet = {
      uid,
      coins: START.coins,
      inventory: {},
      tools: [],
      builderSlots: START.builderSlots,
      leisure: sites,
      leisureBalances: {},
      pendingChanges: [],
      counters: {},
      questsClaimed: {},
      activeSessionId: null,
      onboardedAtMs: now,
      updatedAtMs: now,
    };
    const stats: Stats = {
      uid,
      days: {},
      weeks: {},
      totalMinutes: 0,
      streak: 0,
      lastStudyDay: null,
      updatedAtMs: now,
    };
    const seed = Math.floor(Math.random() * 2 ** 31);
    tx.create(refs.wallet(uid), newWallet);
    tx.set(refs.village(uid), createVillage(uid, seed, now));
    tx.set(refs.stats(uid), stats);
    appendLedger(tx, {
      uid,
      reason: 'onboarding',
      coins: START.coins,
      balance: START.coins,
      note: 'Starting coins',
      nowMs: now,
    });
    return { created: true };
  });

  return json({ ok: true, ...result });
});
