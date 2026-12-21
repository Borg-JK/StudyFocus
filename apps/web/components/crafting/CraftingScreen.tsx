'use client';

import { useState } from 'react';
import {
  DEFAULT_CONTENT_INDEX as idx,
  activeJobs,
  builtCount,
  costProblem,
  type RecipeDef,
  type Village,
  type Wallet,
} from '@studyfocus/shared';
import { Section } from '@/components/settings/Section';
import { Qty } from '@/components/shop/Qty';
import { EmptyState } from '@/components/ui/PageHeader';
import { ItemIcon } from '@/components/village/ItemIcon';
import { CostLine, JobProgress, jobLabel, jobStatus } from '@/components/village/parts';
import { useApp } from '@/lib/client/store';
import { escrowOf, villageAction } from '@/lib/client/village';

function RecipeRow({
  recipe,
  wallet,
  village,
}: {
  recipe: RecipeDef;
  wallet: Wallet;
  village: Village;
}) {
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const scale = (bag: Record<string, number>) =>
    Object.fromEntries(Object.entries(bag).map(([id, n]) => [id, n * count]));
  const stationMissing =
    recipe.station && builtCount(village, recipe.station) === 0
      ? `Needs a finished ${idx.buildings[recipe.station]?.name.toLowerCase()}.`
      : null;
  const problem =
    stationMissing ??
    costProblem({ wallet }, recipe.tool, recipe.coins * count, scale(recipe.inputs), idx);
  const [outId, outN] = Object.entries(recipe.outputs)[0] ?? [recipe.id, 1];
  return (
    <li className="flex flex-wrap items-start gap-3 px-4 py-3">
      <ItemIcon id={outId} size={36} label="" />
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-semibold">
          {recipe.name}
          {outN * count > 1 ? <span className="tabular text-ink-3"> × {outN * count}</span> : null}
        </p>
        <div className="mt-1">
          <CostLine
            wallet={wallet}
            coins={recipe.coins * count}
            items={scale(recipe.inputs)}
            tool={recipe.tool}
            effort={recipe.effort * count}
          />
        </div>
        {problem ? <p className="hint mt-1">{problem}</p> : null}
      </div>
      <div className="flex items-center gap-2">
        <Qty value={count} onChange={setCount} max={20} label={`How many ${recipe.name}`} />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={busy || Boolean(problem)}
          onClick={async () => {
            setBusy(true);
            await villageAction({ type: 'craft', recipeId: recipe.id, count });
            setBusy(false);
          }}
        >
          Craft
        </button>
      </div>
    </li>
  );
}

const GROUPS: { station: string | null; title: string; description: string }[] = [
  { station: null, title: 'By hand', description: 'One thing at a time, anywhere.' },
  { station: 'workshop', title: 'Workshop', description: 'One craft at a time per workshop.' },
  { station: 'sawmill', title: 'Sawmill', description: 'Planks in bulk.' },
  { station: 'house', title: 'House kitchen', description: 'Baking and cooking.' },
];

export function CraftingScreen() {
  const wallet = useApp((s) => s.wallet);
  const village = useApp((s) => s.village);
  const session = useApp((s) => s.activeSession);
  const uid = useApp((s) => s.user?.uid);
  const studying = session?.status === 'active';
  if (!wallet || !village) return null;
  const escrow = escrowOf(session, uid);
  const crafts = village.jobs
    .filter((j) => j.kind === 'craft')
    .sort((a, b) => a.startedAtMs - b.startedAtMs);
  const active = new Set(activeJobs(village, wallet).map((j) => j.id));
  const recipes = Object.values(idx.recipes);

  return (
    <div className="space-y-6">
      <Section
        id="queue"
        title="In progress"
        description="Crafts move forward while you study, like everything else."
      >
        {crafts.length ? (
          <ul className="space-y-3">
            {crafts.map((job) => (
              <li key={job.id} className="rounded-xl border border-line p-3">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="font-semibold">{jobLabel(job)}</p>
                  <span className="hint">{jobStatus(job, active.has(job.id), studying)}</span>
                </div>
                <JobProgress job={job} escrow={escrow} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="Nothing on the bench"
            body="Pick a recipe below. It finishes as you study."
          />
        )}
      </Section>
      {GROUPS.map((g) => {
        const list = recipes.filter((r) => (r.station ?? null) === g.station);
        if (!list.length) return null;
        const missing = g.station && builtCount(village, g.station) === 0;
        return (
          <Section
            key={g.title}
            id={g.station ?? 'hand'}
            title={g.title}
            description={
              missing
                ? `Build a ${idx.buildings[g.station!]?.name.toLowerCase()} to use these.`
                : g.description
            }
          >
            <ul className="divide-y divide-line rounded-xl border border-line">
              {list.map((r) => (
                <RecipeRow key={r.id} recipe={r} wallet={wallet} village={village} />
              ))}
            </ul>
          </Section>
        );
      })}
    </div>
  );
}
