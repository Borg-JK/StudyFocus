'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { normalizeDomain } from '@studyfocus/shared';

/** Chips for a list of domains with an add field. Input is normalized ("https://www.x.com/a" → "x.com"). */
export function DomainListEditor({
  value,
  onChange,
  placeholder = 'example.com',
  emptyText = 'Nothing here yet.',
  disabled,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  function add() {
    const parts = draft.split(/[\s,]+/).filter(Boolean);
    const next = [...value];
    for (const part of parts) {
      const d = normalizeDomain(part);
      if (!d) {
        setError(`"${part}" doesn't look like a domain.`);
        return;
      }
      if (!next.includes(d)) next.push(d);
    }
    setError(null);
    setDraft('');
    onChange(next);
  }

  return (
    <div>
      {value.length ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((d) => (
            <li
              key={d}
              className="inline-flex items-center gap-1 rounded-full border border-line-2 bg-paper py-1 pl-3 pr-1 text-sm"
            >
              {d}
              <button
                type="button"
                className="grid size-6 place-items-center rounded-full text-ink-3 hover:bg-paper-2 hover:text-ink"
                aria-label={`Remove ${d}`}
                disabled={disabled}
                onClick={() => onChange(value.filter((x) => x !== d))}
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">{emptyText}</p>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          className="field"
          value={draft}
          placeholder={placeholder}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          disabled={disabled}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
        />
        <button type="submit" className="btn btn-secondary" disabled={disabled || !draft.trim()}>
          Add
        </button>
      </form>
      {error ? <p className="mt-1.5 text-sm text-clay">{error}</p> : null}
    </div>
  );
}
