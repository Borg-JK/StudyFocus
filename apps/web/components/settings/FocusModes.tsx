'use client';

import clsx from 'clsx';
import { useState } from 'react';
import { toast } from 'sonner';
import { normalizeDomainList, type FocusCategory } from '@studyfocus/shared';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/PageHeader';
import { errorMessage } from '@/lib/client/api';
import { createFocusMode, deleteFocusMode, updateFocusMode } from '@/lib/client/settings';
import { useApp, type FocusModeWithId } from '@/lib/client/store';
import { DomainListEditor } from './DomainListEditor';

export function FocusModes() {
  const modes = useApp((s) => s.focusModes);
  const [editing, setEditing] = useState<FocusModeWithId | 'new' | null>(null);

  return (
    <div>
      {modes.length === 0 ? (
        <EmptyState
          title="No focus modes yet"
          body="A focus mode blocks everything except the sites you list. Good for coding with only GitHub and docs open, or chess practice."
        />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {modes.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-semibold">
                  {m.name}{' '}
                  <span
                    className={clsx(
                      'ml-1 rounded-full px-2 py-0.5 align-middle text-xs font-semibold',
                      m.category === 'work' ? 'bg-moss-soft text-moss' : 'bg-gold-soft text-gold',
                    )}
                  >
                    {m.category === 'work' ? 'Work · full coins' : 'Hobby · 20% coins'}
                  </span>
                </p>
                <p className="hint truncate">
                  {m.allowlist.length ? m.allowlist.join(', ') : 'Nothing allowed yet'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setEditing(m)}
              >
                Edit
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn-secondary mt-4" onClick={() => setEditing('new')}>
        New focus mode
      </button>
      {editing ? (
        <FocusModeDialog
          key={editing === 'new' ? 'new' : editing.id}
          mode={editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function FocusModeDialog({
  mode,
  onClose,
}: {
  mode: FocusModeWithId | 'new';
  onClose: () => void;
}) {
  const isNew = mode === 'new';
  const [name, setName] = useState(isNew ? '' : mode.name);
  const [category, setCategory] = useState<FocusCategory>(isNew ? 'work' : mode.category);
  const [allowlist, setAllowlist] = useState<string[]>(isNew ? [] : mode.allowlist);
  const [busy, setBusy] = useState(false);

  async function save() {
    const clean = name.trim().slice(0, 40);
    if (!clean) return;
    setBusy(true);
    try {
      const list = normalizeDomainList(allowlist);
      if (isNew) await createFocusMode({ name: clean, category, allowlist: list });
      else await updateFocusMode(mode.id, { name: clean, allowlist: list });
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (isNew) return;
    setBusy(true);
    try {
      await deleteFocusMode(mode.id);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={isNew ? 'New focus mode' : `Edit ${mode.name}`}
    >
      <div className="space-y-5">
        <div>
          <label className="label" htmlFor="fm-name">
            Name
          </label>
          <input
            id="fm-name"
            className="field"
            maxLength={40}
            value={name}
            placeholder="Coding"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <fieldset>
          <legend className="label">Category</legend>
          {isNew ? (
            <div className="grid grid-cols-2 gap-2">
              {(['work', 'hobby'] as const).map((c) => (
                <label
                  key={c}
                  className={clsx(
                    'cursor-pointer rounded-xl border p-3 transition-colors duration-150',
                    category === c ? 'border-moss bg-moss-soft' : 'border-line-2',
                  )}
                >
                  <input
                    type="radio"
                    name="category"
                    className="sr-only"
                    checked={category === c}
                    onChange={() => setCategory(c)}
                  />
                  <span className="block font-semibold">{c === 'work' ? 'Work' : 'Hobby'}</span>
                  <span className="hint">
                    {c === 'work' ? 'Full coins' : 'Earns 20% of the usual coins'}
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-ink-2">
              {mode.category === 'work' ? 'Work, full coins.' : 'Hobby, 20% coins.'}
            </p>
          )}
          <p className="hint mt-2">The category can&apos;t be changed after you create the mode.</p>
        </fieldset>
        <div>
          <p className="label">Allowed sites</p>
          <DomainListEditor
            value={allowlist}
            onChange={setAllowlist}
            placeholder="github.com"
            emptyText="Everything is blocked except StudyFocus itself. Add the sites you need."
          />
        </div>
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          {!isNew ? (
            <button
              type="button"
              className="btn btn-ghost text-clay"
              onClick={remove}
              disabled={busy}
            >
              Delete
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={save}
              disabled={busy || !name.trim()}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
