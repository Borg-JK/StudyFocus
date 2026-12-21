import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONTENT_INDEX as idx,
  addStudyTime,
  beta,
  createSession,
  createVillage,
  cumulative,
  endBreak,
  groupBeta,
  heartbeat,
  memberRate,
  settle,
  startBreak,
  stop,
  violation,
  setReady,
  type Job,
  type MemberWorld,
  type Session,
  type SessionMode,
  type SessionType,
  type Stats,
  type Wallet,
  type World,
} from '../src';

const T0 = Date.UTC(2026, 11, 21, 9, 0); // 10:00 in Amsterdam
const MIN = 60_000;

function wallet(uid: string): Wallet {
  return {
    uid,
    coins: 50,
    inventory: {},
    tools: [],
    builderSlots: 1,
    leisure: {},
    leisureBalances: {},
    pendingChanges: [],
    counters: {},
    questsClaimed: {},
    activeSessionId: null,
    onboardedAtMs: 0,
    updatedAtMs: 0,
  };
}

function stats(uid: string): Stats {
  return {
    uid,
    days: {},
    weeks: {},
    totalMinutes: 0,
    streak: 0,
    lastStudyDay: null,
    updatedAtMs: 0,
  };
}

function memberWorld(uid: string): MemberWorld {
  return {
    uid,
    wallet: wallet(uid),
    village: createVillage(uid, 1, 0),
    stats: stats(uid),
    timezone: 'Europe/Amsterdam',
  };
}

function makeWorld(opts: {
  type: SessionType;
  planned?: number;
  mode?: SessionMode;
  uids?: string[];
  group?: boolean;
}): World {
  const uids = opts.uids ?? ['alice'];
  const session = createSession({
    id: 's1',
    hostUid: uids[0]!,
    participants: uids,
    group: opts.group ?? false,
    type: opts.type,
    mode: opts.mode ?? { kind: 'study' },
    plannedMinutes: opts.planned ?? null,
    nowMs: T0,
    idx,
  }) as Session;
  const members: Record<string, MemberWorld> = {};
  for (const uid of uids) {
    members[uid] = memberWorld(uid);
    members[uid].wallet.activeSessionId = 's1';
  }
  return { session, members, nowMs: T0, idx, ledger: [] };
}

/** Sends one heartbeat per minute for `minutes` minutes. */
function run(
  world: World,
  minutes: number,
  activity: 'active' | 'idle' | 'break' = 'active',
  uids?: string[],
) {
  for (let i = 0; i < minutes; i++) {
    world.nowMs += MIN;
    for (const uid of uids ?? world.session.participants) heartbeat(world, uid, activity);
  }
}

function job(partial: Partial<Job> & Pick<Job, 'id' | 'kind' | 'refId'>): Job {
  return {
    effortDone: 0,
    effortRequired: 100,
    coinsSpent: 0,
    startedAtMs: T0 - MIN,
    startedInSessionId: null,
    usesSlot: partial.kind === 'build',
    ...partial,
  };
}

