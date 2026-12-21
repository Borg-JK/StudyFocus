'use client';

import { Tabs } from '@base-ui/react/tabs';
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import type { LedgerEntry, LedgerReason, Session } from '@studyfocus/shared';
import { BagLine } from '@/components/friends/parts';
import { REASONS } from '@/components/session/SessionSummary';
import { Coins } from '@/components/ui/Coins';
import { EmptyState, PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/client/api';
import { clientDb } from '@/lib/firebase/client';
import { useApp } from '@/lib/client/store';
import { formatMinutes } from '@/lib/client/village';

const PAGE = 20;

const LEDGER_LABELS: Record<LedgerReason, string> = {
  onboarding: 'Starting coins',
  'session-earn': 'Studied',
  'session-payout': 'Session payout',
  'session-failed': 'Session failed',
  'leisure-buy': 'Bought screen time',
  'leisure-use': 'Used screen time',
  'bank-buy': 'Bought at the bank',
  'bank-sell': 'Sold to the bank',
  action: 'Village',
  'job-complete': 'Job finished',
  harvest: 'Harvest',
  collect: 'Collected',
  craft: 'Crafted',
  plot: 'Bought land',
  'builder-slot': 'Hired a builder',
  quest: 'Quest reward',
  'gift-sent': 'Gift sent',
  'gift-received': 'Gift received',
  'sale-offered': 'Offered goods',
  'sale-returned': 'Goods returned',
  'sale-sold': 'Sold to a friend',
  'sale-bought': 'Bought from a friend',
};

/** Loads a Firestore query one page at a time. */
function usePaged<T>(build: (cursor: QueryDocumentSnapshot | null) => Query) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('loading');
  const [error, setError] = useState('');

  const fetchPage = useCallback(
    (after: QueryDocumentSnapshot | null, isLive: () => boolean = () => true) =>
      getDocs(build(after)).then(
        (snap) => {
          if (!isLive()) return;
          const page = snap.docs.map((d) => ({ ...(d.data() as T), id: d.id }));
          setItems((prev) => (after ? [...prev, ...page] : page));
          setCursor(snap.docs.at(-1) ?? null);
          setState(snap.docs.length < PAGE ? 'done' : 'idle');
        },
        (err: unknown) => {
          if (!isLive()) return;
          setError(errorMessage(err));
          setState('error');
        },
      ),
    [build],
  );

  useEffect(() => {
    let live = true;
    void fetchPage(null, () => live);
    return () => {
      live = false;
    };
  }, [fetchPage]);

  return {
    items,
    state,
    error,
    more: () => {
      setState('loading');
      void fetchPage(cursor);
    },
  };
}

export function HistoryScreen() {
  const uid = useApp((s) => s.user?.uid ?? null);
  return (
    <div>
      <PageHeader
        title="History"
        description="Every session you’ve run, and where each coin came from or went."
      />
      <Tabs.Root defaultValue="sessions">
        <Tabs.List className="relative mb-5 inline-flex gap-1 rounded-xl bg-paper-2 p-1">
          <Tabs.Tab value="sessions" className="tab">
            Sessions
          </Tabs.Tab>
          <Tabs.Tab value="ledger" className="tab">
            Coins and items
          </Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="sessions">{uid ? <Sessions uid={uid} /> : null}</Tabs.Panel>
        <Tabs.Panel value="ledger">{uid ? <Ledger uid={uid} /> : null}</Tabs.Panel>
      </Tabs.Root>
    </div>
  );
}

