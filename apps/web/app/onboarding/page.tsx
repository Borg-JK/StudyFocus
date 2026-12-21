'use client';

import clsx from 'clsx';
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  CONTENT,
  DEFAULT_LEISURE_SITES,
  DEFAULT_SETTINGS,
  USERNAME_PATTERN,
  validateLeisurePrice,
  type LeisurePrice,
} from '@studyfocus/shared';
import { ExtensionPairing } from '@/components/ExtensionPairing';
import { LeisurePriceFields } from '@/components/LeisurePriceFields';
import { detectTimezone, TimezoneSelect } from '@/components/TimezoneSelect';
import { Logo } from '@/components/ui/Logo';
import { Spinner } from '@/components/ui/Spinner';
import { api, errorMessage } from '@/lib/client/api';
import { signOutUser } from '@/lib/client/auth';
import { useGate } from '@/lib/client/gate';
import { useApp } from '@/lib/client/store';
import { clientDb } from '@/lib/firebase/client';

type Step = 'profile' | 'timezone' | 'leisure' | 'extension';
const STEPS: { id: Step; label: string }[] = [
  { id: 'profile', label: 'Name' },
  { id: 'timezone', label: 'Time zone' },
  { id: 'leisure', label: 'Screen time' },
  { id: 'extension', label: 'Extension' },
];

export default function Onboarding() {
  const gate = useGate();
  const router = useRouter();
  const user = useApp((s) => s.user);
  const profile = useApp((s) => s.profile);
  const settings = useApp((s) => s.settings);
  const wallet = useApp((s) => s.wallet);
  // Set once this visit finishes the wallet step, so the extension step isn't skipped.
  const [finishedHere, setFinishedHere] = useState(false);

  useEffect(() => {
    if (gate === 'signed-out' || gate === 'unconfigured') router.replace('/');
    if (gate === 'ready' && !finishedHere) router.replace('/village');
  }, [gate, finishedHere, router]);

  // The step follows from what exists, so a reload resumes where the user left off.
  const step: Step | null =
    profile === undefined || settings === undefined || wallet === undefined
      ? null
      : !profile
        ? 'profile'
        : !settings
          ? 'timezone'
          : !wallet
            ? 'leisure'
            : 'extension';

  if (!user || step === null) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner />
      </div>
    );
  }

  const index = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-5 pb-12 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between py-2">
        <Logo />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void signOutUser()}>
          Sign out
        </button>
      </header>

      <ol className="mt-10 flex gap-2" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s.id} className="flex-1">
            <div className={clsx('h-1 rounded-full', i <= index ? 'bg-moss' : 'bg-line')} />
            <span className={clsx('mt-2 block text-xs', i === index ? 'text-ink' : 'text-ink-3')}>
              {s.label}
            </span>
          </li>
        ))}
      </ol>

      <main className="mt-10">
        {step === 'profile' ? <ProfileStep /> : null}
        {step === 'timezone' ? <TimezoneStep /> : null}
        {step === 'leisure' ? (
          <LeisureStep
            onStart={() => setFinishedHere(true)}
            onFail={() => setFinishedHere(false)}
          />
        ) : null}
        {step === 'extension' ? <ExtensionStep /> : null}
      </main>
    </div>
  );
}

