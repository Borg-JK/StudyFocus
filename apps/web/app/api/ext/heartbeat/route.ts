import { z } from 'zod';
import { heartbeat } from '@studyfocus/shared';
import { refs } from '@/lib/server/db';
import { buildExtState } from '@/lib/server/extState';
import { json, readJson, withExtAuth } from '@/lib/server/http';
import { withSessionWorld } from '@/lib/server/world';

const Body = z.object({
  state: z.enum(['active', 'idle', 'break']),
  sessionId: z.string().max(64).optional(),
});

/**
 * Once a minute while a session runs. The server credits at most 70 s since the last accepted
 * heartbeat, using its own clock. Returns the fresh extension state.
 */
export const POST = withExtAuth(async (req, { uid }) => {
  const body = await readJson(req, Body);
  const wallet = await refs.wallet(uid).get();
  const sessionId = wallet.get('activeSessionId') as string | null | undefined;
  if (!sessionId || (body.sessionId && body.sessionId !== sessionId)) {
    return json(await buildExtState(uid, null));
  }
  const { session } = await withSessionWorld(sessionId, (w) => {
    if (w.session.participants.includes(uid)) heartbeat(w, uid, body.state);
  });
  return json(await buildExtState(uid, session));
});
