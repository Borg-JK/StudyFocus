'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  DEFAULT_CONTENT_INDEX as idx,
  activeJobs,
  costProblem,
  nextPlotCost,
  placementProblem,
  shapeOf,
  upgradeTarget,
  type Placement,
  type Village,
  type VillageAction,
  type Wallet,
} from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import type { Target } from '@/lib/village/game';
import { ItemIcon } from './ItemIcon';
import { CloseButton, CostLine, JobProgress, waitingReason, type PlaceIntent } from './parts';

const STATIONS = new Set(['workshop', 'sawmill', 'house']);

function titleOf(target: NonNullable<Target>, village: Village): string {
  if (target.kind === 'plot') return 'Land for sale';
  const obj = village.objects.find((o) => o.id === target.id);
  if (!obj) return '';
  if (obj.kind === 'nature') return idx.nature[obj.type]?.name ?? 'Nature';
  if (obj.kind === 'decoration') return idx.items[obj.type]?.name ?? 'Decoration';
  return idx.buildings[obj.type]?.name ?? 'Building';
}

export function SelectionPanel({
  target,
  village,
  wallet,
  escrow,
  busy,
  run,
  onClose,
  onMove,
}: {
  target: NonNullable<Target>;
  village: Village;
  wallet: Wallet;
  escrow: Record<string, number>;
  busy: boolean;
  run: (action: VillageAction) => Promise<boolean>;
  onClose: () => void;
  onMove: (intent: PlaceIntent, spriteKey: string, shape: Placement, ignoreId?: string) => void;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);

  const title = titleOf(target, village);
  let body: React.ReactNode = null;

  if (target.kind === 'plot') {
    const cost = nextPlotCost(village);
    const max = idx.content.economy.plots.maxPlots;
    body = (
      <>
        <p className="text-[14px] text-ink-2">
          A {idx.content.economy.plots.size}×{idx.content.economy.plots.size} plot with whatever
          grows on it. Each plot costs more than the last. You own {village.plots.length} of at most{' '}
          {max}.
        </p>
        <button
          type="button"
          className="btn btn-primary mt-4 w-full"
          disabled={busy || wallet.coins < cost}
          onClick={() =>
            void run({ type: 'buy-plot', px: target.px, py: target.py }).then(
              (ok) => ok && onClose(),
            )
          }
        >
          Buy for <Coins value={cost} animated={false} />
        </button>
        {wallet.coins < cost ? (
          <p className="hint mt-2">You need {Math.ceil(cost - wallet.coins)} more coins.</p>
        ) : null}
      </>
    );
  } else {
    const obj = village.objects.find((o) => o.id === target.id);
    if (!obj) return null;
    const job = village.jobs.find((j) => j.objectId === obj.id);
    const running = job ? activeJobs(village, wallet).some((j) => j.id === job.id) : false;
    const mw = { wallet, village };

    const cancelBlock = job ? (
      <div className="mt-4">
        {confirmCancel ? (
          <div className="rounded-lg bg-clay-soft p-3 text-[13px]">
            <p>Stop this job? The coins and items you spent on it don’t come back.</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={busy}
                onClick={() =>
                  void run({ type: 'cancel', jobId: job.id }).then(() => setConfirmCancel(false))
                }
              >
                Stop it
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setConfirmCancel(false)}
              >
                Keep going
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-ghost btn-sm -ml-2"
            onClick={() => setConfirmCancel(true)}
          >
            Stop this job
          </button>
        )}
      </div>
    ) : null;

    const jobBlock = job ? (
      <div className="mt-3">
        <JobProgress job={job} escrow={escrow} />
        <p className="hint mt-1">
          {running ? 'Moves forward while you study.' : `${waitingReason(job)}.`}
        </p>
      </div>
    ) : null;

    const moveButton = (
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() =>
          onMove(
            { type: 'move', objectId: obj.id, label: `Moving the ${title.toLowerCase()}` },
            obj.type,
            shapeOf(obj, idx),
            obj.id,
          )
        }
      >
        Move
      </button>
    );

    if (obj.kind === 'nature') {
      const def = idx.nature[obj.type];
      if (def) {
        const problem = costProblem(mw, def.tool, def.coins, {}, idx);
        body = job ? (
          <>
            <p className="text-[14px] text-ink-2">
              {def.action === 'Chop' ? 'Being chopped.' : 'Being worked on.'}
            </p>
            {jobBlock}
            {cancelBlock}
          </>
        ) : (
          <>
            <p className="flex items-center gap-2 text-[14px] text-ink-2">
              Gives
              {Object.entries(def.yields).map(([id, n]) => (
                <span key={id} className="inline-flex items-center gap-1 font-semibold text-ink">
                  <ItemIcon id={id} size={16} label="" />
                  {n} {idx.items[id]?.name.toLowerCase()}
                </span>
              ))}
            </p>
            <div className="mt-3">
              <CostLine wallet={wallet} coins={def.coins} tool={def.tool} effort={def.effort} />
            </div>
            <button
              type="button"
              className="btn btn-primary mt-4 w-full"
              disabled={busy || Boolean(problem)}
              onClick={() => void run({ type: 'gather', objectId: obj.id })}
            >
              {def.action}
            </button>
            {problem ? (
              <p className="hint mt-2">
                {problem}{' '}
                {problem.startsWith('Needs a') ? (
                  <Link href="/shop#tools" className="underline underline-offset-2">
                    Tools are at the bank.
                  </Link>
                ) : null}
              </p>
            ) : null}
          </>
        );
      }
    } else if (obj.kind === 'decoration') {
      body = (
        <div className="flex gap-2">
          {moveButton}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={() =>
              void run({ type: 'pickup', objectId: obj.id }).then((ok) => ok && onClose())
            }
          >
            Put in bag
          </button>
        </div>
      );
    } else {
      const def = idx.buildings[obj.type];
      if (obj.built === false) {
        body = (
          <>
            <p className="text-[14px] text-ink-2">Under construction.</p>
            {jobBlock}
            {cancelBlock}
          </>
        );
      } else if (def) {
        const up = upgradeTarget(obj.type, idx);
        const upProblem = up
          ? (costProblem(mw, up.tool, up.coins, up.items, idx) ??
            placementProblem(village, up, obj.x, obj.y, idx, obj.id))
          : null;
        const produces = def.produces;
        const crop = obj.crop ? idx.crops[obj.crop.cropId] : undefined;
        const seeds = Object.values(idx.crops);

        body = (
          <>
            <p className="text-[14px] text-ink-2">{def.description}</p>

            {def.cropSlot ? (
              <div className="mt-3">
                {obj.crop?.ready && crop ? (
                  <button
                    type="button"
                    className="btn btn-primary w-full"
                    disabled={busy}
                    onClick={() => void run({ type: 'harvest', objectId: obj.id })}
                  >
                    Harvest {crop.name.toLowerCase()}
                  </button>
                ) : crop ? (
                  <>
                    <p className="text-[14px] font-semibold">{crop.name} growing</p>
                    {jobBlock}
                    {cancelBlock}
                  </>
                ) : (
                  <>
                    <p className="label">Plant</p>
                    <div className="mt-1.5 grid gap-1.5">
                      {seeds.map((c) => {
                        const have = wallet.inventory[c.seed] ?? 0;
                        const problem = costProblem(mw, 'hoe', 0, { [c.seed]: 1 }, idx);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            className="btn btn-secondary btn-sm justify-between"
                            disabled={busy || Boolean(problem)}
                            onClick={() =>
                              void run({ type: 'plant', objectId: obj.id, cropId: c.id })
                            }
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <ItemIcon id={c.seed} size={16} label="" />
                              {c.name}
                            </span>
                            <span className="tabular text-ink-3">{have} seeds</span>
                          </button>
                        );
                      })}
                    </div>
                    {!wallet.tools.includes('hoe') ? (
                      <p className="hint mt-2">Planting needs a hoe.</p>
                    ) : seeds.every((c) => !wallet.inventory[c.seed]) ? (
                      <p className="hint mt-2">
                        <Link href="/shop#goods" className="underline underline-offset-2">
                          Buy seeds at the bank.
                        </Link>
                      </p>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}

            {produces ? (
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="inline-flex items-center gap-1.5 text-[14px]">
                  <ItemIcon id={produces.item} size={16} label="" />
                  <span className="tabular font-semibold">
                    {obj.stored ?? 0}/{produces.capacity}
                  </span>{' '}
                  <span className="text-ink-3">
                    {idx.items[produces.item]?.name.toLowerCase()} ready
                  </span>
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy || !(obj.stored ?? 0)}
                  onClick={() => void run({ type: 'collect', objectId: obj.id })}
                >
                  Collect
                </button>
              </div>
            ) : null}
            {produces ? (
              <p className="hint mt-1">
                Makes one every {produces.effortPerUnit} effort while you study, never coins.
              </p>
            ) : null}

            {STATIONS.has(obj.type) ? (
              <Link href="/crafting" className="btn btn-secondary btn-sm mt-3">
                Craft here
              </Link>
            ) : null}

            {up ? (
              <div className="mt-4 rounded-lg border border-line p-3">
                <p className="text-[14px] font-semibold">Upgrade to {up.name.toLowerCase()}</p>
                <p className="hint">{up.description}</p>
                <div className="mt-2">
                  <CostLine
                    wallet={wallet}
                    coins={up.coins}
                    items={up.items}
                    tool={up.tool}
                    effort={up.effort}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm mt-3"
                  disabled={busy || Boolean(upProblem)}
                  onClick={() => void run({ type: 'upgrade', objectId: obj.id })}
                >
                  Start upgrade
                </button>
                {upProblem ? <p className="hint mt-1.5">{upProblem}</p> : null}
              </div>
            ) : null}

            <div className="mt-4 flex gap-2">{moveButton}</div>
          </>
        );
      }
    }
  }

  return (
    <section
      className="panel-enter hud-card pointer-events-auto absolute inset-x-3 bottom-[5.25rem] max-h-[min(70%,32rem)] overflow-y-auto overscroll-contain p-4 md:inset-x-auto md:top-16 md:right-3 md:bottom-auto md:w-[22rem]"
      aria-label={title}
    >
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 className="font-display text-[22px] leading-tight">{title}</h2>
        <CloseButton onClick={onClose} />
      </div>
      {body}
    </section>
  );
}
