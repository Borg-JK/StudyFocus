'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  SESSION,
  expectedPayout,
  formatDuration,
  memberRate,
  type Session,
} from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Dialog } from '@/components/ui/Dialog';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/client/api';
import { setBreak, stopSession, syncSession } from '@/lib/client/session';
import { useApp } from '@/lib/client/store';
import { useNow } from '@/lib/client/useNow';

export function SessionRunning({ session }: { session: Session }) {
  const uid = useApp((s) => s.user?.uid ?? '');
  const village = useApp((s) => s.village);
  const me = session.members[uid];
  const now = useNow(1000);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [busy, setBusy] = useState(false);

  // While the page is open, let the server apply lost heartbeats and completion.
  useEffect(() => {
    const id = window.setInterval(
      () => void syncSession(session.id).catch(() => undefined),
      SESSION.pollSeconds * 1000,
    );
    return () => window.clearInterval(id);
  }, [session.id]);

  if (!me) return null;

  const fixed = session.type === 'fixed';
  const onBreak = me.breakStartedMs !== null;
  const rate = memberRate(session, me);
  const startedAt = session.startedAtMs ?? session.createdAtMs;
  const remainingMs = fixed && me.endsAtMs ? me.endsAtMs - now : 0;
  const breakLeftMs = onBreak ? me.breakStartedMs! + SESSION.maxBreakSeconds * 1000 - now : 0;
  const startedHere = village?.jobs.filter((j) => j.startedInSessionId === session.id) ?? [];

  const clock = onBreak
    ? formatDuration(breakLeftMs / 1000)
    : fixed
      ? remainingMs > 0
        ? formatDuration(remainingMs / 1000)
        : '00:00'
      : formatDuration((now - startedAt) / 1000);

  const caption = onBreak
    ? 'Break left'
    : fixed
      ? me.done
        ? session.group
          ? 'Done. Waiting for the others'
          : 'Wrapping up…'
        : remainingMs > 0
          ? 'Left'
          : 'Wrapping up…'
      : 'Elapsed';

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const modeName = session.mode.kind === 'study' ? 'Study' : session.mode.name;

  return (
    <div className="session-enter mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-ink-2">
        <span className="rounded-full bg-paper-2 px-3 py-1 font-semibold text-ink">{modeName}</span>
        <span className="rounded-full bg-paper-2 px-3 py-1">
          {fixed ? `Fixed · ${session.plannedMinutes} min` : 'Open-ended'}
          {session.group ? ' · group' : ''}
        </span>
        <ActivityBadge activity={onBreak ? 'break' : me.activity} />
      </div>

      <div className="mt-8 text-center">
        <p className="eyebrow">{caption}</p>
        <p
          className="mt-2 font-display leading-none tracking-tight tabular text-[clamp(72px,18vw,148px)]"
          role="timer"
          aria-live="off"
        >
          {clock}
        </p>
      </div>

      {onBreak ? (
        <p className="mx-auto mt-6 max-w-md rounded-xl bg-sky-soft px-4 py-3 text-center text-sm text-ink">
          Breaks are for time away from the screen. Touching the keyboard or mouse ends the break
          and the session picks up again.
        </p>
      ) : null}

      <dl className="mt-10 grid grid-cols-3 divide-x divide-line rounded-[14px] border border-line bg-card text-center">
        <Stat label={fixed ? 'Held' : 'Earned'}>
          <Coins value={me.coins} className="text-2xl" />
        </Stat>
        <Stat label="Rate">
          <span className="text-2xl font-semibold tabular">{onBreak ? '0' : rate.toFixed(2)}</span>
          <span className="hint"> /min</span>
        </Stat>
        <Stat label={fixed ? 'Payout at the end' : 'Focused'}>
          {fixed ? (
            <Coins value={expectedPayout(session)} className="text-2xl" animated={false} />
          ) : (
            <span className="text-2xl font-semibold tabular">
              {Math.floor(me.activeSeconds / 60)} min
            </span>
          )}
        </Stat>
      </dl>
      <p className="hint mt-2 text-center">
        Updated once a minute by the extension.
        {me.violations > 0 ? ` Rate reset ${me.violations}× after opening a blocked site.` : ''}
      </p>

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {!me.done ? (
          <button
            type="button"
            className="btn btn-secondary btn-lg"
            disabled={busy}
            onClick={() => run(() => setBreak(session.id, onBreak ? 'end' : 'start'))}
          >
            {onBreak ? 'End break' : 'Take a break'}
          </button>
        ) : null}
        {fixed ? (
          !me.done ? (
            <button
              type="button"
              className="btn btn-ghost btn-lg text-clay"
              disabled={busy}
              onClick={() => setConfirmQuit(true)}
            >
              Quit session
            </button>
          ) : null
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={busy}
            onClick={() => run(() => stopSession(session.id))}
          >
            {busy ? <Spinner /> : null}
            End session
          </button>
        )}
      </div>

      <Dialog
        open={confirmQuit}
        onOpenChange={setConfirmQuit}
        title="Quit and lose this session?"
        description={
          <>
            This is a fixed session, so stopping now fails it
            {session.group ? ' for everyone in the group' : ''}. You lose the {Math.floor(me.coins)}{' '}
            coins held so far and the {Math.floor(expectedPayout(session))}-coin payout.
            {startedHere.length > 0
              ? ` ${startedHere.length} thing${startedHere.length === 1 ? '' : 's'} you started during it will be removed.`
              : ''}
          </>
        }
      >
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setConfirmQuit(false)}>
            Keep going
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await stopSession(session.id);
                setConfirmQuit(false);
              })
            }
          >
            Quit and lose it
          </button>
        </div>
      </Dialog>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-3 py-4">
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1.5">{children}</dd>
    </div>
  );
}

function ActivityBadge({ activity }: { activity: string }) {
  const map: Record<string, [string, string]> = {
    active: ['Focused', 'bg-moss-soft text-moss'],
    idle: ['Paused: no input for 15 min', 'bg-gold-soft text-gold'],
    break: ['On a break', 'bg-sky-soft text-sky'],
  };
  const [label, cls] = map[activity] ?? map.active!;
  return <span className={`rounded-full px-3 py-1 font-semibold ${cls}`}>{label}</span>;
}