describe('unlimited sessions', () => {
  it('earns C(T) over an hour of heartbeats', () => {
    const w = makeWorld({ type: 'unlimited' });
    run(w, 60);
    const m = w.session.members.alice!;
    expect(m.activeSeconds).toBe(3600);
    expect(m.coins).toBeCloseTo(cumulative(60), 0);
    expect(w.members.alice!.wallet.coins).toBeCloseTo(50 + cumulative(60), 0);
    expect(w.ledger.filter((l) => l.reason === 'session-earn')).toHaveLength(60);
  });

  it('credits at most 70 seconds per heartbeat', () => {
    const w = makeWorld({ type: 'unlimited' });
    w.nowMs += 150_000;
    heartbeat(w, 'alice', 'active');
    expect(w.session.members.alice!.activeSeconds).toBe(70);
  });

  it('applies the hobby multiplier', () => {
    const w = makeWorld({
      type: 'unlimited',
      mode: { kind: 'focus', focusModeId: 'fm_1', name: 'Chess', category: 'hobby', allowlist: [] },
    });
    run(w, 60);
    expect(w.session.members.alice!.coins).toBeCloseTo(cumulative(60) * 0.2, 0);
  });

  it('resets the curve on a violation but keeps coins', () => {
    const w = makeWorld({ type: 'unlimited' });
    run(w, 30);
    const before = w.members.alice!.wallet.coins;
    expect(violation(w, 'alice')).toBe('reset');
    expect(w.session.members.alice!.curveSeconds).toBe(0);
    expect(memberRate(w.session, w.session.members.alice!)).toBe(1);
    expect(w.members.alice!.wallet.coins).toBe(before);
    expect(w.session.status).toBe('active');
  });

  it('pays nothing for idle time and ends after 30 idle minutes', () => {
    const w = makeWorld({ type: 'unlimited' });
    run(w, 10);
    const coins = w.members.alice!.wallet.coins;
    run(w, 30, 'idle');
    expect(w.members.alice!.wallet.coins).toBe(coins);
    expect(w.session.status).toBe('active');
    run(w, 1, 'idle');
    expect(w.session.status).toBe('ended');
    expect(w.session.endReason).toBe('idle-limit');
    expect(w.members.alice!.wallet.activeSessionId).toBeNull();
  });

  it('ends at the last heartbeat when heartbeats stop', () => {
    const w = makeWorld({ type: 'unlimited' });
    run(w, 5);
    const last = w.nowMs;
    w.nowMs += 4 * MIN;
    settle(w);
    expect(w.session.status).toBe('ended');
    expect(w.session.endReason).toBe('heartbeat-lost');
    expect(w.session.endedAtMs).toBe(last);
  });

  it('stops normally', () => {
    const w = makeWorld({ type: 'unlimited' });
    run(w, 5);
    w.nowMs += 30_000;
    stop(w, 'alice');
    expect(w.session.status).toBe('ended');
    expect(w.session.members.alice!.activeSeconds).toBe(330);
  });

  it('puts effort into jobs, builds only up to the slot count', () => {
    const w = makeWorld({ type: 'unlimited' });
    const v = w.members.alice!.village;
    v.objects.push({ id: 'b1', type: 'workshop', kind: 'building', x: 0, y: 0, built: false });
    v.objects.push({ id: 'b2', type: 'well', kind: 'building', x: 3, y: 0, built: false });
    v.jobs.push(
      job({
        id: 'j1',
        kind: 'build',
        refId: 'workshop',
        objectId: 'b1',
        effortRequired: 20,
        startedAtMs: T0 - 2 * MIN,
      }),
    );
    v.jobs.push(
      job({
        id: 'j2',
        kind: 'build',
        refId: 'well',
        objectId: 'b2',
        effortRequired: 20,
        startedAtMs: T0 - MIN,
      }),
    );
    // The curve starts at 1 effort per minute: 25 minutes give C(25) ≈ 33.
    run(w, 25);
    expect(v.jobs.find((j) => j.id === 'j1')).toBeUndefined();
    expect(v.objects.find((o) => o.id === 'b1')?.built).toBe(true);
    expect(w.members.alice!.wallet.counters['build:workshop']).toBe(1);
    // The second build only starts once the first one is done.
    const j2 = v.jobs.find((j) => j.id === 'j2')!;
    expect(j2.effortDone).toBeGreaterThan(0);
    expect(j2.effortDone).toBeLessThan(20);
  });

  it('gathers resources when a gather job completes', () => {
    const w = makeWorld({ type: 'unlimited' });
    const v = w.members.alice!.village;
    const tree = v.objects.find((o) => o.type === 'tree')!;
    v.jobs.push(
      job({ id: 'g1', kind: 'gather', refId: 'tree', objectId: tree.id, effortRequired: 8 }),
    );
    run(w, 10);
    expect(w.members.alice!.wallet.inventory.wood).toBe(3);
    expect(v.objects.find((o) => o.id === tree.id)).toBeUndefined();
    expect(w.members.alice!.wallet.counters.chop).toBe(1);
  });
});

