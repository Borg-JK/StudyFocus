import { stop } from '@studyfocus/shared';
import { json, readJson, withAuth } from '@/lib/server/http';
import { participantStep, SessionIdBody } from '@/lib/server/sessionRoute';

/** Stops a session. Unlimited sessions end normally; an unfinished fixed session fails. */
export const POST = withAuth(async (req, { uid }) => {
  const { sessionId } = await readJson(req, SessionIdBody);
  const { session } = await participantStep(sessionId, uid, (w) => stop(w, uid));
  return json({ ok: true, status: session.status, endReason: session.endReason });
});
