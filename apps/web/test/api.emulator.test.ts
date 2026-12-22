/**
 * End-to-end tests of the API route handlers against the Firestore and Auth emulators.
 * Route handlers run in-process; Date is faked so heartbeats can be simulated minute by minute.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { cumulative, beta, type Session, type Village, type Wallet } from '@studyfocus/shared';
import { adminDb } from '@/lib/firebase/admin';
import type { ExtState } from '@/lib/server/extState';
import * as onboarding from '@/app/api/onboarding/complete/route';
import * as pair from '@/app/api/ext/pair/route';
import * as tokens from '@/app/api/ext/tokens/route';
import * as start from '@/app/api/sessions/start/route';
import * as stop from '@/app/api/sessions/stop/route';
import * as brk from '@/app/api/sessions/break/route';
import * as state from '@/app/api/ext/state/route';
import * as hb from '@/app/api/ext/heartbeat/route';
import * as viol from '@/app/api/ext/violation/route';
import * as buy from '@/app/api/leisure/buy/route';
import * as leisureSettings from '@/app/api/leisure/settings/route';
import * as usage from '@/app/api/ext/leisure-usage/route';
import * as action from '@/app/api/village/action/route';
import * as acceptFriend from '@/app/api/friends/accept/route';
import * as removeFriend from '@/app/api/friends/remove/route';
import * as gifts from '@/app/api/gifts/route';
import * as offer from '@/app/api/trades/offer/route';
import * as respond from '@/app/api/trades/respond/route';
import * as group from '@/app/api/sessions/group/route';

type Handler = (
  req: Request,
  ctx: { params: Promise<Record<string, string>> },
) => Promise<Response>;

const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const MIN = 60_000;
let clock = Date.now();

async function signUp(email: string): Promise<{ uid: string; idToken: string }> {
  const res = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'password123', returnSecureToken: true }),
    },
  );
  const data = (await res.json()) as { localId: string; idToken: string };
  return { uid: data.localId, idToken: data.idToken };
}

async function call<T = Record<string, unknown>>(
  handler: Handler,
  token: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<{ status: number; data: T }> {
  const req = new Request('http://localhost/api', {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await handler(req, { params: Promise.resolve({}) });
  return { status: res.status, data: (await res.json()) as T };
}

function advance(ms: number) {
  clock += ms;
  vi.setSystemTime(clock);
}

/** Back to real time: emulator ID tokens expire an hour after they're issued. */
function resetClock() {
  clock = Math.round(performance.timeOrigin + performance.now());
  vi.setSystemTime(clock);
}

const wallet = async (uid: string) =>
  (await adminDb().doc(`wallets/${uid}`).get()).data() as Wallet;
const village = async (uid: string) =>
  (await adminDb().doc(`villages/${uid}`).get()).data() as Village;

let alice: { uid: string; idToken: string };
let ext: string;

beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !AUTH_HOST)
    throw new Error('Run with npm run test:api');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clock);
  alice = await signUp(`alice${Math.random().toString(36).slice(2)}@test.dev`);
  await adminDb()
    .doc(`users/${alice.uid}`)
    .set({ username: 'alice', displayName: 'Alice', createdAt: new Date() });
});

afterAll(() => {
  vi.useRealTimers();
});

