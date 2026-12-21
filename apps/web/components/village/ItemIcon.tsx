'use client';

import clsx from 'clsx';
import { useEffect, useRef } from 'react';
import { nameOf } from '@studyfocus/shared';

/** A pixel-art item or tool icon, drawn once into a 16×16 canvas and scaled up crisply. */
export function ItemIcon({
  id,
  size = 32,
  className,
  label,
}: {
  id: string;
  size?: number;
  className?: string;
  /** Accessible name; defaults to the item's name. Pass '' for a decorative icon. */
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    void import('@/lib/village/art').then(({ renderIcon }) => {
      const ctx = ref.current?.getContext('2d');
      if (!ctx || cancelled) return;
      ctx.clearRect(0, 0, 16, 16);
      ctx.drawImage(renderIcon(id), 0, 0);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);
  const name = label ?? nameOf(id);
  return (
    <canvas
      ref={ref}
      width={16}
      height={16}
      role={name ? 'img' : undefined}
      aria-label={name || undefined}
      aria-hidden={name ? undefined : true}
      className={clsx('shrink-0 [image-rendering:pixelated]', className)}
      style={{ width: size, height: size }}
    />
  );
}
