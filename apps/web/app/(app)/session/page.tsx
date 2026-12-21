'use client';

import { SessionLobby } from '@/components/session/SessionLobby';
import { SessionRunning } from '@/components/session/SessionRunning';
import { SessionSetup } from '@/components/session/SessionSetup';
import { SessionSummary } from '@/components/session/SessionSummary';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { useApp } from '@/lib/client/store';

export default function SessionPage() {
  const session = useApp((s) => s.activeSession);
  const lastEnded = useApp((s) => s.lastEndedSessionId);
  const set = useApp((s) => s.set);

  if (session === undefined) {
    return (
      <div className="grid place-items-center py-24 text-ink-3">
        <Spinner />
      </div>
    );
  }

  if (session && session.status === 'active') return <SessionRunning session={session} />;
  if (session && session.status === 'lobby') return <SessionLobby session={session} />;

  return (
    <div>
      {lastEnded ? (
        <SessionSummary id={lastEnded} onDismiss={() => set({ lastEndedSessionId: null })} />
      ) : null}
      <PageHeader
        title="Start a session"
        description="The extension blocks sites for as long as the session runs. Coins and village progress only come while it does."
      />
      <SessionSetup />
    </div>
  );
}
