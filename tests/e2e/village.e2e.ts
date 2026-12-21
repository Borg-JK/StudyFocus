/**
 * The village, bank, crafting and quests in a real browser: signs in through the emulator-only
 * hook, clicks tiles in the Phaser canvas and checks what lands in Firestore.
 */
import { chromium, type Page } from 'playwright';
import {
  DEFAULT_CONTENT_INDEX as idx,
  placementProblem,
  type Village,
  type Wallet,
} from '@studyfocus/shared';
import {
  APP,
  assert,
  check,
  db,
  onboardedUser,
  shot,
  sleep,
  signInPage,
  waitFor,
  watchPage,
} from './harness';

type Hook = {
  tileToClient: (x: number, y: number) => { x: number; y: number };
  playerTile: () => [number, number];
};

const village = async (uid: string) => (await db.doc(`villages/${uid}`).get()).data() as Village;
const wallet = async (uid: string) => (await db.doc(`wallets/${uid}`).get()).data() as Wallet;

async function clickTile(page: Page, x: number, y: number) {
  const pt = await page.evaluate(
    ([x, y]) => (window as unknown as { __sfVillage: Hook }).__sfVillage.tileToClient(x, y),
    [x, y] as const,
  );
  await page.mouse.click(pt.x, pt.y);
}

/** A free 1×1 land tile on the start plot, ideally near the middle. */
function freeTile(v: Village): [number, number] {
  for (let r = 0; r < 8; r++)
    for (let y = 8 - r; y <= 8 + r; y++)
      for (let x = 8 - r; x <= 8 + r; x++)
        if (!placementProblem(v, { w: 1, h: 1 }, x, y, idx) && v.terrain[`${x},${y}`] !== 'path')
          return [x, y];
  throw new Error('no free tile');
}

