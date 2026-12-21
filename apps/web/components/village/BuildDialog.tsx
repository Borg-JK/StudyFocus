'use client';

import {
  DEFAULT_CONTENT_INDEX as idx,
  buildProblem,
  buildingCount,
  type BuildingDef,
  type Village,
  type Wallet,
} from '@studyfocus/shared';
import { Dialog } from '@/components/ui/Dialog';
import { CostLine } from './parts';
import { SpriteImage } from './SpriteImage';

export function BuildDialog({
  open,
  onOpenChange,
  village,
  wallet,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  village: Village;
  wallet: Wallet;
  onPick: (def: BuildingDef) => void;
}) {
  const defs = Object.values(idx.buildings).filter((b) => b.buildable !== false && !b.upgradesFrom);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Build"
      description="Builders work on one build each while you study. Your tent upgrades from the tent itself."
    >
      <ul className="-mx-2 max-h-[60vh] space-y-1 overflow-y-auto overscroll-contain px-2">
        {defs.map((def) => {
          const problem = buildProblem({ wallet, village }, def, idx);
          return (
            <li key={def.id} className="flex gap-3 rounded-xl border border-line p-3">
              <SpriteImage id={def.id} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold">{def.name}</p>
                  <span className="hint tabular">
                    {buildingCount(village, def.id)}/{def.max}
                  </span>
                </div>
                <p className="hint">{def.description}</p>
                <div className="mt-2">
                  <CostLine
                    wallet={wallet}
                    coins={def.coins}
                    items={def.items}
                    tool={def.tool}
                    effort={def.effort}
                  />
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={Boolean(problem)}
                    onClick={() => onPick(def)}
                  >
                    Place
                  </button>
                  {problem ? <span className="hint">{problem}</span> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