describe('onboarding and pairing', () => {
  it('rejects requests without a valid token', async () => {
    const res = await call(onboarding.POST, 'nope', { leisure: {} });
    expect(res.status).toBe(401);
  });

  it('creates wallet, village and stats once', async () => {
    const res = await call(onboarding.POST, alice.idToken, {
      leisure: { youtube: { blockMinutes: 30, priceCoins: 300, dailyCapMinutes: 60 } },
    });
    expect(res.status).toBe(200);
    expect(res.data.created).toBe(true);
    const again = await call(onboarding.POST, alice.idToken, { leisure: {} });
    expect(again.data.created).toBe(false);
    const w = await wallet(alice.uid);
    expect(w.coins).toBe(50);
    expect(Object.keys(w.leisure).sort()).toEqual(['instagram', 'tiktok', 'youtube']);
    const v = await village(alice.uid);
    expect(v.objects.some((o) => o.type === 'tent')).toBe(true);
  });

  it('pairs an extension and stores only the hash', async () => {
    const res = await call<{ token: string }>(pair.POST, alice.idToken, { label: 'Test Chrome' });
    expect(res.status).toBe(200);
    ext = res.data.token;
    expect(ext).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const list = await call<{ tokens: { id: string }[] }>(tokens.GET, alice.idToken);
    expect(list.data.tokens).toHaveLength(1);
    expect(list.data.tokens[0]!.id).toMatch(/^[a-f0-9]{64}$/);
    const snap = await adminDb().collection('extensionTokens').where('uid', '==', alice.uid).get();
    expect(JSON.stringify(snap.docs[0]!.data())).not.toContain(ext);
  });

  it('serves extension state to a paired token only', async () => {
    const bad = await call(state.GET, 'x'.repeat(43));
    expect(bad.status).toBe(401);
    const ok = await call<ExtState>(state.GET, ext);
    expect(ok.status).toBe(200);
    expect(ok.data.session).toBeNull();
    expect(ok.data.leisure.sites).toHaveLength(3);
    expect(ok.data.blocking.distractionSites).toContain('linkedin.com');
  });
});

describe('unlimited session through the API', () => {
  let sessionId: string;

  it('starts, and refuses a second session', async () => {
    const res = await call<{ sessionId: string }>(start.POST, alice.idToken, {
      type: 'unlimited',
      mode: { kind: 'study' },
    });
    expect(res.status).toBe(200);
    sessionId = res.data.sessionId;
    const again = await call(start.POST, alice.idToken, {
      type: 'unlimited',
      mode: { kind: 'study' },
    });
    expect(again.status).toBe(409);
  });

  it('credits heartbeats on the server clock', async () => {
    for (let i = 0; i < 30; i++) {
      advance(MIN);
      const res = await call<ExtState>(hb.POST, ext, { state: 'active' });
      expect(res.status).toBe(200);
    }
    const s = await call<ExtState>(state.GET, ext);
    expect(s.data.session?.activeSeconds).toBe(1800);
    expect(s.data.session?.coins).toBeCloseTo(cumulative(30), 0);
    expect((await wallet(alice.uid)).coins).toBeCloseTo(50 + cumulative(30), 0);
  });

  it('resets the curve on a violation', async () => {
    const res = await call<{ result: string; state: ExtState }>(viol.POST, ext, {
      url: 'https://linkedin.com',
    });
    expect(res.data.result).toBe('reset');
    expect(res.data.state.session?.curveSeconds).toBe(0);
    expect(res.data.state.session?.rate).toBe(1);
  });

  it('takes a break and stops', async () => {
    expect((await call(brk.POST, alice.idToken, { sessionId, action: 'start' })).status).toBe(200);
    // The extension keeps sending heartbeats during a break.
    let during: { data: ExtState } | null = null;
    for (let i = 0; i < 5; i++) {
      advance(MIN);
      during = await call<ExtState>(hb.POST, ext, { state: 'break' });
    }
    expect(during?.data.session?.activity).toBe('break');
    expect(during?.data.session?.activeSeconds).toBe(1800);
    expect((await call(brk.POST, alice.idToken, { sessionId, action: 'end' })).status).toBe(200);
    const res = await call<{ status: string }>(stop.POST, alice.idToken, { sessionId });
    expect(res.data.status).toBe('ended');
    expect((await wallet(alice.uid)).activeSessionId).toBeNull();
    const ledger = await adminDb()
      .collection('ledger')
      .where('uid', '==', alice.uid)
      .where('reason', '==', 'session-earn')
      .get();
    expect(ledger.size).toBeGreaterThanOrEqual(30);
  });
});