function ProfileStep() {
  const user = useApp((s) => s.user)!;
  const suggestion = useMemo(
    () =>
      (user.email?.split('@')[0] ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .slice(0, 20),
    [user.email],
  );
  const [username, setUsername] = useState(suggestion.length >= 3 ? suggestion : '');
  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = USERNAME_PATTERN.test(username);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || !displayName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const db = clientDb();
      const taken = await getDoc(doc(db, 'usernames', username));
      if (taken.exists()) {
        setError('That username is taken.');
        return;
      }
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', user.uid), {
        username,
        displayName: displayName.trim().slice(0, 50),
        photoURL: user.photoURL ?? null,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'usernames', username), { uid: user.uid });
      await batch.commit();
    } catch (err) {
      setError(
        errorMessage(err) === 'That was not allowed.'
          ? 'Someone just took that username. Try another.'
          : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div>
        <h1 className="font-display text-4xl">Pick a username</h1>
        <p className="mt-2 text-ink-2">Friends find you by it. You can&apos;t change it later.</p>
      </div>
      <div>
        <label className="label" htmlFor="username">
          Username
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">
            @
          </span>
          <input
            id="username"
            className="field"
            style={{ paddingLeft: '1.75rem' }}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            aria-invalid={username.length > 0 && !valid}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
          />
        </div>
        <p className="hint mt-1.5">3 to 20 characters: lowercase letters, digits and _</p>
      </div>
      <div>
        <label className="label" htmlFor="displayName">
          Display name
        </label>
        <input
          id="displayName"
          className="field"
          maxLength={50}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
      </div>
      {error ? <p className="text-sm text-clay">{error}</p> : null}
      <button
        type="submit"
        className="btn btn-primary btn-lg w-full"
        disabled={busy || !valid || !displayName.trim()}
      >
        {busy ? <Spinner /> : null}
        Continue
      </button>
    </form>
  );
}

function TimezoneStep() {
  const user = useApp((s) => s.user)!;
  const [tz, setTz] = useState(() => detectTimezone());
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await setDoc(doc(clientDb(), 'users', user.uid, 'settings', 'main'), {
        ...DEFAULT_SETTINGS,
        timezone: tz,
      });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div>
        <h1 className="font-display text-4xl">Where are you?</h1>
        <p className="mt-2 text-ink-2">
          Your day resets at 4:00 local time. Daily screen-time caps and study stats follow it.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="tz">
          Time zone
        </label>
        <TimezoneSelect id="tz" value={tz} onChange={setTz} />
      </div>
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
        {busy ? <Spinner /> : null}
        Continue
      </button>
    </form>
  );
}

function LeisureStep({ onStart, onFail }: { onStart: () => void; onFail: () => void }) {
  const suggested = CONTENT.economy.suggestedLeisure;
  const [prices, setPrices] = useState<Record<string, LeisurePrice>>(() =>
    Object.fromEntries(
      DEFAULT_LEISURE_SITES.map((s) => [
        s.id,
        {
          blockMinutes: s.blockMinutes,
          priceCoins: s.priceCoins,
          dailyCapMinutes: s.dailyCapMinutes,
        },
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const problems = DEFAULT_LEISURE_SITES.map((s) => {
    const p = validateLeisurePrice(prices[s.id]!);
    return p ? `${s.label}: ${p}` : null;
  }).filter(Boolean);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (problems.length) return;
    setBusy(true);
    onStart();
    try {
      await api('/api/onboarding/complete', { leisure: prices });
    } catch (err) {
      onFail();
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <div>
        <h1 className="font-display text-4xl">Price your screen time</h1>
        <p className="mt-2 text-ink-2">
          These sites stay blocked until you buy minutes with coins. Prices are in study hours: one
          hour is 100 coins, about what an hour of focus earns.
        </p>
        <p className="mt-2 text-ink-2">
          Raising a price or lowering a cap applies at once. Making things cheaper later waits 7
          days.
        </p>
      </div>
      <div className="space-y-6">
        {DEFAULT_LEISURE_SITES.map((site) => (
          <div key={site.id} className="card p-4">
            <LeisurePriceFields
              label={site.label}
              value={prices[site.id]!}
              suggested={suggested[site.id]}
              onChange={(next) => setPrices((p) => ({ ...p, [site.id]: next }))}
            />
          </div>
        ))}
      </div>
      {problems.length ? <p className="text-sm text-clay">{problems[0]}</p> : null}
      <button
        type="submit"
        className="btn btn-primary btn-lg w-full"
        disabled={busy || problems.length > 0}
      >
        {busy ? <Spinner /> : null}
        Save prices and get 50 coins
      </button>
    </form>
  );
}

function ExtensionStep() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-4xl">Connect the extension</h1>
        <p className="mt-2 text-ink-2">
          The Chrome extension does the blocking and keeps time. Without it, sessions end after
          three minutes.
        </p>
      </div>
      <div className="card p-5">
        <ExtensionPairing />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="hint">You can do this later in Settings.</p>
        <Link href="/village" className="btn btn-primary">
          Go to your village
        </Link>
      </div>
    </div>
  );
}
