import Link from 'next/link';
import { PixelIcon } from './PixelIcon';

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 text-ink">
      <PixelIcon name="sprout" size={22} />
      <span className="font-display text-[22px] leading-none tracking-tight">StudyFocus</span>
    </Link>
  );
}
