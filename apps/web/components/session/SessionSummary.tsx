'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import type { EndReason, Session } from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { clientDb } from '@/lib/firebase/client';
import { useApp } from '@/lib/client/store';

export const REASONS: Record<EndReason, string> = {
  stopped: 'You ended it.',
  finished: 'You made it to the end.',
  'quit-early': 'You quit before the end.',
  violation: 'A blocked site was opened.',
  'idle-limit': 'More than 30 minutes without input.',
  'heartbeat-lost':
    'The extension stopped checking in for over 3 minutes (browser closed, laptop asleep or extension off).',
  'group-member-failed': 'Someone in the group left early, so the group session failed.',
  cancelled: 'The lobby was cancelled.',
};

/** Shown once after a session ends while the page is open. */
export function SessionSummary({ id, onDismiss }: { id: string; onDismiss: () => void }) {
  const uid = useApp((s) => s.user?.uid ?? '');
  const [session, setSession] = useState<Session | null>(null);

  useEffect(
    () =>
      onSnapshot(
        doc(clientDb(), 'sessions', id),
        (s) => s.exists() && setSession({ ...(s.data() as Session), id }),
      ),
    [id],
  );

  const me = session?.members[uid];
  if (!session || !me || session.status === 'active' || session.status === 'lobby') return null;

  const failed = session.status === 'failed';
  const title =
    session.status === 'completed'
      ? 'Session complete'
      : failed
        ? 'Session failed'
        : session.status === 'cancelled'
          ? 'Lobby cancelled'
          : 'Session ended';

  return (
    <div className="summary-enter mx-auto mb-8 max-w-xl card p-6 text-center">
      <p className="eyebrow">{session.endReason ? REASONS[session.endReason] : ''}</p>
      <h2 className="mt-2 font-display text-4xl">{title}</h2>
      <dl className="mt-6 grid grid-cols-2 gap-3 text-left">
        <div className="summary-stat rounded-xl bg-paper px-4 py-3">
          <dt className="hint">Focused</dt>
          <dd className="text-xl font-semibold tabular">{Math.floor(me.activeSeconds / 60)} min</dd>
        </div>
        <div className="summary-stat rounded-xl bg-paper px-4 py-3">
          <dt className="hint">{failed ? 'Lost' : 'Earned'}</dt>
          <dd className={`text-xl ${failed ? 'text-clay line-through' : ''}`}>
            <Coins value={failed ? me.coins : me.payout} animated={false} />
          </dd>
        </div>
      </dl>
      <button type="button" className="btn btn-secondary mt-6" onClick={onDismiss}>
        Done
      </button>
    </div>
  );
}
