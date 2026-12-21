'use client';

import Link from 'next/link';
import {
  DEFAULT_CONTENT_INDEX as idx,
  storageCap,
  type ItemCategory,
  type Village,
  type Wallet,
} from '@studyfocus/shared';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/PageHeader';
import { ItemIcon } from './ItemIcon';

const GROUPS: { category: ItemCategory; title: string }[] = [
  { category: 'resource', title: 'Resources' },
  { category: 'seed', title: 'Seeds' },
  { category: 'crafted', title: 'Goods' },
  { category: 'decoration', title: 'Decorations' },
];

export function BagDialog({
  open,
  onOpenChange,
  village,
  wallet,
  onPlace,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  village: Village;
  wallet: Wallet;
  onPlace: (itemId: string) => void;
}) {
  const cap = storageCap(village, idx);
  const owned = Object.entries(wallet.inventory).filter(([, n]) => n > 0);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Bag"
      description={`Each resource stacks up to ${cap}. Storehouses hold more.`}
    >
      <div className="max-h-[60vh] space-y-5 overflow-y-auto overscroll-contain">
        <section>
          <h3 className="label">Tools</h3>
          {wallet.tools.length ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {wallet.tools.map((t) => (
                <li
                  key={t}
                  className="flex items-center gap-1.5 rounded-lg bg-paper px-2.5 py-1.5 text-[13px] font-semibold"
                >
                  <ItemIcon id={t} size={20} label="" />
                  {idx.tools[t]?.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint mt-1">
              No tools yet.{' '}
              <Link href="/shop#tools" className="underline underline-offset-2">
                The bank sells them.
              </Link>
            </p>
          )}
        </section>
        {owned.length === 0 ? (
          <EmptyState title="Your bag is empty" body="Chop, mine and farm, or buy at the bank." />
        ) : (
          GROUPS.map(({ category, title }) => {
            const items = owned.filter(([id]) => idx.items[id]?.category === category);
            if (!items.length) return null;
            return (
              <section key={category}>
                <h3 className="label">{title}</h3>
                <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {items.map(([id, n]) => (
                    <li
                      key={id}
                      className="flex items-center gap-2 rounded-lg bg-paper px-2.5 py-2"
                    >
                      <ItemIcon id={id} size={28} label="" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold">{idx.items[id]?.name}</p>
                        <p className="hint tabular">
                          {n}
                          {category === 'resource' ? ` / ${cap}` : ''}
                        </p>
                      </div>
                      {category === 'decoration' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onPlace(id)}
                        >
                          Place
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
      </div>
    </Dialog>
  );
}
