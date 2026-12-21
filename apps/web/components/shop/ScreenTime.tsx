'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  DEFAULT_TIMEZONE,
  canBuyBlock,
  rollBalance,
  studyDay,
  usableSecondsToday,
} from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/PageHeader';
import { api, errorMessage } from '@/lib/client/api';
import { useApp } from '@/lib/client/store';
import { useNow } from '@/lib/client/useNow';

function minutes(seconds: number) {
  return `${Math.floor(seconds / 60)} min`;
}

export function ScreenTime() {
  const wallet = useApp((s) => s.wallet);
  const timezone = useApp((s) => s.settings?.timezone ?? DEFAULT_TIMEZONE);
  const inSession = useApp((s) => !!s.activeSession);
  const now = useNow(30_000);
  const [buying, setBuying] = useState<string | null>(null);
  if (!wallet) return null;

  const today = studyDay(now, timezone);
  const sites = Object.values(wallet.leisure).sort((a, b) => a.label.localeCompare(b.label));

  async function buy(siteId: string, label: string, blockMinutes: number) {
    setBuying(siteId);
    try {
      await api('/api/leisure/buy', { siteId });
      toast.success(`Added ${blockMinutes} minutes of ${label}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBuying(null);
    }
  }

  return (
    <section id="screen-time" className="scroll-mt-24">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-[26px]">Screen time</h2>
        <p className="hint">
          Unused time is gone at 4:00. Prices and caps live in{' '}
          <Link href="/settings#leisure" className="underline underline-offset-2">
            settings
          </Link>
          .
        </p>
      </div>
      {sites.length === 0 ? (
        <EmptyState
          title="No leisure sites yet"
          body="Add a site like YouTube in settings, then buy time for it here."
          action={
            <Link href="/settings#leisure" className="btn btn-secondary">
              Open settings
            </Link>
          }
        />
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card">
          {sites.map((site) => {
            const balance = rollBalance(wallet.leisureBalances[site.id], today);
            const usable = usableSecondsToday(site, balance);
            const underCap = canBuyBlock(site, balance);
            const affordable = wallet.coins >= site.priceCoins;
            const reason = !underCap
              ? `Daily cap of ${site.dailyCapMinutes} min reached`
              : !affordable
                ? `${Math.ceil(site.priceCoins - wallet.coins)} more coins needed`
                : null;
            return (
              <li
                key={site.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold">{site.label}</p>
                  <p className="hint tabular-nums">
                    {minutes(usable)} left · {minutes(balance.usedSeconds)} of{' '}
                    {site.dailyCapMinutes} min used today
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {reason ? <span className="hint">{reason}</span> : null}
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!!reason || buying !== null}
                    onClick={() => buy(site.id, site.label, site.blockMinutes)}
                  >
                    {buying === site.id ? <Spinner /> : null}
                    {site.blockMinutes} min for <Coins value={site.priceCoins} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {inSession ? (
        <p className="hint mt-2">
          Leisure sites stay blocked during a session, even with time left.
        </p>
      ) : null}
    </section>
  );
}