describe('fixed session through the API', () => {
  beforeAll(resetClock);
  it('fails if the extension goes quiet', async () => {
    const res = await call<{ sessionId: string }>(start.POST, alice.idToken, {
      type: 'fixed',
      plannedMinutes: 25,
      mode: { kind: 'study' },
    });
    advance(4 * MIN);
    const s = await call<ExtState>(state.GET, ext);
    expect(s.data.session).toBeNull();
    const session = (await adminDb().doc(`sessions/${res.data.sessionId}`).get()).data() as Session;
    expect(session.status).toBe('failed');
    expect(session.endReason).toBe('heartbeat-lost');
  });

  it('pays β·C(T) on completion', async () => {
    const before = (await wallet(alice.uid)).coins;
    const res = await call<{ sessionId: string }>(start.POST, alice.idToken, {
      type: 'fixed',
      plannedMinutes: 25,
      mode: { kind: 'study' },
    });
    for (let i = 0; i < 25; i++) {
      advance(MIN);
      await call(hb.POST, ext, { state: 'active' });
    }
    const session = (await adminDb().doc(`sessions/${res.data.sessionId}`).get()).data() as Session;
    expect(session.status).toBe('completed');
    expect((await wallet(alice.uid)).coins).toBeCloseTo(before + beta(25) * cumulative(25), 1);
  });

  it('rejects an out-of-range length', async () => {
    const res = await call(start.POST, alice.idToken, {
      type: 'fixed',
      plannedMinutes: 10,
      mode: { kind: 'study' },
    });
    expect(res.status).toBe(400);
  });
});

describe('activities', () => {
  beforeAll(resetClock);
  it('sends a block-list activity to the extension as Study plus its extra sites', async () => {
    await adminDb()
      .doc(`users/${alice.uid}/settings/fm_thesis`)
      .set({
        name: 'Thesis',
        category: 'work',
        rule: 'block',
        allowlist: [],
        blocklist: ['https://www.nu.nl/net-binnen', 'not a site'],
        skip: ['linkedin.com'],
        createdAtMs: 1,
      });
    const res = await call<{ sessionId: string }>(start.POST, alice.idToken, {
      type: 'unlimited',
      mode: { kind: 'focus', focusModeId: 'fm_thesis' },
    });
    expect(res.status).toBe(200);
    const s = await call<ExtState>(state.GET, ext);
    expect(s.data.session?.mode).toEqual({
      kind: 'study',
      name: 'Thesis',
      allowlist: [],
      blocklist: ['nu.nl'],
    });
    // It leaves LinkedIn open but keeps the rest of the general list.
    expect(s.data.blocking.distractionSites).not.toContain('linkedin.com');
    expect(s.data.blocking.distractionSites.length).toBeGreaterThan(0);
    await call(stop.POST, alice.idToken, { sessionId: res.data.sessionId });
  });

  it('sends a one-site activity as an allow-list', async () => {
    await adminDb()
      .doc(`users/${alice.uid}/settings/fm_overleaf`)
      .set({
        name: 'Overleaf',
        category: 'work',
        rule: 'allow',
        allowlist: ['overleaf.com'],
        blocklist: [],
        createdAtMs: 2,
      });
    const res = await call<{ sessionId: string }>(start.POST, alice.idToken, {
      type: 'unlimited',
      mode: { kind: 'focus', focusModeId: 'fm_overleaf' },
    });
    const s = await call<ExtState>(state.GET, ext);
    expect(s.data.blocking.distractionSites).toContain('linkedin.com');
    expect(s.data.session?.mode).toEqual({
      kind: 'focus',
      name: 'Overleaf',
      allowlist: ['overleaf.com'],
      blocklist: [],
    });
    await call(stop.POST, alice.idToken, { sessionId: res.data.sessionId });
  });
});

