import { z } from 'zod';
import {
  SessionError,
  createSession,
  normalizeDomainList,
  type FocusMode,
  type SessionMode,
} from '@studyfocus/shared';
import { contentIndex } from '@/lib/server/content';
import { db, FieldValue, refs } from '@/lib/server/db';
import { conflict, HttpError, json, notFound, readJson, withAuth } from '@/lib/server/http';
import { getWallet } from '@/lib/server/wallet';
import { settleActive } from '@/lib/server/world';

const Body = z.object({
  type: z.enum(['unlimited', 'fixed']),
  plannedMinutes: z.number().int().optional(),
  mode: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('study') }),
    z.object({ kind: z.literal('focus'), focusModeId: z.string().regex(/^fm_[A-Za-z0-9]{1,40}$/) }),
  ]),
});

/** Starts a solo session. The extension picks it up within seconds (relay) or 30 s (poll). */
export const POST = withAuth(async (req, { uid }) => {
  const body = await readJson(req, Body);
  if (await settleActive(uid)) throw conflict('A session is already running.', 'session_running');
  const idx = await contentIndex();

  const session = await db().runTransaction(async (tx) => {
    const now = Date.now();
    let mode: SessionMode = { kind: 'study' };
    if (body.mode.kind === 'focus') {
      const fm = await tx.get(refs.settings(uid, body.mode.focusModeId));
      if (!fm.exists) throw notFound('That activity no longer exists.');
      const data = fm.data() as FocusMode;
      mode = {
        kind: 'focus',
        focusModeId: body.mode.focusModeId,
        name: data.name,
        category: data.category === 'hobby' ? 'hobby' : 'work',
        rule: data.rule === 'block' ? 'block' : 'allow',
        allowlist: normalizeDomainList(Array.isArray(data.allowlist) ? data.allowlist : []).slice(
          0,
          200,
        ),
        blocklist: normalizeDomainList(Array.isArray(data.blocklist) ? data.blocklist : []).slice(
          0,
          200,
        ),
        skip: normalizeDomainList(Array.isArray(data.skip) ? data.skip : []).slice(0, 200),
      };
    }
    const { wallet } = await getWallet(tx, uid, now);
    if (wallet.activeSessionId) throw conflict('A session is already running.', 'session_running');

    const ref = refs.sessions().doc();
    let created;
    try {
      created = createSession({
        id: ref.id,
        hostUid: uid,
        participants: [uid],
        group: false,
        type: body.type,
        mode,
        plannedMinutes: body.plannedMinutes ?? null,
        nowMs: now,
        idx,
      });
    } catch (err) {
      if (err instanceof SessionError) throw new HttpError(400, err.code, err.message);
      throw err;
    }
    tx.create(ref, {
      ...created,
      createdAt: FieldValue.serverTimestamp(),
      startedAt: FieldValue.serverTimestamp(),
    });
    wallet.activeSessionId = ref.id;
    wallet.updatedAtMs = now;
    tx.set(refs.wallet(uid), wallet);
    return created;
  });

  return json({ ok: true, sessionId: session.id });
});
