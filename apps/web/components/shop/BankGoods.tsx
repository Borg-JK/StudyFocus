'use client';

import { useState } from 'react';
import { DEFAULT_CONTENT_INDEX as idx, storageCap } from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Section } from '@/components/settings/Section';
import { ItemIcon } from '@/components/village/ItemIcon';
import { useApp } from '@/lib/client/store';
import { villageAction } from '@/lib/client/village';
import { Qty } from './Qty';

function TradeRow({
  id,
  price,
  side,
  have,
  limit,
  busy,
  onTrade,
}: {
  id: string;
  price: number;
  side: 'buy' | 'sell';
  have: number;
  limit: number;
  busy: boolean;
  onTrade: (qty: number) => void;
}) {
  const [qty, setQty] = useState(1);
  const total = price * qty;
  const item = idx.items[id];
  const disabled = busy || limit < 1 || qty > limit;
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <ItemIcon id={id} size={32} label="" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{item?.name ?? id}</p>
        <p className="hint tabular">
          {price} {price === 1 ? 'coin' : 'coins'} each · you have {have}
        </p>
      </div>
      <Qty
        value={qty}
        onChange={setQty}
        max={Math.max(1, Math.min(99, limit))}
        label={`How many ${item?.name ?? id}`}
      />
      <button
        type="button"
        className="btn btn-secondary btn-sm min-w-28"
        disabled={disabled}
        onClick={() => onTrade(qty)}
      >
        {side === 'buy' ? 'Buy' : 'Sell'} · <Coins value={total} size="sm" animated={false} />
      </button>
    </li>
  );
}

export function BankGoods() {
  const wallet = useApp((s) => s.wallet);
  const village = useApp((s) => s.village);
  const [busy, setBusy] = useState(false);
  if (!wallet || !village) return null;
  const bank = idx.content.bank;
  const cap = storageCap(village, idx);

  async function trade(type: 'bank-buy' | 'bank-sell', id: string, qty: number) {
    setBusy(true);
    await villageAction({ type, id, qty });
    setBusy(false);
  }

  const tools = Object.entries(bank.sells).filter(([id]) => idx.tools[id]);
  const goods = Object.entries(bank.sells).filter(([id]) => !idx.tools[id]);
  const sellable = Object.entries(bank.buys);

  return (
    <div className="space-y-6">
      <Section
        id="tools"
        title="Tools"
        description="Bought once, kept forever. Each opens up a kind of work in the village."
      >
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map(([id, price]) => {
            const owned = wallet.tools.includes(id);
            return (
              <li
                key={id}
                className="flex items-center gap-3 rounded-xl border border-line px-3 py-3"
              >
                <ItemIcon id={id} size={40} label="" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{idx.tools[id]?.name}</p>
                  <p className="hint">{idx.tools[id]?.description}</p>
                </div>
                {owned ? (
                  <span className="text-[13px] font-semibold text-moss">Owned</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busy || wallet.coins < price}
                    onClick={() => void trade('bank-buy', id, 1)}
                  >
                    <Coins value={price} size="sm" animated={false} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section
        id="goods"
        title="Seeds and materials"
        description={`Resources stack up to ${cap} each; a storehouse adds room.`}
      >
        <ul className="divide-y divide-line rounded-xl border border-line">
          {goods.map(([id, price]) => {
            const have = wallet.inventory[id] ?? 0;
            const room = idx.items[id]?.category === 'resource' ? cap - have : 99;
            const affordable = Math.floor(wallet.coins / price);
            return (
              <TradeRow
                key={id}
                id={id}
                price={price}
                side="buy"
                have={have}
                limit={Math.min(room, affordable)}
                busy={busy}
                onTrade={(q) => void trade('bank-buy', id, q)}
              />
            );
          })}
        </ul>
      </Section>

      <Section
        id="sell"
        title="Sell goods"
        description="The bank buys what you craft. Prices are low on purpose: studying earns far more than selling."
      >
        <ul className="divide-y divide-line rounded-xl border border-line">
          {sellable.map(([id, price]) => {
            const have = wallet.inventory[id] ?? 0;
            return (
              <TradeRow
                key={id}
                id={id}
                price={price}
                side="sell"
                have={have}
                limit={have}
                busy={busy}
                onTrade={(q) => void trade('bank-sell', id, q)}
              />
            );
          })}
        </ul>
      </Section>
    </div>
  );
}
