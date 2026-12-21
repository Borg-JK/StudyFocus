import { describe, expect, it } from 'vitest';
import {
  CONTENT,
  beta,
  builderSlotCost,
  checkRecipeArbitrage,
  cumulative,
  earnedBetween,
  fixedPayout,
  groupBeta,
  indexContent,
  modeMultiplier,
  plotCost,
  rate,
  referenceRate,
} from '../src';

describe('earning curve', () => {
  it('matches the spec sanity values', () => {
    expect(Math.round(cumulative(25))).toBe(33);
    expect(Math.round(cumulative(60))).toBe(104);
    expect(Math.round(cumulative(120))).toBe(285);
    expect(Math.round(cumulative(180))).toBe(537);
  });

  it('starts at r0 and grows', () => {
    expect(rate(0)).toBe(1);
    expect(rate(30)).toBeCloseTo(Math.pow(2, 0.8), 10);
    expect(rate(60)).toBeGreaterThan(rate(30));
  });

  it('is the integral of the rate', () => {
    let sum = 0;
    const steps = 60_000;
    const dt = 60 / steps;
    for (let i = 0; i < steps; i++) sum += rate((i + 0.5) * dt) * dt;
    expect(sum).toBeCloseTo(cumulative(60), 3);
  });

  it('adds up across heartbeats', () => {
    let total = 0;
    for (let i = 0; i < 60; i++) total += earnedBetween(i, i + 1);
    expect(total).toBeCloseTo(cumulative(60), 9);
  });

  it('applies the mode multiplier', () => {
    expect(modeMultiplier({ kind: 'study' })).toBe(1);
    expect(modeMultiplier('work')).toBe(1);
    expect(modeMultiplier('hobby')).toBe(0.2);
    expect(cumulative(60, 0.2)).toBeCloseTo(cumulative(60) * 0.2, 9);
  });
});

describe('fixed-session bonus', () => {
  it('is clamped to [1.3, 1.8]', () => {
    expect(beta(25)).toBe(1.3);
    expect(beta(30)).toBeCloseTo(1.3, 10);
    expect(beta(180)).toBeCloseTo(1.8, 10);
    expect(beta(240)).toBe(1.8);
  });

  it('grows with ln(T)', () => {
    expect(beta(60)).toBeCloseTo(1.3 + (0.5 * Math.log(2)) / Math.log(6), 10);
  });

  it('adds 0.2 for groups', () => {
    expect(groupBeta(60)).toBeCloseTo(beta(60) + 0.2, 10);
    expect(fixedPayout(60, 1, true)).toBeCloseTo((beta(60) + 0.2) * cumulative(60), 9);
  });
});

describe('land and slots', () => {
  it('prices the k-th extra plot as 200·1.6^(k−1)', () => {
    expect(plotCost(1)).toBe(200);
    expect(plotCost(2)).toBe(320);
    expect(plotCost(3)).toBe(512);
    expect(plotCost(4)).toBe(819);
  });

  it('doubles builder slot prices', () => {
    expect(builderSlotCost(1)).toBe(250);
    expect(builderSlotCost(2)).toBe(500);
  });
});

describe('no-arbitrage rule', () => {
  const limit = CONTENT.economy.arbitrage.maxProfitPerMinute;

  it('uses the fastest fixed-session rate as the reference', () => {
    expect(referenceRate()).toBeCloseTo(rate(240), 10);
  });

  it('covers every recipe the bank buys from', () => {
    const sold = CONTENT.recipes.filter((r) =>
      Object.keys(r.outputs).some((o) => o in CONTENT.bank.buys),
    );
    expect(sold.length).toBeGreaterThanOrEqual(12);
  });

  for (const recipe of CONTENT.recipes) {
    it(`${recipe.id}: (P − c) / m ≤ ${limit}·r0`, () => {
      const result = checkRecipeArbitrage(recipe);
      if (!result) return; // the bank does not buy this output
      expect(result.profitPerMinute, JSON.stringify(result)).toBeLessThanOrEqual(
        limit * CONTENT.economy.curve.r0,
      );
    });
  }

  it('catches a profitable recipe', () => {
    const bad = { ...CONTENT.recipes[0]!, id: 'test', inputs: { wood: 1 }, effort: 1 };
    const content = {
      ...CONTENT,
      bank: { ...CONTENT.bank, buys: { ...CONTENT.bank.buys, plank: 50 } },
    };
    const idx = indexContent(content);
    expect(checkRecipeArbitrage(bad, idx)?.ok).toBe(false);
  });
});
