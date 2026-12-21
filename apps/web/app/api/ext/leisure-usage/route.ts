import { z } from 'zod';
import { rollBalance, studyDay } from '@studyfocus/shared';
import { db, refs } from '@/lib/server/db';
import { buildExtState } from '@/lib/server/extState';
import { json, readJson, withExtAuth } from '@/lib/server/http';
import { getSettings, getWallet } from '@/lib/server/wallet';

const Body = z.object({
  entries: z
    .array(
      z.object({
        id: z.string().min(8).max(64),
        siteId: z.string().max(64),
        seconds: z.number().min(0).max(3600),
      }),
    )
    .max(50),
});

const KEEP_IDS = 100;

/**
 * Leisure time used, as metered by the extension. The server deducts it from the bought balance
 * (never below zero) and adds it to today's usage. Batch ids make retries safe.
 */
export const POST = withExtAuth(async (req, { uid }) => {
  const { entries } = await readJson(req, Body);
  await db().runTransaction(async (tx) => {
    const now = Date.now();
    const settings = await getSettings(tx, uid);
    const { wallet } = await getWallet(tx, uid, now);
    const seen = new Set(wallet.leisureSyncIds ?? []);
    const today = studyDay(now, settings.timezone);
    let changed = false;
    for (const e of entries) {
      if (seen.has(e.id) || !wallet.leisure[e.siteId]) continue;
      seen.add(e.id);
      const bal = rollBalance(wallet.leisureBalances[e.siteId], today);
      const used = Math.min(bal.balanceSeconds, e.seconds);
      wallet.leisureBalances[e.siteId] = {
        ...bal,
        balanceSeconds: Math.max(0, Math.round((bal.balanceSeconds - used) * 100) / 100),
        usedSeconds: Math.round((bal.usedSeconds + used) * 100) / 100,
      };
      changed = true;
    }
    if (!changed) return;
    wallet.leisureSyncIds = [...seen].slice(-KEEP_IDS);
    wallet.updatedAtMs = now;
    tx.set(refs.wallet(uid), wallet);
  });
  return json(await buildExtState(uid));
});
