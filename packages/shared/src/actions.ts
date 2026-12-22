/**
 * Village, bank and quest actions. Pure functions over a member's wallet and village: the API
 * runs them inside a Firestore transaction, the client uses the checks to grey out buttons.
 */
import type { BuildingDef, ContentIndex, ItemBag } from './content';
import { builderSlotCost, plotCost, roundCoins } from './economy';
import {
  addItems,
  builtCount,
  completeJob,
  gatherQueue,
  hasItems,
  storageCap,
  takeItems,
  type LedgerDraft,
  type MemberWorld,
} from './jobs';
import type { Job, Village, VillageObject } from './types';
import {
  buyablePlots,
  generatePlot,
  occupancy,
  ownsTile,
  parsePlotKey,
  plotKey,
  tileKey,
} from './village';

export type VillageAction =
  | { type: 'gather'; objectId: string }
  | { type: 'build'; buildingId: string; x: number; y: number }
  | { type: 'upgrade'; objectId: string }
  | { type: 'plant'; objectId: string; cropId: string }
  | { type: 'harvest'; objectId: string }
  | { type: 'collect'; objectId: string }
  | { type: 'craft'; recipeId: string; count: number }
  | { type: 'place'; itemId: string; x: number; y: number }
  | { type: 'move'; objectId: string; x: number; y: number }
  | { type: 'pickup'; objectId: string }
  | { type: 'path'; tiles: [number, number][]; on: boolean }
  | { type: 'cancel'; jobId: string }
  | { type: 'buy-plot'; px: number; py: number }
  | { type: 'buy-slot' }
  | { type: 'bank-buy'; id: string; qty: number }
  | { type: 'bank-sell'; id: string; qty: number }
  | { type: 'claim-quest'; questId: string };

export type ActionType = VillageAction['type'];

export class ActionError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export interface ActionContext {
  idx: ContentIndex;
  nowMs: number;
  /** The fixed session running right now, if any: jobs started during it are rolled back on failure. */
  fixedSessionId: string | null;
  newId: (prefix: string) => string;
}

export interface ActionResult {
  message: string;
  ledger: LedgerDraft[];
}

const MAX_CRAFT_COUNT = 20;
const MAX_BANK_QTY = 99;
const MAX_PATH_TILES = 64;

function fail(code: string, message: string): never {
  throw new ActionError(code, message);
}

function itemName(id: string, idx: ContentIndex): string {
  return idx.items[id]?.name ?? idx.tools[id]?.name ?? id;
}

export function describeBag(items: ItemBag, idx: ContentIndex): string {
  return Object.entries(items)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => `${n} ${itemName(id, idx).toLowerCase()}`)
    .join(', ');
}

function scaleBag(items: ItemBag, by: number): ItemBag {
  return Object.fromEntries(Object.entries(items).map(([id, n]) => [id, n * by]));
}

