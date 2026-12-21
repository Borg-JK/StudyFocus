'use client';

import Link from 'next/link';
import { useApp } from '@/lib/client/store';

/** Small header indicator while a session is running or waiting in a lobby. */
export function SessionPill() {
  const session = useApp((s) => s.activeSession);
  if (!session || (session.status !== 'active' && session.status !== 'lobby')) return null;
  const label =
    session.status === 'lobby' ? 'Lobby' : session.type === 'fixed' ? 'Fixed session' : 'Studying';
  return (
    <Link
      href="/session"
      className="hidden items-center gap-2 rounded-full bg-moss-soft px-3 py-1 text-[13px] font-semibold text-moss sm:inline-flex"
    >
      <span className="size-2 rounded-full bg-moss" aria-hidden />
      {label}
    </Link>
  );
}
