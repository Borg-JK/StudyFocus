import { COINS_PER_STUDY_HOUR, LEISURE } from './constants';
import type { LeisureBalance, LeisurePrice, LeisureSite, PendingChange } from './types';

export function coinsToStudyHours(coins: number): number {
  return coins / COINS_PER_STUDY_HOUR;
}

export function studyHoursToCoins(hours: number): number {
  return Math.round(hours * COINS_PER_STUDY_HOUR);
}

export function pricePerMinute(p: LeisurePrice): number {
  return p.priceCoins / p.blockMinutes;
}

export function validateLeisurePrice(p: LeisurePrice): string | null {
  const ints = [p.blockMinutes, p.priceCoins, p.dailyCapMinutes];
  if (!ints.every((n) => Number.isInteger(n))) return 'Use whole numbers.';
  if (p.blockMinutes < 1 || p.blockMinutes > LEISURE.maxBlockMinutes)
    return `A block is 1 to ${LEISURE.maxBlockMinutes} minutes.`;
  if (p.priceCoins < 1 || p.priceCoins > LEISURE.maxPriceCoins)
    return `A price is 1 to ${LEISURE.maxPriceCoins} coins.`;
  if (p.dailyCapMinutes < p.blockMinutes || p.dailyCapMinutes > LEISURE.maxDailyCapMinutes)
    return `The daily cap must be at least one block and at most ${LEISURE.maxDailyCapMinutes} minutes.`;
  return null;
}

export interface PriceChangePlan {
  /** Fields that apply right away (stricter or unchanged). */
  immediate: LeisurePrice;
  /** Target to apply after the waiting period, when any part loosens. */
  pending: LeisurePrice | null;
}

/**
 * Splits a price edit into the part that applies now and the part that waits 7 days.
 * Cheaper per minute or a higher daily cap is "looser" and waits; everything else is immediate.
 */
export function planPriceChange(current: LeisurePrice, next: LeisurePrice): PriceChangePlan {
  const cheaper = pricePerMinute(next) < pricePerMinute(current) - 1e-9;
  const capUp = next.dailyCapMinutes > current.dailyCapMinutes;

  const immediate: LeisurePrice = {
    blockMinutes: cheaper ? current.blockMinutes : next.blockMinutes,
    priceCoins: cheaper ? current.priceCoins : next.priceCoins,
    dailyCapMinutes: capUp ? current.dailyCapMinutes : next.dailyCapMinutes,
  };
  // A smaller block with an unchanged cap could leave the cap below one block; keep it valid.
  if (immediate.dailyCapMinutes < immediate.blockMinutes) {
    immediate.dailyCapMinutes = immediate.blockMinutes;
  }
  return { immediate, pending: cheaper || capUp ? { ...next } : null };
}

/** Applies due pending changes. Returns the remaining queue and whether anything changed. */
export function applyDuePendingChanges(
  sites: Record<string, LeisureSite>,
  pending: PendingChange[],
  nowMs: number,
): { sites: Record<string, LeisureSite>; pending: PendingChange[]; changed: boolean } {
  const due = pending.filter((p) => p.effectiveAtMs <= nowMs);
  if (due.length === 0) return { sites, pending, changed: false };
  const next = { ...sites };
  for (const change of due.sort((a, b) => a.effectiveAtMs - b.effectiveAtMs)) {
    const site = next[change.siteId];
    if (!site) continue;
    if (change.kind === 'price') next[change.siteId] = { ...site, ...change.price };
    else delete next[change.siteId];
  }
  return { sites: next, pending: pending.filter((p) => p.effectiveAtMs > nowMs), changed: true };
}

/** Resets the daily usage counter when the study day has changed. */
export function rollBalance(balance: LeisureBalance | undefined, today: string): LeisureBalance {
  if (!balance) return { balanceSeconds: 0, day: today, usedSeconds: 0 };
  if (balance.day === today) return balance;
  return { ...balance, day: today, usedSeconds: 0 };
}

/** Seconds the site can still be used today (bought time limited by the daily cap). */
export function usableSecondsToday(site: LeisurePrice, balance: LeisureBalance): number {
  const capLeft = Math.max(0, site.dailyCapMinutes * 60 - balance.usedSeconds);
  return Math.max(0, Math.min(balance.balanceSeconds, capLeft));
}

/**
 * Whether one more block can be bought today: used + held + new block must fit in the daily cap.
 */
export function canBuyBlock(site: LeisurePrice, balance: LeisureBalance): boolean {
  return (
    balance.usedSeconds + balance.balanceSeconds + site.blockMinutes * 60 <=
    site.dailyCapMinutes * 60
  );
}