function missingItems(have: ItemBag, need: ItemBag): ItemBag {
  const out: ItemBag = {};
  for (const [id, n] of Object.entries(need)) {
    const short = n - (have[id] ?? 0);
    if (short > 0) out[id] = short;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Checks shared with the client

export type Placement = Pick<BuildingDef, 'w' | 'h'> & { placement?: 'land' | 'water' };

/** Why a footprint can't go at (x, y), or null if it can. `ignoreId` skips the object being moved. */
export function placementProblem(
  village: Pick<Village, 'plots' | 'terrain' | 'objects'>,
  shape: Placement,
  x: number,
  y: number,
  idx: ContentIndex,
  ignoreId?: string,
): string | null {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'That spot is off the grid.';
  const occ = occupancy(village, idx);
  const water = shape.placement === 'water';
  for (let dy = 0; dy < shape.h; dy++) {
    for (let dx = 0; dx < shape.w; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      if (!ownsTile(village, tx, ty)) return 'You don’t own that land yet.';
      const key = tileKey(tx, ty);
      const isWater = village.terrain[key] === 'water';
      if (water && !isWater) return 'Bridges go on water.';
      if (!water && isWater) return 'You can’t build on water.';
      const taken = occ.get(key);
      if (taken && taken !== ignoreId) return 'Something is in the way.';
    }
  }
  return null;
}

export function shapeOf(obj: Pick<VillageObject, 'type' | 'kind'>, idx: ContentIndex): Placement {
  if (obj.kind === 'building') {
    const def = idx.buildings[obj.type];
    return { w: def?.w ?? 1, h: def?.h ?? 1, placement: def?.placement };
  }
  return { w: 1, h: 1 };
}

/** Number of buildings of a type, finished or under construction. */
export function buildingCount(village: Pick<Village, 'objects'>, buildingId: string): number {
  return village.objects.filter((o) => o.kind === 'building' && o.type === buildingId).length;
}

/** Why a building can't be started (ignoring where), or null. Upgrades are checked separately. */
export function buildProblem(
  mw: Pick<MemberWorld, 'wallet' | 'village'>,
  def: BuildingDef,
  idx: ContentIndex,
): string | null {
  if (def.buildable === false || def.upgradesFrom) return `${def.name} can’t be built directly.`;
  if (buildingCount(mw.village, def.id) >= def.max)
    return `You have the most ${def.name.toLowerCase()}s you can build (${def.max}).`;
  for (const req of def.requires ?? []) {
    if (builtCount(mw.village, req) === 0)
      return `Needs a finished ${idx.buildings[req]?.name.toLowerCase() ?? req}.`;
  }
  return costProblem(mw, def.tool, def.coins, def.items, idx);
}

export function costProblem(
  mw: Pick<MemberWorld, 'wallet'>,
  tool: string | undefined,
  coins: number,
  items: ItemBag,
  idx: ContentIndex,
): string | null {
  if (tool && !mw.wallet.tools.includes(tool))
    return `Needs a ${itemName(tool, idx).toLowerCase()}.`;
  if (mw.wallet.coins < coins) return `Needs ${coins} coins.`;
  const missing = missingItems(mw.wallet.inventory, items);
  if (Object.keys(missing).length) return `Needs ${describeBag(missing, idx)} more.`;
  return null;
}

export function upgradeTarget(type: string, idx: ContentIndex): BuildingDef | undefined {
  return Object.values(idx.buildings).find((b) => b.upgradesFrom === type);
}

export function nextPlotCost(village: Pick<Village, 'plots'>): number {
  return plotCost(village.plots.length);
}

export function nextSlotCost(builderSlots: number, idx: ContentIndex): number {
  return builderSlotCost(builderSlots - idx.content.economy.builderSlots.start + 1);
}

/** Effort done plus effort held for the job in a running fixed session. */
export function jobProgress(job: Job, escrow?: Record<string, number>): number {
  if (job.effortRequired <= 0) return 1;
  return Math.min(1, (job.effortDone + (escrow?.[job.id] ?? 0)) / job.effortRequired);
}

// ---------------------------------------------------------------------------------------------
// Applying actions

function findObject(village: Village, id: string): VillageObject {
  const obj = village.objects.find((o) => o.id === id);
  if (!obj) fail('not_found', 'That’s no longer there.');
  return obj;
}

function jobOn(village: Village, objectId: string): Job | undefined {
  return village.jobs.find((j) => j.objectId === objectId);
}

function spend(
  mw: MemberWorld,
  coins: number,
  items: ItemBag,
  ledger: LedgerDraft[],
  ctx: ActionContext,
  note: string,
) {
  mw.wallet.coins = roundCoins(mw.wallet.coins - coins);
  takeItems(mw.wallet, items);
  if (coins > 0 || Object.keys(items).length) {
    ledger.push({
      uid: mw.uid,
      reason: 'action',
      coins: -coins,
      items: scaleBag(items, -1),
      balance: mw.wallet.coins,
      note,
      sessionId: ctx.fixedSessionId,
    });
  }
}

function startJob(
  mw: MemberWorld,
  partial: Omit<Job, 'id' | 'effortDone' | 'startedAtMs' | 'startedInSessionId'>,
  ctx: ActionContext,
  ledger: LedgerDraft[],
): Job {
  const job: Job = {
    id: ctx.newId('j'),
    effortDone: 0,
    startedAtMs: ctx.nowMs,
    startedInSessionId: ctx.fixedSessionId,
    ...partial,
  };
  mw.village.jobs.push(job);
  if (job.effortRequired <= 0) completeJob(mw, job, ctx.idx, ledger, ctx.fixedSessionId);
  return job;
}

function bump(mw: MemberWorld, key: string, by = 1) {
  mw.wallet.counters[key] = (mw.wallet.counters[key] ?? 0) + by;
}

export function applyAction(
  mw: MemberWorld,
  action: VillageAction,
  ctx: ActionContext,
): ActionResult {
  const { idx } = ctx;
  const { wallet, village } = mw;
  const ledger: LedgerDraft[] = [];
  const done = (message: string): ActionResult => ({ message, ledger });

  switch (action.type) {
    case 'gather': {
      const obj = findObject(village, action.objectId);
      const def = obj.kind === 'nature' ? idx.nature[obj.type] : undefined;
      if (!def) fail('bad_target', 'You can’t gather that.');
      if (jobOn(village, obj.id))
        fail('busy', `You’re already working on this ${def.name.toLowerCase()}.`);
      const problem = costProblem(mw, def.tool, def.coins, {}, idx);
      if (problem) fail('cannot_afford', problem);
      spend(mw, def.coins, {}, ledger, ctx, `${def.action} ${def.name.toLowerCase()}`);
      startJob(
        mw,
        {
          kind: 'gather',
          refId: def.id,
          objectId: obj.id,
          effortRequired: def.minutes,
          unit: 'minutes',
          coinsSpent: def.coins,
          usesSlot: false,
        },
        ctx,
        ledger,
      );
      // Gathering takes turns: count the study minutes still owed to the jobs ahead in line.
      const ahead = gatherQueue(village).filter((j) => j.objectId !== obj.id);
      if (ahead.length === 0)
        return done(`${def.action} started. It's done after ${def.minutes} minutes of study.`);
      const wait = Math.ceil(
        ahead.reduce((sum, j) => sum + Math.max(0, j.effortRequired - j.effortDone), 0),
      );
      return done(
        `${def.action} is in line behind ${ahead.length} other job${ahead.length === 1 ? '' : 's'}. It's done after about ${wait + def.minutes} minutes of study.`,
      );
    }

    case 'build': {
      const def = idx.buildings[action.buildingId];
      if (!def) fail('not_found', 'Unknown building.');
      const problem = buildProblem(mw, def, idx);
      if (problem) fail('cannot_build', problem);
      const where = placementProblem(village, def, action.x, action.y, idx);
      if (where) fail('bad_spot', where);
      spend(mw, def.coins, def.items, ledger, ctx, `Started a ${def.name.toLowerCase()}`);
      const obj: VillageObject = {
        id: ctx.newId('b'),
        type: def.id,
        kind: 'building',
        x: action.x,
        y: action.y,
        built: false,
        ...(def.cropSlot ? { crop: null } : {}),
        ...(def.produces ? { stored: 0, progress: 0 } : {}),
      };
      village.objects.push(obj);
      startJob(
        mw,
        {
          kind: 'build',
          refId: def.id,
          objectId: obj.id,
          effortRequired: def.effort,
          coinsSpent: def.coins,
          usesSlot: true,
        },
        ctx,
        ledger,
      );
      return done(`${def.name} placed. Builders work on it while you study.`);
    }

    case 'upgrade': {
      const obj = findObject(village, action.objectId);
      if (obj.kind !== 'building' || !obj.built) fail('bad_target', 'Finish this building first.');
      const def = upgradeTarget(obj.type, idx);
      if (!def) fail('bad_target', 'This building has no upgrade.');
      if (jobOn(village, obj.id)) fail('busy', 'This building is already being worked on.');
      const problem = costProblem(mw, def.tool, def.coins, def.items, idx);
      if (problem) fail('cannot_afford', problem);
      const where = placementProblem(village, def, obj.x, obj.y, idx, obj.id);
      if (where)
        fail('bad_spot', `Not enough room for a ${def.name.toLowerCase()}: ${where.toLowerCase()}`);
      const from = obj.type;
      spend(
        mw,
        def.coins,
        def.items,
        ledger,
        ctx,
        `Started upgrading to a ${def.name.toLowerCase()}`,
      );
      obj.type = def.id;
      obj.built = false;
      startJob(
        mw,
        {
          kind: 'build',
          refId: def.id,
          objectId: obj.id,
          effortRequired: def.effort,
          coinsSpent: def.coins,
          usesSlot: true,
          replaced: { type: from },
        },
        ctx,
        ledger,
      );
      return done(`Upgrade to ${def.name.toLowerCase()} started.`);
    }

    case 'plant': {
      const obj = findObject(village, action.objectId);
      const def = idx.buildings[obj.type];
      if (!def?.cropSlot || !obj.built) fail('bad_target', 'Plant on a finished farm plot.');
      if (obj.crop) fail('busy', 'Something is already growing here.');
      const crop = idx.crops[action.cropId];
      if (!crop) fail('not_found', 'Unknown crop.');
      const problem = costProblem(mw, 'hoe', 0, { [crop.seed]: 1 }, idx);
      if (problem) fail('cannot_afford', problem);
      spend(mw, 0, { [crop.seed]: 1 }, ledger, ctx, `Planted ${crop.name.toLowerCase()}`);
      const job = startJob(
        mw,
        {
          kind: 'crop',
          refId: crop.id,
          objectId: obj.id,
          effortRequired: crop.effort,
          coinsSpent: 0,
          usesSlot: false,
        },
        ctx,
        ledger,
      );
      obj.crop = { cropId: crop.id, jobId: job.id, ready: job.effortRequired <= 0 };
      return done(`${crop.name} planted.`);
    }

    case 'harvest': {
      const obj = findObject(village, action.objectId);
      const crop = obj.crop ? idx.crops[obj.crop.cropId] : undefined;
      if (!obj.crop?.ready || !crop) fail('not_ready', 'Nothing to harvest yet.');
      const { added, lost } = addItems(mw, crop.yields, idx);
      if (!Object.keys(added).length) fail('storage_full', 'Your storage is full.');
      obj.crop = null;
      bump(mw, 'harvest');
      ledger.push({
        uid: mw.uid,
        reason: 'harvest',
        coins: 0,
        items: added,
        balance: wallet.coins,
        note: `Harvested ${crop.name.toLowerCase()}`,
        sessionId: null,
      });
      const lostText = Object.keys(lost).length
        ? ` Storage was full, so ${describeBag(lost, idx)} went to waste.`
        : '';
      return done(`Harvested ${describeBag(added, idx)}.${lostText}`);
    }

    case 'collect': {
      const obj = findObject(village, action.objectId);
      const produces = idx.buildings[obj.type]?.produces;
      const stored = obj.stored ?? 0;
      if (!produces || stored <= 0) fail('not_ready', 'Nothing to collect yet.');
      const { added } = addItems(mw, { [produces.item]: stored }, idx);
      const got = added[produces.item] ?? 0;
      if (got <= 0) fail('storage_full', 'Your storage is full.');
      obj.stored = stored - got;
      ledger.push({
        uid: mw.uid,
        reason: 'collect',
        coins: 0,
        items: added,
        balance: wallet.coins,
        note: `Collected from ${idx.buildings[obj.type]?.name.toLowerCase()}`,
        sessionId: null,
      });
      return done(`Collected ${describeBag(added, idx)}.`);
    }

    case 'craft': {
      const recipe = idx.recipes[action.recipeId];
      if (!recipe) fail('not_found', 'Unknown recipe.');
      const count = action.count;
      if (!Number.isInteger(count) || count < 1 || count > MAX_CRAFT_COUNT)
        fail('bad_input', `Craft between 1 and ${MAX_CRAFT_COUNT} at a time.`);
      if (recipe.station && builtCount(village, recipe.station) === 0)
        fail(
          'cannot_craft',
          `Needs a finished ${idx.buildings[recipe.station]?.name.toLowerCase() ?? recipe.station}.`,
        );
      const inputs = scaleBag(recipe.inputs, count);
      const coins = recipe.coins * count;
      const problem = costProblem(mw, recipe.tool, coins, inputs, idx);
      if (problem) fail('cannot_afford', problem);
      spend(
        mw,
        coins,
        inputs,
        ledger,
        ctx,
        `Started crafting ${count} × ${recipe.name.toLowerCase()}`,
      );
      startJob(
        mw,
        {
          kind: 'craft',
          refId: recipe.id,
          effortRequired: recipe.effort * count,
          coinsSpent: coins,
          usesSlot: false,
          count,
          station: recipe.station ?? 'hand',
        },
        ctx,
        ledger,
      );
      return done(`Crafting ${count} × ${recipe.name.toLowerCase()}.`);
    }

    case 'place': {
      const item = idx.items[action.itemId];
      if (item?.category !== 'decoration') fail('bad_target', 'Only decorations can be placed.');
      if ((wallet.inventory[item.id] ?? 0) < 1)
        fail('cannot_afford', `You have no ${item.name.toLowerCase()}.`);
      const where = placementProblem(village, { w: 1, h: 1 }, action.x, action.y, idx);
      if (where) fail('bad_spot', where);
      takeItems(wallet, { [item.id]: 1 });
      village.objects.push({
        id: ctx.newId('d'),
        type: item.id,
        kind: 'decoration',
        x: action.x,
        y: action.y,
      });
      return done(`${item.name} placed.`);
    }

    case 'move': {
      const obj = findObject(village, action.objectId);
      if (obj.kind === 'nature') fail('bad_target', 'Trees and rocks stay where they grew.');
      const where = placementProblem(village, shapeOf(obj, idx), action.x, action.y, idx, obj.id);
      if (where) fail('bad_spot', where);
      obj.x = action.x;
      obj.y = action.y;
      return done('Moved.');
    }

    case 'pickup': {
      const obj = findObject(village, action.objectId);
      if (obj.kind !== 'decoration') fail('bad_target', 'Only decorations can be picked up.');
      village.objects = village.objects.filter((o) => o.id !== obj.id);
      wallet.inventory[obj.type] = (wallet.inventory[obj.type] ?? 0) + 1;
      return done(`${itemName(obj.type, idx)} back in your bag.`);
    }

    case 'path': {
      if (!action.tiles.length || action.tiles.length > MAX_PATH_TILES)
        fail('bad_input', `Lay between 1 and ${MAX_PATH_TILES} path tiles at a time.`);
      let changed = 0;
      for (const [x, y] of action.tiles) {
        if (!Number.isInteger(x) || !Number.isInteger(y) || !ownsTile(village, x, y)) continue;
        const key = tileKey(x, y);
        const current = village.terrain[key];
        if (current === 'water') continue;
        if (action.on && current !== 'path') {
          village.terrain[key] = 'path';
          changed++;
        } else if (!action.on && current === 'path') {
          delete village.terrain[key];
          changed++;
        }
      }
      if (!changed) fail('no_change', 'Nothing to change there.');
      return done(action.on ? 'Path laid.' : 'Path removed.');
    }

    case 'cancel': {
      const job = village.jobs.find((j) => j.id === action.jobId);
      if (!job) fail('not_found', 'That job is already finished.');
      village.jobs = village.jobs.filter((j) => j.id !== job.id);
      const obj = job.objectId ? village.objects.find((o) => o.id === job.objectId) : undefined;
      if (job.kind === 'build' && obj) {
        if (job.replaced) {
          obj.type = job.replaced.type;
          obj.built = true;
        } else {
          village.objects = village.objects.filter((o) => o.id !== obj.id);
        }
      }
      if (job.kind === 'crop' && obj) obj.crop = null;
      return done('Cancelled. What you spent on it is gone.');
    }

    case 'buy-plot': {
      const key = plotKey(action.px, action.py);
      const max = idx.content.economy.plots.maxPlots;
      if (village.plots.length >= max)
        fail('max_plots', `You own the most land there is (${max} plots).`);
      if (!buyablePlots(village).includes(key))
        fail('bad_target', 'You can only buy land next to yours.');
      const cost = nextPlotCost(village);
      if (wallet.coins < cost) fail('cannot_afford', `This plot costs ${cost} coins.`);
      wallet.coins = roundCoins(wallet.coins - cost);
      const [px, py] = parsePlotKey(key);
      const plot = generatePlot(village.seed, px, py, false);
      village.plots.push(key);
      Object.assign(village.terrain, plot.terrain);
      const ids = new Set(village.objects.map((o) => o.id));
      village.objects.push(...plot.objects.filter((o) => !ids.has(o.id)));
      bump(mw, 'plotsBought');
      ledger.push({
        uid: mw.uid,
        reason: 'plot',
        coins: -cost,
        items: {},
        balance: wallet.coins,
        note: `Bought plot ${key}`,
        sessionId: null,
      });
      return done('The land is yours.');
    }

    case 'buy-slot': {
      const { max } = idx.content.economy.builderSlots;
      if (wallet.builderSlots >= max)
        fail('max_slots', `You have the most builders there are (${max}).`);
      const cost = nextSlotCost(wallet.builderSlots, idx);
      if (wallet.coins < cost) fail('cannot_afford', `A builder costs ${cost} coins.`);
      wallet.coins = roundCoins(wallet.coins - cost);
      wallet.builderSlots += 1;
      ledger.push({
        uid: mw.uid,
        reason: 'builder-slot',
        coins: -cost,
        items: {},
        balance: wallet.coins,
        note: `Builder ${wallet.builderSlots}`,
        sessionId: null,
      });
      return done(`You now have ${wallet.builderSlots} builders.`);
    }

    case 'bank-buy': {
      const price = idx.content.bank.sells[action.id];
      if (price === undefined) fail('not_found', 'The bank doesn’t sell that.');
      if (idx.tools[action.id]) {
        if (wallet.tools.includes(action.id)) fail('owned', 'You already have one.');
        if (wallet.coins < price) fail('cannot_afford', `Needs ${price} coins.`);
        wallet.coins = roundCoins(wallet.coins - price);
        wallet.tools.push(action.id);
        bump(mw, 'toolsBought');
        ledger.push({
          uid: mw.uid,
          reason: 'bank-buy',
          coins: -price,
          items: { [action.id]: 1 },
          balance: wallet.coins,
          note: `Bought a ${itemName(action.id, idx).toLowerCase()}`,
          sessionId: null,
        });
        return done(`${itemName(action.id, idx)} bought.`);
      }
      const qty = action.qty;
      if (!Number.isInteger(qty) || qty < 1 || qty > MAX_BANK_QTY)
        fail('bad_input', `Buy between 1 and ${MAX_BANK_QTY}.`);
      const cost = price * qty;
      if (wallet.coins < cost) fail('cannot_afford', `Needs ${cost} coins.`);
      if (
        idx.items[action.id]?.category === 'resource' &&
        (wallet.inventory[action.id] ?? 0) + qty > storageCap(village, idx)
      )
        fail('storage_full', `Your storage holds ${storageCap(village, idx)} of each resource.`);
      wallet.coins = roundCoins(wallet.coins - cost);
      wallet.inventory[action.id] = (wallet.inventory[action.id] ?? 0) + qty;
      ledger.push({
        uid: mw.uid,
        reason: 'bank-buy',
        coins: -cost,
        items: { [action.id]: qty },
        balance: wallet.coins,
        note: `Bought ${qty} ${itemName(action.id, idx).toLowerCase()}`,
        sessionId: null,
      });
      return done(`Bought ${qty} ${itemName(action.id, idx).toLowerCase()}.`);
    }

    case 'bank-sell': {
      const price = idx.content.bank.buys[action.id];
      if (price === undefined) fail('not_found', 'The bank doesn’t buy that.');
      const qty = action.qty;
      if (!Number.isInteger(qty) || qty < 1 || qty > MAX_BANK_QTY)
        fail('bad_input', `Sell between 1 and ${MAX_BANK_QTY}.`);
      if (!hasItems(wallet, { [action.id]: qty })) fail('cannot_afford', `You don’t have ${qty}.`);
      const coins = price * qty;
      takeItems(wallet, { [action.id]: qty });
      wallet.coins = roundCoins(wallet.coins + coins);
      ledger.push({
        uid: mw.uid,
        reason: 'bank-sell',
        coins,
        items: { [action.id]: -qty },
        balance: wallet.coins,
        note: `Sold ${qty} ${itemName(action.id, idx).toLowerCase()}`,
        sessionId: null,
      });
      return done(`Sold for ${coins} coins.`);
    }

    case 'claim-quest': {
      const quest = idx.content.quests.find((q) => q.id === action.questId);
      if (!quest) fail('not_found', 'Unknown quest.');
      if (wallet.questsClaimed[quest.id]) fail('claimed', 'Already claimed.');
      if ((wallet.counters[quest.counter] ?? 0) < quest.target) fail('not_ready', 'Not done yet.');
      wallet.questsClaimed[quest.id] = ctx.nowMs;
      wallet.coins = roundCoins(wallet.coins + quest.reward.coins);
      const { added } = addItems(mw, quest.reward.items, idx);
      ledger.push({
        uid: mw.uid,
        reason: 'quest',
        coins: quest.reward.coins,
        items: added,
        balance: wallet.coins,
        note: quest.title,
        sessionId: null,
      });
      const extra = Object.keys(added).length ? ` and ${describeBag(added, idx)}` : '';
      return done(`${quest.title}: ${quest.reward.coins} coins${extra}.`);
    }
  }
}
