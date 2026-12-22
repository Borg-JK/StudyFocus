'use client';

import { doc, onSnapshot } from 'firebase/firestore';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_CONTENT_INDEX as idx,
  nameOf,
  upgradeLegacyGather,
  type Village,
} from '@studyfocus/shared';
import { Spinner } from '@/components/ui/Spinner';
import { CloseButton, JobProgress } from '@/components/village/parts';
import { titleOf } from '@/components/village/SelectionPanel';
import { VillageCanvas } from '@/components/village/VillageCanvas';
import { clientDb } from '@/lib/firebase/client';
import { usePeople } from '@/lib/client/social';
import type { GameEvents, Mode, Target, ViewState } from '@/lib/village/game';

const EXPLORE: Mode = { kind: 'explore' };
const NO_ESCROW = {};

/** A friend's village, read-only: walk around and look, nothing else. */
export function VisitScreen({ uid }: { uid: string }) {
  const [village, setVillage] = useState<Village | null | undefined>(undefined);
  const [selected, setSelected] = useState<Target>(null);
  const person = usePeople(useMemo(() => [uid], [uid]))[uid];

  useEffect(
    () =>
      onSnapshot(
        doc(clientDb(), 'villages', uid),
        (s) => {
          const v = s.exists() ? (s.data() as Village) : null;
          if (v) upgradeLegacyGather(v, idx);
          setVillage(v);
        },
        () => setVillage(null),
      ),
    [uid],
  );

  const view = useMemo<ViewState | null>(
    () => (village ? { village, escrow: NO_ESCROW, readonly: true, idx } : null),
    [village],
  );

  const events: GameEvents = {
    onSelect: (t) => setSelected(t?.kind === 'object' ? t : null),
    onPlace: () => {},
    onPaint: () => {},
    onCancelMode: () => {},
    onProblem: () => {},
  };

  if (village === undefined) {
    return (
      <div className="grid h-full place-items-center text-ink-3">
        <Spinner />
      </div>
    );
  }
  if (village === null) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div>
          <p className="font-semibold">You can’t visit this village</p>
          <p className="mt-1 text-ink-3">Only friends can see each other’s villages.</p>
          <Link href="/friends" className="btn btn-secondary mt-4">
            Back to friends
          </Link>
        </div>
      </div>
    );
  }

  const obj =
    selected?.kind === 'object' ? village.objects.find((o) => o.id === selected.id) : undefined;
  const job = obj ? village.jobs.find((j) => j.objectId === obj.id) : undefined;

  return (
    <div className="absolute inset-0">
      <VillageCanvas
        view={view}
        mode={EXPLORE}
        selected={selected}
        events={events}
        label={`${person?.displayName ?? 'A friend'}’s village. Move with WASD or the arrow keys, or tap to walk and look.`}
      />

      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start gap-2">
        <Link
          href="/friends"
          className="hud-card pointer-events-auto grid size-10 place-items-center text-ink-2"
          aria-label="Back to friends"
        >
          <ArrowLeft size={18} aria-hidden />
        </Link>
        <div className="hud-card pointer-events-auto px-3 py-2 text-[14px]">
          <span className="font-semibold">
            {person ? `${person.displayName}’s village` : 'Visiting'}
          </span>
          <span className="hint ml-2 hidden sm:inline">
            Look around. Nothing here can be changed.
          </span>
        </div>
      </div>

      {selected && obj ? (
        <section
          key={obj.id}
          className="hud-card pointer-events-auto absolute inset-x-3 bottom-3 p-4 md:inset-x-auto md:top-16 md:right-3 md:bottom-auto md:w-[20rem]"
          aria-label={titleOf(selected, village)}
        >
          <div className="mb-2 flex items-start justify-between gap-3">
            <h2 className="font-display text-[22px] leading-tight">{titleOf(selected, village)}</h2>
            <CloseButton onClick={() => setSelected(null)} />
          </div>
          <p className="text-[14px] text-ink-2">{describe(obj)}</p>
          {job ? (
            <div className="mt-3">
              <JobProgress job={job} escrow={NO_ESCROW} />
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function describe(obj: Village['objects'][number]): string {
  if (obj.kind === 'building' && obj.built === false) return 'Still being built.';
  if (obj.crop) {
    const crop = nameOf(obj.crop.cropId).toLowerCase();
    return obj.crop.ready ? `Ripe ${crop}, waiting to be picked.` : `Growing ${crop}.`;
  }
  if (obj.kind === 'building') return idx.buildings[obj.type]?.description ?? '';
  if (obj.kind === 'decoration') return idx.items[obj.type]?.description ?? '';
  return idx.nature[obj.type] ? 'Part of the land.' : '';
}
