'use client';

import { toast } from 'sonner';
import { cumulative, type Session, type VillageAction } from '@studyfocus/shared';
import { api, errorMessage } from './api';

/** Runs a village, bank or quest action. Shows the result as a toast; returns whether it worked. */
export async function villageAction(action: VillageAction, opts: { quiet?: boolean } = {}) {
  try {
    const res = await api<{ message: string }>('/api/village/action', action);
    if (!opts.quiet) toast.success(res.message);
    return true;
  } catch (err) {
    toast.error(errorMessage(err));
    return false;
  }
}

/** Minutes of study from a fresh session to produce `effort` (effort accrues like coins). */
export function minutesForEffort(effort: number): number {
  if (effort <= 0) return 0;
  let lo = 0;
  let hi = 24 * 60;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (cumulative(mid) < effort) lo = mid;
    else hi = mid;
  }
  return Math.ceil(hi);
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Effort held for the user's jobs in a running fixed session. */
export function escrowOf(session: Session | null | undefined, uid: string | undefined) {
  if (!session || !uid || session.status !== 'active') return {};
  return session.members[uid]?.escrowEffort ?? {};
}
