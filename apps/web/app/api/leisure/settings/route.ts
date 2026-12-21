import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  LEISURE,
  normalizeDomainList,
  planPriceChange,
  validateLeisurePrice,
  type LeisureSite,
  type PendingChange,
} from '@studyfocus/shared';
import { db, refs } from '@/lib/server/db';
import { badRequest, json, notFound, readJson, withAuth } from '@/lib/server/http';
import { getWallet } from '@/lib/server/wallet';

const Price = z.object({
  blockMinutes: z.number().int(),
  priceCoins: z.number().int(),
  dailyCapMinutes: z.number().int(),
});

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('update'), siteId: z.string(), price: Price }),
  z.object({
    action: z.literal('add'),
    label: z.string().trim().min(1).max(40),
    domains: z.array(z.string()).min(1).max(10),
    price: Price,
  }),
  z.object({ action: z.literal('remove'), siteId: z.string() }),
  z.object({ action: z.literal('cancel'), changeId: z.string() }),
]);

/**
 * Leisure settings. Stricter changes apply now. Cheaper prices, higher caps and removing a site
 * wait 7 days in `pendingChanges`.
 */
export const POST = withAuth(async (req, { uid }) => {
  const body = await readJson(req, Body);
  const result = await db().runTransaction(async (tx) => {
    const now = Date.now();
    const { wallet } = await getWallet(tx, uid, now);
    const effectiveAtMs = now + LEISURE.loosenDelayMs;
    let message = 'Saved.';

    switch (body.action) {
      case 'update': {
        const site = wallet.leisure[body.siteId];
        if (!site) throw notFound('That site is not on your list.');
        const problem = validateLeisurePrice(body.price);
        if (problem) throw badRequest(problem);
        const plan = planPriceChange(site, body.price);
        wallet.leisure[body.siteId] = { ...site, ...plan.immediate };
        // A new edit replaces any earlier pending price change for this site.
        wallet.pendingChanges = wallet.pendingChanges.filter(
          (c) => !(c.kind === 'price' && c.siteId === body.siteId),
        );
        if (plan.pending) {
          const change: PendingChange = {
            id: randomUUID(),
            kind: 'price',
            siteId: body.siteId,
            price: plan.pending,
            createdAtMs: now,
            effectiveAtMs,
          };
          wallet.pendingChanges.push(change);
          message = 'Saved. The cheaper part applies in 7 days.';
        }
        break;
      }
      case 'add': {
        const problem = validateLeisurePrice(body.price);
        if (problem) throw badRequest(problem);
        const domains = normalizeDomainList(body.domains);
        if (domains.length === 0)
          throw badRequest('Add at least one valid domain, like reddit.com.');
        const taken = Object.values(wallet.leisure).flatMap((s) => s.domains);
        const dupe = domains.find((d) => taken.includes(d));
        if (dupe) throw badRequest(`${dupe} is already on your list.`);
        if (Object.keys(wallet.leisure).length >= 20)
          throw badRequest('That is enough leisure sites.');
        const id = `site_${randomUUID().slice(0, 8)}`;
        const site: LeisureSite = { id, label: body.label, domains, ...body.price };
        wallet.leisure[id] = site;
        message = `${body.label} is now blocked unless you buy time.`;
        break;
      }
      case 'remove': {
        if (!wallet.leisure[body.siteId]) throw notFound('That site is not on your list.');
        if (
          wallet.pendingChanges.some((c) => c.kind === 'remove-site' && c.siteId === body.siteId)
        ) {
          throw badRequest('That site is already set to be removed.');
        }
        wallet.pendingChanges.push({
          id: randomUUID(),
          kind: 'remove-site',
          siteId: body.siteId,
          createdAtMs: now,
          effectiveAtMs,
        });
        message = 'It stays blocked for 7 more days, then comes off the list.';
        break;
      }
      case 'cancel': {
        const before = wallet.pendingChanges.length;
        wallet.pendingChanges = wallet.pendingChanges.filter((c) => c.id !== body.changeId);
        if (wallet.pendingChanges.length === before)
          throw notFound('That change already applied or was cancelled.');
        message = 'Cancelled.';
        break;
      }
    }

    wallet.updatedAtMs = now;
    tx.set(refs.wallet(uid), wallet);
    return { message };
  });
  return json({ ok: true, ...result });
});
