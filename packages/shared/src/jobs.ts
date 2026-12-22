/**
 * Effort and jobs: how study effort turns into finished builds, crops, crafts and resources.
 * Pure functions over plain documents, so the API and the tests share one implementation.
 */
import type { ContentIndex, ItemBag } from './content';
import type { Job, LedgerReason, SessionMember, Stats, Village, Wallet } from './types';

export interface LedgerDraft {
  uid: string;
  reason: LedgerReason;
  coins: number;
  items: ItemBag;
  balance: number;
  note: string;
  sessionId: string | null;
  tradeId?: string | null;
}

/** Everything about one participant that a session can change. */
export interface MemberWorld {
  uid: string;
  wallet: Wallet;
  village: Village;
  stats: Stats;
  timezone: string;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function builtCount(village: Village, buildingId: string): number {
  return village.objects.filter((o) => o.kind === 'building' && o.type === buildingId && o.built)
    .length;
}

/** How many of each resource the village can hold. Seeds, crafted goods and decorations are unlimited. */
export function storageCap(village: Village, idx: ContentIndex): number {
  const s = idx.content.economy.storage;
  return s.base + s.perStorehouse * builtCount(village, 'storehouse');
}

/** Adds items to the wallet, respecting the resource storage cap. Returns what fit and what was lost. */
export function addItems(
  mw: MemberWorld,
  items: ItemBag,
  idx: ContentIndex,
): { added: ItemBag; lost: ItemBag } {
  const cap = storageCap(mw.village, idx);
  const added: ItemBag = {};
  const lost: ItemBag = {};
  for (const [id, qty] of Object.entries(items)) {
    if (qty <= 0) continue;
    const have = mw.wallet.inventory[id] ?? 0;
    const limited = idx.items[id]?.category === 'resource';
    const fit = limited ? Math.max(0, Math.min(qty, cap - have)) : qty;
    if (fit > 0) {
      mw.wallet.inventory[id] = have + fit;
      added[id] = fit;
    }
    if (fit < qty) lost[id] = qty - fit;
  }
  return { added, lost };
}

/** Removes items. Throws if the wallet doesn't have them; callers check first. */
export function takeItems(wallet: Wallet, items: ItemBag): void {
  for (const [id, qty] of Object.entries(items)) {
    const have = wallet.inventory[id] ?? 0;
    if (have < qty) throw new Error(`Not enough ${id}`);
    if (have === qty) delete wallet.inventory[id];
    else wallet.inventory[id] = have - qty;
  }
}

export function hasItems(wallet: Wallet, items: ItemBag): boolean {
  return Object.entries(items).every(([id, qty]) => (wallet.inventory[id] ?? 0) >= qty);
}

/**
 * Jobs that progress right now: builds up to the builder-slot count (oldest first), and every
 * crop, gather and craft job.
 */
/** The station a craft job needs, `hand` for recipes made without one. */
export function craftStation(job: Pick<Job, 'station'>): string {
  return job.station ?? 'hand';
}

/** How many crafts can run at once at a station: one per built station, one by hand. */
export function stationCapacity(village: Village, station: string): number {
  return station === 'hand' ? 1 : builtCount(village, station);
}

/**
 * Jobs that receive effort right now, oldest first. Builds are limited by builder slots and
 * crafts run one at a time per station; gathering and crops all run in parallel.
 */
export function activeJobs(village: Village, wallet: Wallet): Job[] {
  const byAge = [...village.jobs].sort((a, b) => a.startedAtMs - b.startedAtMs);
  const out: Job[] = [];
  let builds = 0;
  const crafts = new Map<string, number>();
  let gathering = false;
  for (const job of byAge) {
    if (job.usesSlot) {
      if (builds < Math.max(0, wallet.builderSlots)) {
        builds++;
        out.push(job);
      }
    } else if (job.kind === 'craft') {
      const station = craftStation(job);
      const running = crafts.get(station) ?? 0;
      if (running < stationCapacity(village, station)) {
        crafts.set(station, running + 1);
        out.push(job);
      }
    } else if (isQueuedGather(job)) {
      // Gathering is one thing at a time: only the oldest job runs.
      if (!gathering) {
        gathering = true;
        out.push(job);
      }
    } else {
      out.push(job);
    }
  }
  return out;
}

/** Gather jobs timed in study minutes take turns, oldest first. */
export function isQueuedGather(job: Job): boolean {
  return job.kind === 'gather' && job.unit === 'minutes';
}

/** The gathering queue, oldest first. The first job is the one being worked on. */
export function gatherQueue(village: Village): Job[] {
  return village.jobs.filter(isQueuedGather).sort((a, b) => a.startedAtMs - b.startedAtMs);
}

/** Crops grow faster with a well. */
export function effortMultiplier(job: Job, village: Village, idx: ContentIndex): number {
  if (job.kind === 'crop' && builtCount(village, 'well') > 0)
    return 1 + idx.content.economy.wellCropBonus;
  return 1;
}

function gatherCounter(natureId: string): string {
  if (natureId === 'tree') return 'chop';
  if (natureId === 'bush') return 'cut';
  return 'mine';
}

function bump(wallet: Wallet, key: string, by = 1) {
  wallet.counters[key] = (wallet.counters[key] ?? 0) + by;
}

function describeItems(items: ItemBag, idx: ContentIndex): string {
  return Object.entries(items)
    .map(([id, n]) => `${n} ${idx.items[id]?.name ?? id}`)
    .join(', ');
}

/** Finishes a job: removes it and applies its outcome. */
export function completeJob(
  mw: MemberWorld,
  job: Job,
  idx: ContentIndex,
  ledger: LedgerDraft[],
  sessionId: string | null,
): void {
  const { village, wallet } = mw;
  village.jobs = village.jobs.filter((j) => j.id !== job.id);
  const obj = job.objectId ? village.objects.find((o) => o.id === job.objectId) : undefined;

  switch (job.kind) {
    case 'gather': {
      const def = idx.nature[job.refId];
      if (!def) return;
      village.objects = village.objects.filter((o) => o.id !== job.objectId);
      const { added, lost } = addItems(mw, def.yields, idx);
      bump(wallet, gatherCounter(def.id));
      const lostText = Object.keys(lost).length
        ? ` (storage full, lost ${describeItems(lost, idx)})`
        : '';
      ledger.push({
        uid: mw.uid,
        reason: 'job-complete',
        coins: 0,
        items: added,
        balance: wallet.coins,
        note: `${def.action} ${def.name.toLowerCase()}${lostText}`,
        sessionId,
      });
      return;
    }
    case 'build': {
      if (obj) obj.built = true;
      bump(wallet, `build:${job.refId}`);
      return;
    }
    case 'crop': {
      if (obj?.crop) obj.crop = { ...obj.crop, ready: true };
      return;
    }
    case 'craft': {
      const recipe = idx.recipes[job.refId];
      if (!recipe) return;
      const count = job.count ?? 1;
      const outputs = Object.fromEntries(
        Object.entries(recipe.outputs).map(([id, n]) => [id, n * count]),
      );
      const { added, lost } = addItems(mw, outputs, idx);
      bump(wallet, 'craft', count);
      const lostText = Object.keys(lost).length
        ? ` (storage full, lost ${describeItems(lost, idx)})`
        : '';
      ledger.push({
        uid: mw.uid,
        reason: 'craft',
        coins: 0,
        items: added,
        balance: wallet.coins,
        note: `Crafted ${count > 1 ? `${count} × ` : ''}${recipe.name.toLowerCase()}${lostText}`,
        sessionId,
      });
      return;
    }
    case 'produce':
      return;
  }
}

/** Production buildings (quarry, beehive) turn effort into stored units, up to their capacity. */
function produce(mw: MemberWorld, objectId: string, effort: number, idx: ContentIndex): void {
  const obj = mw.village.objects.find((o) => o.id === objectId);
  const def = obj ? idx.buildings[obj.type]?.produces : undefined;
  if (!obj || !def || !obj.built) return;
  let stored = obj.stored ?? 0;
  let progress = (obj.progress ?? 0) + effort;
  while (progress >= def.effortPerUnit && stored < def.capacity) {
    progress -= def.effortPerUnit;
    stored += 1;
  }
  if (stored >= def.capacity) progress = 0;
  obj.stored = stored;
  obj.progress = round2(progress);
}

function producers(village: Village, idx: ContentIndex) {
  return village.objects.filter(
    (o) => o.kind === 'building' && o.built && idx.buildings[o.type]?.produces,
  );
}

/** Unlimited sessions: effort goes straight into the village. */
export function applyEffort(
  mw: MemberWorld,
  effort: number,
  idx: ContentIndex,
  ledger: LedgerDraft[],
  sessionId: string | null,
  minutes = 0,
): void {
  if (effort <= 0 && minutes <= 0) return;
  for (const job of activeJobs(mw.village, mw.wallet)) {
    if (isQueuedGather(job)) continue;
    job.effortDone = round2(
      Math.min(job.effortRequired, job.effortDone + progressFor(job, effort, minutes, mw, idx)),
    );
    if (job.effortDone >= job.effortRequired - 1e-9) completeJob(mw, job, idx, ledger, sessionId);
  }
  // Study minutes go down the gathering queue: what's left after one job finishes moves on.
  let left = minutes;
  for (const job of gatherQueue(mw.village)) {
    if (left <= 1e-9) break;
    const add = Math.min(left, Math.max(0, job.effortRequired - job.effortDone));
    left -= add;
    job.effortDone = round2(Math.min(job.effortRequired, job.effortDone + add));
    if (job.effortDone >= job.effortRequired - 1e-9) completeJob(mw, job, idx, ledger, sessionId);
  }
  if (effort > 0) for (const obj of producers(mw.village, idx)) produce(mw, obj.id, effort, idx);
}

/** How far a job moves: study minutes for gathering, effort (with bonuses) for the rest. */
function progressFor(
  job: Job,
  effort: number,
  minutes: number,
  mw: MemberWorld,
  idx: ContentIndex,
): number {
  return job.unit === 'minutes' ? minutes : effort * effortMultiplier(job, mw.village, idx);
}

/** Fixed sessions: effort is held per job (and per producer) until the session completes. */
export function escrowEffort(
  member: SessionMember,
  mw: MemberWorld,
  effort: number,
  idx: ContentIndex,
  minutes = 0,
): void {
  if (effort <= 0 && minutes <= 0) return;
  let left = minutes;
  for (const job of gatherQueue(mw.village)) {
    if (left <= 1e-9) break;
    const held = member.escrowEffort[job.id] ?? 0;
    const add = Math.min(left, Math.max(0, job.effortRequired - job.effortDone - held));
    left -= add;
    if (add > 0) member.escrowEffort[job.id] = round2(held + add);
  }
  for (const job of activeJobs(mw.village, mw.wallet)) {
    if (isQueuedGather(job)) continue;
    const held = member.escrowEffort[job.id] ?? 0;
    const room = Math.max(0, job.effortRequired - job.effortDone - held);
    const add = Math.min(room, progressFor(job, effort, minutes, mw, idx));
    if (add > 0) member.escrowEffort[job.id] = round2(held + add);
  }
  for (const obj of producers(mw.village, idx)) {
    const key = `prod:${obj.id}`;
    member.escrowEffort[key] = round2((member.escrowEffort[key] ?? 0) + effort);
  }
}

/**
 * Gather jobs started before gathering was timed in study minutes measure effort ("0 of 5
 * effort"). Converts them to minutes, keeping the share already done. Returns true if any changed.
 */
export function upgradeLegacyGather(village: Village, idx: ContentIndex): boolean {
  let changed = false;
  for (const job of village.jobs ?? []) {
    if (job.kind !== 'gather' || job.unit === 'minutes') continue;
    const minutes = idx.nature[job.refId]?.minutes ?? 30;
    const share = job.effortRequired > 0 ? Math.min(1, job.effortDone / job.effortRequired) : 0;
    job.effortRequired = minutes;
    job.effortDone = round2(share * minutes);
    job.unit = 'minutes';
    changed = true;
  }
  return changed;
}

/** Fixed session completed: apply the held effort. */
export function releaseEscrow(
  member: SessionMember,
  mw: MemberWorld,
  idx: ContentIndex,
  ledger: LedgerDraft[],
  sessionId: string,
): void {
  for (const [key, amount] of Object.entries(member.escrowEffort)) {
    if (key.startsWith('prod:')) {
      produce(mw, key.slice(5), amount, idx);
      continue;
    }
    const job = mw.village.jobs.find((j) => j.id === key);
    if (!job) continue;
    job.effortDone = round2(Math.min(job.effortRequired, job.effortDone + amount));
    if (job.effortDone >= job.effortRequired - 1e-9) completeJob(mw, job, idx, ledger, sessionId);
  }
  member.escrowEffort = {};
}

/**
 * Fixed session failed: progress made during it is never applied (it was only in escrow), and
 * everything started during it is destroyed. Coins and items spent on those jobs are gone.
 */
export function rollbackSessionJobs(
  mw: MemberWorld,
  sessionId: string,
): { destroyed: number; coinsLost: number } {
  const { village } = mw;
  const started = village.jobs.filter((j) => j.startedInSessionId === sessionId);
  let coinsLost = 0;
  for (const job of started) {
    coinsLost += job.coinsSpent;
    const obj = job.objectId ? village.objects.find((o) => o.id === job.objectId) : undefined;
    if (job.kind === 'build' && obj) {
      if (job.replaced) {
        // An upgrade: put the old building back.
        obj.type = job.replaced.type;
        obj.built = true;
      } else {
        village.objects = village.objects.filter((o) => o.id !== obj.id);
      }
    }
    if (job.kind === 'crop' && obj) obj.crop = null;
  }
  village.jobs = village.jobs.filter((j) => j.startedInSessionId !== sessionId);
  return { destroyed: started.length, coinsLost };
}
