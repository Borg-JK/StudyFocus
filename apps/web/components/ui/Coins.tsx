'use client';

import NumberFlow from '@number-flow/react';
import clsx from 'clsx';
import { PixelIcon } from './PixelIcon';

/** Coin amount with a pixel coin. Animates digit changes; respects reduced motion. */
export function Coins({
  value,
  className,
  size = 'md',
  animated = true,
}: {
  value: number;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
}) {
  const shown = Math.floor(value);
  const icon = size === 'lg' ? 20 : size === 'sm' ? 12 : 14;
  return (
    <span className={clsx('inline-flex items-center gap-1.5 tabular font-semibold', className)}>
      <PixelIcon name="coin" size={icon} />
      {animated ? (
        <NumberFlow value={shown} respectMotionPreference willChange={false} />
      ) : (
        <span>{shown.toLocaleString('en-US')}</span>
      )}
      <span className="sr-only"> coins</span>
    </span>
  );
}
