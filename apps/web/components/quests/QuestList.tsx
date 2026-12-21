'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { DEFAULT_CONTENT_INDEX as idx } from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { ItemIcon } from '@/components/village/ItemIcon';
import { useApp } from '@/lib/client/store';
import { villageAction } from '@/lib/client/village';

export function QuestList() {
  const wallet = useApp((s) => s.wallet);
  const [busy, setBusy] = useState<string | null>(null);
  if (!wallet) return null;
  const quests = idx.content.quests.map((q) => {
    const progress = Math.min(q.target, Math.floor(wallet.counters[q.counter] ?? 0));
    const claimed = Boolean(wallet.questsClaimed[q.id]);
    return { q, progress, claimed, done: progress >= q.target };
  });
  // Ready to claim first, then in progress, then claimed.
  const rank = (x: (typeof quests)[number]) => (x.claimed ? 2 : x.done ? 0 : 1);
  quests.sort((a, b) => rank(a) - rank(b));

  return (
    <ul className="grid gap-5 sm:grid-cols-2">
      {quests.map(({ q, progress, claimed, done }) => (
        <li key={q.id} className={clsx('card flex flex-col p-4', claimed && 'opacity-60')}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-semibold">{q.title}</h2>
            <span className="flex items-center gap-2 text-[13px]">
              <Coins value={q.reward.coins} size="sm" animated={false} />
              {Object.entries(q.reward.items).map(([id, n]) => (
                <span key={id} className="inline-flex items-center gap-1 tabular">
                  <ItemIcon id={id} size={16} label="" />×{n}
                </span>
              ))}
            </span>
          </div>
          <p className="mt-1 text-[14px] text-ink-2">{q.text}</p>
          <div className="mt-auto pt-3">
            {claimed ? (
              <p className="text-[13px] font-semibold text-moss">Claimed</p>
            ) : done ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy !== null}
                onClick={async () => {
                  setBusy(q.id);
                  await villageAction({ type: 'claim-quest', questId: q.id });
                  setBusy(null);
                }}
              >
                Claim reward
              </button>
            ) : (
              <div>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={q.target}
                  aria-valuenow={progress}
                  aria-label={q.title}
                >
                  <span className="bg-moss" style={{ width: `${(progress / q.target) * 100}%` }} />
                </div>
                <p className="hint mt-1 tabular">
                  {progress} of {q.target}
                </p>
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
