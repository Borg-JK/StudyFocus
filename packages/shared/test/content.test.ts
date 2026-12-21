import { describe, expect, it } from 'vitest';
import { CONTENT, DEFAULT_CONTENT_INDEX as idx } from '../src';

const isItem = (id: string) => id in idx.items;
const isTool = (id: string) => id in idx.tools;
const isBuilding = (id: string) => id in idx.buildings;

describe('content integrity', () => {
  it('has the v1 amounts', () => {
    expect(CONTENT.tools).toHaveLength(6);
    expect(CONTENT.items.filter((i) => i.category === 'resource')).toHaveLength(8);
    expect(CONTENT.buildings.length).toBeGreaterThanOrEqual(10);
    expect(CONTENT.recipes.length).toBeGreaterThanOrEqual(12);
    expect(CONTENT.quests.length).toBeGreaterThanOrEqual(10);
  });

  it('has unique ids across items, tools and buildings', () => {
    const ids = [...CONTENT.items, ...CONTENT.tools, ...CONTENT.buildings].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('references only things that exist', () => {
    for (const n of CONTENT.nature) {
      expect(isTool(n.tool), n.id).toBe(true);
      for (const y of Object.keys(n.yields)) expect(isItem(y), `${n.id} → ${y}`).toBe(true);
    }
    for (const c of CONTENT.crops) {
      expect(isItem(c.seed), c.id).toBe(true);
      for (const y of Object.keys(c.yields)) expect(isItem(y), `${c.id} → ${y}`).toBe(true);
    }
    for (const b of CONTENT.buildings) {
      for (const i of Object.keys(b.items)) expect(isItem(i), `${b.id} needs ${i}`).toBe(true);
      if (b.tool) expect(isTool(b.tool), b.id).toBe(true);
      if (b.upgradesFrom) expect(isBuilding(b.upgradesFrom), b.id).toBe(true);
      for (const r of b.requires ?? []) expect(isBuilding(r), b.id).toBe(true);
      if (b.produces) expect(isItem(b.produces.item), b.id).toBe(true);
    }
    for (const r of CONTENT.recipes) {
      for (const i of [...Object.keys(r.inputs), ...Object.keys(r.outputs)])
        expect(isItem(i), `${r.id}: ${i}`).toBe(true);
      if (r.station) expect(isBuilding(r.station), r.id).toBe(true);
      if (r.tool) expect(isTool(r.tool), r.id).toBe(true);
    }
    for (const id of Object.keys(CONTENT.bank.sells))
      expect(isItem(id) || isTool(id), id).toBe(true);
    for (const id of Object.keys(CONTENT.bank.buys)) {
      expect(
        idx.items[id]?.category === 'crafted' || idx.items[id]?.category === 'decoration',
        id,
      ).toBe(true);
    }
    for (const q of CONTENT.quests) {
      for (const i of Object.keys(q.reward.items)) expect(isItem(i), q.id).toBe(true);
      if (q.counter.startsWith('build:')) expect(isBuilding(q.counter.slice(6)), q.id).toBe(true);
    }
  });

  it('only lets the bank sell seeds, tools and basic resources', () => {
    for (const id of Object.keys(CONTENT.bank.sells)) {
      const cat = idx.items[id]?.category;
      expect(isTool(id) || cat === 'seed' || cat === 'resource', id).toBe(true);
    }
  });

  it('has a recipe or source for every building material', () => {
    for (const b of CONTENT.buildings) {
      for (const i of Object.keys(b.items)) {
        const sources =
          (CONTENT.bank.sells[i] ? 1 : 0) +
          CONTENT.nature.filter((n) => n.yields[i]).length +
          CONTENT.crops.filter((c) => c.yields[i]).length +
          CONTENT.recipes.filter((r) => r.outputs[i]).length;
        expect(sources, `${b.id} needs ${i}`).toBeGreaterThan(0);
      }
    }
  });
});
