'use client';

import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { fixedPayout, type Session } from '@studyfocus/shared';
import { Avatar } from '@/components/friends/parts';
import { Coins } from '@/components/ui/Coins';
import { PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { api, errorMessage } from '@/lib/client/api';
import { notifySessionChanged } from '@/lib/client/extension';
import { usePeople } from '@/lib/client/social';
import { useApp } from '@/lib/client/store';

/** Group session waiting room: everyone marks ready, then it starts for all at once. */
export function SessionLobby({ session }: { session: Session }) {
  const me = useApp((s) => s.user?.uid ?? '');
  const extension = useApp((s) => s.extension);
  const people = usePeople(session.participants);
  const [busy, setBusy] = useState<'ready' | 'leave' | null>(null);
  const ready = session.members[me]?.ready ?? false;
  const host = me === session.hostUid;
  const waitingFor = session.participants.filter((p) => !session.members[p]?.ready).length;
  const minutes = session.plannedMinutes ?? 0;

  async function call(kind: 'ready' | 'leave') {
    setBusy(kind);
    try {
      await api(
        '/api/sessions/group',
        kind === 'ready'
          ? { action: 'ready', sessionId: session.id, ready: !ready }
          : { action: 'leave', sessionId: session.id },
      );
      notifySessionChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Study together"
        description={`${minutes} minutes in study mode. It starts the moment everyone is ready.`}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="card p-5" aria-labelledby="lobby-title">
          <h2 id="lobby-title" className="eyebrow">
            {waitingFor ? `Waiting for ${waitingFor}` : 'Starting…'}
          </h2>
          <ul className="mt-3 space-y-2">
            {session.participants.map((uid) => {
              const p = people[uid];
              const isReady = session.members[uid]?.ready ?? false;
              return (
                <li key={uid} className="flex items-center gap-3 rounded-xl bg-paper px-3 py-2.5">
                  <Avatar person={p} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">
                      {uid === me ? 'You' : (p?.displayName ?? '…')}
                    </span>
                    <span className="hint block">
                      {uid === session.hostUid ? 'Host' : 'Invited'}
                    </span>
                  </span>
                  <span
                    className={clsx(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold transition-colors',
                      isReady ? 'bg-moss-soft text-moss' : 'bg-paper-2 text-ink-3',
                    )}
                  >
                    {isReady ? <Check size={14} aria-hidden /> : null}
                    {isReady ? 'Ready' : 'Not ready'}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              className={clsx('btn', ready ? 'btn-secondary' : 'btn-primary')}
              disabled={busy !== null}
              onClick={() => void call('ready')}
            >
              {busy === 'ready' ? <Spinner /> : null}
              {ready ? 'Not ready yet' : 'I’m ready'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy !== null}
              onClick={() => void call('leave')}
            >
              {busy === 'leave' ? <Spinner /> : null}
              {host ? 'Cancel session' : 'Leave'}
            </button>
          </div>
          {!extension.paired ? (
            <p className="mt-4 rounded-lg bg-clay-soft px-3 py-2.5 text-sm">
              The extension isn’t connected in this browser, so nothing will be blocked. Pair it in
              Settings before you mark yourself ready.
            </p>
          ) : null}
        </section>

        <aside className="card h-fit p-5">
          <p className="eyebrow">If everyone finishes</p>
          <Coins
            value={Math.floor(fixedPayout(minutes, 1, true))}
            size="lg"
            className="mt-2 text-3xl"
            animated={false}
          />
          <p className="hint mt-2">
            Each of you gets this. If anyone stops early, opens a blocked site or idles too long,
            the whole group loses the payout.
          </p>
        </aside>
      </div>
    </div>
  );
}
