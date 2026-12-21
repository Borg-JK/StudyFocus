import { z } from 'zod';
import { endBreak, startBreak } from '@studyfocus/shared';
import { json, readJson, withAuth } from '@/lib/server/http';
import { participantStep } from '@/lib/server/sessionRoute';

const Body = z.object({ sessionId: z.string().min(1).max(64), action: z.enum(['start', 'end']) });

/** Starts or ends a break (up to 15 minutes, nothing accrues). */
export const POST = withAuth(async (req, { uid }) => {
  const { sessionId, action } = await readJson(req, Body);
  await participantStep(sessionId, uid, (w) =>
    action === 'start' ? startBreak(w, uid) : endBreak(w, uid),
  );
  return json({ ok: true });
});
