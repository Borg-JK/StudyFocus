import { describe, expect, it } from 'vitest';
import {
  ActionError,
  DEFAULT_CONTENT_INDEX as idx,
  createVillage,
  giveGift,
  offerSale,
  resolveSale,
  type MemberWorld,
  type Wallet,
} from '../src';

const NOW = Date.UTC(2026, 11, 21, 9, 0);
const names = { from: 'alice', to: 'bob' };

function member(uid: string, w: Partial<Wallet> = {}): MemberWorld {
  return {
    uid,
    wallet: {
      uid,
      coins: 100,
      inventory: {},
      tools: [],
      builderSlots: 1,
      leisure: {},
      leisureBalances: {},
      pendingChanges: [],
      counters: {},
      questsClaimed: {},
      activeSessionId: null,
      onboardedAtMs: NOW,
      updatedAtMs: NOW,
      ...w,
    },
    village: createVillage(uid, 1, NOW),
    stats: {
      uid,
      days: {},
      weeks: {},
      totalMinutes: 0,
      streak: 0,
      lastStudyDay: null,
      updatedAtMs: NOW,
    },
    timezone: 'Europe/Amsterdam',
  };
}

const code = (fn: () => unknown) => {
  try {
    fn();
    return null;
  } catch (e) {
    if (e instanceof ActionError) return e.code;
    throw e;
  }
};

describe('gifts', () => {
  it('moves coins and items and logs both sides', () => {
    const a = member('a', { inventory: { wood: 10 } });
    const b = member('b');
    const { ledger } = giveGift(a, b, 30, { wood: 4 }, idx, names);
    expect(a.wallet.coins).toBe(70);
    expect(b.wallet.coins).toBe(130);
    expect(a.wallet.inventory.wood).toBe(6);
    expect(b.wallet.inventory.wood).toBe(4);
    expect(ledger.map((l) => l.reason)).toEqual(['gift-sent', 'gift-received']);
    expect(a.wallet.counters.giftsSent).toBe(1);
  });

  it('refuses more than you have, empty gifts and a full storehouse', () => {
    const a = member('a', { inventory: { wood: 70 } });
    const b = member('b', { inventory: { wood: 55 } });
    expect(code(() => giveGift(a, b, 200, {}, idx, names))).toBe('cannot_afford');
    expect(code(() => giveGift(a, b, 0, {}, idx, names))).toBe('bad_input');
    expect(code(() => giveGift(a, b, 0, { wood: 10 }, idx, names))).toBe('storage_full');
    expect(a.wallet.inventory.wood).toBe(70);
  });
});

describe('sales', () => {
  it('holds goods while pending, then swaps them for coins', () => {
    const a = member('a', { inventory: { chair: 2 } });
    const b = member('b');
    offerSale(a, { chair: 2 }, 40, idx, 'bob');
    expect(a.wallet.inventory.chair ?? 0).toBe(0);
    const trade = {
      from: 'a',
      to: 'b',
      items: { chair: 2 },
      priceCoins: 40,
      status: 'pending' as const,
    };
    resolveSale(trade, 'accepted', a, b, idx, names);
    expect(a.wallet.coins).toBe(140);
    expect(b.wallet.coins).toBe(60);
    expect(b.wallet.inventory.chair).toBe(2);
  });

  it('returns goods when declined and only sells crafted goods', () => {
    const a = member('a', { inventory: { chair: 1, wood: 5 } });
    expect(code(() => offerSale(a, { wood: 5 }, 10, idx, 'bob'))).toBe('bad_input');
    offerSale(a, { chair: 1 }, 10, idx, 'bob');
    const trade = {
      from: 'a',
      to: 'b',
      items: { chair: 1 },
      priceCoins: 10,
      status: 'pending' as const,
    };
    resolveSale(trade, 'declined', a, null, idx, names);
    expect(a.wallet.inventory.chair).toBe(1);
    expect(
      code(() =>
        resolveSale({ ...trade, status: 'declined' }, 'accepted', a, member('b'), idx, names),
      ),
    ).toBe('not_pending');
  });

  it('a buyer without the coins can’t accept', () => {
    const a = member('a');
    const b = member('b', { coins: 5 });
    const trade = {
      from: 'a',
      to: 'b',
      items: { chair: 1 },
      priceCoins: 10,
      status: 'pending' as const,
    };
    expect(code(() => resolveSale(trade, 'accepted', a, b, idx, names))).toBe('cannot_afford');
  });
});
