import { describe, expect, it } from 'vitest';
import {
  ActionError,
  DEFAULT_CONTENT_INDEX as idx,
  activeJobs,
  applyAction,
  applyEffort,
  createVillage,
  nextPlotCost,
  placementProblem,
  rollbackSessionJobs,
  type ActionContext,
  type LedgerDraft,
  type MemberWorld,
  type VillageAction,
  type Wallet,
  upgradeLegacyGather,
  escrowEffort,
  newMember,
} from '../src';

const NOW = Date.UTC(2026, 11, 21, 9, 0);

function member(overrides: Partial<Wallet> = {}): MemberWorld {
  return {
    uid: 'alice',
    wallet: {
      uid: 'alice',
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
      onboardedAtMs: NOW,
      updatedAtMs: NOW,
      ...overrides,
    },
    village: createVillage('alice', 42, NOW),
    stats: {
      uid: 'alice',
      days: {},
      weeks: {},
      totalMinutes: 0,
      streak: 0,
      lastStudyDay: null,
      updatedAtMs: NOW,
    },
    timezone: 'Europe/Amsterdam',
  };
}

let counter = 0;
function ctx(fixedSessionId: string | null = null): ActionContext {
  return { idx, nowMs: NOW + counter++, fixedSessionId, newId: (p) => `${p}${++counter}` };
}

function act(mw: MemberWorld, action: VillageAction, c = ctx()) {
  return applyAction(mw, action, c);
}

function code(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (err) {
    if (err instanceof ActionError) return err.code;
    throw err;
  }
}

function effort(mw: MemberWorld, amount: number) {
  const ledger: LedgerDraft[] = [];
  applyEffort(mw, amount, idx, ledger, null);
  return ledger;
}

/** Study minutes with no effort, which is what moves gathering. */
function studyMinutes(mw: MemberWorld, minutes: number) {
  const ledger: LedgerDraft[] = [];
  applyEffort(mw, 0, idx, ledger, null, minutes);
  return ledger;
}

const firstOf = (mw: MemberWorld, type: string) => mw.village.objects.find((o) => o.type === type)!;

/** An empty owned land tile in the start plot's clearing. */
function freeSpot(mw: MemberWorld, w = 1, h = 1): [number, number] {
  for (let y = 4; y < 12; y++)
    for (let x = 3; x < 13; x++)
      if (!placementProblem(mw.village, { w, h }, x, y, idx)) return [x, y];
  throw new Error('no free spot');
}

describe('gathering', () => {
  it('needs the tool and the coins', () => {
    const mw = member();
    const tree = firstOf(mw, 'tree');
    expect(code(() => act(mw, { type: 'gather', objectId: tree.id }))).toBe('cannot_afford');
    mw.wallet.tools.push('axe');
    mw.wallet.coins = 1;
    expect(code(() => act(mw, { type: 'gather', objectId: tree.id }))).toBe('cannot_afford');
  });

  it('charges coins, then yields wood after an hour of study', () => {
    const mw = member({ tools: ['axe'] });
    const tree = firstOf(mw, 'tree');
    const res = act(mw, { type: 'gather', objectId: tree.id });
    expect(mw.wallet.coins).toBe(47);
    expect(res.ledger[0]).toMatchObject({ reason: 'action', coins: -3 });
    expect(code(() => act(mw, { type: 'gather', objectId: tree.id }))).toBe('busy');
    // Effort from the coin curve doesn't move it; study minutes do.
    effort(mw, 500);
    studyMinutes(mw, 59);
    expect(mw.wallet.inventory.wood ?? 0).toBe(0);
    const ledger = studyMinutes(mw, 1);
    expect(mw.wallet.inventory.wood).toBe(3);
    expect(mw.wallet.counters.chop).toBe(1);
    expect(mw.village.objects.some((o) => o.id === tree.id)).toBe(false);
    expect(ledger[0]).toMatchObject({ reason: 'job-complete', items: { wood: 3 } });
  });

  it('takes 30 minutes for a bush and 60 for a tree', () => {
    expect(idx.nature.bush?.minutes).toBe(30);
    expect(idx.nature.tree?.minutes).toBe(60);
  });

  it('clears one thing at a time, and spare minutes go to the next in line', () => {
    const mw = member({ tools: ['sickle'] });
    const [a, b] = mw.village.objects.filter((o) => o.type === 'bush');
    act(mw, { type: 'gather', objectId: a!.id });
    const second = act(mw, { type: 'gather', objectId: b!.id });
    expect(second.message).toContain('in line behind 1 other job');
    expect(second.message).toContain('about 60 minutes');
    // Only the oldest job is worked on.
    expect(activeJobs(mw.village, mw.wallet).filter((j) => j.kind === 'gather')).toHaveLength(1);
    studyMinutes(mw, 29);
    expect(mw.village.jobs.map((j) => j.effortDone)).toEqual([29, 0]);
    // 2 minutes in one go: 1 finishes the first bush, 1 carries over.
    studyMinutes(mw, 2);
    expect(mw.village.jobs).toHaveLength(1);
    expect(mw.village.jobs[0]).toMatchObject({ objectId: b!.id, effortDone: 1 });
    studyMinutes(mw, 29);
    expect(mw.village.jobs).toHaveLength(0);
  });

  it('holds minutes down the queue in a fixed session', () => {
    const mw = member({ tools: ['sickle'] });
    const [a, b] = mw.village.objects.filter((o) => o.type === 'bush');
    act(mw, { type: 'gather', objectId: a!.id });
    act(mw, { type: 'gather', objectId: b!.id });
    const m = newMember(NOW, 60);
    escrowEffort(m, mw, 0, idx, 40);
    const [j1, j2] = mw.village.jobs;
    expect(m.escrowEffort[j1!.id]).toBe(30);
    expect(m.escrowEffort[j2!.id]).toBe(10);
    expect(mw.village.jobs.map((j) => j.effortDone)).toEqual([0, 0]);
  });

  it('converts a gather job from before minutes, keeping its progress', () => {
    const mw = member({ tools: ['axe'] });
    const tree = firstOf(mw, 'tree');
    act(mw, { type: 'gather', objectId: tree.id });
    const job = mw.village.jobs[0]!;
    // How a job started before the change looked: half of 5 effort done, no unit.
    Object.assign(job, { effortDone: 2.5, effortRequired: 5, unit: undefined });
    expect(upgradeLegacyGather(mw.village, idx)).toBe(true);
    expect(job).toMatchObject({ unit: 'minutes', effortRequired: 60, effortDone: 30 });
    expect(upgradeLegacyGather(mw.village, idx)).toBe(false);
    studyMinutes(mw, 29);
    expect(mw.wallet.inventory.wood ?? 0).toBe(0);
    studyMinutes(mw, 1);
    expect(mw.wallet.inventory.wood).toBe(3);
  });
});

