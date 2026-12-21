'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { SESSION } from '@studyfocus/shared';

const PRESETS = [25, 45, 60, 90, 120];
const MIN = SESSION.minFixedMinutes;
const MAX = SESSION.maxFixedMinutes;

const clamp = (n: number) => Math.max(MIN, Math.min(MAX, Math.round(n)));

/** Session length: type any number of minutes, drag the slider, or tap a preset. */
export function MinutesPicker({
  value,
  onChange,
  id = 'minutes',
}: {
  value: number;
  onChange: (minutes: number) => void;
  id?: string;
}) {
  // What's in the box while typing; null means "show the committed value".
  const [draft, setDraft] = useState<string | null>(null);
  const typed = draft === null ? null : Number(draft);
  const outOfRange = typed !== null && (!Number.isFinite(typed) || typed < MIN || typed > MAX);

  function commit(raw: string) {
    const n = Number(raw);
    if (raw.trim() && Number.isFinite(n)) onChange(clamp(n));
    setDraft(null);
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <label htmlFor={id} className="label mb-0">
          How long?
          <span className="block font-normal text-ink-3">
            Type any length from {MIN} to {MAX} minutes
          </span>
        </label>
        <div className="flex items-baseline gap-1.5">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            enterKeyHint="done"
            min={MIN}
            max={MAX}
            value={draft ?? String(value)}
            aria-invalid={outOfRange}
            onChange={(e) => {
              setDraft(e.target.value);
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n >= MIN && n <= MAX) onChange(n);
            }}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit(e.currentTarget.value);
              }
            }}
            className="field minutes-input font-display tabular"
          />
          <span className="font-semibold text-ink-2">min</span>
        </div>
      </div>
      {outOfRange ? (
        <p className="mt-1 text-right text-sm text-clay">
          Pick between {MIN} and {MAX} minutes.
        </p>
      ) : null}
      <input
        type="range"
        aria-label="Session length in minutes"
        min={MIN}
        max={MAX}
        step={1}
        value={value}
        onChange={(e) => {
          setDraft(null);
          onChange(Number(e.target.value));
        }}
        className="mt-3 w-full accent-moss"
      />
      <div className="mt-2 flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            className={clsx('btn btn-sm', p === value ? 'btn-primary' : 'btn-secondary')}
            onClick={() => {
              setDraft(null);
              onChange(p);
            }}
          >
            {p} min
          </button>
        ))}
      </div>
    </div>
  );
}
