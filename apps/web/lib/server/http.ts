import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { adminAuth, adminDb } from '@/lib/firebase/admin';

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (message: string, code = 'bad_request') =>
  new HttpError(400, code, message);
export const conflict = (message: string, code = 'conflict') => new HttpError(409, code, message);
export const notFound = (message = 'Not found.') => new HttpError(404, 'not_found', message);
export const forbidden = (message = 'Not allowed.') => new HttpError(403, 'forbidden', message);

export function json(data: unknown, init?: ResponseInit): Response {
  return Response.json(data, {
    ...init,
    headers: { 'Cache-Control': 'no-store', ...init?.headers },
  });
}

function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) {
    return json({ error: { code: err.code, message: err.message } }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    const first = err.issues[0];
    const where = first?.path.length ? `${first.path.join('.')}: ` : '';
    return json(
      {
        error: { code: 'invalid_input', message: `${where}${first?.message ?? 'Invalid input.'}` },
      },
      { status: 400 },
    );
  }
  console.error(err);
  return json(
    { error: { code: 'internal', message: 'Something went wrong on our side.' } },
    { status: 500 },
  );
}

export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let body: unknown = {};
  const text = await req.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      throw badRequest('Body must be JSON.');
    }
  }
  return schema.parse(body);
}

type RouteContext = { params: Promise<Record<string, string>> };

export interface AuthedContext {
  uid: string;
  params: Record<string, string>;
}

function bearer(req: Request): string | null {
  const header = req.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim() || null;
}

/**
 * Wraps a route handler so it only runs for a signed-in user. Verifies the Firebase ID token
 * sent as `Authorization: Bearer <idToken>`.
 */
export function withAuth(handler: (req: Request, ctx: AuthedContext) => Promise<Response>) {
  return async (req: Request, ctx: RouteContext): Promise<Response> => {
    try {
      const token = bearer(req);
      if (!token) throw new HttpError(401, 'unauthenticated', 'Sign in first.');
      let uid: string;
      try {
        uid = (await adminAuth().verifyIdToken(token)).uid;
      } catch {
        throw new HttpError(401, 'unauthenticated', 'Your sign-in expired. Reload the page.');
      }
      return await handler(req, { uid, params: (await ctx.params) ?? {} });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export interface ExtContext extends AuthedContext {
  tokenHash: string;
}

/**
 * Wraps an /api/ext/* handler. The extension sends its pairing token as `Authorization: Bearer`;
 * only the SHA-256 hash is stored in `extensionTokens`.
 */
export function withExtAuth(handler: (req: Request, ctx: ExtContext) => Promise<Response>) {
  return async (req: Request, ctx: RouteContext): Promise<Response> => {
    try {
      const token = bearer(req);
      if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) {
        throw new HttpError(401, 'unpaired', 'This extension is not connected.');
      }
      const tokenHash = sha256Hex(token);
      const ref = adminDb().collection('extensionTokens').doc(tokenHash);
      const snap = await ref.get();
      const uid = snap.get('uid') as string | undefined;
      if (!snap.exists || !uid)
        throw new HttpError(401, 'unpaired', 'This extension is not connected.');
      // Touch lastSeenAt at most every 5 minutes to save writes.
      const lastSeen = (snap.get('lastSeenAtMs') as number | undefined) ?? 0;
      if (Date.now() - lastSeen > 5 * 60_000) {
        const { FieldValue } = await import('firebase-admin/firestore');
        void ref.update({ lastSeenAt: FieldValue.serverTimestamp(), lastSeenAtMs: Date.now() });
      }
      return await handler(req, { uid, tokenHash, params: (await ctx.params) ?? {} });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/** For routes without auth. */
export function handle(handler: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      return await handler(req);
    } catch (err) {
      return errorResponse(err);
    }
  };
}
