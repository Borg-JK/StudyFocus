'use client';

import clsx from 'clsx';
import { Backpack, Footprints, Hammer, ListTodo } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DEFAULT_CONTENT_INDEX as idx, activeJobs, type Placement } from '@studyfocus/shared';
import { Coins } from '@/components/ui/Coins';
import { Spinner } from '@/components/ui/Spinner';
import { escrowOf, villageAction } from '@/lib/client/village';
import { useApp } from '@/lib/client/store';
import { useNow } from '@/lib/client/useNow';
import type { GameEvents, Mode, Target, ViewState } from '@/lib/village/game';
import { BagDialog } from './BagDialog';
import { BuildDialog } from './BuildDialog';
import { JobsDialog } from './JobsDialog';
import { type PlaceIntent } from './parts';
import { SelectionPanel } from './SelectionPanel';
import { VillageCanvas } from './VillageCanvas';

const EXPLORE: Mode = { kind: 'explore' };

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${m}:${sec}` : `${m}:${sec}`;
}

function SessionButton() {
  const session = useApp((s) => s.activeSession);
  const now = useNow(1000);
  if (session?.status === 'active' && session.startedAtMs) {
    const text =
      session.type === 'fixed' && session.plannedMinutes
        ? clock(session.startedAtMs + session.plannedMinutes * 60_000 - now)
        : clock(now - session.startedAtMs);
    return (
      <Link
        href="/session"
        className="hud-card flex items-center gap-2 px-3 py-2 text-[13px] font-semibold text-moss"
      >
        <span className="size-2 rounded-full bg-moss" aria-hidden />
        Studying <span className="tabular">{text}</span>
      </Link>
    );
  }
  if (session?.status === 'lobby') {
    return (
      <Link
        href="/session"
        className="hud-card flex items-center gap-2 px-3 py-2 text-[13px] font-semibold text-moss"
      >
        <span className="size-2 rounded-full bg-moss" aria-hidden />
        Group lobby
      </Link>
    );
  }
  return (
    <Link href="/session" className="btn btn-primary btn-sm shadow-sm">
      Start a session
    </Link>
  );
}

export function VillageScreen() {
  const village = useApp((s) => s.village);
  const wallet = useApp((s) => s.wallet);
  const uid = useApp((s) => s.user?.uid);
  const session = useApp((s) => s.activeSession);

  const [mode, setMode] = useState<Mode>(EXPLORE);
  const [intent, setIntent] = useState<PlaceIntent | null>(null);
  const [selected, setSelected] = useState<Target>(null);
  const [dialog, setDialog] = useState<'build' | 'bag' | 'jobs' | null>(null);
  const [busy, setBusy] = useState(false);

  const escrow = useMemo(() => escrowOf(session, uid), [session, uid]);
  const view = useMemo<ViewState | null>(
    () => (village ? { village, escrow, readonly: false, idx } : null),
    [village, escrow],
  );

  const run = useCallback(async (action: Parameters<typeof villageAction>[0]) => {
    setBusy(true);
    const ok = await villageAction(action);
    setBusy(false);
    return ok;
  }, []);

  const exitMode = useCallback(() => {
    setMode(EXPLORE);
    setIntent(null);
  }, []);

  const startPlacing = useCallback(
    (next: PlaceIntent, spriteKey: string, shape: Placement, ignoreId?: string) => {
      setSelected(null);
      setDialog(null);
      setIntent(next);
      setMode({ kind: 'place', spriteKey, shape, ignoreId });
    },
    [],
  );

  const events: GameEvents = {
    onSelect: (t) => setSelected(t),
    onCancelMode: exitMode,
    onProblem: (m) => toast.error(m),
    onPlace: (x, y) => {
      if (!intent || busy) return;
      const action =
        intent.type === 'build'
          ? ({ type: 'build', buildingId: intent.buildingId, x, y } as const)
          : intent.type === 'move'
            ? ({ type: 'move', objectId: intent.objectId, x, y } as const)
            : ({ type: 'place', itemId: intent.itemId, x, y } as const);
      void run(action).then((ok) => {
        if (ok) exitMode();
      });
    },
    onPaint: (tiles) => {
      if (mode.kind !== 'path') return;
      void villageAction({ type: 'path', tiles, on: mode.on }, { quiet: true });
    },
  };

  if (!village || !wallet) {
    return (
      <div className="grid h-full place-items-center text-ink-3">
        <Spinner />
      </div>
    );
  }

  const builders = activeJobs(village, wallet).filter((j) => j.usesSlot).length;
  const waiting = village.jobs.length;

  return (
    <div className="absolute inset-0">
      <VillageCanvas view={view} mode={mode} selected={selected} events={events} />

      {/* Top HUD */}
      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div className="hud-card px-3 py-2">
            <Coins value={wallet.coins} />
          </div>
          <button
            type="button"
            className="hud-card hidden px-3 py-2 text-[13px] text-ink-2 sm:block"
            onClick={() => setDialog('jobs')}
          >
            Builders{' '}
            <span className="tabular font-semibold text-ink">
              {builders}/{wallet.builderSlots}
            </span>
          </button>
        </div>
        <div className="pointer-events-auto">
          <SessionButton />
        </div>
      </div>

      {/* Mode banner */}
      {mode.kind !== 'explore' ? (
        <div className="panel-enter pointer-events-auto absolute inset-x-3 top-16 mx-auto flex max-w-md items-center gap-3 rounded-xl border border-line bg-card/95 px-4 py-3 shadow-lg backdrop-blur">
          {mode.kind === 'place' ? (
            <p className="min-w-0 flex-1 text-[14px]">
              <span className="font-semibold">{intent?.label}.</span>{' '}
              <span className="text-ink-2">
                <span className="hidden [@media(pointer:fine)]:inline">
                  Click a free spot. Esc cancels.
                </span>
                <span className="[@media(pointer:fine)]:hidden">
                  Tap a spot, then tap it again to place.
                </span>
              </span>
            </p>
          ) : (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <div
                className="flex rounded-lg border border-line p-0.5 text-[13px]"
                role="group"
                aria-label="Path tool"
              >
                {[true, false].map((on) => (
                  <button
                    key={String(on)}
                    type="button"
                    aria-pressed={mode.on === on}
                    onClick={() => setMode({ kind: 'path', on })}
                    className={clsx(
                      'rounded-md px-2.5 py-1 font-semibold',
                      mode.on === on ? 'bg-ink text-paper' : 'text-ink-2',
                    )}
                  >
                    {on ? 'Lay path' : 'Remove'}
                  </button>
                ))}
              </div>
              <span className="text-[13px] text-ink-2">
                {mode.on
                  ? 'Drag over grass to lay a dirt path. Paths are free, and you walk faster on them.'
                  : 'Drag over a path to turn it back into grass.'}
              </span>
            </div>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={exitMode}>
            {mode.kind === 'path' ? 'Done' : 'Cancel'}
          </button>
        </div>
      ) : null}

      {/* Selection */}
      {selected && mode.kind === 'explore' ? (
        <SelectionPanel
          key={selected.kind === 'object' ? selected.id : `${selected.px},${selected.py}`}
          target={selected}
          village={village}
          wallet={wallet}
          escrow={escrow}
          busy={busy}
          run={run}
          onClose={() => setSelected(null)}
          onMove={startPlacing}
        />
      ) : null}

      {/* Toolbar */}
      {mode.kind === 'explore' ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3">
          <div
            className="hud-card pointer-events-auto flex items-center gap-1 p-1"
            role="toolbar"
            aria-label="Village tools"
          >
            <ToolButton icon={Hammer} label="Build" onClick={() => setDialog('build')} />
            <ToolButton icon={Backpack} label="Bag" onClick={() => setDialog('bag')} />
            <ToolButton
              icon={ListTodo}
              label="Jobs"
              badge={waiting || undefined}
              onClick={() => setDialog('jobs')}
            />
            <ToolButton
              icon={Footprints}
              label="Paths"
              hint="Lay dirt paths. Free, and you walk faster on them."
              onClick={() => {
                setSelected(null);
                setMode({ kind: 'path', on: true });
              }}
            />
          </div>
        </div>
      ) : null}

      <BuildDialog
        open={dialog === 'build'}
        onOpenChange={(o) => setDialog(o ? 'build' : null)}
        village={village}
        wallet={wallet}
        onPick={(def) =>
          startPlacing(
            { type: 'build', buildingId: def.id, label: `Placing a ${def.name.toLowerCase()}` },
            def.id,
            def,
          )
        }
      />
      <BagDialog
        open={dialog === 'bag'}
        onOpenChange={(o) => setDialog(o ? 'bag' : null)}
        village={village}
        wallet={wallet}
        onPlace={(itemId) =>
          startPlacing(
            { type: 'place', itemId, label: `Placing a ${idx.items[itemId]?.name.toLowerCase()}` },
            itemId,
            { w: 1, h: 1 },
          )
        }
      />
      <JobsDialog
        open={dialog === 'jobs'}
        onOpenChange={(o) => setDialog(o ? 'jobs' : null)}
        village={village}
        wallet={wallet}
        escrow={escrow}
        run={run}
        busy={busy}
      />
    </div>
  );
}

function ToolButton({
  icon: Icon,
  label,
  onClick,
  badge,
  hint,
}: {
  icon: typeof Hammer;
  label: string;
  onClick: () => void;
  badge?: number;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint}
      className="tool-button relative flex min-w-16 flex-col items-center gap-0.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold text-ink-2"
    >
      <Icon className="size-5" aria-hidden strokeWidth={1.75} />
      {label}
      {badge ? (
        <span className="tabular absolute top-0.5 right-2 rounded-full bg-moss px-1.5 text-[10px] leading-4 text-paper">
          {badge}
        </span>
      ) : null}
    </button>
  );
}
