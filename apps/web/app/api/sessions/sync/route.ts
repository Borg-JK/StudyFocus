import { settle } from '@studyfocus/shared';
import { json, readJson, withAuth } from '@/lib/server/http';
import { participantStep, SessionIdBody } from '@/lib/server/sessionRoute';

/**
 * Applies what time has decided (lost heartbeats, idle limit, completion). The session page
 * calls this while open, so a stale session ends even without the extension.
 */
export const POST = withAuth(async (req, { uid }) => {
  const { sessionId } = await readJson(req, SessionIdBody);
  const { session } = await participantStep(sessionId, uid, (w) => settle(w));
  return json({ ok: true, status: session.status });
});
