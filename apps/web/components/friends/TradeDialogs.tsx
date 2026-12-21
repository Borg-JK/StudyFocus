'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import {
  DEFAULT_CONTENT_INDEX as idx,
  MAX_GIFT_COINS,
  MAX_SALE_PRICE,
  sellable,
} from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Dialog } from '@/components/ui/Dialog';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/client/api';
import { offerSale, sendGift, type Person } from '@/lib/client/social';
import { useApp } from '@/lib/client/store';
import { ItemPicker } from './parts';

function useOwned(filter?: (id: string) => boolean): [string, number][] {
  const inventory = useApp((s) => s.wallet?.inventory);
  return Object.entries(inventory ?? {})
    .filter(([id, n]) => n > 0 && idx.items[id] && (!filter || filter(id)))
    .sort(([a], [b]) => (idx.items[a]!.name < idx.items[b]!.name ? -1 : 1));
}

export function GiftDialog({ friend, onClose }: { friend: Person | null; onClose: () => void }) {
  return (
    <Dialog
      open={Boolean(friend)}
      onOpenChange={(o) => !o && onClose()}
      title={friend ? `Send ${friend.displayName} a gift` : 'Gift'}
      description="Coins and items leave your bag right away. Gifts can’t be taken back."
    >
      {friend ? <GiftForm friend={friend} onDone={onClose} /> : null}
    </Dialog>
  );
}

function GiftForm({ friend, onDone }: { friend: Person; onDone: () => void }) {
  const balance = Math.floor(useApp((s) => s.wallet?.coins ?? 0));
  const owned = useOwned();
  const [coins, setCoins] = useState(0);
  const [items, setItems] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const maxCoins = Math.min(MAX_GIFT_COINS, balance);
  const empty = coins === 0 && Object.keys(items).length === 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await sendGift({ to: friend.uid, coins, items, note: note.trim() });
      toast.success(`Gift sent to ${friend.displayName}.`);
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="gift-coins" className="label">
          Coins <span className="font-normal text-ink-3">(up to {maxCoins})</span>
        </label>
        <input
          id="gift-coins"
          type="number"
          inputMode="numeric"
          min={0}
          max={maxCoins}
          value={coins}
          onChange={(e) => {
            const v = Math.floor(Number(e.target.value));
            setCoins(Number.isFinite(v) ? Math.max(0, Math.min(maxCoins, v)) : 0);
          }}
          className="field tabular"
          style={{ width: '8rem' }}
        />
      </div>
      <div>
        <p className="label">Items</p>
        <ItemPicker owned={owned} value={items} onChange={setItems} empty="Your bag is empty." />
      </div>
      <div>
        <label htmlFor="gift-note" className="label">
          Note <span className="font-normal text-ink-3">(optional)</span>
        </label>
        <input
          id="gift-note"
          className="field"
          maxLength={140}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Good luck with the exam"
        />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || empty}>
          {busy ? <Spinner /> : null}
          Send gift
        </button>
      </div>
    </form>
  );
}

export function SellDialog({ friend, onClose }: { friend: Person | null; onClose: () => void }) {
  return (
    <Dialog
      open={Boolean(friend)}
      onOpenChange={(o) => !o && onClose()}
      title={friend ? `Offer goods to ${friend.displayName}` : 'Sell'}
      description="The goods wait in a crate until they answer. If they say no, or you withdraw the offer, the goods come back to you."
    >
      {friend ? <SellForm friend={friend} onDone={onClose} /> : null}
    </Dialog>
  );
}

function SellForm({ friend, onDone }: { friend: Person; onDone: () => void }) {
  const owned = useOwned((id) => sellable(id, idx));
  const [items, setItems] = useState<Record<string, number>>({});
  const [price, setPrice] = useState(50);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const bankValue = Object.entries(items).reduce(
    (sum, [id, n]) => sum + (idx.content.bank.buys[id] ?? 0) * n,
    0,
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await offerSale({ to: friend.uid, items, priceCoins: price, note: note.trim() });
      toast.success(`Offer sent to ${friend.displayName}.`);
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <p className="label">Goods</p>
        <ItemPicker
          owned={owned}
          value={items}
          onChange={setItems}
          empty="Only crafted goods and decorations can be sold. Make some in the crafting tab."
        />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="sale-price" className="label">
            Price
          </label>
          <input
            id="sale-price"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_SALE_PRICE}
            value={price}
            onChange={(e) => {
              const v = Math.floor(Number(e.target.value));
              setPrice(Number.isFinite(v) ? Math.max(1, Math.min(MAX_SALE_PRICE, v)) : 1);
            }}
            className="field tabular"
            style={{ width: '8rem' }}
          />
        </div>
        {bankValue > 0 ? (
          <p className="hint pb-2.5">
            The bank would pay <Coins value={bankValue} size="sm" animated={false} />
          </p>
        ) : null}
      </div>
      <div>
        <label htmlFor="sale-note" className="label">
          Note <span className="font-normal text-ink-3">(optional)</span>
        </label>
        <input
          id="sale-note"
          className="field"
          maxLength={140}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy || Object.keys(items).length === 0}
        >
          {busy ? <Spinner /> : null}
          Send offer
        </button>
      </div>
    </form>
  );
}