describe('building', () => {
  it('needs a hammer, coins and items, and a free spot on owned land', () => {
    const mw = member({ tools: ['hammer'], coins: 500, inventory: { wood: 30, stone: 30 } });
    const tent = firstOf(mw, 'tent');
    expect(
      code(() => act(mw, { type: 'build', buildingId: 'workshop', x: tent.x, y: tent.y })),
    ).toBe('bad_spot');
    expect(code(() => act(mw, { type: 'build', buildingId: 'workshop', x: 20, y: 5 }))).toBe(
      'bad_spot',
    );
    const [x, y] = freeSpot(mw, 2, 2);
    act(mw, { type: 'build', buildingId: 'workshop', x, y });
    expect(mw.wallet.coins).toBe(350);
    expect(mw.wallet.inventory).toMatchObject({ wood: 15, stone: 20 });
    const ws = mw.village.objects.find((o) => o.type === 'workshop')!;
    expect(ws.built).toBe(false);
    expect(code(() => act(mw, { type: 'build', buildingId: 'sawmill', x: 3, y: 12 }))).toBe(
      'cannot_build',
    );
  });

  it('runs builds one per builder slot, oldest first', () => {
    const mw = member({ tools: ['hammer', 'hoe'], coins: 500 });
    for (let i = 0; i < 2; i++) {
      const [x, y] = freeSpot(mw);
      act(mw, { type: 'build', buildingId: 'farm_plot', x, y });
    }
    expect(activeJobs(mw.village, mw.wallet)).toHaveLength(1);
    effort(mw, 20);
    const plots = mw.village.objects.filter((o) => o.type === 'farm_plot');
    expect(plots.map((p) => p.built)).toEqual([true, false]);
  });

  it('buys builder slots at doubling prices', () => {
    const mw = member({ coins: 1000 });
    act(mw, { type: 'buy-slot' });
    expect(mw.wallet.builderSlots).toBe(2);
    expect(mw.wallet.coins).toBe(750);
    act(mw, { type: 'buy-slot' });
    expect(mw.wallet.coins).toBe(250);
  });

  it('upgrades the tent and restores it if a fixed session fails', () => {
    const mw = member({ tools: ['hammer'], coins: 500, inventory: { wood: 20, stone: 10 } });
    const tent = firstOf(mw, 'tent');
    act(mw, { type: 'upgrade', objectId: tent.id }, ctx('s1'));
    expect(tent.type).toBe('hut');
    expect(tent.built).toBe(false);
    rollbackSessionJobs(mw, 's1');
    expect(tent.type).toBe('tent');
    expect(tent.built).toBe(true);
    expect(mw.wallet.coins).toBe(380);
  });

  it('cancelling a build removes the site', () => {
    const mw = member({ tools: ['hammer', 'hoe'], coins: 100 });
    const [x, y] = freeSpot(mw);
    act(mw, { type: 'build', buildingId: 'farm_plot', x, y });
    const job = mw.village.jobs[0]!;
    act(mw, { type: 'cancel', jobId: job.id });
    expect(mw.village.jobs).toHaveLength(0);
    expect(mw.village.objects.some((o) => o.type === 'farm_plot')).toBe(false);
  });
});

