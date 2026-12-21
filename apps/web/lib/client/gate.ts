'use client';

import { useApp } from './store';

export type GateStatus = 'loading' | 'unconfigured' | 'signed-out' | 'needs-onboarding' | 'ready';

/** Where the current visitor stands: signed out, mid-onboarding or ready to use the app. */
export function useGate(): GateStatus {
  const authReady = useApp((s) => s.authReady);
  const user = useApp((s) => s.user);
  const profile = useApp((s) => s.profile);
  const wallet = useApp((s) => s.wallet);
  if (!authReady) return 'loading';
  if (!process.env.NEXT_PUBLIC_FIREBASE_API_KEY) return 'unconfigured';
  if (!user) return 'signed-out';
  if (profile === undefined || wallet === undefined) return 'loading';
  if (!profile || !wallet) return 'needs-onboarding';
  return 'ready';
}