describe('leisure', () => {
  beforeAll(resetClock);
  it('refuses to buy without enough coins', async () => {
    await adminDb().doc(`wallets/${alice.uid}`).update({ coins: 100 });
    const res = await call<{ error: { message: string } }>(buy.POST, alice.idToken, {
      siteId: 'youtube',
    });
    expect(res.status).toBe(400);
    expect(res.data.error.message).toContain('300 coins');
  });

  it('buys time within the daily cap and meters usage idempotently', async () => {
    await adminDb().doc(`wallets/${alice.uid}`).update({ coins: 1000 });
    const w0 = await wallet(alice.uid);
    const first = await call(buy.POST, alice.idToken, { siteId: 'youtube' });
    expect(first.status).toBe(200);
    expect((await wallet(alice.uid)).coins).toBeCloseTo(w0.coins - 300, 2);
    const s1 = await call<ExtState>(usage.POST, ext, {
      entries: [{ id: 'batch-0001', siteId: 'youtube', seconds: 120 }],
    });
    const yt = s1.data.leisure.sites.find((x) => x.id === 'youtube')!;
    expect(yt.balanceSeconds).toBe(1680);
    expect(yt.usedSeconds).toBe(120);
    const s2 = await call<ExtState>(usage.POST, ext, {
      entries: [{ id: 'batch-0001', siteId: 'youtube', seconds: 120 }],
    });
    expect(s2.data.leisure.sites.find((x) => x.id === 'youtube')!.balanceSeconds).toBe(1680);
    // 120 s used + 1680 s held + another 1800 s block = 3600 s: exactly the 60-minute cap.
    expect((await call(buy.POST, alice.idToken, { siteId: 'youtube' })).status).toBe(200);
    expect((await call(buy.POST, alice.idToken, { siteId: 'youtube' })).status).toBe(400);
  }, 60_000);

  it('never deducts below zero', async () => {
    const s = await call<ExtState>(usage.POST, ext, {
      entries: [{ id: 'batch-0002', siteId: 'youtube', seconds: 3600 }],
    });
    expect(s.data.leisure.sites.find((x) => x.id === 'youtube')!.usedSeconds).toBe(3600);
    expect(s.data.leisure.sites.find((x) => x.id === 'youtube')!.balanceSeconds).toBe(0);
  });

  it('delays a cheaper price by 7 days and applies a stricter one now', async () => {
    const cheaper = await call(leisureSettings.POST, alice.idToken, {
      action: 'update',
      siteId: 'instagram',
      price: { blockMinutes: 15, priceCoins: 100, dailyCapMinutes: 15 },
    });
    expect(cheaper.status).toBe(200);
    let w = await wallet(alice.uid);
    expect(w.leisure.instagram!.priceCoins).toBe(300);
    expect(w.pendingChanges).toHaveLength(1);
    const stricter = await call(leisureSettings.POST, alice.idToken, {
      action: 'update',
      siteId: 'tiktok',
      price: { blockMinutes: 15, priceCoins: 500, dailyCapMinutes: 15 },
    });
    expect(stricter.status).toBe(200);
    w = await wallet(alice.uid);
    expect(w.leisure.tiktok!.priceCoins).toBe(500);
    advance(7 * 24 * 60 * MIN + MIN);
    // Any wallet write applies due changes. (The ID token has expired by now; the extension token hasn't.)
    await call(usage.POST, ext, { entries: [{ id: 'batch-0003', siteId: 'youtube', seconds: 1 }] });
    w = await wallet(alice.uid);
    expect(w.leisure.instagram!.priceCoins).toBe(100);
    expect(w.pendingChanges).toHaveLength(0);
  });
});

