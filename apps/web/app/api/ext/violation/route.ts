import { z } from 'zod';
import { violation } from '@studyfocus/shared';
import { refs } from '@/lib/server/db';
import { buildExtState } from '@/lib/server/extState';
import { json, readJson, withExtAuth } from '@/lib/server/http';
import { withSessionWorld } from '@/lib/server/world';

const Body = z.object({ url: z.string().max(2048).optional() });

/**
 * Reported by the block page when a blocked site was opened during a session. Unlimited: the
 * curve resets. Fixed: the session fails.
 */
export const POST = withExtAuth(async (req, { uid }) => {
  await readJson(req, Body);
  const wallet = await refs.wallet(uid).get();
  const sessionId = wallet.get('activeSessionId') as string | null | undefined;
  if (!sessionId) return json({ result: 'ignored', state: await buildExtState(uid, null) });
  const { session, result } = await withSessionWorld(sessionId, (w) =>
    w.session.participants.includes(uid) ? violation(w, uid) : 'ignored',
  );
  return json({ result, state: await buildExtState(uid, session) });
});
