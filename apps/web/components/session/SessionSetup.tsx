'use client';

import clsx from 'clsx';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { SESSION, beta, cumulative, modeMultiplier, type SessionType } from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/client/api';
import { startSession, type StartMode } from '@/lib/client/session';
import { useApp } from '@/lib/client/store';

const PRESETS = [25, 50, 90, 120];

export function SessionSetup() {
  const focusModes = useApp((s) => s.focusModes);
  const extension = useApp((s) => s.extension);
  const [modeKey, setModeKey] = useState<string>('study');
  const [type, setType] = useState<SessionType>('unlimited');
  const [minutes, setMinutes] = useState(50);
  const [busy, setBusy] = useState(false);

  const focus = focusModes.find((m) => m.id === modeKey);
  const mode: StartMode = focus ? { kind: 'focus', focusModeId: focus.id } : { kind: 'study' };
  const mult = focus ? modeMultiplier(focus.category) : 1;
  const payout = Math.floor(beta(minutes) * cumulative(minutes, mult));

  async function start() {
    setBusy(true);
    try {
      await startSession({ type, mode, ...(type === 'fixed' ? { plannedMinutes: minutes } : {}) });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        <fieldset className="card p-5">
          <legend className="sr-only">Mode</legend>
          <p className="eyebrow">Mode</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <ModeOption
              selected={modeKey === 'study'}
              onSelect={() => setModeKey('study')}
              title="Study"
              body="Blocks your distraction and screen-time sites. Everything else stays open."
            />
            {focusModes.map((m) => (
              <ModeOption
                key={m.id}
                selected={modeKey === m.id}
                onSelect={() => setModeKey(m.id)}
                title={m.name}
                badge={m.category === 'hobby' ? '20% coins' : undefined}
                body={
                  m.allowlist.length
                    ? `Only ${m.allowlist.slice(0, 3).join(', ')}${m.allowlist.length > 3 ? '…' : ''}`
                    : 'Blocks every site'
                }
              />
            ))}
          </div>
          {focusModes.length === 0 ? (
            <p className="hint mt-3">
              Want to allow only a few sites instead?{' '}
              <Link href="/settings#focus" className="underline">
                Make a focus mode
              </Link>
              .
            </p>
          ) : null}
        </fieldset>

        <fieldset className="card p-5">
          <legend className="sr-only">Length</legend>
          <p className="eyebrow">Length</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <ModeOption
              selected={type === 'unlimited'}
              onSelect={() => setType('unlimited')}
              title="Open-ended"
              body="Stop whenever you like. Coins land in your wallet every minute."
            />
            <ModeOption
              selected={type === 'fixed'}
              onSelect={() => setType('fixed')}
              title="Fixed"
              body="Commit to a length for a bigger payout. All or nothing."
            />
          </div>

          {type === 'fixed' ? (
            <div className="mt-5">
              <div className="flex items-baseline justify-between">
                <label htmlFor="minutes" className="label mb-0">
                  Minutes
                </label>
                <span className="font-display text-3xl tabular">{minutes}</span>
              </div>
              <input
                id="minutes"
                type="range"
                min={SESSION.minFixedMinutes}
                max={SESSION.maxFixedMinutes}
                step={5}
                value={minutes}
                onChange={(e) => setMinutes(Number(e.target.value))}
                className="mt-2 w-full accent-moss"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={clsx('btn btn-sm', p === minutes ? 'btn-primary' : 'btn-secondary')}
                    onClick={() => setMinutes(p)}
                  >
                    {p} min
                  </button>
                ))}
              </div>
              <p className="mt-4 rounded-lg bg-clay-soft px-3 py-2.5 text-sm text-ink">
                You lose the payout, and anything you start building during it, if you stop early,
                open a blocked site, or sit idle for 30 minutes in total.
              </p>
            </div>
          ) : null}
        </fieldset>
      </div>

      <aside className="card h-fit p-5 lg:sticky lg:top-24">
        <p className="eyebrow">{type === 'fixed' ? 'If you finish' : 'What you earn'}</p>
        {type === 'fixed' ? (
          <>
            <Coins value={payout} size="lg" className="mt-2 text-3xl" animated={false} />
            <p className="hint mt-1 tabular">
              {beta(minutes).toFixed(2)}× bonus on {Math.floor(cumulative(minutes, mult))} coins
            </p>
          </>
        ) : (
          <ul className="mt-2 space-y-1 text-ink-2 tabular">
            {[30, 60, 120].map((m) => (
              <li key={m} className="flex justify-between">
                <span>{m} min</span>
                <span>{Math.floor(cumulative(m, mult))} coins</span>
              </li>
            ))}
          </ul>
        )}
        {!extension.paired ? (
          <p className="mt-4 rounded-lg bg-gold-soft px-3 py-2 text-sm">
            {extension.present
              ? 'The extension isn’t connected.'
              : 'No extension found in this browser.'}{' '}
            Without it the session ends after 3 minutes.{' '}
            <Link href="/settings#extension" className="font-semibold underline">
              Connect it
            </Link>
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn-primary btn-lg mt-5 w-full"
          onClick={start}
          disabled={busy}
        >
          {busy ? <Spinner /> : null}
          Start {type === 'fixed' ? `${minutes}-minute session` : 'session'}
        </button>
      </aside>
    </div>
  );
}

function ModeOption({
  selected,
  onSelect,
  title,
  body,
  badge,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  body: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={clsx(
        'rounded-xl border p-3.5 text-left transition-[border-color,background-color] duration-150',
        selected ? 'border-moss bg-moss-soft' : 'border-line-2 bg-card hover:border-ink-3',
      )}
    >
      <span className="flex items-center gap-2 font-semibold">
        {title}
        {badge ? (
          <span className="rounded-full bg-gold-soft px-2 py-0.5 text-[11px] text-gold">
            {badge}
          </span>
        ) : null}
      </span>
      <span className="hint mt-0.5 block">{body}</span>
    </button>
  );
}
