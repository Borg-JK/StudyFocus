'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { normalizeDomain } from '@studyfocus/shared';

/** Splits pasted or typed text into domains. Full links work: "https://www.x.com/a?b" → "x.com". */
function parseSites(text: string): { sites: string[]; bad: string[] } {
  const sites: string[] = [];
  const bad: string[] = [];
  for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
    const d = normalizeDomain(part);
    if (d) {
      if (!sites.includes(d)) sites.push(d);
    } else bad.push(part.length > 40 ? `${part.slice(0, 40)}…` : part);
  }
  return { sites, bad };
}

/** Site chips with an add field that takes typed domains or pasted links, one or many at once. */
export function DomainListEditor({
  value,
  onChange,
  placeholder = 'Paste a link, or type a site like reddit.com',
  emptyText = 'Nothing here yet.',
  disabled,
  max = 200,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  max?: number;
}) {
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);

  function add(text: string): boolean {
    const { sites, bad } = parseSites(text);
    const fresh = sites.filter((d) => !value.includes(d));
    const room = Math.max(0, max - value.length);
    const added = fresh.slice(0, room);
    if (added.length) onChange([...value, ...added]);
    const notes: string[] = [];
    if (added.length > 1) notes.push(`Added ${added.length} sites.`);
    if (fresh.length > added.length) notes.push(`The list is full at ${max}.`);
    if (bad.length)
      notes.push(
        `${bad.length === 1 ? `“${bad[0]}” isn’t` : `${bad.length} entries aren’t`} a link or site.`,
      );
    setMessage(notes.length ? { tone: bad.length ? 'bad' : 'ok', text: notes.join(' ') } : null);
    return bad.length === 0;
  }

  return (
    <div>
      {value.length ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((d) => (
            <li key={d} className="chip">
              {d}
              <button
                type="button"
                className="chip-remove"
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
          if (add(draft)) setDraft('');
        }}
      >
        <input
          className="field"
          value={draft}
          placeholder={placeholder}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          aria-invalid={message?.tone === 'bad'}
          aria-label="Add a site or paste links"
          disabled={disabled}
          onPaste={(e) => {
            // A pasted link or list goes straight in; no need to press Add.
            const text = e.clipboardData.getData('text');
            if (!text.trim() || draft.trim()) return;
            e.preventDefault();
            if (!add(text)) setDraft(text.trim());
          }}
          onChange={(e) => {
            setDraft(e.target.value);
            setMessage(null);
          }}
        />
        <button type="submit" className="btn btn-secondary" disabled={disabled || !draft.trim()}>
          Add
        </button>
      </form>
      {message ? (
        <p className={`mt-1.5 text-sm ${message.tone === 'bad' ? 'text-clay' : 'text-moss'}`}>
          {message.text}
        </p>
      ) : (
        <p className="hint mt-1.5">
          Paste whole links, even several at once. Only the site is kept, so blocking
          reddit.com/r/anything blocks all of Reddit.
        </p>
      )}
    </div>
  );
}
