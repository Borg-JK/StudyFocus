'use client';

import { useEffect, useRef } from 'react';
import type { GameEvents, Mode, Target, VillageHandle, ViewState } from '@/lib/village/game';

/**
 * Mounts the Phaser village. Phaser is imported on the client only. Props flow in through the
 * handle; events flow out through `events`, which is read from a ref so it can change freely.
 */
export function VillageCanvas({
  view,
  mode,
  selected,
  events,
  label = 'Your village. Move with WASD or the arrow keys, press E to use what you face, or tap to walk.',
}: {
  label?: string;
  view: ViewState | null;
  mode: Mode;
  selected: Target;
  events: GameEvents;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<VillageHandle | null>(null);
  const eventsRef = useRef(events);
  const latest = useRef({ view, mode, selected });

  useEffect(() => {
    eventsRef.current = events;
    latest.current = { view, mode, selected };
  });

  const ready = view !== null;
  useEffect(() => {
    if (!ready || !host.current) return;
    let disposed = false;
    const reduced =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.dataset.reduceMotion === 'on';
    void import('@/lib/village/game').then(({ startVillage }) => {
      if (disposed || !host.current || !latest.current.view) return;
      const proxy: GameEvents = {
        onSelect: (t) => eventsRef.current.onSelect(t),
        onPlace: (x, y) => eventsRef.current.onPlace(x, y),
        onPaint: (tiles) => eventsRef.current.onPaint(tiles),
        onCancelMode: () => eventsRef.current.onCancelMode(),
        onProblem: (m) => eventsRef.current.onProblem(m),
      };
      handle.current = startVillage(host.current, latest.current.view, proxy, {
        reducedMotion: reduced,
      });
      handle.current.setMode(latest.current.mode);
      handle.current.setSelected(latest.current.selected);
    });
    return () => {
      disposed = true;
      handle.current?.destroy();
      handle.current = null;
    };
  }, [ready]);

  useEffect(() => {
    if (view) handle.current?.setView(view);
  }, [view]);
  useEffect(() => {
    handle.current?.setMode(mode);
  }, [mode]);
  useEffect(() => {
    handle.current?.setSelected(selected);
  }, [selected]);

  return (
    <div
      ref={host}
      className="absolute inset-0 touch-none select-none overflow-hidden bg-[#6a8c4e] [-webkit-tap-highlight-color:transparent] [&_canvas]:block"
      aria-label={label}
      role="application"
    />
  );
}