describe('fixed sessions', () => {
  it('pays β(T)·C(T) on completion and nothing before', () => {
    const w = makeWorld({ type: 'fixed', planned: 30 });
    run(w, 29);
    expect(w.members.alice!.wallet.coins).toBe(50);
    expect(w.session.members.alice!.coins).toBeGreaterThan(0);
    run(w, 1);
    expect(w.session.status).toBe('completed');
    const payout = beta(30) * cumulative(30);
    expect(w.members.alice!.wallet.coins).toBeCloseTo(50 + payout, 1);
    expect(w.members.alice!.wallet.counters.fixedCompleted).toBe(1);
  });

  it('holds effort in escrow and releases it on completion', () => {
    const w = makeWorld({ type: 'fixed', planned: 25 });
    const v = w.members.alice!.village;
    v.objects.push({ id: 'b1', type: 'workshop', kind: 'building', x: 0, y: 0, built: false });
    v.jobs.push(
      job({ id: 'j1', kind: 'build', refId: 'workshop', objectId: 'b1', effortRequired: 20 }),
    );
    run(w, 24);
    expect(v.jobs[0]!.effortDone).toBe(0);
    expect(w.session.members.alice!.escrowEffort.j1).toBe(20);
    run(w, 1);
    expect(w.session.status).toBe('completed');
    expect(v.jobs).toHaveLength(0);
    expect(v.objects.find((o) => o.id === 'b1')?.built).toBe(true);
  });

  it('fails on a single violation, reverting progress and destroying new jobs', () => {
    const w = makeWorld({ type: 'fixed', planned: 60 });
    const v = w.members.alice!.village;
    const tent = v.objects.find((o) => o.type === 'tent')!;
    // Started before the session: survives with its old progress.
    v.objects.push({ id: 'b1', type: 'workshop', kind: 'building', x: 0, y: 0, built: false });
    v.jobs.push(
      job({
        id: 'old',
        kind: 'build',
        refId: 'workshop',
        objectId: 'b1',
        effortDone: 5,
        effortRequired: 200,
      }),
    );
    // Started during the session: an upgrade of the tent, and a crop.
    tent.type = 'hut';
    tent.built = false;
    v.jobs.push(
      job({
        id: 'new',
        kind: 'build',
        refId: 'hut',
        objectId: tent.id,
        effortRequired: 240,
        coinsSpent: 120,
        startedAtMs: T0 + MIN,
        startedInSessionId: 's1',
        replaced: { type: 'tent' },
      }),
    );
    w.members.alice!.wallet.builderSlots = 2;
    run(w, 20);
    expect(violation(w, 'alice')).toBe('failed');
    expect(w.session.status).toBe('failed');
    expect(w.session.endReason).toBe('violation');
    expect(w.members.alice!.wallet.coins).toBe(50);
    expect(v.jobs.map((j) => j.id)).toEqual(['old']);
    expect(v.jobs[0]!.effortDone).toBe(5);
    expect(tent.type).toBe('tent');
    expect(tent.built).toBe(true);
    expect(w.ledger.at(-1)?.reason).toBe('session-failed');
  });

  it('fails when quitting early', () => {
    const w = makeWorld({ type: 'fixed', planned: 30 });
    run(w, 10);
    stop(w, 'alice');
    expect(w.session.status).toBe('failed');
    expect(w.session.endReason).toBe('quit-early');
  });

  it('fails when heartbeats stop', () => {
    const w = makeWorld({ type: 'fixed', planned: 30 });
    run(w, 10);
    w.nowMs += 3 * MIN + 1000;
    settle(w);
    expect(w.session.status).toBe('failed');
    expect(w.session.endReason).toBe('heartbeat-lost');
  });

  it('moves the end back by idle time and fails past 30 idle minutes', () => {
    const w = makeWorld({ type: 'fixed', planned: 60 });
    const end = w.session.members.alice!.endsAtMs!;
    run(w, 10);
    run(w, 10, 'idle');
    expect(w.session.members.alice!.endsAtMs).toBe(end + 10 * MIN);
    run(w, 21, 'idle');
    expect(w.session.status).toBe('failed');
    expect(w.session.endReason).toBe('idle-limit');
  });

  it('rejects lengths outside 25–240 minutes', () => {
    expect(() => makeWorld({ type: 'fixed', planned: 20 })).toThrow();
    expect(() => makeWorld({ type: 'fixed', planned: 241 })).toThrow();
  });
});