export async function villageSuite() {
  const user = await onboardedUser('e2evillage');
  await db.doc(`wallets/${user.uid}`).update({
    coins: 2000,
    tools: ['axe', 'hammer', 'hoe', 'saw'],
    inventory: { wood: 30, stone: 20, bench: 1, wheat_seeds: 2 },
  });

  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  page.on('pageerror', (err) => console.log(`    [page error] ${err.message}`));
  watchPage(page);
  try {
    await signInPage(page, user);
    await page.goto(`${APP}/village`);
    await page.waitForFunction(() => '__sfVillage' in window, null, { timeout: 60_000 });
    await sleep(800);

    await check('renders the village with the HUD', async () => {
      assert(await page.locator('canvas').first().isVisible(), 'no canvas');
      assert(
        await page.getByRole('link', { name: 'Start a session' }).isVisible(),
        'no session button',
      );
      await shot(page, 'village');
    });

    await check('walks with the keyboard', async () => {
      const before = await page.evaluate(() =>
        (window as unknown as { __sfVillage: Hook }).__sfVillage.playerTile(),
      );
      await page
        .locator('canvas')
        .first()
        .click({ position: { x: 5, y: 5 } })
        .catch(() => undefined);
      await page.keyboard.down('KeyS');
      await sleep(700);
      await page.keyboard.up('KeyS');
      const after = await page.evaluate(() =>
        (window as unknown as { __sfVillage: Hook }).__sfVillage.playerTile(),
      );
      assert(after[1] > before[1] || after[0] !== before[0], `player stayed at ${before}`);
    });

    await check('chops a tree from its panel', async () => {
      const v = await village(user.uid);
      const [px, py] = await page.evaluate(() =>
        (window as unknown as { __sfVillage: Hook }).__sfVillage.playerTile(),
      );
      const tree = v.objects
        .filter((o) => o.type === 'tree')
        .sort((a, b) => Math.hypot(a.x - px, a.y - py) - Math.hypot(b.x - px, b.y - py))[0]!;
      await clickTile(page, tree.x, tree.y);
      const button = page.getByRole('button', { name: 'Chop', exact: true });
      await button.waitFor({ timeout: 5000 });
      await shot(page, 'village-tree');
      await button.click();
      await waitFor(
        async () => (await village(user.uid)).jobs.some((j) => j.objectId === tree.id),
        'gather job',
      );
      assert((await wallet(user.uid)).coins === 1997, 'coins not charged');
    });

    await check('places a farm plot from the build menu', async () => {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Build', exact: true }).click();
      const row = page.locator('li', { hasText: 'Farm plot' });
      await row.getByRole('button', { name: 'Place' }).click();
      await page.getByText('Placing a farm plot').waitFor();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      const [x, y] = freeTile(await village(user.uid));
      await clickTile(page, x, y);
      await waitFor(
        async () =>
          (await village(user.uid)).objects.some(
            (o) => o.type === 'farm_plot' && o.x === x && o.y === y,
          ),
        'farm plot',
      );
    });

    await check('plants wheat on a finished plot', async () => {
      const v = await village(user.uid);
      const plot = v.objects.find((o) => o.type === 'farm_plot')!;
      // Builds finish with study effort; skip ahead by finishing it directly.
      await db.doc(`villages/${user.uid}`).update({
        objects: v.objects.map((o) => (o.id === plot.id ? { ...o, built: true, crop: null } : o)),
        jobs: v.jobs.filter((j) => j.objectId !== plot.id),
      });
      await sleep(600);
      await clickTile(page, plot.x, plot.y);
      await page.getByRole('button', { name: /Wheat/ }).click();
      await waitFor(
        async () => (await village(user.uid)).jobs.some((j) => j.kind === 'crop'),
        'crop job',
      );
      assert(((await wallet(user.uid)).inventory.wheat_seeds ?? 0) === 1, 'seed not used');
    });

    await check('places a bench from the bag', async () => {
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Bag' }).click();
      await page.locator('li', { hasText: 'Bench' }).getByRole('button', { name: 'Place' }).click();
      await page.getByRole('dialog').waitFor({ state: 'detached' });
      const [x, y] = freeTile(await village(user.uid));
      await clickTile(page, x, y);
      await waitFor(
        async () => (await village(user.uid)).objects.some((o) => o.type === 'bench'),
        'bench',
      );
    });

    await check('buys the next plot of land', async () => {
      await page.keyboard.press('Escape');
      await clickTile(page, 17, 8);
      await page.getByRole('button', { name: /Buy for/ }).click();
      await waitFor(async () => (await village(user.uid)).plots.length === 2, 'second plot');
      await sleep(600);
      await shot(page, 'village-after');
    });

    await check('lays a path by dragging', async () => {
      await page.getByRole('button', { name: 'Paths' }).click();
      const v = await village(user.uid);
      const [x, y] = freeTile(v);
      const a = await page.evaluate(
        ([x, y]) => (window as unknown as { __sfVillage: Hook }).__sfVillage.tileToClient(x, y),
        [x, y] as const,
      );
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(a.x + 40, a.y, { steps: 5 });
      await page.mouse.up();
      await waitFor(
        async () => Object.values((await village(user.uid)).terrain).includes('path'),
        'path tile',
      );
      await page.getByRole('button', { name: 'Done' }).click();
    });

    await check('bank sells seeds and buys crafted goods', async () => {
      await db.doc(`wallets/${user.uid}`).update({ 'inventory.plank': 3 });
      await page.goto(`${APP}/shop`);
      const seeds = page.locator('li', { hasText: 'Carrot seeds' });
      await seeds.getByLabel('How many Carrot seeds').fill('3');
      await seeds.getByRole('button', { name: /Buy/ }).click();
      await waitFor(
        async () => (await wallet(user.uid)).inventory.carrot_seeds === 3,
        'seeds bought',
      );
      const planks = page.locator('#sell li', { hasText: 'Plank' });
      await planks.getByLabel('How many Plank').fill('3');
      await planks.getByRole('button', { name: /Sell/ }).click();
      await waitFor(async () => !(await wallet(user.uid)).inventory.plank, 'planks sold');
      await shot(page, 'bank');
    });

    await check('crafts rope by hand', async () => {
      await db.doc(`wallets/${user.uid}`).update({ 'inventory.fiber': 6 });
      await page.goto(`${APP}/crafting`);
      const rope = page.locator('#hand li', { hasText: 'Rope' });
      await rope.getByLabel('How many Rope').fill('2');
      await rope.getByRole('button', { name: 'Craft' }).click();
      await waitFor(
        async () => (await village(user.uid)).jobs.some((j) => j.kind === 'craft' && j.count === 2),
        'craft job',
      );
      await shot(page, 'crafting');
    });

    await check('claims a finished quest', async () => {
      await page.goto(`${APP}/quests`);
      const before = (await wallet(user.uid)).coins;
      // Buying a tool through the bank counts toward "Tool up".
      await db.doc(`wallets/${user.uid}`).update({ 'counters.toolsBought': 1 });
      const card = page.locator('li', { hasText: 'Tool up' });
      await card.getByRole('button', { name: 'Claim reward' }).click();
      await waitFor(async () => (await wallet(user.uid)).questsClaimed.first_tool, 'quest claimed');
      assert((await wallet(user.uid)).coins === before + 15, 'reward not paid');
      await shot(page, 'quests');
    });

    await check('pastes links into the block list and says what happened', async () => {
      const paste = async (text: string) => {
        await page.evaluate((t) => navigator.clipboard.writeText(t), text);
        await page.keyboard.press('ControlOrMeta+V');
      };
      await page.goto(`${APP}/settings`);
      const field = page.getByLabel('Add a site or paste links').first();
      const note = page.locator('#blocking form + p');
      await field.click();
      await paste('[News](https://www.nu.nl/net-binnen) <https://chatgpt.com/c/1>');
      await note.filter({ hasText: 'Added nu.nl and chatgpt.com.' }).waitFor();
      await waitFor(async () => {
        const list = (await db.doc(`users/${user.uid}/settings/main`).get()).get(
          'distractionSites',
        ) as string[] | undefined;
        return list?.includes('nu.nl') && list.includes('chatgpt.com');
      }, 'pasted sites saved');
      await field.click();
      await paste('https://www.nu.nl/');
      await note.filter({ hasText: 'nu.nl is already on the list.' }).waitFor();
    });

    await check('fits a phone screen', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${APP}/village`);
      await page.waitForFunction(() => '__sfVillage' in window, null, { timeout: 30_000 });
      await sleep(800);
      assert(await page.getByRole('toolbar', { name: 'Village tools' }).isVisible(), 'no toolbar');
      await shot(page, 'village-phone');
    });
  } finally {
    watchPage(null);
    await browser.close();
  }
}
