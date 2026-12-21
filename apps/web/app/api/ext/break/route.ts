import { z } from 'zod';
import { endBreak, startBreak } from '@studyfocus/shared';
import { refs } from '@/lib/server/db';
import { buildExtState } from '@/lib/server/extState';
import { conflict, json, readJson, withExtAuth } from '@/lib/server/http';
import { withSessionWorld } from '@/lib/server/world';

const Body = z.object({ action: z.enum(['start', 'end']) });

/** Break button in the popup, and break end when the extension detects input. */
export const POST = withExtAuth(async (req, { uid }) => {
  const { action } = await readJson(req, Body);
  const wallet = await refs.wallet(uid).get();
  const sessionId = wallet.get('activeSessionId') as string | null | undefined;
  if (!sessionId) throw conflict('No session is running.', 'no_session');
  const { session } = await withSessionWorld(sessionId, (w) => {
    if (!w.session.participants.includes(uid)) return;
    if (action === 'start') startBreak(w, uid);
    else endBreak(w, uid);
  });
  return json(await buildExtState(uid, session));
});
