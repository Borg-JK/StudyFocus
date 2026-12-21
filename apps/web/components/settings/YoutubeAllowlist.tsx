'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { parseYoutubeRef, type YoutubeAllowlist as Allowlist } from '@studyfocus/shared';
import { errorMessage } from '@/lib/client/api';
import { saveSettings } from '@/lib/client/settings';

export function YoutubeAllowlist({ value }: { value: Allowlist }) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function save(next: Allowlist) {
    try {
      await saveSettings({ youtubeAllowlist: next });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const ref = parseYoutubeRef(draft);
    if (!ref) {
      setError('Paste a YouTube video or playlist link.');
      return;
    }
    const key = ref.kind === 'playlist' ? 'playlists' : 'videos';
    if (!value[key].includes(ref.id)) await save({ ...value, [key]: [...value[key], ref.id] });
    setDraft('');
    setError(null);
  }

  const rows = [
    ...value.playlists.map((id) => ({
      id,
      kind: 'playlists' as const,
      href: `https://www.youtube.com/playlist?list=${id}`,
    })),
    ...value.videos.map((id) => ({
      id,
      kind: 'videos' as const,
      href: `https://www.youtube.com/watch?v=${id}`,
    })),
  ];

  return (
    <div>
      {rows.length ? (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {rows.map((r) => (
            <li
              key={`${r.kind}:${r.id}`}
              className="flex items-center justify-between gap-3 px-4 py-2.5"
            >
              <a
                href={r.href}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 truncate underline decoration-line-2 underline-offset-2"
              >
                <span className="hint mr-2">{r.kind === 'playlists' ? 'Playlist' : 'Video'}</span>
                {r.id}
              </a>
              <button
                type="button"
                className="grid size-7 place-items-center rounded-full text-ink-3 hover:bg-paper-2 hover:text-ink"
                aria-label={`Remove ${r.id}`}
                onClick={() =>
                  void save({ ...value, [r.kind]: value[r.kind].filter((x) => x !== r.id) })
                }
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="hint">
          No videos or playlists yet. During a Study session the rest of YouTube is blocked.
        </p>
      )}
      <form className="mt-3 flex gap-2" onSubmit={add}>
        <input
          className="field"
          value={draft}
          placeholder="https://www.youtube.com/playlist?list=…"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={Boolean(error)}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
          }}
        />
        <button type="submit" className="btn btn-secondary" disabled={!draft.trim()}>
          Add
        </button>
      </form>
      {error ? <p className="mt-1.5 text-sm text-clay">{error}</p> : null}
    </div>
  );
}
