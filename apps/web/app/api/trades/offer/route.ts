import { z } from 'zod';
import { offerSale } from '@studyfocus/shared';
import { contentIndex } from '@/lib/server/content';
import { db, FieldValue, refs } from '@/lib/server/db';
import { badRequest, json, readJson, withAuth } from '@/lib/server/http';
import { asHttp, requireFriends, usernameOf } from '@/lib/server/social';
import { loadMember, saveMembers, snapshotMembers } from '@/lib/server/world';

const Body = z.object({
  to: z.string().min(1).max(128),
  items: z.record(z.string().max(40), z.number().int()),
  priceCoins: z.number().int().min(1).max(5000),
  note: z.string().max(140).default(''),
});

/** Offers crafted goods to a friend for coins. The goods are held until the offer is settled. */
export const POST = withAuth(async (req, { uid }) => {
  const body = await readJson(req, Body);
  if (body.to === uid) throw badRequest('That’s you.');
  const idx = await contentIndex();
  const id = await db().runTransaction(async (tx) => {
    const nowMs = Date.now();
    await requireFriends(tx, uid, body.to);
    const toName = await usernameOf(tx, body.to);
    const from = await loadMember(tx, uid, nowMs);
    const members = { [uid]: from };
    const before = snapshotMembers(members);
    let result;
    try {
      result = offerSale(from, body.items, body.priceCoins, idx, toName);
    } catch (err) {
      asHttp(err);
    }
    const ref = refs.trades().doc();
    tx.create(ref, {
      id: ref.id,
      kind: 'sale',
      from: uid,
      to: body.to,
      coins: 0,
      items: result.items,
      priceCoins: body.priceCoins,
      status: 'pending',
      note: body.note,
      createdAt: FieldValue.serverTimestamp(),
      createdAtMs: nowMs,
      resolvedAtMs: null,
    });
    saveMembers(
      tx,
      { members, nowMs, ledger: result.ledger.map((l) => ({ ...l, tradeId: ref.id })) },
      before,
    );
    return ref.id;
  });
  return json({ ok: true, tradeId: id, message: 'Offer sent.' });
});
