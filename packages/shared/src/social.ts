/**
 * Gifts and sales between friends. Pure functions over both members' wallets and villages; the
 * API runs them in one transaction so a transfer is all or nothing.
 */
import { ActionError, describeBag } from './actions';
import type { ContentIndex, ItemBag } from './content';
import { roundCoins } from './economy';
import { hasItems, storageCap, takeItems, type LedgerDraft, type MemberWorld } from './jobs';
import type { Trade } from './types';

export const MAX_GIFT_COINS = 1000;
export const MAX_SALE_PRICE = 5000;

function fail(code: string, message: string): never {
  throw new ActionError(code, message);
}

/** Checks an item bag: known items, whole positive amounts, at most 10 kinds. */
export function checkBag(
  items: ItemBag,
  idx: ContentIndex,
  only?: (id: string) => boolean,
): ItemBag {
  const out: ItemBag = {};
  const entries = Object.entries(items).filter(([, n]) => n !== 0);
  if (entries.length > 10) fail('bad_input', 'Ten kinds of item at most.');
  for (const [id, n] of entries) {
    if (!idx.items[id]) fail('bad_input', `Unknown item: ${id}.`);
    if (only && !only(id)) fail('bad_input', `${idx.items[id]!.name} can’t be offered.`);
    if (!Number.isInteger(n) || n < 1 || n > 999)
      fail('bad_input', 'Amounts are whole numbers from 1 to 999.');
    out[id] = n;
  }
  return out;
}

/** Goods a friend can buy from you: anything crafted, decorations included. */
export function sellable(id: string, idx: ContentIndex): boolean {
  const c = idx.items[id]?.category;
  return c === 'crafted' || c === 'decoration';
}

/** Adds items to a wallet, refusing (not dropping) anything past the storage cap. */
function receive(mw: MemberWorld, items: ItemBag, idx: ContentIndex, whose: string) {
  const cap = storageCap(mw.village, idx);
  for (const [id, n] of Object.entries(items)) {
    if (idx.items[id]?.category === 'resource' && (mw.wallet.inventory[id] ?? 0) + n > cap)
      fail(
        'storage_full',
        `${whose} storage can’t hold that much ${idx.items[id]!.name.toLowerCase()}.`,
      );
  }
  for (const [id, n] of Object.entries(items))
    mw.wallet.inventory[id] = (mw.wallet.inventory[id] ?? 0) + n;
}

const negate = (items: ItemBag) =>
  Object.fromEntries(Object.entries(items).map(([id, n]) => [id, -n]));

export function giveGift(
  from: MemberWorld,
  to: MemberWorld,
  coins: number,
  rawItems: ItemBag,
  idx: ContentIndex,
  names: { from: string; to: string },
): { ledger: LedgerDraft[]; items: ItemBag } {
  const items = checkBag(rawItems, idx);
  if (!Number.isInteger(coins) || coins < 0 || coins > MAX_GIFT_COINS)
    fail('bad_input', `Gift between 0 and ${MAX_GIFT_COINS} coins.`);
  if (coins === 0 && !Object.keys(items).length)
    fail('bad_input', 'Add coins or something from your bag.');
  if (from.wallet.coins < coins)
    fail('cannot_afford', `You have ${Math.floor(from.wallet.coins)} coins.`);
  if (!hasItems(from.wallet, items)) fail('cannot_afford', 'You don’t have all of that.');
  receive(to, items, idx, 'Their');
  takeItems(from.wallet, items);
  from.wallet.coins = roundCoins(from.wallet.coins - coins);
  to.wallet.coins = roundCoins(to.wallet.coins + coins);
  from.wallet.counters.giftsSent = (from.wallet.counters.giftsSent ?? 0) + 1;
  const what = [coins ? `${coins} coins` : '', describeBag(items, idx)]
    .filter(Boolean)
    .join(' and ');
  return {
    items,
    ledger: [
      {
        uid: from.uid,
        reason: 'gift-sent',
        coins: -coins,
        items: negate(items),
        balance: from.wallet.coins,
        note: `Gift to @${names.to}: ${what}`,
        sessionId: null,
      },
      {
        uid: to.uid,
        reason: 'gift-received',
        coins,
        items,
        balance: to.wallet.coins,
        note: `Gift from @${names.from}: ${what}`,
        sessionId: null,
      },
    ],
  };
}

/** Puts goods on offer: they leave the seller's bag until the offer is accepted, declined or withdrawn. */
export function offerSale(
  from: MemberWorld,
  rawItems: ItemBag,
  price: number,
  idx: ContentIndex,
  toName: string,
): { ledger: LedgerDraft[]; items: ItemBag } {
  const items = checkBag(rawItems, idx, (id) => sellable(id, idx));
  if (!Object.keys(items).length) fail('bad_input', 'Pick something to sell.');
  if (!Number.isInteger(price) || price < 1 || price > MAX_SALE_PRICE)
    fail('bad_input', `Ask between 1 and ${MAX_SALE_PRICE} coins.`);
  if (!hasItems(from.wallet, items)) fail('cannot_afford', 'You don’t have all of that.');
  takeItems(from.wallet, items);
  return {
    items,
    ledger: [
      {
        uid: from.uid,
        reason: 'sale-offered',
        coins: 0,
        items: negate(items),
        balance: from.wallet.coins,
        note: `Offered to @${toName} for ${price} coins: ${describeBag(items, idx)}`,
        sessionId: null,
      },
    ],
  };
}

/** Accepts, declines or withdraws a pending sale. */
export function resolveSale(
  trade: Pick<Trade, 'from' | 'to' | 'items' | 'priceCoins' | 'status'>,
  outcome: 'accepted' | 'declined' | 'cancelled',
  seller: MemberWorld,
  buyer: MemberWorld | null,
  idx: ContentIndex,
  names: { from: string; to: string },
): LedgerDraft[] {
  if (trade.status !== 'pending') fail('not_pending', 'This offer is already settled.');
  const what = describeBag(trade.items, idx);
  if (outcome !== 'accepted') {
    receive(seller, trade.items, idx, 'Your');
    return [
      {
        uid: seller.uid,
        reason: 'sale-returned',
        coins: 0,
        items: trade.items,
        balance: seller.wallet.coins,
        note: `${outcome === 'declined' ? 'Declined' : 'Withdrawn'}: ${what}`,
        sessionId: null,
      },
    ];
  }
  if (!buyer) fail('not_found', 'Buyer missing.');
  if (buyer.wallet.coins < trade.priceCoins)
    fail('cannot_afford', `This costs ${trade.priceCoins} coins.`);
  receive(buyer, trade.items, idx, 'Your');
  buyer.wallet.coins = roundCoins(buyer.wallet.coins - trade.priceCoins);
  seller.wallet.coins = roundCoins(seller.wallet.coins + trade.priceCoins);
  return [
    {
      uid: seller.uid,
      reason: 'sale-sold',
      coins: trade.priceCoins,
      items: {},
      balance: seller.wallet.coins,
      note: `Sold to @${names.to}: ${what}`,
      sessionId: null,
    },
    {
      uid: buyer.uid,
      reason: 'sale-bought',
      coins: -trade.priceCoins,
      items: trade.items,
      balance: buyer.wallet.coins,
      note: `Bought from @${names.from}: ${what}`,
      sessionId: null,
    },
  ];
}
