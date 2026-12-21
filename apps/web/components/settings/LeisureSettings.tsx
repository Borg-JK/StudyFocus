'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
  CONTENT,
  COINS_PER_STUDY_HOUR,
  validateLeisurePrice,
  type LeisurePrice,
  type LeisureSite,
} from '@studyfocus/shared';
import { LeisurePriceFields } from '@/components/LeisurePriceFields';
import { Dialog } from '@/components/ui/Dialog';
import { api, errorMessage } from '@/lib/client/api';
import { useApp } from '@/lib/client/store';
import { formatCountdown, useNow } from '@/lib/client/useNow';
import { DomainListEditor } from './DomainListEditor';

function describe(p: LeisurePrice) {
  return `${p.blockMinutes} min for ${p.priceCoins / COINS_PER_STUDY_HOUR} study h · cap ${p.dailyCapMinutes} min/day`;
}

async function call(body: unknown) {
  try {
    const res = await api<{ message: string }>('/api/leisure/settings', body);
    toast.success(res.message);
    return true;
  } catch (err) {
    toast.error(errorMessage(err));
    return false;
  }
}

export function LeisureSettings() {
  const wallet = useApp((s) => s.wallet);
  const now = useNow(30_000);
  const [editing, setEditing] = useState<LeisureSite | null>(null);
  const [adding, setAdding] = useState(false);
  if (!wallet) return null;
  const sites = Object.values(wallet.leisure).sort((a, b) => a.label.localeCompare(b.label));
  const pending = wallet.pendingChanges ?? [];

  return (
    <div className="space-y-5">
      <ul className="divide-y divide-line rounded-xl border border-line">
        {sites.map((site) => {
          const changes = pending.filter((c) => c.siteId === site.id);
          return (
            <li key={site.id} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{site.label}</p>
                  <p className="hint truncate">
                    {site.domains.join(', ')} · {describe(site)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setEditing(site)}
                  >
                    Edit
                  </button>
                  {!changes.some((c) => c.kind === 'remove-site') ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void call({ action: 'remove', siteId: site.id })}
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              </div>
              {changes.map((c) => (
                <div
                  key={c.id}
                  className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-gold-soft px-3 py-2 text-sm"
                >
                  <span>
                    {c.kind === 'price' ? `Changes to ${describe(c.price)}` : 'Comes off the list'}{' '}
                    in <strong className="tabular">{formatCountdown(c.effectiveAtMs - now)}</strong>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void call({ action: 'cancel', changeId: c.id })}
                  >
                    Cancel
                  </button>
                </div>
              ))}
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn btn-secondary" onClick={() => setAdding(true)}>
        Add a leisure site
      </button>
      {editing ? <EditDialog site={editing} onClose={() => setEditing(null)} /> : null}
      {adding ? <AddDialog onClose={() => setAdding(false)} /> : null}
    </div>
  );
}

function EditDialog({ site, onClose }: { site: LeisureSite; onClose: () => void }) {
  const [price, setPrice] = useState<LeisurePrice>({
    blockMinutes: site.blockMinutes,
    priceCoins: site.priceCoins,
    dailyCapMinutes: site.dailyCapMinutes,
  });
  const problem = validateLeisurePrice(price);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${site.label} price`}
      description="Stricter changes apply now. Cheaper prices and higher caps wait 7 days."
    >
      <LeisurePriceFields
        label={site.label}
        value={price}
        onChange={setPrice}
        suggested={CONTENT.economy.suggestedLeisure[site.id]}
      />
      {problem ? <p className="mt-3 text-sm text-clay">{problem}</p> : null}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={Boolean(problem)}
          onClick={async () => {
            if (await call({ action: 'update', siteId: site.id, price })) onClose();
          }}
        >
          Save
        </button>
      </div>
    </Dialog>
  );
}

function AddDialog({ onClose }: { onClose: () => void }) {
  const [label, setLabel] = useState('');
  const [domains, setDomains] = useState<string[]>([]);
  const [price, setPrice] = useState<LeisurePrice>({
    blockMinutes: 15,
    priceCoins: 300,
    dailyCapMinutes: 30,
  });
  const problem = validateLeisurePrice(price);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Add a leisure site"
      description="It will be blocked unless you buy time for it."
    >
      <div className="space-y-5">
        <div>
          <label className="label" htmlFor="ls-label">
            Name
          </label>
          <input
            id="ls-label"
            className="field"
            maxLength={40}
            value={label}
            placeholder="Reddit"
            onChange={(e) => setLabel(e.target.value)}
          />
        </div>
        <div>
          <p className="label">Domains</p>
          <DomainListEditor
            value={domains}
            onChange={setDomains}
            placeholder="reddit.com"
            emptyText="Add at least one."
          />
        </div>
        <LeisurePriceFields label="Price" value={price} onChange={setPrice} />
        {problem ? <p className="text-sm text-clay">{problem}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={Boolean(problem) || !label.trim() || domains.length === 0}
            onClick={async () => {
              if (await call({ action: 'add', label: label.trim(), domains, price })) onClose();
            }}
          >
            Add
          </button>
        </div>
      </div>
    </Dialog>
  );
}
