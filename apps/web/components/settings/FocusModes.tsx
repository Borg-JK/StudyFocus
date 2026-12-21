'use client';

import clsx from 'clsx';
import { Ban, Crosshair } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { normalizeDomainList, type FocusCategory, type FocusRule } from '@studyfocus/shared';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/PageHeader';
import { errorMessage } from '@/lib/client/api';
import { createFocusMode, deleteFocusMode, updateFocusMode } from '@/lib/client/settings';
import { useApp, type FocusModeWithId } from '@/lib/client/store';
import { DomainListEditor } from './DomainListEditor';

export const ruleOf = (m: { rule?: FocusRule }): FocusRule =>
  m.rule === 'block' ? 'block' : 'allow';

/** One line describing what an activity blocks. */
export function activitySummary(m: FocusModeWithId): string {
  if (ruleOf(m) === 'block') {
    const list = m.blocklist ?? [];
    return list.length
      ? `Study blocking, plus ${list.slice(0, 3).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`
      : 'Study blocking. No extra sites yet';
  }
  return m.allowlist.length
    ? `Only ${m.allowlist.slice(0, 3).join(', ')}${m.allowlist.length > 3 ? ` and ${m.allowlist.length - 3} more` : ''}`
    : 'Blocks every site';
}

/** Activities: saved session setups that either block extra sites or allow only a few. */
export function FocusModes() {
  const modes = useApp((s) => s.focusModes);
  const [editing, setEditing] = useState<{ mode: FocusModeWithId | 'new'; rule: FocusRule } | null>(
    null,
  );

  return (
    <div>
      {modes.length === 0 ? (
        <EmptyState
          title="No activities yet"
          body="Make one for each kind of work. “Thesis” could block news sites on top of your usual list; “Coding” could allow only GitHub and the docs."
        />
      ) : (
        <ul className="space-y-2">
          {modes.map((m) => {
            const Icon = ruleOf(m) === 'block' ? Ban : Crosshair;
            return (
              <li key={m.id} className="quest-row flex items-center gap-3 px-4 py-3">
                <span className="item-slot size-10 shrink-0" aria-hidden>
                  <Icon size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {m.name}{' '}
                    <span
                      className={clsx('tag ml-1', m.category === 'work' ? 'tag-moss' : 'tag-gold')}
                    >
                      {m.category === 'work' ? 'Work · full coins' : 'Hobby · 20% coins'}
                    </span>
                  </p>
                  <p className="hint truncate">{activitySummary(m)}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditing({ mode: m, rule: ruleOf(m) })}
                >
                  Edit
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setEditing({ mode: 'new', rule: 'block' })}
        >
          <Ban size={16} aria-hidden /> New activity: block sites
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setEditing({ mode: 'new', rule: 'allow' })}
        >
          <Crosshair size={16} aria-hidden /> New activity: one site only
        </button>
      </div>
      {editing ? (
        <ActivityDialog
          key={editing.mode === 'new' ? `new-${editing.rule}` : editing.mode.id}
          mode={editing.mode}
          initialRule={editing.rule}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function ActivityDialog({
  mode,
  initialRule,
  onClose,
}: {
  mode: FocusModeWithId | 'new';
  initialRule: FocusRule;
  onClose: () => void;
}) {
  const isNew = mode === 'new';
  const [name, setName] = useState(isNew ? '' : mode.name);
  const [category, setCategory] = useState<FocusCategory>(isNew ? 'work' : mode.category);
  const [rule, setRule] = useState<FocusRule>(initialRule);
  const [allowlist, setAllowlist] = useState<string[]>(isNew ? [] : mode.allowlist);
  const [blocklist, setBlocklist] = useState<string[]>(isNew ? [] : (mode.blocklist ?? []));
  const [busy, setBusy] = useState(false);

  async function save() {
    const clean = name.trim().slice(0, 40);
    if (!clean) return;
    setBusy(true);
    try {
      const lists = {
        rule,
        allowlist: normalizeDomainList(allowlist),
        blocklist: normalizeDomainList(blocklist),
      };
      if (isNew) await createFocusMode({ name: clean, category, ...lists });
      else await updateFocusMode(mode.id, { name: clean, ...lists });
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
      title={isNew ? 'New activity' : `Edit ${mode.name}`}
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
            placeholder={rule === 'block' ? 'Thesis writing' : 'Overleaf only'}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <fieldset>
          <legend className="label">What it blocks</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(['block', 'allow'] as const).map((r) => (
              <label key={r} className={clsx('choice', rule === r && 'choice-on')}>
                <input
                  type="radio"
                  name="rule"
                  className="sr-only"
                  checked={rule === r}
                  onChange={() => setRule(r)}
                />
                <span className="block font-semibold">
                  {r === 'block' ? 'Block these sites' : 'Only these sites'}
                </span>
                <span className="hint">
                  {r === 'block'
                    ? 'Your usual Study blocking, plus the sites you add here.'
                    : 'Everything is blocked except the sites you add. For one-site focus.'}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <p className="label">{rule === 'block' ? 'Also block' : 'Allowed sites'}</p>
          {rule === 'block' ? (
            <DomainListEditor
              value={blocklist}
              onChange={setBlocklist}
              emptyText="Nothing extra yet. Paste links to sites that pull you away during this activity."
            />
          ) : (
            <DomainListEditor
              value={allowlist}
              onChange={setAllowlist}
              placeholder="Paste the link you want to work in"
              emptyText="Every site is blocked except StudyFocus itself. Add the one you need."
            />
          )}
        </div>

        <fieldset>
          <legend className="label">Coins</legend>
          {isNew ? (
            <div className="grid grid-cols-2 gap-2">
              {(['work', 'hobby'] as const).map((c) => (
                <label key={c} className={clsx('choice', category === c && 'choice-on')}>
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
          {isNew ? <p className="hint mt-2">This can&apos;t be changed later.</p> : null}
        </fieldset>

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
