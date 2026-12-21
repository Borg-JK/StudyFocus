'use client';

import { Menu } from '@base-ui/react/menu';
import clsx from 'clsx';
import {
  Coins as CoinsIcon,
  Hammer,
  History,
  House,
  MoreHorizontal,
  ScrollText,
  Settings,
  Timer,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Coins } from './ui/Coins';
import { Logo } from './ui/Logo';
import { SessionPill } from './SessionPill';
import { useApp } from '@/lib/client/store';
import { signOutUser } from '@/lib/client/auth';

const NAV = [
  { href: '/village', label: 'Village', icon: House },
  { href: '/session', label: 'Session', icon: Timer },
  { href: '/shop', label: 'Bank', icon: CoinsIcon },
  { href: '/crafting', label: 'Crafting', icon: Hammer },
  { href: '/quests', label: 'Quests', icon: ScrollText },
  { href: '/friends', label: 'Friends', icon: Users },
  { href: '/history', label: 'History', icon: History },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

const MOBILE_MAIN = ['/village', '/session', '/shop', '/friends'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const coins = useApp((s) => s.wallet?.coins ?? 0);
  const profile = useApp((s) => s.profile);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // The village (and visiting a friend's) fills the screen below the header.
  const bleed = pathname === '/village' || pathname.startsWith('/friends/visit');

  return (
    <div
      className={clsx(
        'pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-0',
        bleed ? 'flex h-dvh flex-col' : 'min-h-dvh',
      )}
    >
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Logo href="/village" />
          <nav className="ml-4 hidden items-center gap-0.5 lg:flex" aria-label="Main">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={clsx(
                  'rounded-lg px-2.5 py-1.5 text-[14px] transition-colors duration-150',
                  isActive(item.href)
                    ? 'bg-paper-2 font-semibold text-ink'
                    : 'text-ink-2 hover:text-ink',
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <SessionPill />
            <Coins value={coins} className="text-[15px]" />
            <Menu.Root>
              <Menu.Trigger
                className="grid size-8 place-items-center overflow-hidden rounded-full border border-line-2 bg-card text-sm font-semibold"
                aria-label="Account"
              >
                {profile?.photoURL ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.photoURL}
                    alt=""
                    className="size-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  (profile?.displayName?.[0] ?? '?').toUpperCase()
                )}
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner sideOffset={8} align="end" className="z-50">
                  <Menu.Popup className="menu-popup">
                    <div className="px-3 py-2">
                      <p className="font-semibold">{profile?.displayName}</p>
                      <p className="hint">@{profile?.username}</p>
                    </div>
                    <Menu.Separator className="my-1 h-px bg-line" />
                    <Menu.Item className="menu-item" render={<Link href="/settings" />}>
                      Settings
                    </Menu.Item>
                    <Menu.Item className="menu-item" onClick={() => void signOutUser()}>
                      Sign out
                    </Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </div>
        </div>
        <nav
          className="mx-auto hidden max-w-6xl gap-0.5 overflow-x-auto px-4 pb-2 md:flex lg:hidden"
          aria-label="Main"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                'shrink-0 rounded-lg px-2.5 py-1.5 text-[14px]',
                isActive(item.href) ? 'bg-paper-2 font-semibold text-ink' : 'text-ink-2',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </header>

      {bleed ? (
        <main className="relative min-h-0 flex-1">{children}</main>
      ) : (
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      )}

      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        aria-label="Main"
      >
        <div className="grid h-[4.25rem] grid-cols-5">
          {NAV.filter((n) => MOBILE_MAIN.includes(n.href)).map((item) => (
            <TabLink
              key={item.href}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={isActive(item.href)}
            />
          ))}
          <Menu.Root>
            <Menu.Trigger
              className={clsx(
                'flex flex-col items-center justify-center gap-1 text-[11px]',
                NAV.some((n) => !MOBILE_MAIN.includes(n.href) && isActive(n.href))
                  ? 'text-moss'
                  : 'text-ink-3',
              )}
            >
              <MoreHorizontal size={22} strokeWidth={1.75} />
              More
            </Menu.Trigger>
            <Menu.Portal>
              <Menu.Positioner side="top" sideOffset={8} align="end" className="z-50">
                <Menu.Popup className="menu-popup mr-2">
                  {NAV.filter((n) => !MOBILE_MAIN.includes(n.href)).map((item) => (
                    <Menu.Item
                      key={item.href}
                      className="menu-item"
                      render={<Link href={item.href} />}
                    >
                      <item.icon size={16} strokeWidth={1.75} />
                      {item.label}
                    </Menu.Item>
                  ))}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        </div>
      </nav>
    </div>
  );
}

function TabLink({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      className={clsx(
        'flex flex-col items-center justify-center gap-1 text-[11px]',
        active ? 'text-moss' : 'text-ink-3',
      )}
      aria-current={active ? 'page' : undefined}
    >
      <Icon size={22} strokeWidth={active ? 2.25 : 1.75} />
      {label}
    </Link>
  );
}
