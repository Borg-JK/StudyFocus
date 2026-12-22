'use client';

import clsx from 'clsx';
import { X } from 'lucide-react';
import {
  DEFAULT_CONTENT_INDEX as idx,
  craftStation,
  type ItemBag,
  type Job,
  type Wallet,
} from '@studyfocus/shared';
import { PixelIcon } from '@/components/ui/PixelIcon';
import { formatMinutes, minutesForEffort } from '@/lib/client/village';
import { ItemIcon } from './ItemIcon';

/** Coins, items and a tool, each marked when the wallet falls short. */
export function CostLine({
  wallet,
  coins = 0,
  items = {},
  tool,
  effort,
  minutes,
}: {
  wallet: Wallet;
  coins?: number;
  items?: ItemBag;
  tool?: string;
  effort?: number;
  /** Plain study minutes (gathering). */
  minutes?: number;
}) {
  const parts: React.ReactNode[] = [];
  if (tool) {
    const ok = wallet.tools.includes(tool);
    parts.push(
      <span key="tool" className={clsx('inline-flex items-center gap-1', !ok && 'text-clay')}>
        <ItemIcon id={tool} size={16} label="" />
        {idx.tools[tool]?.name ?? tool}
        {ok ? '' : ' (missing)'}
      </span>,
    );
  }
  if (coins > 0) {
    parts.push(
      <span
        key="coins"
        className={clsx(
          'inline-flex items-center gap-1 tabular',
          wallet.coins < coins && 'text-clay',
        )}
      >
        <PixelIcon name="coin" size={12} />
        {coins}
      </span>,
    );
  }
  for (const [id, n] of Object.entries(items)) {
    const have = wallet.inventory[id] ?? 0;
    parts.push(
      <span
        key={id}
        className={clsx('inline-flex items-center gap-1 tabular', have < n && 'text-clay')}
      >
        <ItemIcon id={id} size={16} label="" />
        {n} {idx.items[id]?.name.toLowerCase() ?? id}
        {have < n ? <span className="text-ink-3"> (have {have})</span> : null}
      </span>,
    );
  }
  if (effort) {
    parts.push(
      <span key="effort" className="text-ink-3">
        {effort} effort · about {formatMinutes(minutesForEffort(effort))} of study
      </span>,
    );
  }
  if (minutes) {
    parts.push(
      <span key="minutes" className="text-ink-3">
        {formatMinutes(minutes)} of study
      </span>,
    );
  }
  if (!parts.length) return <span className="text-ink-3">Free</span>;
  return <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">{parts}</span>;
}

/** Progress of a job: done effort in moss, effort held by a running fixed session in gold. */
export function JobProgress({ job, escrow }: { job: Job; escrow: Record<string, number> }) {
  const req = Math.max(1, job.effortRequired);
  const done = Math.min(1, job.effortDone / req);
  const held = Math.min(1 - done, (escrow[job.id] ?? 0) / req);
  const pct = Math.floor((done + held) * 100);
  return (
    <div>
      <div
        className="progress-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Progress"
      >
        <span className="bg-moss" style={{ width: `${done * 100}%` }} />
        <span className="bg-[#d8ab45]" style={{ width: `${held * 100}%` }} />
      </div>
      <p className="hint mt-1 tabular">
        {job.unit === 'minutes'
          ? `${formatMinutes(Math.floor(job.effortDone + (escrow[job.id] ?? 0)))} of ${formatMinutes(job.effortRequired)} studied`
          : `${Math.floor(job.effortDone + (escrow[job.id] ?? 0))} of ${job.effortRequired} effort`}
        {held > 0 ? ' · the gold part lands when your fixed session ends' : ''}
      </p>
    </div>
  );
}

export function jobLabel(job: Job): string {
  switch (job.kind) {
    case 'build': {
      const name = idx.buildings[job.refId]?.name ?? job.refId;
      return job.replaced ? `Upgrade to ${name.toLowerCase()}` : `Build ${name.toLowerCase()}`;
    }
    case 'gather': {
      const n = idx.nature[job.refId];
      return n ? `${n.action} ${n.name.toLowerCase()}` : 'Gather';
    }
    case 'crop':
      return `Grow ${idx.crops[job.refId]?.name.toLowerCase() ?? job.refId}`;
    case 'craft': {
      const r = idx.recipes[job.refId];
      return `Craft ${(job.count ?? 1) > 1 ? `${job.count} × ` : ''}${r?.name.toLowerCase() ?? job.refId}`;
    }
    default:
      return 'Work';
  }
}

/** Why a job isn't getting effort right now. */
export function waitingReason(job: Job): string {
  if (job.usesSlot) return 'Waiting for a free builder';
  if (job.kind === 'craft') {
    const station = craftStation(job);
    return station === 'hand'
      ? 'Waiting: you craft one thing by hand at a time'
      : `Waiting for the ${idx.buildings[station]?.name.toLowerCase() ?? station}`;
  }
  if (job.kind === 'gather') return 'Waiting: you clear one thing at a time, oldest first';
  return 'Waiting';
}

/** What a confirmed placement does. */
export type PlaceIntent =
  | { type: 'build'; buildingId: string; label: string }
  | { type: 'move'; objectId: string; label: string }
  | { type: 'place'; itemId: string; label: string };

export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close"
      className="-m-1 grid size-8 place-items-center rounded-full text-ink-3 hover:text-ink"
    >
      <X className="size-4" />
    </button>
  );
}

/** Status text for a job: working now, ready for the next session, or queued behind something. */
export function jobStatus(job: Job, active: boolean, studying: boolean): string {
  if (!active) return waitingReason(job);
  return studying ? 'Working' : 'Ready, moves while you study';
}
