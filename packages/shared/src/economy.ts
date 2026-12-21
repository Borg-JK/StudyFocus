import { ECONOMY, type EconomyDef } from './content';
import type { FocusCategory, SessionMode } from './types';

type Curve = EconomyDef['curve'];

/** Earning rate per active minute at curve position t (minutes): r(t) = r0·m·(1 + t/τ)^α. */
export function rate(tMinutes: number, multiplier = 1, curve: Curve = ECONOMY.curve): number {
  const t = Math.max(0, tMinutes);
  return curve.r0 * multiplier * Math.pow(1 + t / curve.tau, curve.alpha);
}

/** Total earned over an unbroken run of T active minutes: C(T). */
export function cumulative(tMinutes: number, multiplier = 1, curve: Curve = ECONOMY.curve): number {
  const t = Math.max(0, tMinutes);
  const { r0, tau, alpha } = curve;
  return ((r0 * multiplier * tau) / (alpha + 1)) * (Math.pow(1 + t / tau, alpha + 1) - 1);
}

/** Earned between curve positions t0 and t1 (minutes): C(t1) − C(t0). */
export function earnedBetween(
  t0: number,
  t1: number,
  multiplier = 1,
  curve: Curve = ECONOMY.curve,
): number {
  if (t1 <= t0) return 0;
  return cumulative(t1, multiplier, curve) - cumulative(t0, multiplier, curve);
}

/** Fixed-session bonus β(T) = 1.3 + 0.5·ln(T/30)/ln 6, clamped to [1.3, 1.8]. */
export function beta(plannedMinutes: number, economy: EconomyDef = ECONOMY): number {
  const { min, max } = economy.beta;
  const raw = min + (max - min) * (Math.log(plannedMinutes / 30) / Math.log(6));
  return Math.min(max, Math.max(min, raw));
}

/** Group fixed sessions get β(T) + 0.2. */
export function groupBeta(plannedMinutes: number, economy: EconomyDef = ECONOMY): number {
  return beta(plannedMinutes, economy) + economy.beta.groupBonus;
}

/** Payout of a completed fixed session: β·C(T) (β_group for group sessions). */
export function fixedPayout(
  plannedMinutes: number,
  multiplier: number,
  group: boolean,
  economy: EconomyDef = ECONOMY,
): number {
  const b = group ? groupBeta(plannedMinutes, economy) : beta(plannedMinutes, economy);
  return b * cumulative(plannedMinutes, multiplier, economy.curve);
}

export function modeMultiplier(
  mode: SessionMode | { kind: 'study' } | FocusCategory,
  economy: EconomyDef = ECONOMY,
): number {
  if (typeof mode === 'string') return economy.modeMultipliers[mode];
  if (mode.kind === 'study') return economy.modeMultipliers.study;
  return economy.modeMultipliers[mode.category];
}

/** Cost of the k-th extra plot (k ≥ 1): 200·1.6^(k−1). Rounded to whole coins. */
export function plotCost(k: number, economy: EconomyDef = ECONOMY): number {
  if (k < 1) return 0;
  return Math.round(economy.plots.base * Math.pow(economy.plots.growth, k - 1));
}

/** Cost of the n-th extra builder slot (n ≥ 1). */
export function builderSlotCost(n: number, economy: EconomyDef = ECONOMY): number {
  if (n < 1) return 0;
  return Math.round(economy.builderSlots.base * Math.pow(economy.builderSlots.growth, n - 1));
}

/** Rounds coins for storage: two decimals keep fractional per-minute earnings without float noise. */
export function roundCoins(x: number): number {
  return Math.round(x * 100) / 100;
}
