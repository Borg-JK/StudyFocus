'use client';

import clsx from 'clsx';
import { DEFAULT_CONTENT_INDEX as idx } from '@studyfocus/shared';
import { ItemIcon } from '@/components/village/ItemIcon';
import type { Person } from '@/lib/client/social';

export function Avatar({ person, size = 36 }: { person?: Person; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full border border-line-2 bg-paper-2 font-semibold text-ink-2"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden
    >
      {person?.photoURL ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={person.photoURL}
          alt=""
          className="size-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        (person?.displayName?.[0] ?? '·').toUpperCase()
      )}
    </span>
  );
}

export function PersonLine({
  person,
  sub,
  className,
}: {
  person?: Person;
  sub?: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={clsx('flex min-w-0 items-center gap-3', className)}>
      <Avatar person={person} />
      <span className="min-w-0">
        <span className="block truncate font-semibold">{person?.displayName ?? '…'}</span>
        <span className="hint block truncate">
          {person ? `@${person.username}` : ' '}
          {sub ? <> · {sub}</> : null}
        </span>
      </span>
    </span>
  );
}

/** "3 bread, 1 lantern" with icons. */
export function BagLine({ items }: { items: Record<string, number> }) {
  const entries = Object.entries(items).filter(([, n]) => n > 0);
  if (!entries.length) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1">
      {entries.map(([id, n]) => (
        <span key={id} className="inline-flex items-center gap-1 tabular">
          <ItemIcon id={id} size={18} label="" />
          {n} {idx.items[id]?.name.toLowerCase() ?? id}
        </span>
      ))}
    </span>
  );
}

/** Choose amounts of owned items (0 = not included). */
export function ItemPicker({
  owned,
  value,
  onChange,
  empty,
}: {
  owned: [string, number][];
  value: Record<string, number>;
  onChange: (next: Record<string, number>) => void;
  empty: React.ReactNode;
}) {
  if (!owned.length) return <p className="hint">{empty}</p>;
  return (
    <ul className="max-h-56 space-y-1.5 overflow-y-auto overscroll-contain pr-1">
      {owned.map(([id, have]) => {
        const n = value[id] ?? 0;
        return (
          <li key={id} className="flex items-center gap-3 rounded-lg bg-paper px-2.5 py-1.5">
            <ItemIcon id={id} size={24} label="" />
            <span className="min-w-0 flex-1 truncate text-[14px]">
              {idx.items[id]?.name ?? id}
              <span className="hint"> · {have} owned</span>
            </span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={have}
              value={n}
              aria-label={`How many ${idx.items[id]?.name ?? id}`}
              onChange={(e) => {
                const v = Math.floor(Number(e.target.value));
                const clamped = Number.isFinite(v) ? Math.max(0, Math.min(have, v)) : 0;
                const next = { ...value };
                if (clamped) next[id] = clamped;
                else delete next[id];
                onChange(next);
              }}
              className="field text-center tabular"
              style={{ width: '4.5rem', height: '2rem', padding: '0 0.5rem' }}
            />
          </li>
        );
      })}
    </ul>
  );
}

export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d} d ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