function Sessions({ uid }: { uid: string }) {
  const build = useCallback(
    (after: QueryDocumentSnapshot | null) =>
      query(
        collection(clientDb(), 'sessions'),
        where('participants', 'array-contains', uid),
        orderBy('createdAt', 'desc'),
        ...(after ? [startAfter(after)] : []),
        limit(PAGE),
      ),
    [uid],
  );
  const { items, state, error, more } = usePaged<Session>(build);
  const done = items.filter((s) => s.status !== 'active' && s.status !== 'lobby');

  if (state === 'loading' && !items.length) return <Loading />;
  if (state === 'error') return <p className="text-clay">{error}</p>;
  if (!done.length)
    return <EmptyState title="No sessions yet" body="Finished sessions show up here." />;

  return (
    <>
      <ul className="card divide-y divide-line">
        {done.map((s) => {
          const m = s.members[uid];
          const minutes = Math.floor((m?.activeSeconds ?? 0) / 60);
          const ok = s.status === 'completed' || s.status === 'ended';
          return (
            <li key={s.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {s.type === 'fixed' ? `${s.plannedMinutes}-minute session` : 'Open-ended session'}
                  {s.group ? ' · group' : ''}
                </p>
                <p className="hint">
                  {when(s.startedAtMs ?? s.createdAtMs)} · {formatMinutes(minutes)} studied
                  {s.endReason ? ` · ${REASONS[s.endReason]}` : ''}
                </p>
              </div>
              <span className={ok ? 'tabular' : 'tabular text-ink-3 line-through'}>
                <Coins value={m?.payout ?? 0} size="sm" animated={false} />
              </span>
            </li>
          );
        })}
      </ul>
      <More state={state} onMore={more} />
    </>
  );
}

function Ledger({ uid }: { uid: string }) {
  const build = useCallback(
    (after: QueryDocumentSnapshot | null) =>
      query(
        collection(clientDb(), 'ledger'),
        where('uid', '==', uid),
        orderBy('createdAt', 'desc'),
        ...(after ? [startAfter(after)] : []),
        limit(PAGE),
      ),
    [uid],
  );
  const { items, state, error, more } = usePaged<LedgerEntry & { id: string }>(build);

  if (state === 'loading' && !items.length) return <Loading />;
  if (state === 'error') return <p className="text-clay">{error}</p>;
  if (!items.length) return <EmptyState title="Nothing yet" />;

  return (
    <>
      <ul className="card divide-y divide-line">
        {items.map((e) => (
          <li key={e.id} className="flex items-start gap-4 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{LEDGER_LABELS[e.reason] ?? e.reason}</p>
              <p className="hint">
                {when(e.createdAtMs)}
                {e.note ? ` · ${e.note}` : ''}
              </p>
              {Object.keys(e.items ?? {}).length ? <ItemDeltas items={e.items} /> : null}
            </div>
            {e.coins ? (
              <span
                className={
                  e.coins > 0
                    ? 'shrink-0 font-semibold text-moss tabular'
                    : 'shrink-0 tabular text-ink-2'
                }
              >
                {e.coins > 0 ? '+' : '−'}
                {Math.abs(Math.round(e.coins * 100) / 100).toLocaleString('en-US')}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <More state={state} onMore={more} />
    </>
  );
}

function ItemDeltas({ items }: { items: Record<string, number> }) {
  const gained = Object.fromEntries(Object.entries(items).filter(([, n]) => n > 0));
  const lost = Object.fromEntries(
    Object.entries(items)
      .filter(([, n]) => n < 0)
      .map(([id, n]) => [id, -n]),
  );
  return (
    <p className="mt-1 space-y-0.5 text-[13px] text-ink-2">
      {Object.keys(gained).length ? (
        <span className="flex flex-wrap items-center gap-1.5">
          Got <BagLine items={gained} />
        </span>
      ) : null}
      {Object.keys(lost).length ? (
        <span className="flex flex-wrap items-center gap-1.5">
          Spent <BagLine items={lost} />
        </span>
      ) : null}
    </p>
  );
}

function More({ state, onMore }: { state: string; onMore: () => void }) {
  if (state === 'done') return null;
  return (
    <div className="mt-4 flex justify-center">
      <button
        type="button"
        className="btn btn-secondary"
        disabled={state === 'loading'}
        onClick={onMore}
      >
        {state === 'loading' ? <Spinner /> : null}
        Show older
      </button>
    </div>
  );
}

function Loading() {
  return (
    <div className="grid place-items-center py-16 text-ink-3">
      <Spinner />
    </div>
  );
}

function when(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
