import 'server-only';
import type { Transaction } from 'firebase-admin/firestore';
import { ActionError } from '@studyfocus/shared';
import { refs } from './db';
import { HttpError, forbidden } from './http';

export async function requireFriends(tx: Transaction, a: string, b: string) {
  const snap = await tx.get(refs.friend(a, b));
  if (!snap.exists) throw forbidden('You can only do that with friends.');
}

export async function usernameOf(tx: Transaction, uid: string): Promise<string> {
  const snap = await tx.get(refs.user(uid));
  return (snap.get('username') as string | undefined) ?? 'someone';
}

/** Turns engine errors into HTTP errors. */
export function asHttp(err: unknown): never {
  if (err instanceof ActionError) {
    throw new HttpError(err.code === 'not_found' ? 404 : 409, err.code, err.message);
  }
  throw err;
}
