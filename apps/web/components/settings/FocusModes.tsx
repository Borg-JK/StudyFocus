'use client';

import clsx from 'clsx';
import { Ban, Crosshair } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  DEFAULT_SETTINGS,
  normalizeDomainList,
  type FocusCategory,
  type FocusRule,
} from '@studyfocus/shared';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/PageHeader';
import { errorMessage } from '@/lib/client/api';
import { createFocusMode, deleteFocusMode, updateFocusMode } from '@/lib/client/settings';
import { useApp, type FocusModeWithId } from '@/lib/client/store';
import { DomainListEditor } from './DomainListEditor';

export const ruleOf = (m: { rule?: FocusRule }): FocusRule =>
  m.rule === 'block' ? 'block' : 'allow';

const listed = (list: string[]) =>
  `${list.slice(0, 3).join(', ')}${list.length > 3 ? ` and ${list.length - 3} more` : ''}`;

/** One line describing what an activity blocks, given the general block list. */
export function activitySummary(m: FocusModeWithId, general: string[]): string {
  if (ruleOf(m) === 'block') {
    const skip = new Set(m.skip ?? []);
    const kept = general.filter((d) => !skip.has(d)).length;
    const base =
      kept === general.length
        ? 'All your blocked sites'
        : kept === 0
          ? 'None of your blocked sites'
          : `${kept} of your ${general.length} blocked sites`;
    const extra = m.blocklist ?? [];
    return extra.length ? `${base}, plus ${listed(extra)}` : base;
  }
  return m.allowlist.length
    ? `Only ${m.allowlist.slice(0, 3).join(', ')}${m.allowlist.length > 3 ? ` and ${m.allowlist.length - 3} more` : ''}`
    : 'Blocks every site';
}

/** Activities: saved session setups that either block extra sites or allow only a few. */
export function FocusModes() {
  const modes = useApp((s) => s.focusModes);
  const general = useApp((s) => s.settings?.distractionSites) ?? DEFAULT_SETTINGS.distractionSites;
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
                  <p className="hint truncate">{activitySummary(m, general)}</p>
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
          general={general}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function ActivityDialog({
  mode,
  initialRule,
  general,
  onClose,
}: {
  mode: FocusModeWithId | 'new';
  initialRule: FocusRule;
  general: string[];
  onClose: () => void;
}) {
  const isNew = mode === 'new';
  const [name, setName] = useState(isNew ? '' : mode.name);
  const [category, setCategory] = useState<FocusCategory>(isNew ? 'work' : mode.category);
  const [rule, setRule] = useState<FocusRule>(initialRule);
  const [allowlist, setAllowlist] = useState<string[]>(isNew ? [] : mode.allowlist);
  const [blocklist, setBlocklist] = useState<string[]>(isNew ? [] : (mode.blocklist ?? []));
  const [skip, setSkip] = useState<string[]>(isNew ? [] : (mode.skip ?? []));
  const [busy, setBusy] = useState(false);

  async function save() {
    const clean = name.trim().slice(0, 40);
    if (!clean) return;
    setBusy(true);
    try {
      const lists = {
        rule,
        allowlist: normalizeDomainList(allowlist),
        blocklist: normalizeDomainList(blocklist).filter((d) => !general.includes(d)),
        // Only sites still on the general list; a removed one has nothing to leave open.
        skip: skip.filter((d) => general.includes(d)),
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
                    ? 'Pick from your blocked sites, and add more just for this activity.'
                    : 'Everything is blocked except the sites you add. For one-site focus.'}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {rule === 'block' ? (
          <SitePicker general={general} skip={skip} onSkipChange={setSkip} onClose={onClose} />
        ) : null}

        <div>
          <p className="label">{rule === 'block' ? 'Only for this activity' : 'Allowed sites'}</p>
          {rule === 'block' ? (
            <DomainListEditor
              value={blocklist}
              onChange={setBlocklist}
              emptyText="Sites to block in this activity but not in plain Study. Paste links here."
              covered={{
                sites: general,
                take: (sites) => setSkip((prev) => prev.filter((d) => !sites.includes(d))),
                note: 'on your general list, so it’s switched on above.',
              }}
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

/** Toggles for the general block list: on means this activity blocks it too. */
function SitePicker({
  general,
  skip,
  onSkipChange,
  onClose,
}: {
  general: string[];
  skip: string[];
  onSkipChange: (skip: string[]) => void;
  onClose: () => void;
}) {
  const off = new Set(skip);
  const blocked = general.filter((d) => !off.has(d)).length;
  const toggle = (d: string) =>
    onSkipChange(off.has(d) ? skip.filter((s) => s !== d) : [...skip, d]);

  return (
    <fieldset>
      <div className="flex items-baseline justify-between gap-3">
        <legend className="label">From your blocked sites</legend>
        {general.length ? (
          <span className="hint shrink-0">
            {blocked} of {general.length} blocked
          </span>
        ) : null}
      </div>
      {general.length ? (
        <>
          <p className="hint mb-2">Tap a site to leave it open during this activity.</p>
          <div className="flex flex-wrap gap-2">
            {general.map((d) => {
              const on = !off.has(d);
              return (
                <button
                  key={d}
                  type="button"
                  className={clsx('pick', on && 'pick-on')}
                  aria-pressed={on}
                  onClick={() => toggle(d)}
                >
                  {on ? <Ban size={14} aria-hidden /> : null}
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex gap-3 text-[13px]">
            <button type="button" className="link" onClick={() => onSkipChange([])}>
              Block all
            </button>
            <button type="button" className="link" onClick={() => onSkipChange([...general])}>
              Leave all open
            </button>
          </div>
        </>
      ) : (
        <p className="hint">
          Your general list is empty. Add the sites that distract you under{' '}
          <Link href="/settings#blocking" className="underline" onClick={onClose}>
            Blocked during sessions
          </Link>
          , then pick them here.
        </p>
      )}
      <p className="hint mt-2">Sites you add to the general list later are blocked here too.</p>
    </fieldset>
  );
}
