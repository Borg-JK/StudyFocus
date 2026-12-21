import { z } from 'zod';
import { db, refs } from '@/lib/server/db';
import { json, readJson, withAuth } from '@/lib/server/http';

const Body = z.object({ uid: z.string().min(1).max(128) });

/** Unfriends on both sides. Pending sales between the two stay until someone resolves them. */
export const POST = withAuth(async (req, { uid }) => {
  const { uid: other } = await readJson(req, Body);
  const batch = db().batch();
  batch.delete(refs.friend(uid, other));
  batch.delete(refs.friend(other, uid));
  await batch.commit();
  return json({ ok: true, message: 'Removed from your friends.' });
});
