'use client';

import { clientAuth } from '@/lib/firebase/client';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Calls an authenticated API route with the current user's ID token. */
export async function api<T = unknown>(path: string, body?: unknown, method?: string): Promise<T> {
  const user = clientAuth().currentUser;
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in first.');
  const token = await user.getIdToken();
  const res = await fetch(path, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { code: string; message: string };
  };
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data.error?.code ?? 'error',
      data.error?.message ?? `Request failed (${res.status}).`,
    );
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) {
    const code = (err as { code?: string }).code;
    if (code === 'permission-denied' || err.message.includes('PERMISSION_DENIED')) {
      return 'That was not allowed.';
    }
    if (code === 'unavailable') return "Can't reach the server. Check your connection.";
    return err.message;
  }
  return 'Something went wrong.';
}
