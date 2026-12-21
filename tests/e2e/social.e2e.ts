/**
 * Friends, gifts, sales, visiting, group lobbies and history with two real browser users.
 */
import { chromium, type Page } from 'playwright';
import type { Wallet } from '@studyfocus/shared';
import {
  APP,
  assert,
  check,
  db,
  onboardedUser,
  shot,
  signInPage,
  waitFor,
  watchPage,
} from './harness';

const wallet = async (uid: string) => (await db.doc(`wallets/${uid}`).get()).data() as Wallet;

async function openMenuFor(page: Page, name: string) {
  await page.getByRole('button', { name: `More for ${name}` }).click();
}

export async function socialSuite() {
  const alice = await onboardedUser('e2ealice');
  const bob = await onboardedUser('e2ebob');
  await db.doc(`wallets/${alice.uid}`).update({ coins: 500, inventory: { bread: 3 } });
  await db.doc(`wallets/${bob.uid}`).update({ coins: 500 });

  const browser = await chromium.launch();
  const pa = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const pb = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  for (const p of [pa, pb])
    p.on('pageerror', (err) => console.log(`    [page error] ${err.message}`));
  watchPage(pa);
  try {
    await signInPage(pa, alice);
    await signInPage(pb, bob);

    await check('finds a user by username and sends a request', async () => {
      await pa.goto(`${APP}/friends`);
      await pa.getByLabel('Search by username').fill('e2eb');
      await pa.getByRole('button', { name: 'Add', exact: true }).click();
      await waitFor(
        async () => (await db.doc(`friendRequests/${alice.uid}_${bob.uid}`).get()).exists,
        'friend request doc',
      );
      await pa.getByText('Waiting for an answer').waitFor();
    });

    await check('the other user accepts', async () => {
      watchPage(pb);
      await pb.goto(`${APP}/friends`);
      await pb.getByText('Requests for you').waitFor();
      await pb.getByRole('button', { name: 'Accept' }).click();
      await waitFor(
        async () => (await db.doc(`users/${alice.uid}/friends/${bob.uid}`).get()).exists,
        'friend docs',
      );
      assert(
        !(await db.doc(`friendRequests/${alice.uid}_${bob.uid}`).get()).exists,
        'request left behind',
      );
      await pa.getByRole('link', { name: 'Visit' }).waitFor();
      watchPage(pa);
    });

    await check('shows both on this week’s leaderboard', async () => {
      const board = pa.locator('section', { has: pa.getByText('This week') });
      await waitFor(async () => (await board.locator('li').count()) === 2, 'two leaderboard rows');
      await shot(pa, 'friends');
    });

    await check('sends a gift of coins', async () => {
      const before = (await wallet(bob.uid)).coins;
      await openMenuFor(pa, 'e2ebob');
      await pa.getByRole('menuitem', { name: 'Send a gift' }).click();
      await pa.getByLabel('Coins').fill('25');
      await pa.getByRole('button', { name: 'Send gift' }).click();
      await waitFor(async () => (await wallet(bob.uid)).coins === before + 25, 'gift arrives');
      assert((await wallet(alice.uid)).coins === 475, 'sender not charged');
    });

    await check('offers bread and the friend buys it', async () => {
      await pa.getByRole('dialog').waitFor({ state: 'detached' });
      await openMenuFor(pa, 'e2ebob');
      await pa.getByRole('menuitem', { name: 'Offer goods' }).click();
      await pa.getByLabel('How many Bread').fill('2');
      await pa.getByLabel('Price').fill('40');
      await pa.getByRole('button', { name: 'Send offer' }).click();
      await waitFor(async () => (await wallet(alice.uid)).inventory.bread === 1, 'bread in crate');

      await pb.getByText('Open offers').waitFor();
      await pb.getByRole('button', { name: 'Buy' }).click();
      await waitFor(async () => (await wallet(bob.uid)).inventory.bread === 2, 'bread bought');
      assert((await wallet(alice.uid)).coins === 515, 'seller not paid');
      await pa.getByText('Recent gifts and trades').waitFor();
    });

    await check('visits a friend’s village read-only', async () => {
      await pa.goto(`${APP}/friends/visit/${bob.uid}`);
      await pa.getByText('e2ebob’s village').waitFor();
      await pa.locator('canvas').first().waitFor({ timeout: 60_000 });
      assert(
        (await pa.getByRole('button', { name: 'Build', exact: true }).count()) === 0,
        'build toolbar shown on a visit',
      );
      await shot(pa, 'visit');
    });

    await check('opens a group lobby and starts when both are ready', async () => {
      await pa.goto(`${APP}/friends`);
      await pa.getByRole('button', { name: 'Study together' }).click();
      await pa.getByRole('dialog').getByRole('checkbox').first().check();
      await pa.getByRole('button', { name: 'Open lobby' }).click();
      await pa.waitForURL('**/session');
      // The host is ready from the start; the lobby waits for the invitee.
      await pa.getByText('Waiting for 1').waitFor();
      const sessionId = (await wallet(alice.uid)).activeSessionId;
      assert(sessionId, 'host has no session');
      assert((await wallet(bob.uid)).activeSessionId === sessionId, 'friend not invited');

      await pb.goto(`${APP}/session`);
      await pb.getByText('Waiting for 1').waitFor();
      await shot(pb, 'lobby-mobile');
      await pb.getByRole('button', { name: 'I’m ready' }).click();
      await waitFor(
        async () => (await db.doc(`sessions/${sessionId}`).get()).data()?.status === 'active',
        'group session active',
      );
      await pb.getByRole('button', { name: 'Quit session' }).waitFor();
    });

    await check('lists coin history', async () => {
      await pa.goto(`${APP}/history`);
      await pa.getByRole('tab', { name: 'Coins and items' }).click();
      await pa.getByText('Gift sent').waitFor();
      await pa.getByText('Sold to a friend').waitFor();
      await shot(pa, 'history');
    });
  } finally {
    await browser.close();
  }
}