describe('village actions', () => {
  let carol: { uid: string; idToken: string };
  let carolExt: string;

  beforeAll(async () => {
    resetClock();
    carol = await signUp(`carol${Math.random().toString(36).slice(2)}@test.dev`);
    await adminDb()
      .doc(`users/${carol.uid}`)
      .set({ username: 'carol', displayName: 'Carol', createdAt: new Date() });
    await call(onboarding.POST, carol.idToken, { leisure: {} });
    await adminDb()
      .doc(`wallets/${carol.uid}`)
      .update({ coins: 500, tools: ['axe'] });
    carolExt = (await call<{ token: string }>(pair.POST, carol.idToken, { label: 'Carol' })).data
      .token;
  });

  it('starts a gather job, charges coins and writes the ledger', async () => {
    const tree = (await village(carol.uid)).objects.find((o) => o.type === 'tree')!;
    const res = await call(action.POST, carol.idToken, { type: 'gather', objectId: tree.id });
    expect(res.status).toBe(200);
    expect((await wallet(carol.uid)).coins).toBe(497);
    const v = await village(carol.uid);
    expect(v.jobs).toHaveLength(1);
    expect(v.jobs[0]!.startedInSessionId).toBeNull();
    const ledger = await adminDb().collection('ledger').where('uid', '==', carol.uid).get();
    expect(ledger.docs.map((d) => d.get('reason'))).toContain('action');
  });

  it('rejects bad input and actions it cannot do', async () => {
    const bad = await call(action.POST, carol.idToken, { type: 'teleport' });
    expect(bad.status).toBe(400);
    const rock = (await village(carol.uid)).objects.find((o) => o.type === 'rock')!;
    const noTool = await call<{ error: { code: string } }>(action.POST, carol.idToken, {
      type: 'gather',
      objectId: rock.id,
    });
    expect(noTool.status).toBe(409);
    expect(noTool.data.error.code).toBe('cannot_afford');
  });

  it('destroys jobs started in a fixed session that fails', async () => {
    const started = await call<{ sessionId: string }>(start.POST, carol.idToken, {
      type: 'fixed',
      plannedMinutes: 25,
      mode: { kind: 'study' },
    });
    expect(started.status).toBe(200);
    const trees = (await village(carol.uid)).objects.filter((o) => o.type === 'tree');
    await call(action.POST, carol.idToken, { type: 'gather', objectId: trees[1]!.id });
    let v = await village(carol.uid);
    expect(v.jobs.find((j) => j.objectId === trees[1]!.id)!.startedInSessionId).toBe(
      started.data.sessionId,
    );
    // The extension goes quiet for longer than the heartbeat timeout: the session fails.
    advance(5 * MIN);
    await call(state.GET, carolExt);
    v = await village(carol.uid);
    expect(v.jobs.some((j) => j.objectId === trees[1]!.id)).toBe(false);
    expect(v.jobs).toHaveLength(1);
    expect((await wallet(carol.uid)).coins).toBe(494);
  });

  it('finishes chopping a tree after an hour of study, not before', async () => {
    resetClock();
    const v0 = await village(carol.uid);
    const job = v0.jobs[0]!;
    expect(job.unit).toBe('minutes');
    expect(job.effortRequired).toBe(60);
    const s = await call<{ sessionId: string }>(start.POST, carol.idToken, {
      type: 'unlimited',
      mode: { kind: 'study' },
    });
    for (let i = 0; i < 59; i++) {
      advance(MIN);
      await call(hb.POST, carolExt, { state: 'active' });
    }
    expect((await village(carol.uid)).jobs.some((j) => j.id === job.id)).toBe(true);
    advance(MIN);
    await call(hb.POST, carolExt, { state: 'active' });
    expect((await village(carol.uid)).jobs.some((j) => j.id === job.id)).toBe(false);
    expect((await wallet(carol.uid)).inventory.wood).toBe(3);
    // An hour on the fake clock outlives the ID token, so go back before stopping.
    resetClock();
    const stopped = await call(stop.POST, carol.idToken, { sessionId: s.data.sessionId });
    expect(stopped.status).toBe(200);
  });

  it('converts a gather job from before minutes when the village is next saved', async () => {
    resetClock();
    const v0 = await village(carol.uid);
    const bush = v0.objects.find(
      (o) => o.type === 'bush' && !v0.jobs.some((j) => j.objectId === o.id),
    )!;
    const legacy = {
      id: 'legacy-bush',
      kind: 'gather',
      refId: 'bush',
      objectId: bush.id,
      effortDone: 0,
      effortRequired: 5,
      coinsSpent: 0,
      startedAtMs: Date.now(),
      startedInSessionId: null,
      usesSlot: false,
    };
    await adminDb()
      .doc(`villages/${carol.uid}`)
      .update({ jobs: [...v0.jobs, legacy] });
    const s = await call<{ sessionId: string }>(start.POST, carol.idToken, {
      type: 'unlimited',
      mode: { kind: 'study' },
    });
    expect(s.status).toBe(200);
    advance(MIN);
    await call(hb.POST, carolExt, { state: 'active' });
    const job = (await village(carol.uid)).jobs.find((j) => j.id === 'legacy-bush')!;
    expect(job).toMatchObject({ unit: 'minutes', effortRequired: 30 });
    expect(job.effortDone).toBeCloseTo(1, 1);
    await call(stop.POST, carol.idToken, { sessionId: s.data.sessionId });
  });
});

