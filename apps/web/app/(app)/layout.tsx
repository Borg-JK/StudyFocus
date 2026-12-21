'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { AppShell } from '@/components/AppShell';
import { Spinner } from '@/components/ui/Spinner';
import { useGate } from '@/lib/client/gate';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const gate = useGate();
  const router = useRouter();

  useEffect(() => {
    if (gate === 'signed-out' || gate === 'unconfigured') router.replace('/');
    if (gate === 'needs-onboarding') router.replace('/onboarding');
  }, [gate, router]);

  if (gate !== 'ready') {
    return (
      <div className="grid min-h-dvh place-items-center text-ink-3">
        <Spinner />
      </div>
    );
  }
  return <AppShell>{children}</AppShell>;
}
