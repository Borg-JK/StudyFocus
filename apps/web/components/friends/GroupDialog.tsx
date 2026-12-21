'use client';

import clsx from 'clsx';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { SESSION, cumulative, fixedPayout, groupBeta } from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Dialog } from '@/components/ui/Dialog';
import { Spinner } from '@/components/ui/Spinner';
import { api, errorMessage } from '@/lib/client/api';
import { notifySessionChanged } from '@/lib/client/extension';
import type { Person } from '@/lib/client/social';
import { PersonLine } from './parts';

const PRESETS = [25, 50, 90, 120];
const MAX_INVITES = 5;

export function GroupDialog({
  open,
  onOpenChange,
  friends,
  preselect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  friends: Person[];
  preselect?: string | null;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Study together"
      description="Everyone studies for the same length in study mode. The session starts once all of you are ready, and pays 0.2× more on top of the usual bonus. If anyone fails, nobody gets the payout."
    >
      {open ? (
        <GroupForm
          friends={friends}
          preselect={preselect ?? null}
          onDone={() => onOpenChange(false)}
        />
      ) : null}
    </Dialog>
  );
}

function GroupForm({
  friends,
  preselect,
  onDone,
}: {
  friends: Person[];
  preselect: string | null;
  onDone: () => void;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>(preselect ? [preselect] : []);
  const [minutes, setMinutes] = useState(50);
  const [busy, setBusy] = useState(false);
  const payout = Math.floor(fixedPayout(minutes, 1, true));

  function toggle(uid: string) {
    setPicked((p) =>
      p.includes(uid) ? p.filter((u) => u !== uid) : p.length < MAX_INVITES ? [...p, uid] : p,
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/api/sessions/group', {
        action: 'create',
        plannedMinutes: minutes,
        invite: picked,
      });
      notifySessionChanged();
      onDone();
      router.push('/session');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset>
        <legend className="label">
          Who&rsquo;s in <span className="font-normal text-ink-3">(up to {MAX_INVITES})</span>
        </legend>
        <ul className="max-h-52 space-y-1 overflow-y-auto overscroll-contain">
          {friends.map((f) => {
            const on = picked.includes(f.uid);
            return (
              <li key={f.uid}>
                <label
                  className={clsx(
                    'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 transition-colors',
                    on ? 'border-moss bg-moss-soft' : 'border-transparent bg-paper',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(f.uid)}
                    disabled={!on && picked.length >= MAX_INVITES}
                    className="size-4 accent-moss"
                  />
                  <PersonLine person={f} />
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="group-minutes" className="label mb-0">
            Minutes
          </label>
          <span className="font-display text-3xl tabular">{minutes}</span>
        </div>
        <input
          id="group-minutes"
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
        <p className="hint mt-3 tabular">
          Each of you gets <Coins value={payout} size="sm" animated={false} /> for finishing (
          {groupBeta(minutes).toFixed(2)}× on {Math.floor(cumulative(minutes, 1))}).
        </p>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || picked.length === 0}>
          {busy ? <Spinner /> : null}
          Open lobby
        </button>
      </div>
    </form>
  );
}
