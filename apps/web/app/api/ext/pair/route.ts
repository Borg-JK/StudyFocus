import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { FieldValue, refs } from '@/lib/server/db';
import { badRequest, json, readJson, sha256Hex, withAuth } from '@/lib/server/http';

const Body = z.object({ label: z.string().trim().max(60).optional() });

const MAX_TOKENS = 10;

/** Mints a pairing token. The raw token is returned once; only its SHA-256 hash is stored. */
export const POST = withAuth(async (req, { uid }) => {
  const { label } = await readJson(req, Body);
  const existing = await refs.extTokens().where('uid', '==', uid).count().get();
  if (existing.data().count >= MAX_TOKENS) {
    throw badRequest(
      `You have ${MAX_TOKENS} connected browsers. Disconnect one in Settings first.`,
    );
  }
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  await refs.extToken(sha256Hex(token)).create({
    uid,
    label: label || 'Chrome',
    createdAt: FieldValue.serverTimestamp(),
    lastSeenAt: FieldValue.serverTimestamp(),
    createdAtMs: now,
    lastSeenAtMs: now,
  });
  return json({ token });
});