describe('friends, gifts, sales and group sessions', () => {
  let dave: { uid: string; idToken: string };
  let erin: { uid: string; idToken: string };

  async function person(name: string) {
    const p = await signUp(`${name}${Math.random().toString(36).slice(2)}@test.dev`);
    await adminDb()
      .doc(`users/${p.uid}`)
      .set({ username: name, displayName: name, createdAt: new Date() });
    await call(onboarding.POST, p.idToken, { leisure: {} });
    return p;
  }

  beforeAll(async () => {
    resetClock();
    dave = await person('dave');
    erin = await person('erin');
  });

  it('only friends can trade; accepting a request makes them friends', async () => {
    const early = await call(gifts.POST, dave.idToken, { to: erin.uid, coins: 5 });
    expect(early.status).toBe(403);
    const missing = await call(acceptFriend.POST, erin.idToken, { from: dave.uid });
    expect(missing.status).toBe(404);
    await adminDb()
      .doc(`friendRequests/${dave.uid}_${erin.uid}`)
      .set({ from: dave.uid, to: erin.uid, status: 'pending', createdAt: new Date() });
    const ok = await call(acceptFriend.POST, erin.idToken, { from: dave.uid });
    expect(ok.status).toBe(200);
    expect((await adminDb().doc(`users/${dave.uid}/friends/${erin.uid}`).get()).exists).toBe(true);
    expect((await adminDb().doc(`users/${erin.uid}/friends/${dave.uid}`).get()).exists).toBe(true);
    expect((await adminDb().doc(`friendRequests/${dave.uid}_${erin.uid}`).get()).exists).toBe(
      false,
    );
  });

  it('sends a gift and logs it on both sides', async () => {
    await adminDb().doc(`wallets/${dave.uid}`).update({ 'inventory.wood': 10 });
    const res = await call(gifts.POST, dave.idToken, {
      to: erin.uid,
      coins: 20,
      items: { wood: 4 },
    });
    expect(res.status).toBe(200);
    expect((await wallet(dave.uid)).coins).toBe(30);
    const e = await wallet(erin.uid);
    expect(e.coins).toBe(70);
    expect(e.inventory.wood).toBe(4);
    const trades = await adminDb().collection('trades').where('from', '==', dave.uid).get();
    expect(trades.docs[0]!.get('kind')).toBe('gift');
    const ledger = await adminDb().collection('ledger').where('uid', '==', erin.uid).get();
    expect(ledger.docs.some((d) => d.get('reason') === 'gift-received')).toBe(true);
  });

  it('holds goods on offer and swaps them for coins on accept', async () => {
    await adminDb().doc(`wallets/${dave.uid}`).update({ 'inventory.chair': 2 });
    const res = await call<{ tradeId: string }>(offer.POST, dave.idToken, {
      to: erin.uid,
      items: { chair: 2 },
      priceCoins: 25,
    });
    expect(res.status).toBe(200);
    expect((await wallet(dave.uid)).inventory.chair ?? 0).toBe(0);
    const wrong = await call(respond.POST, dave.idToken, {
      tradeId: res.data.tradeId,
      action: 'accept',
    });
    expect(wrong.status).toBe(403);
    const ok = await call(respond.POST, erin.idToken, {
      tradeId: res.data.tradeId,
      action: 'accept',
    });
    expect(ok.status).toBe(200);
    expect((await wallet(erin.uid)).inventory.chair).toBe(2);
    expect((await wallet(erin.uid)).coins).toBe(45);
    expect((await wallet(dave.uid)).coins).toBe(55);
    const again = await call(respond.POST, erin.idToken, {
      tradeId: res.data.tradeId,
      action: 'accept',
    });
    expect(again.status).toBe(409);
  });

  it('runs a group lobby: starts when everyone is ready', async () => {
    const created = await call<{ sessionId: string }>(group.POST, dave.idToken, {
      action: 'create',
      plannedMinutes: 30,
      invite: [erin.uid],
    });
    expect(created.status).toBe(200);
    const id = created.data.sessionId;
    let s = (await adminDb().doc(`sessions/${id}`).get()).data() as Session;
    expect(s.status).toBe('lobby');
    expect((await wallet(erin.uid)).activeSessionId).toBe(id);
    await call(group.POST, erin.idToken, { action: 'ready', sessionId: id, ready: true });
    s = (await adminDb().doc(`sessions/${id}`).get()).data() as Session;
    expect(s.status).toBe('active');
    expect(s.group).toBe(true);
  });

  it('unfriends on both sides', async () => {
    await call(removeFriend.POST, dave.idToken, { uid: erin.uid });
    expect((await adminDb().doc(`users/${erin.uid}/friends/${dave.uid}`).get()).exists).toBe(false);
  });
});
