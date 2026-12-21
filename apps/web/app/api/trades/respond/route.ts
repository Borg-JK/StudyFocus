import { z } from 'zod';
import { resolveSale, type Trade } from '@studyfocus/shared';
import { contentIndex } from '@/lib/server/content';
import { db, refs } from '@/lib/server/db';
import { forbidden, json, notFound, readJson, withAuth } from '@/lib/server/http';
import { asHttp, usernameOf } from '@/lib/server/social';
import { loadMember, saveMembers, snapshotMembers } from '@/lib/server/world';

const Body = z.object({
  tradeId: z.string().min(1).max(128),
  action: z.enum(['accept', 'decline', 'cancel']),
});

const OUTCOME = { accept: 'accepted', decline: 'declined', cancel: 'cancelled' } as const;

/** The buyer accepts or declines a sale offer; the seller can withdraw it. All in one transaction. */
export const POST = withAuth(async (req, { uid }) => {
  const { tradeId, action } = await readJson(req, Body);
  const idx = await contentIndex();
  await db().runTransaction(async (tx) => {
    const nowMs = Date.now();
    const snap = await tx.get(refs.trade(tradeId));
    if (!snap.exists) throw notFound('That offer is gone.');
    const trade = snap.data() as Trade;
    if (trade.kind !== 'sale') throw notFound('That offer is gone.');
    if (action === 'cancel' ? trade.from !== uid : trade.to !== uid) throw forbidden();
    const [fromName, toName] = await Promise.all([
      usernameOf(tx, trade.from),
      usernameOf(tx, trade.to),
    ]);
    const seller = await loadMember(tx, trade.from, nowMs);
    const buyer = action === 'accept' ? await loadMember(tx, trade.to, nowMs) : null;
    const members = buyer ? { [seller.uid]: seller, [buyer.uid]: buyer } : { [seller.uid]: seller };
    const before = snapshotMembers(members);
    let ledger;
    try {
      ledger = resolveSale(trade, OUTCOME[action], seller, buyer, idx, {
        from: fromName,
        to: toName,
      });
    } catch (err) {
      asHttp(err);
    }
    tx.update(snap.ref, { status: OUTCOME[action], resolvedAtMs: nowMs });
    saveMembers(tx, { members, nowMs, ledger: ledger.map((l) => ({ ...l, tradeId })) }, before);
  });
  const message = {
    accept: 'Bought.',
    decline: 'Declined. The goods went back.',
    cancel: 'Offer withdrawn.',
  }[action];
  return json({ ok: true, message });
});
