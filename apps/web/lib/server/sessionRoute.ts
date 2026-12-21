import 'server-only';
import { z } from 'zod';
import { SessionError, type World } from '@studyfocus/shared';
import { withSessionWorld } from './world';

export const SessionIdBody = z.object({ sessionId: z.string().min(1).max(64) });

/** Runs an engine step for a participant of the session. */
export async function participantStep<T>(sessionId: string, uid: string, fn: (world: World) => T) {
  return withSessionWorld(sessionId, (world) => {
    if (!world.session.participants.includes(uid)) {
      throw new SessionError('not_participant', "You're not in this session.");
    }
    return fn(world);
  });
}
