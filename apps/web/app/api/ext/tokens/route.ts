import { z } from 'zod';
import { refs } from '@/lib/server/db';
import { forbidden, json, notFound, readJson, withAuth } from '@/lib/server/http';

/** Lists the browsers connected to this account (token hashes only). */
export const GET = withAuth(async (_req, { uid }) => {
  const snap = await refs.extTokens().where('uid', '==', uid).get();
  const tokens = snap.docs
    .map((d) => ({
      id: d.id,
      label: (d.get('label') as string) ?? 'Chrome',
      createdAtMs: (d.get('createdAtMs') as number) ?? 0,
      lastSeenAtMs: (d.get('lastSeenAtMs') as number) ?? 0,
    }))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
  return json({ tokens });
});

const Body = z.object({ id: z.string().regex(/^[a-f0-9]{64}$/) });

/** Revokes one connected browser. */
export const DELETE = withAuth(async (req, { uid }) => {
  const { id } = await readJson(req, Body);
  const ref = refs.extToken(id);
  const snap = await ref.get();
  if (!snap.exists) throw notFound('That browser is already disconnected.');
  if (snap.get('uid') !== uid) throw forbidden();
  await ref.delete();
  return json({ ok: true });
});
