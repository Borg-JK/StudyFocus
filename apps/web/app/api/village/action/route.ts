import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { ActionError, applyAction, type Session, type VillageAction } from '@studyfocus/shared';
import { contentIndex } from '@/lib/server/content';
import { db, refs } from '@/lib/server/db';
import { HttpError, json, readJson, withAuth } from '@/lib/server/http';
import { loadMember, saveMembers, snapshotMembers } from '@/lib/server/world';

const id = z.string().min(1).max(80);
const coord = z.number().int().min(-2000).max(2000);
const qty = z.number().int().min(1).max(99);

const Action = z.discriminatedUnion('type', [
  z.object({ type: z.literal('gather'), objectId: id }),
  z.object({ type: z.literal('build'), buildingId: id, x: coord, y: coord }),
  z.object({ type: z.literal('upgrade'), objectId: id }),
  z.object({ type: z.literal('plant'), objectId: id, cropId: id }),
  z.object({ type: z.literal('harvest'), objectId: id }),
  z.object({ type: z.literal('collect'), objectId: id }),
  z.object({ type: z.literal('craft'), recipeId: id, count: qty }),
  z.object({ type: z.literal('place'), itemId: id, x: coord, y: coord }),
  z.object({ type: z.literal('move'), objectId: id, x: coord, y: coord }),
  z.object({ type: z.literal('pickup'), objectId: id }),
  z.object({
    type: z.literal('path'),
    tiles: z
      .array(z.tuple([coord, coord]))
      .min(1)
      .max(64),
    on: z.boolean(),
  }),
  z.object({ type: z.literal('cancel'), jobId: id }),
  z.object({
    type: z.literal('buy-plot'),
    px: z.number().int().min(-50).max(50),
    py: z.number().int().min(-50).max(50),
  }),
  z.object({ type: z.literal('buy-slot') }),
  z.object({ type: z.literal('bank-buy'), id, qty }),
  z.object({ type: z.literal('bank-sell'), id, qty }),
  z.object({ type: z.literal('claim-quest'), questId: id }),
]);

const newId = (prefix: string) => `${prefix}_${randomBytes(6).toString('base64url')}`;

/**
 * Every village, bank and quest action. Runs the shared action engine in one transaction over
 * the wallet and village, and appends ledger entries for every coin or item change.
 */
export const POST = withAuth(async (req, { uid }) => {
  const action = (await readJson(req, Action)) as VillageAction;
  const idx = await contentIndex();
  const message = await db().runTransaction(async (tx) => {
    const nowMs = Date.now();
    const mw = await loadMember(tx, uid, nowMs);
    let fixedSessionId: string | null = null;
    if (mw.wallet.activeSessionId) {
      const snap = await tx.get(refs.session(mw.wallet.activeSessionId));
      const session = snap.data() as Session | undefined;
      if (session?.status === 'active' && session.type === 'fixed') fixedSessionId = snap.id;
    }
    const members = { [uid]: mw };
    const before = snapshotMembers(members);
    try {
      const result = applyAction(mw, action, { idx, nowMs, fixedSessionId, newId });
      saveMembers(tx, { members, ledger: result.ledger, nowMs }, before);
      return result.message;
    } catch (err) {
      if (err instanceof ActionError) {
        throw new HttpError(err.code === 'not_found' ? 404 : 409, err.code, err.message);
      }
      throw err;
    }
  });
  return json({ ok: true, message });
});
