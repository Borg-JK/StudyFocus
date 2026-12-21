'use client';

import { useEffect, useRef } from 'react';

/** A world sprite (building, decoration) drawn at a whole-number scale. Decorative. */
export function SpriteImage({
  id,
  scale = 2,
  box = 48,
}: {
  id: string;
  scale?: number;
  box?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    void import('@/lib/village/art').then(({ SPRITES, renderSprite }) => {
      const canvas = ref.current;
      const def = SPRITES[id];
      if (!canvas || !def || cancelled) return;
      const img = renderSprite(def);
      const s = Math.max(1, Math.min(scale, Math.floor(box / Math.max(img.width, img.height))));
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.style.width = `${img.width * s}px`;
      canvas.style.height = `${img.height * s}px`;
      canvas.getContext('2d')!.drawImage(img, 0, 0);
    });
    return () => {
      cancelled = true;
    };
  }, [id, scale, box]);
  return (
    <span
      className="grid shrink-0 place-items-center"
      style={{ width: box, height: box }}
      aria-hidden
    >
      <canvas ref={ref} className="[image-rendering:pixelated]" />
    </span>
  );
}
