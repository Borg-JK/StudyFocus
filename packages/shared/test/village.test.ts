import { describe, expect, it } from 'vitest';
import { buyablePlots, createVillage, generatePlot, occupancy, plotKey } from '../src';

describe('village generation', () => {
  it('is deterministic', () => {
    expect(generatePlot(42, 1, 0, false)).toEqual(generatePlot(42, 1, 0, false));
    expect(generatePlot(42, 1, 0, false)).not.toEqual(generatePlot(43, 1, 0, false));
  });

  it('starts with a tent, trees and rocks and no water', () => {
    const v = createVillage('u1', 7, 0);
    expect(v.plots).toEqual(['0,0']);
    expect(v.objects.filter((o) => o.type === 'tent')).toHaveLength(1);
    expect(v.objects.filter((o) => o.type === 'tree').length).toBeGreaterThanOrEqual(10);
    expect(v.objects.filter((o) => o.type === 'rock').length).toBeGreaterThanOrEqual(3);
    expect(Object.values(v.terrain)).not.toContain('water');
  });

  it('never stacks objects or puts them on water', () => {
    for (let seed = 1; seed < 40; seed++) {
      const p = generatePlot(seed, 2, -1, false);
      const occ = occupancy(p);
      expect(occ.size).toBe(p.objects.length);
      for (const o of p.objects) expect(p.terrain[`${o.x},${o.y}`]).toBeUndefined();
      for (const o of p.objects) {
        expect(o.x).toBeGreaterThanOrEqual(32);
        expect(o.x).toBeLessThan(48);
        expect(o.y).toBeGreaterThanOrEqual(-16);
        expect(o.y).toBeLessThan(0);
      }
    }
  });

  it('lists adjacent plots for sale', () => {
    expect(buyablePlots({ plots: [plotKey(0, 0)] })).toEqual(['-1,0', '0,-1', '0,1', '1,0']);
  });
});
