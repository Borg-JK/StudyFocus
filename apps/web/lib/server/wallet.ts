import 'server-only';
import type { Transaction } from 'firebase-admin/firestore';
import {
  DEFAULT_SETTINGS,
  applyDuePendingChanges,
  isValidTimezone,
  type UserSettings,
  type Wallet,
} from '@studyfocus/shared';
import { refs } from './db';
import { HttpError } from './http';

/** Applies due pending leisure changes. Mutates and returns whether anything changed. */
export function maintainWallet(wallet: Wallet, nowMs: number): boolean {
  const res = applyDuePendingChanges(wallet.leisure, wallet.pendingChanges ?? [], nowMs);
  if (!res.changed) return false;
  wallet.leisure = res.sites;
  wallet.pendingChanges = res.pending;
  return true;
}

/** Reads a wallet inside a transaction and applies due maintenance. */
export async function getWallet(
  tx: Transaction,
  uid: string,
  nowMs: number,
): Promise<{ wallet: Wallet; dirty: boolean }> {
  const snap = await tx.get(refs.wallet(uid));
  if (!snap.exists) throw new HttpError(409, 'no_wallet', 'Finish onboarding first.');
  const wallet = snap.data() as Wallet;
  wallet.pendingChanges ??= [];
  wallet.leisureBalances ??= {};
  wallet.counters ??= {};
  wallet.questsClaimed ??= {};
  wallet.inventory ??= {};
  wallet.tools ??= [];
  const dirty = maintainWallet(wallet, nowMs);
  return { wallet, dirty };
}

export async function getSettings(tx: Transaction | null, uid: string): Promise<UserSettings> {
  const ref = refs.settings(uid);
  const snap = tx ? await tx.get(ref) : await ref.get();
  const data = (snap.exists ? snap.data() : {}) as Partial<UserSettings>;
  const settings: UserSettings = { ...DEFAULT_SETTINGS, ...data };
  if (!isValidTimezone(settings.timezone)) settings.timezone = DEFAULT_SETTINGS.timezone;
  return settings;
}

export function roundCoinsValue(x: number): number {
  return Math.round(x * 100) / 100;
}

export function addCounter(wallet: Wallet, key: string, by = 1): void {
  wallet.counters[key] = (wallet.counters[key] ?? 0) + by;
}
