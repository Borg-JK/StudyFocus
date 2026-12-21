import { type ContentIndex, DEFAULT_CONTENT_INDEX, type RecipeDef } from './content';
import { rate } from './economy';

/** One way to obtain a unit of something: coins paid and effort spent. */
export interface Cost {
  coins: number;
  effort: number;
}

function pareto(costs: Cost[]): Cost[] {
  const sorted = [...costs].sort((a, b) => a.coins - b.coins || a.effort - b.effort);
  const out: Cost[] = [];
  let bestEffort = Infinity;
  for (const c of sorted) {
    if (c.effort < bestEffort - 1e-12) {
      out.push(c);
      bestEffort = c.effort;
    }
  }
  return out;
}

function minkowski(a: Cost[], b: Cost[]): Cost[] {
  const out: Cost[] = [];
  for (const x of a)
    for (const y of b) out.push({ coins: x.coins + y.coins, effort: x.effort + y.effort });
  return pareto(out);
}

function scale(costs: Cost[], k: number): Cost[] {
  return costs.map((c) => ({ coins: c.coins * k, effort: c.effort * k }));
}

function total(bag: Record<string, number>): number {
  return Object.values(bag).reduce((s, n) => s + n, 0);
}

/**
 * Every Pareto-optimal way to get one unit of an item. Shared outputs (a rock giving ore and
 * stone) split their cost over all units produced, which understates cost: the safe direction.
 */
export function unitCosts(
  itemId: string,
  idx: ContentIndex = DEFAULT_CONTENT_INDEX,
  seen = new Set<string>(),
): Cost[] {
  if (seen.has(itemId)) return [];
  const nextSeen = new Set(seen).add(itemId);
  const { content } = idx;
  const options: Cost[] = [];

  const bankPrice = content.bank.sells[itemId];
  if (bankPrice !== undefined) options.push({ coins: bankPrice, effort: 0 });

  for (const n of Object.values(idx.nature)) {
    if (!n.yields[itemId]) continue;
    const units = total(n.yields);
    // Gathering is timed in minutes; in effort terms that's minutes at the reference rate.
    options.push({ coins: n.coins / units, effort: (n.minutes * referenceRate(idx)) / units });
  }

  const cropSpeed = 1 + content.economy.wellCropBonus;
  for (const crop of content.crops) {
    if (!crop.yields[itemId]) continue;
    const units = total(crop.yields);
    for (const seed of unitCosts(crop.seed, idx, nextSeen)) {
      options.push({
        coins: seed.coins / units,
        effort: (seed.effort + crop.effort / cropSpeed) / units,
      });
    }
  }

  for (const b of content.buildings) {
    if (b.produces?.item === itemId) options.push({ coins: 0, effort: b.produces.effortPerUnit });
  }

  for (const r of content.recipes) {
    if (!r.outputs[itemId]) continue;
    for (const c of recipeCosts(r, idx, nextSeen)) {
      const units = total(r.outputs);
      options.push({ coins: c.coins / units, effort: c.effort / units });
    }
  }

  return pareto(options);
}

/** Pareto-optimal (coins, effort) to run a recipe once, inputs included. */
export function recipeCosts(
  recipe: RecipeDef,
  idx: ContentIndex = DEFAULT_CONTENT_INDEX,
  seen = new Set<string>(),
): Cost[] {
  let acc: Cost[] = [{ coins: recipe.coins, effort: recipe.effort }];
  for (const [input, qty] of Object.entries(recipe.inputs)) {
    const unit = unitCosts(input, idx, seen);
    if (unit.length === 0) return [];
    acc = minkowski(acc, scale(unit, qty));
  }
  return acc;
}

/** Effort per minute used to turn effort into "study minutes" in the arbitrage check. */
export function referenceRate(idx: ContentIndex = DEFAULT_CONTENT_INDEX): number {
  const { economy } = idx.content;
  return rate(economy.arbitrage.referenceMinutes, 1, economy.curve);
}

export interface ArbitrageResult {
  recipeId: string;
  /** Bank price for one run of the recipe (all outputs sold). */
  revenue: number;
  /** Worst-case path. */
  coins: number;
  minutes: number;
  profitPerMinute: number;
  ok: boolean;
}

/**
 * Checks (P − c)/m ≤ 0.25·r0 for a recipe whose output the bank buys, over every production path.
 * m = effort / r(referenceMinutes). Paths with no effort must not be profitable at all.
 */
export function checkRecipeArbitrage(
  recipe: RecipeDef,
  idx: ContentIndex = DEFAULT_CONTENT_INDEX,
): ArbitrageResult | null {
  const { bank, economy } = idx.content;
  let revenue = 0;
  let sold = false;
  for (const [out, qty] of Object.entries(recipe.outputs)) {
    const p = bank.buys[out];
    if (p !== undefined) {
      revenue += p * qty;
      sold = true;
    }
  }
  if (!sold) return null;

  const limit = economy.arbitrage.maxProfitPerMinute * economy.curve.r0;
  const ref = referenceRate(idx);
  let worst: ArbitrageResult | null = null;
  for (const c of recipeCosts(recipe, idx)) {
    const minutes = c.effort / ref;
    const profit = revenue - c.coins;
    const perMinute = minutes > 0 ? profit / minutes : profit > 1e-9 ? Infinity : 0;
    const result: ArbitrageResult = {
      recipeId: recipe.id,
      revenue,
      coins: c.coins,
      minutes,
      profitPerMinute: perMinute,
      ok: perMinute <= limit + 1e-9,
    };
    if (!worst || result.profitPerMinute > worst.profitPerMinute) worst = result;
  }
  return worst;
}
