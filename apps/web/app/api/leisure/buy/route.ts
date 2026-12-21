import { z } from 'zod';
import { canBuyBlock, rollBalance, studyDay } from '@studyfocus/shared';
import { appendLedger, db, refs } from '@/lib/server/db';
import { badRequest, json, notFound, readJson, withAuth } from '@/lib/server/http';
import { getSettings, getWallet, roundCoinsValue } from '@/lib/server/wallet';

const Body = z.object({ siteId: z.string() });

/** Buys one block of leisure time for a site. */
export const POST = withAuth(async (req, { uid }) => {
  const { siteId } = await readJson(req, Body);
  const result = await db().runTransaction(async (tx) => {
    const now = Date.now();
    const settings = await getSettings(tx, uid);
    const { wallet } = await getWallet(tx, uid, now);
    const site = wallet.leisure[siteId];
    if (!site) throw notFound('That site is not on your list.');
    const today = studyDay(now, settings.timezone);
    const balance = rollBalance(wallet.leisureBalances[siteId], today);
    if (!canBuyBlock(site, balance)) {
      throw badRequest(
        `That would go over your daily cap of ${site.dailyCapMinutes} minutes for ${site.label}.`,
      );
    }
    if (wallet.coins < site.priceCoins) {
      throw badRequest(`You need ${site.priceCoins} coins. You have ${Math.floor(wallet.coins)}.`);
    }
    wallet.coins = roundCoinsValue(wallet.coins - site.priceCoins);
    wallet.leisureBalances[siteId] = {
      ...balance,
      balanceSeconds: balance.balanceSeconds + site.blockMinutes * 60,
    };
    wallet.updatedAtMs = now;
    tx.set(refs.wallet(uid), wallet);
    appendLedger(tx, {
      uid,
      reason: 'leisure-buy',
      coins: -site.priceCoins,
      balance: wallet.coins,
      note: `${site.blockMinutes} min of ${site.label}`,
      nowMs: now,
    });
    return { balanceSeconds: wallet.leisureBalances[siteId]!.balanceSeconds };
  });
  return json({ ok: true, ...result });
});
