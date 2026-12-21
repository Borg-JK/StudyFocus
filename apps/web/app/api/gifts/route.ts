import { z } from 'zod';
import { giveGift } from '@studyfocus/shared';
import { contentIndex } from '@/lib/server/content';
import { db, FieldValue, refs } from '@/lib/server/db';
import { badRequest, json, readJson, withAuth } from '@/lib/server/http';
import { asHttp, requireFriends, usernameOf } from '@/lib/server/social';
import { loadMember, saveMembers, snapshotMembers } from '@/lib/server/world';

const Body = z.object({
  to: z.string().min(1).max(128),
  coins: z.number().int().min(0).max(1000),
  items: z.record(z.string().max(40), z.number().int()).default({}),
  note: z.string().max(140).default(''),
});

/** Sends coins and/or items to a friend. Logged in `trades` and both ledgers. */
export const POST = withAuth(async (req, { uid }) => {
  const body = await readJson(req, Body);
  if (body.to === uid) throw badRequest('That’s you.');
  const idx = await contentIndex();
  await db().runTransaction(async (tx) => {
    const nowMs = Date.now();
    await requireFriends(tx, uid, body.to);
    const [fromName, toName] = await Promise.all([usernameOf(tx, uid), usernameOf(tx, body.to)]);
    const from = await loadMember(tx, uid, nowMs);
    const to = await loadMember(tx, body.to, nowMs);
    const members = { [uid]: from, [body.to]: to };
    const before = snapshotMembers(members);
    let result;
    try {
      result = giveGift(from, to, body.coins, body.items, idx, { from: fromName, to: toName });
    } catch (err) {
      asHttp(err);
    }
    const ref = refs.trades().doc();
    tx.create(ref, {
      id: ref.id,
      kind: 'gift',
      from: uid,
      to: body.to,
      coins: body.coins,
      items: result.items,
      priceCoins: 0,
      status: 'done',
      note: body.note,
      createdAt: FieldValue.serverTimestamp(),
      createdAtMs: nowMs,
      resolvedAtMs: nowMs,
    });
    saveMembers(
      tx,
      { members, nowMs, ledger: result.ledger.map((l) => ({ ...l, tradeId: ref.id })) },
      before,
    );
  });
  return json({ ok: true, message: 'Gift sent.' });
});
