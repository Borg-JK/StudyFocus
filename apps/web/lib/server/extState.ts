import 'server-only';
import {
  expectedPayout,
  memberRate,
  rollBalance,
  studyDay,
  usableSecondsToday,
  type ExtState,
  type Session,
  type Wallet,
} from '@studyfocus/shared';
import { refs } from './db';
import { getSettings, maintainWallet } from './wallet';

export type { ExtState };

export async function buildExtState(
  uid: string,
  sessionOverride?: Session | null,
): Promise<ExtState> {
  const now = Date.now();
  const [walletSnap, userSnap, settings] = await Promise.all([
    refs.wallet(uid).get(),
    refs.user(uid).get(),
    getSettings(null, uid),
  ]);
  const wallet = walletSnap.data() as Wallet | undefined;
  if (wallet) {
    wallet.pendingChanges ??= [];
    maintainWallet(wallet, now);
  }

  let session: Session | null = sessionOverride === undefined ? null : sessionOverride;
  if (sessionOverride === undefined && wallet?.activeSessionId) {
    const snap = await refs.session(wallet.activeSessionId).get();
    if (snap.exists) session = { ...(snap.data() as Session), id: snap.id };
  }
  const me = session?.members[uid];

  const day = studyDay(now, settings.timezone);
  const sites = Object.values(wallet?.leisure ?? {}).map((site) => {
    const bal = rollBalance(wallet?.leisureBalances?.[site.id], day);
    return {
      id: site.id,
      label: site.label,
      domains: site.domains,
      balanceSeconds: Math.max(0, Math.floor(bal.balanceSeconds)),
      usedSeconds: Math.floor(bal.usedSeconds),
      dailyCapMinutes: site.dailyCapMinutes,
      usableSeconds: Math.floor(usableSecondsToday(site, bal)),
    };
  });

  // A block-list activity can leave some of the Study list open.
  const skip =
    session?.status === 'active' && session.mode.kind === 'focus' && session.mode.rule === 'block'
      ? new Set(session.mode.skip ?? [])
      : null;
  const distractionSites = skip
    ? settings.distractionSites.filter((d) => !skip.has(d))
    : settings.distractionSites;

  return {
    serverNowMs: now,
    user: { username: (userSnap.get('username') as string | undefined) ?? null },
    session:
      session && me && (session.status === 'active' || session.status === 'lobby')
        ? {
            id: session.id,
            status: session.status,
            type: session.type,
            group: session.group,
            mode:
              session.mode.kind === 'study'
                ? { kind: 'study', name: 'Study', allowlist: [], blocklist: [] }
                : session.mode.rule === 'block'
                  ? {
                      kind: 'study',
                      name: session.mode.name,
                      allowlist: [],
                      blocklist: session.mode.blocklist ?? [],
                    }
                  : {
                      kind: 'focus',
                      name: session.mode.name,
                      allowlist: session.mode.allowlist,
                      blocklist: [],
                    },
            plannedMinutes: session.plannedMinutes,
            startedAtMs: session.startedAtMs,
            activity: me.activity,
            breakStartedMs: me.breakStartedMs,
            activeSeconds: me.activeSeconds,
            curveSeconds: me.curveSeconds,
            idleSeconds: me.idleSeconds,
            coins: me.coins,
            rate: memberRate(session, me),
            endsAtMs: me.endsAtMs,
            done: me.done,
            expectedPayout: expectedPayout(session),
          }
        : null,
    blocking: {
      distractionSites,
      youtube: settings.youtubeAllowlist,
    },
    leisure: { day, sites },
  };
}
