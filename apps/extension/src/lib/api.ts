import type { ExtState } from '@studyfocus/shared';
import { load } from './storage';

export class ExtApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Calls an /api/ext/* route with the pairing token. */
export async function extFetch<T = ExtState>(path: string, body?: unknown): Promise<T> {
  const { token, apiBase } = await load();
  if (!token || !apiBase) throw new ExtApiError(401, 'unpaired', 'Not connected.');
  const res = await fetch(`${apiBase}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { code: string; message: string };
  };
  if (!res.ok) {
    throw new ExtApiError(
      res.status,
      data.error?.code ?? 'error',
      data.error?.message ?? `HTTP ${res.status}`,
    );
  }
  return data as T;
}