describe('breaks', () => {
  it('pauses earning during a break and resumes after', () => {
    const w = makeWorld({ type: 'unlimited' });
    run(w, 10);
    const coins = w.members.alice!.wallet.coins;
    startBreak(w, 'alice');
    run(w, 5, 'break');
    expect(w.members.alice!.wallet.coins).toBe(coins);
    expect(w.session.members.alice!.breakSeconds).toBe(300);
    endBreak(w, 'alice');
    run(w, 1);
    expect(w.members.alice!.wallet.coins).toBeGreaterThan(coins);
  });

  it('ends a break automatically after 15 minutes', () => {
    const w = makeWorld({ type: 'fixed', planned: 60 });
    run(w, 5);
    const end = w.session.members.alice!.endsAtMs!;
    startBreak(w, 'alice');
    run(w, 16, 'break');
    const m = w.session.members.alice!;
    expect(m.breakStartedMs).toBeNull();
    expect(m.breakSeconds).toBe(900);
    // The minute after the break counts as idle because the extension still said "break".
    expect(m.endsAtMs).toBe(end + 16 * MIN);
  });

  it('does not allow two breaks at once', () => {
    const w = makeWorld({ type: 'unlimited' });
    startBreak(w, 'alice');
    expect(() => startBreak(w, 'alice')).toThrow();
  });
});

describe('group sessions', () => {
  function startGroup(planned = 30) {
    const w = makeWorld({ type: 'fixed', planned, uids: ['alice', 'bob'], group: true });
    expect(w.session.status).toBe('lobby');
    setReady(w, 'bob', true);
    expect(w.session.status).toBe('active');
    return w;
  }

  it('starts when everyone is ready and pays β + 0.2', () => {
    const w = startGroup(30);
    run(w, 30);
    expect(w.session.status).toBe('completed');
    const payout = groupBeta(30) * cumulative(30);
    expect(w.members.alice!.wallet.coins).toBeCloseTo(50 + payout, 1);
    expect(w.members.bob!.wallet.coins).toBeCloseTo(50 + payout, 1);
  });

  it('fails everyone when one member fails', () => {
    const w = startGroup(30);
    const bobVillage = w.members.bob!.village;
    bobVillage.objects.push({ id: 'b1', type: 'well', kind: 'building', x: 0, y: 0, built: false });
    bobVillage.jobs.push(
      job({
        id: 'jb',
        kind: 'build',
        refId: 'well',
        objectId: 'b1',
        effortRequired: 120,
        startedInSessionId: 's1',
      }),
    );
    run(w, 10);
    violation(w, 'alice');
    expect(w.session.status).toBe('failed');
    expect(w.session.failedBy).toBe('alice');
    expect(bobVillage.jobs).toHaveLength(0);
    expect(w.members.bob!.wallet.activeSessionId).toBeNull();
  });

  it('waits for the slower member before paying out', () => {
    const w = startGroup(30);
    startBreak(w, 'bob');
    run(w, 30);
    expect(w.session.members.alice!.done).toBe(true);
    expect(w.session.status).toBe('active');
    endBreak(w, 'bob');
    run(w, 30, 'active', ['alice', 'bob']);
    expect(w.session.status).toBe('completed');
  });
});

describe('stats', () => {
  it('buckets by study day and keeps a streak', () => {
    const s: Stats = {
      uid: 'a',
      days: {},
      weeks: {},
      totalMinutes: 0,
      streak: 0,
      lastStudyDay: null,
      updatedAtMs: 0,
    };
    addStudyTime(s, 600, Date.UTC(2026, 11, 20, 12), 'Europe/Amsterdam');
    addStudyTime(s, 600, Date.UTC(2026, 11, 21, 2), 'Europe/Amsterdam'); // 03:00 local → still the 20th
    expect(s.days['2026-12-20']).toBe(20);
    expect(s.streak).toBe(1);
    addStudyTime(s, 60, Date.UTC(2026, 11, 21, 12), 'Europe/Amsterdam');
    expect(s.streak).toBe(2);
    expect(s.weeks['2026-W51']).toBe(20);
    expect(s.weeks['2026-W52']).toBe(1);
  });
});
