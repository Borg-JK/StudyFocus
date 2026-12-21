import { z } from 'zod';
import { createSession, leaveLobby, setReady, SessionError } from '@studyfocus/shared';
import { contentIndex } from '@/lib/server/content';
import { db, FieldValue, refs } from '@/lib/server/db';
import { HttpError, badRequest, conflict, json, readJson, withAuth } from '@/lib/server/http';
import { requireFriends, usernameOf } from '@/lib/server/social';
import { getWallet } from '@/lib/server/wallet';
import { settleActive, withSessionWorld } from '@/lib/server/world';

const Body = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    plannedMinutes: z.number().int(),
    invite: z.array(z.string().min(1).max(128)).min(1).max(5),
  }),
  z.object({ action: z.literal('ready'), sessionId: z.string().min(1), ready: z.boolean() }),
  z.object({ action: z.literal('leave'), sessionId: z.string().min(1) }),
]);

/**
 * Group sessions: the host opens a lobby with friends, everyone marks ready, and the session
 * starts when all are. Always fixed-length and in study mode, so everyone earns on the same terms.
 */
export const POST = withAuth(async (req, { uid }) => {
  const body = await readJson(req, Body);

  if (body.action === 'ready' || body.action === 'leave') {
    const { session } = await withSessionWorld(body.sessionId, (w) => {
      if (!w.session.participants.includes(uid))
        throw new SessionError('not_participant', 'You’re not in this session.');
      if (body.action === 'ready') setReady(w, uid, body.ready);
      else leaveLobby(w, uid);
    });
    return json({ ok: true, status: session.status });
  }

  const invite = [...new Set(body.invite)].filter((u) => u !== uid);
  if (!invite.length) throw badRequest('Invite at least one friend.');
  const participants = [uid, ...invite];
  // End stale sessions first so a finished one doesn't block the lobby.
  await Promise.all(participants.map((p) => settleActive(p)));
  const idx = await contentIndex();

  const id = await db().runTransaction(async (tx) => {
    const now = Date.now();
    for (const f of invite) await requireFriends(tx, uid, f);
    const wallets = [];
    for (const p of participants) {
      const { wallet } = await getWallet(tx, p, now);
      if (wallet.activeSessionId) {
        const name = p === uid ? 'You are' : `@${await usernameOf(tx, p)} is`;
        throw conflict(`${name} already in a session.`, 'session_running');
      }
      wallets.push(wallet);
    }
    const ref = refs.sessions().doc();
    let created;
    try {
      created = createSession({
        id: ref.id,
        hostUid: uid,
        participants,
        group: true,
        type: 'fixed',
        mode: { kind: 'study' },
        plannedMinutes: body.plannedMinutes,
        nowMs: now,
        idx,
      });
    } catch (err) {
      if (err instanceof SessionError) throw new HttpError(400, err.code, err.message);
      throw err;
    }
    tx.create(ref, { ...created, createdAt: FieldValue.serverTimestamp(), startedAt: null });
    for (const w of wallets) {
      w.activeSessionId = ref.id;
      w.updatedAtMs = now;
      tx.set(refs.wallet(w.uid), w);
    }
    return ref.id;
  });
  return json({ ok: true, sessionId: id });
});
