'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { cumulative } from '@studyfocus/shared';
import { SignInButton } from '@/components/SignInButton';
import { Logo } from '@/components/ui/Logo';
import { PixelIcon } from '@/components/ui/PixelIcon';
import { useGate } from '@/lib/client/gate';

const SAMPLES = [25, 60, 120, 180];

export default function Landing() {
  const gate = useGate();
  const router = useRouter();

  useEffect(() => {
    if (gate === 'ready') router.replace('/village');
    if (gate === 'needs-onboarding') router.replace('/onboarding');
  }, [gate, router]);

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 pb-16 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-8">
      <header className="flex items-center justify-between py-2">
        <Logo />
        {gate === 'signed-out' ? (
          <span className="on-meadow hidden text-[14px] font-medium sm:inline">
            Chrome extension + web app
          </span>
        ) : null}
      </header>

      <section className="grid gap-10 pb-16 pt-14 sm:pt-20 md:grid-cols-[1.2fr_1fr] md:items-end">
        <div>
          <p className="eyebrow mb-5">Study timer · site blocker · tiny village</p>
          <h1 className="font-display text-[44px] leading-[1.02] tracking-tight sm:text-[64px]">
            Block the tabs.
            <br />
            Study.
            <br />
            <span className="text-moss-2">Build with what you earn.</span>
          </h1>
          <p className="on-meadow mt-6 max-w-lg text-[17px] font-medium">
            While a session runs, the sites you pick are blocked. Every focused minute earns coins,
            and the longer you stay with it, the faster they come. Spend them on a small pixel
            village.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {gate === 'unconfigured' ? (
              <p className="card px-4 py-3 text-sm text-clay">
                Firebase isn&apos;t configured. Copy <code>apps/web/.env.example</code> to{' '}
                <code>.env.local</code> and fill it in.
              </p>
            ) : gate === 'signed-out' ? (
              <SignInButton />
            ) : (
              <Link href="/village" className="btn btn-primary btn-lg">
                Open your village
              </Link>
            )}
          </div>
        </div>

        <div className="card p-5">
          <p className="eyebrow">One unbroken session</p>
          <table className="mt-3 w-full text-left tabular">
            <thead>
              <tr className="text-[13px] text-ink-3">
                <th className="pb-2 font-medium">Focused for</th>
                <th className="pb-2 text-right font-medium">You earn</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLES.map((m) => (
                <tr key={m} className="border-t border-line">
                  <td className="py-2.5">
                    {m >= 60 ? `${m / 60} hour${m > 60 ? 's' : ''}` : `${m} minutes`}
                  </td>
                  <td className="py-2.5 text-right">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <PixelIcon name="coin" size={12} />
                      {Math.round(cumulative(m))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint mt-3">
            Open a blocked site and the rate drops back to the start. Coins you already have stay
            yours.
          </p>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Feature
          n="1"
          title="Sessions block what you choose"
          body="Start a session here and the extension blocks WhatsApp Web, Gmail, LinkedIn and whatever else you add. Pick a fixed length for a bigger payout. Leave early and you get nothing."
        />
        <Feature
          n="2"
          title="Screen time costs study time"
          body="Instagram, TikTok and YouTube stay blocked until you buy minutes with coins. You set the price, in study hours. Making it cheaper later takes a week to kick in."
        />
        <Feature
          n="3"
          title="The village only grows while you study"
          body="Coins buy tools, seeds and land. Trees fall, crops grow and houses go up only during a session. Friends can visit, send gifts and study alongside you."
        />
      </section>

      <footer className="hint mt-16">
        Blocking needs Chrome on a computer. The village works on your phone too.
      </footer>
    </div>
  );
}

function Feature({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <article className="card p-5">
      <span className="font-pixel text-[11px] text-moss">0{n}</span>
      <h2 className="mt-2 font-display text-[26px] leading-tight">{title}</h2>
      <p className="mt-2 text-ink-2">{body}</p>
    </article>
  );
}
