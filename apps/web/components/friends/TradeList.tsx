'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { Trade } from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/client/api';
import { respondToTrade, usePeople, useTrades } from '@/lib/client/social';
import { useApp } from '@/lib/client/store';
import { useNow } from '@/lib/client/useNow';
import { BagLine, timeAgo } from './parts';

/** Open offers to answer, then a short history of gifts and sales. */
export function TradeList() {
  const me = useApp((s) => s.user?.uid ?? '');
  const balance = useApp((s) => s.wallet?.coins ?? 0);
  const { loading, trades } = useTrades();
  const others = useMemo(
    () => [...new Set(trades.map((t) => (t.from === me ? t.to : t.from)))],
    [trades, me],
  );
  const people = usePeople(others);
  const now = useNow(60_000);
  const pending = trades.filter((t) => t.status === 'pending');
  const past = trades.filter((t) => t.status !== 'pending').slice(0, 15);
  const name = (uid: string) => people[uid]?.displayName ?? '…';

  if (loading || trades.length === 0) return null;

  return (
    <section className="space-y-6" aria-label="Gifts and trades">
      {pending.length ? (
        <div className="card p-5">
          <h2 className="eyebrow">Open offers</h2>
          <ul className="mt-3 space-y-3">
            {pending.map((t) => {
              const mine = t.from === me;
              return (
                <li key={t.id} className="rounded-xl bg-paper px-4 py-3">
                  <p className="text-[15px]">
                    {mine ? (
                      <>
                        You offered <strong>{name(t.to)}</strong>
                      </>
                    ) : (
                      <>
                        <strong>{name(t.from)}</strong> offers you
                      </>
                    )}{' '}
                    <BagLine items={t.items} /> for{' '}
                    <Coins value={t.priceCoins} size="sm" animated={false} />
                  </p>
                  {t.note ? <p className="mt-1 text-ink-2">“{t.note}”</p> : null}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {mine ? (
                      <Respond id={t.id} action="cancel" className="btn btn-sm btn-secondary">
                        Withdraw
                      </Respond>
                    ) : (
                      <>
                        <Respond
                          id={t.id}
                          action="accept"
                          className="btn btn-sm btn-primary"
                          disabled={balance < t.priceCoins}
                        >
                          Buy
                        </Respond>
                        <Respond id={t.id} action="decline" className="btn btn-sm btn-ghost">
                          No thanks
                        </Respond>
                        {balance < t.priceCoins ? (
                          <span className="hint">
                            You need {Math.ceil(t.priceCoins - balance)} more coins.
                          </span>
                        ) : null}
                      </>
                    )}
                    <span className="hint ml-auto">{timeAgo(t.createdAtMs, now)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {past.length ? (
        <div className="card p-5">
          <h2 className="eyebrow">Recent gifts and trades</h2>
          <ul className="mt-3 divide-y divide-line">
            {past.map((t) => (
              <li key={t.id} className="flex items-start gap-3 py-2.5 text-[14px]">
                <p className="min-w-0 flex-1">{describe(t, me, name)}</p>
                <span className="hint shrink-0">
                  {timeAgo(t.resolvedAtMs ?? t.createdAtMs, now)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function describe(t: Trade, me: string, name: (uid: string) => string): React.ReactNode {
  const mine = t.from === me;
  const other = name(mine ? t.to : t.from);
  const what = (
    <>
      {t.coins ? <Coins value={t.coins} size="sm" animated={false} /> : null}
      {t.coins && Object.keys(t.items).length ? ' and ' : null}
      <BagLine items={t.items} />
    </>
  );
  if (t.kind === 'gift') {
    return mine ? (
      <>
        You gave {other} {what}
      </>
    ) : (
      <>
        {other} gave you {what}
      </>
    );
  }
  const price = <Coins value={t.priceCoins} size="sm" animated={false} />;
  switch (t.status) {
    case 'accepted':
      return mine ? (
        <>
          {other} bought {what} from you for {price}
        </>
      ) : (
        <>
          You bought {what} from {other} for {price}
        </>
      );
    case 'declined':
      return mine ? <>{other} turned down your offer</> : <>You turned down {other}’s offer</>;
    default:
      return mine ? <>You withdrew an offer to {other}</> : <>{other} withdrew an offer</>;
  }
}

function Respond({
  id,
  action,
  className,
  disabled,
  children,
}: {
  id: string;
  action: 'accept' | 'decline' | 'cancel';
  className: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy || disabled}
      onClick={async () => {
        setBusy(true);
        try {
          const res = await respondToTrade(id, action);
          if (res.message) toast.success(res.message);
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}
