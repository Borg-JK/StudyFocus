'use client';

import {
  DEFAULT_CONTENT_INDEX as idx,
  activeJobs,
  nextSlotCost,
  type Village,
  type VillageAction,
  type Wallet,
} from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/PageHeader';
import { useApp } from '@/lib/client/store';
import { JobProgress, jobLabel, jobStatus } from './parts';

export function JobsDialog({
  open,
  onOpenChange,
  village,
  wallet,
  escrow,
  run,
  busy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  village: Village;
  wallet: Wallet;
  escrow: Record<string, number>;
  run: (action: VillageAction) => Promise<boolean>;
  busy: boolean;
}) {
  const studying = useApp((s) => s.activeSession?.status === 'active');
  const active = new Set(activeJobs(village, wallet).map((j) => j.id));
  const jobs = [...village.jobs].sort((a, b) => a.startedAtMs - b.startedAtMs);
  const { max } = idx.content.economy.builderSlots;
  const slotCost = nextSlotCost(wallet.builderSlots, idx);
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Jobs"
      description="Everything here moves forward only while you study. Clearing trees, rocks and bushes counts your study minutes; everything else moves at the rate you earn coins."
    >
      <div className="max-h-[60vh] space-y-4 overflow-y-auto overscroll-contain">
        <div className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2.5">
          <p className="text-[14px]">
            <span className="font-semibold tabular">{wallet.builderSlots}</span>{' '}
            {wallet.builderSlots === 1 ? 'builder' : 'builders'}
            <span className="text-ink-3"> · one build each</span>
          </p>
          {wallet.builderSlots < max ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy || wallet.coins < slotCost}
              onClick={() => void run({ type: 'buy-slot' })}
            >
              Hire one for <Coins value={slotCost} size="sm" animated={false} />
            </button>
          ) : null}
        </div>
        {jobs.length === 0 ? (
          <EmptyState
            title="Nothing in progress"
            body="Chop a tree, plant a crop or start a building."
          />
        ) : (
          <ul className="space-y-3">
            {jobs.map((job) => (
              <li key={job.id} className="rounded-xl border border-line p-3">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="font-semibold">{jobLabel(job)}</p>
                  <span className="hint">{jobStatus(job, active.has(job.id), studying)}</span>
                </div>
                <JobProgress job={job} escrow={escrow} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
