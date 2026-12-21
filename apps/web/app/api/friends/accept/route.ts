import { z } from 'zod';
import { db, FieldValue, refs } from '@/lib/server/db';
import { json, notFound, readJson, withAuth } from '@/lib/server/http';

const Body = z.object({ from: z.string().min(1).max(128) });

/** Accepts a friend request sent to the caller: writes both friend docs and deletes the request. */
export const POST = withAuth(async (req, { uid }) => {
  const { from } = await readJson(req, Body);
  await db().runTransaction(async (tx) => {
    const request = await tx.get(refs.friendRequest(from, uid));
    if (!request.exists || request.get('status') !== 'pending')
      throw notFound('That request is gone.');
    const since = FieldValue.serverTimestamp();
    const sinceMs = Date.now();
    tx.set(refs.friend(uid, from), { since, sinceMs });
    tx.set(refs.friend(from, uid), { since, sinceMs });
    tx.delete(request.ref);
    // A crossing request from us to them is moot now.
    tx.delete(refs.friendRequest(uid, from));
  });
  return json({ ok: true, message: 'You’re friends now.' });
});