describe('farming', () => {
  it('plants with a hoe and seeds, grows by effort, and harvests', () => {
    const mw = member({ tools: ['hammer', 'hoe'], coins: 100, inventory: { wheat_seeds: 1 } });
    const [x, y] = freeSpot(mw);
    act(mw, { type: 'build', buildingId: 'farm_plot', x, y });
    effort(mw, 20);
    const plot = firstOf(mw, 'farm_plot');
    act(mw, { type: 'plant', objectId: plot.id, cropId: 'wheat' });
    expect(mw.wallet.inventory.wheat_seeds ?? 0).toBe(0);
    expect(code(() => act(mw, { type: 'harvest', objectId: plot.id }))).toBe('not_ready');
    effort(mw, 40);
    act(mw, { type: 'harvest', objectId: plot.id });
    expect(mw.wallet.inventory.wheat).toBe(4);
    expect(plot.crop).toBeNull();
    expect(mw.wallet.counters.harvest).toBe(1);
  });
});

describe('crafting', () => {
  it('needs the station, takes inputs and runs one craft per station at a time', () => {
    const mw = member({ tools: ['saw'], inventory: { wood: 10, fiber: 9 } });
    act(mw, { type: 'craft', recipeId: 'plank', count: 2 });
    expect(mw.wallet.inventory.wood).toBe(6);
    act(mw, { type: 'craft', recipeId: 'rope', count: 1 });
    expect(activeJobs(mw.village, mw.wallet)).toHaveLength(1);
    effort(mw, 12);
    expect(mw.wallet.inventory.plank).toBe(2);
    expect(mw.wallet.counters.craft).toBe(2);
    expect(code(() => act(mw, { type: 'craft', recipeId: 'stone_brick', count: 1 }))).toBe(
      'cannot_craft',
    );
  });
});

describe('land, bank and quests', () => {
  it('sells plots next to owned land at 200 · 1.6^(k−1)', () => {
    const mw = member({ coins: 1000 });
    expect(nextPlotCost(mw.village)).toBe(200);
    expect(code(() => act(mw, { type: 'buy-plot', px: 2, py: 0 }))).toBe('bad_target');
    act(mw, { type: 'buy-plot', px: 1, py: 0 });
    expect(mw.wallet.coins).toBe(800);
    expect(mw.village.plots).toContain('1,0');
    expect(mw.village.objects.some((o) => o.x >= 16 && o.kind === 'nature')).toBe(true);
    expect(nextPlotCost(mw.village)).toBe(320);
    expect(mw.wallet.counters.plotsBought).toBe(1);
  });

  it('buys tools once and resources up to the storage cap, and buys crafted goods', () => {
    const mw = member({ coins: 1000, inventory: { plank: 5 } });
    act(mw, { type: 'bank-buy', id: 'axe', qty: 1 });
    expect(mw.wallet.tools).toEqual(['axe']);
    expect(code(() => act(mw, { type: 'bank-buy', id: 'axe', qty: 1 }))).toBe('owned');
    expect(code(() => act(mw, { type: 'bank-buy', id: 'wood', qty: 61 }))).toBe('storage_full');
    act(mw, { type: 'bank-buy', id: 'wheat_seeds', qty: 3 });
    expect(mw.wallet.inventory.wheat_seeds).toBe(3);
    const before = mw.wallet.coins;
    act(mw, { type: 'bank-sell', id: 'plank', qty: 5 });
    expect(mw.wallet.coins).toBe(before + 10);
    expect(code(() => act(mw, { type: 'bank-sell', id: 'wood', qty: 1 }))).toBe('not_found');
  });

  it('pays a quest reward once', () => {
    const mw = member({ counters: { chop: 3 } });
    act(mw, { type: 'claim-quest', questId: 'timber' });
    expect(mw.wallet.coins).toBe(75);
    expect(code(() => act(mw, { type: 'claim-quest', questId: 'timber' }))).toBe('claimed');
    expect(code(() => act(mw, { type: 'claim-quest', questId: 'stonework' }))).toBe('not_ready');
  });
});

describe('free building', () => {
  it('places, moves and picks up decorations and lays paths on owned land', () => {
    const mw = member({ inventory: { bench: 1 } });
    const [x, y] = freeSpot(mw);
    act(mw, { type: 'place', itemId: 'bench', x, y });
    const bench = firstOf(mw, 'bench');
    expect(mw.wallet.inventory.bench ?? 0).toBe(0);
    const [nx, ny] = freeSpot(mw);
    act(mw, { type: 'move', objectId: bench.id, x: nx, y: ny });
    expect([bench.x, bench.y]).toEqual([nx, ny]);
    act(mw, { type: 'pickup', objectId: bench.id });
    expect(mw.wallet.inventory.bench).toBe(1);
    act(mw, {
      type: 'path',
      tiles: [
        [x, y],
        [99, 99],
      ],
      on: true,
    });
    expect(mw.village.terrain[`${x},${y}`]).toBe('path');
    expect(mw.village.terrain['99,99']).toBeUndefined();
    expect(code(() => act(mw, { type: 'move', objectId: firstOf(mw, 'tree').id, x, y }))).toBe(
      'bad_target',
    );
  });
});
