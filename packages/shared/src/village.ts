import { DEFAULT_CONTENT_INDEX, ECONOMY, type ContentIndex } from './content';
import type { TerrainKind, Village, VillageObject } from './types';

export const PLOT_SIZE = ECONOMY.plots.size;

export function plotKey(px: number, py: number): string {
  return `${px},${py}`;
}

export function parsePlotKey(key: string): [number, number] {
  const [x, y] = key.split(',').map(Number);
  return [x ?? 0, y ?? 0];
}

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function plotOfTile(x: number, y: number): [number, number] {
  return [Math.floor(x / PLOT_SIZE), Math.floor(y / PLOT_SIZE)];
}

/** Small, fast, deterministic PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(a: number, b: number, c: number): number {
  let h = 2166136261 ^ a;
  h = Math.imul(h ^ b, 16777619);
  h = Math.imul(h ^ c, 16777619);
  h ^= h >>> 13;
  return h >>> 0;
}

export interface GeneratedPlot {
  terrain: Record<string, TerrainKind>;
  objects: VillageObject[];
}

/**
 * Generates the nature on a plot. Deterministic in (seed, px, py), so the same village always
 * gets the same land. The start plot has a clearing in the middle with the tent.
 */
export function generatePlot(
  seed: number,
  px: number,
  py: number,
  isStart: boolean,
): GeneratedPlot {
  const rnd = mulberry32(hash3(seed, px + 1000, py + 1000));
  const ox = px * PLOT_SIZE;
  const oy = py * PLOT_SIZE;
  const terrain: Record<string, TerrainKind> = {};
  const taken = new Set<string>();

  // A stream crosses some non-start plots; bridges let you walk over it.
  if (!isStart && rnd() < 0.35) {
    const horizontal = rnd() < 0.5;
    let offset = 5 + Math.floor(rnd() * 6);
    for (let i = 0; i < PLOT_SIZE; i++) {
      const x = horizontal ? ox + i : ox + offset;
      const y = horizontal ? oy + offset : oy + i;
      terrain[tileKey(x, y)] = 'water';
      taken.add(tileKey(x, y));
      // Meander a little, staying inside the plot.
      if (i % 4 === 3) offset = Math.min(10, Math.max(5, offset + (rnd() < 0.5 ? -1 : 1)));
    }
  }

  const objects: VillageObject[] = [];
  const inClearing = (lx: number, ly: number) =>
    isStart && lx >= 5 && lx <= 10 && ly >= 4 && ly <= 10;

  if (isStart) {
    const tx = ox + 7;
    const ty = oy + 6;
    objects.push({ id: 'tent', type: 'tent', kind: 'building', x: tx, y: ty, built: true });
    taken.add(tileKey(tx, ty));
  }

  const place = (type: string, count: number, edgeBias: number) => {
    let placed = 0;
    for (let attempt = 0; attempt < count * 20 && placed < count; attempt++) {
      let lx = Math.floor(rnd() * PLOT_SIZE);
      let ly = Math.floor(rnd() * PLOT_SIZE);
      if (rnd() < edgeBias) {
        // Push towards the plot edge so the middle stays open for building.
        if (rnd() < 0.5)
          lx = rnd() < 0.5 ? Math.floor(rnd() * 3) : PLOT_SIZE - 1 - Math.floor(rnd() * 3);
        else ly = rnd() < 0.5 ? Math.floor(rnd() * 3) : PLOT_SIZE - 1 - Math.floor(rnd() * 3);
      }
      if (inClearing(lx, ly)) continue;
      const key = tileKey(ox + lx, oy + ly);
      if (taken.has(key)) continue;
      taken.add(key);
      objects.push({ id: `n_${ox + lx}_${oy + ly}`, type, kind: 'nature', x: ox + lx, y: oy + ly });
      placed++;
    }
  };

  place('tree', 14 + Math.floor(rnd() * 5), 0.7);
  place('rock', 5 + Math.floor(rnd() * 3), 0.3);
  place('ore_rock', 1 + Math.floor(rnd() * 2), 0.5);
  place('bush', 4 + Math.floor(rnd() * 3), 0.4);

  return { terrain, objects };
}

export function createVillage(uid: string, seed: number, nowMs: number): Village {
  const start = generatePlot(seed, 0, 0, true);
  return {
    uid,
    plots: [plotKey(0, 0)],
    terrain: start.terrain,
    objects: start.objects,
    jobs: [],
    seed,
    updatedAtMs: nowMs,
  };
}

/** Footprint size of an object in tiles. */
export function footprint(
  obj: Pick<VillageObject, 'type' | 'kind'>,
  idx: ContentIndex = DEFAULT_CONTENT_INDEX,
) {
  if (obj.kind === 'building') {
    const def = idx.buildings[obj.type];
    return { w: def?.w ?? 1, h: def?.h ?? 1 };
  }
  return { w: 1, h: 1 };
}

export function tilesOf(
  obj: Pick<VillageObject, 'type' | 'kind' | 'x' | 'y'>,
  idx: ContentIndex = DEFAULT_CONTENT_INDEX,
): string[] {
  const { w, h } = footprint(obj, idx);
  const out: string[] = [];
  for (let dy = 0; dy < h; dy++)
    for (let dx = 0; dx < w; dx++) out.push(tileKey(obj.x + dx, obj.y + dy));
  return out;
}

/** Map of tile key → object id for every occupied tile. */
export function occupancy(
  village: Pick<Village, 'objects'>,
  idx: ContentIndex = DEFAULT_CONTENT_INDEX,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const obj of village.objects) for (const t of tilesOf(obj, idx)) map.set(t, obj.id);
  return map;
}

export function ownsTile(village: Pick<Village, 'plots'>, x: number, y: number): boolean {
  const [px, py] = plotOfTile(x, y);
  return village.plots.includes(plotKey(px, py));
}

/** Plots next to owned land that can be bought. */
export function buyablePlots(village: Pick<Village, 'plots'>): string[] {
  const owned = new Set(village.plots);
  const out = new Set<string>();
  for (const key of owned) {
    const [px, py] = parsePlotKey(key);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const k = plotKey(px + dx, py + dy);
      if (!owned.has(k)) out.add(k);
    }
  }
  return [...out].sort();
}
