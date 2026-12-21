/**
 * The Chrome extension against local dev: loads apps/extension/dist into Playwright's Chromium,
 * pairs it through the real content-script relay and opens blocked and allowed sites.
 */
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chromium, type BrowserContext, type Page, type Worker } from 'playwright';
import { APP, ROOT, api, assert, check, db, onboardedUser, shot, sleep, waitFor } from './harness';

const EXT_DIR = path.join(ROOT, 'apps/extension/dist');

/** Posts a message to the extension relay from an app page and waits for its reply. */
function relay(page: Page, type: string, payload?: unknown) {
  return page.evaluate(
    ([type, payload]) =>
      new Promise<unknown>((resolve) => {
        const id = Math.random().toString(36).slice(2);
        const timer = setTimeout(() => resolve(null), 8000);
        window.addEventListener('message', (e: MessageEvent) => {
          const m = e.data as { source?: string; type?: string; id?: string; payload?: unknown };
          if (m?.source === 'studyfocus-ext' && m.type === 'reply' && m.id === id) {
            clearTimeout(timer);
            resolve(m.payload);
          }
        });
        window.postMessage({ source: 'studyfocus-page', type, id, payload }, location.origin);
      }),
    [type, payload] as const,
  );
}

/** Navigates and returns where the tab ended up. Network errors are fine: offline sites. */
async function visit(page: Page, url: string): Promise<string> {
  await page.goto(url, { waitUntil: 'commit', timeout: 10_000 }).catch(() => undefined);
  await sleep(400);
  return page.url();
}

export async function extensionSuite() {
  const profile = mkdtempSync(path.join(tmpdir(), 'sf-e2e-'));
  let context: BrowserContext | null = null;
  try {
    const user = await onboardedUser('e2eext');
    const { token } = await api<{ token: string }>('/api/ext/pair', user.idToken, { label: 'E2E' });

    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: true,
      args: [`--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`],
    });
    const sw: Worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const extId = new URL(sw.url()).host;
    const app = await context.newPage();
    await app.goto(`${APP}/`);
    const page = await context.newPage();

    await check('relay answers a ping from the app origin', async () => {
      const reply = (await waitFor(() => relay(app, 'ping'), 'ping reply')) as { ok: boolean };
      assert(reply.ok, 'ping not ok');
    });

    await check('pairs through the relay and fetches state', async () => {
      const reply = (await relay(app, 'pair', { token, appUrl: APP })) as { paired?: boolean };
      assert(reply?.paired, `pair reply ${JSON.stringify(reply)}`);
      const stored = await sw.evaluate(() => chrome.storage.local.get(['token', 'state']));
      assert(stored.token === token, 'token not stored');
      assert(stored.state, 'no state after pairing');
    });

    await check('refuses a pairing token from a non-app origin', async () => {
      const other = await context!.newPage();
      await other.goto('about:blank');
      // The relay only runs on app origins, so nothing answers here.
      const reply = await other.evaluate(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve('no-relay'), 1500);
            window.postMessage({ source: 'studyfocus-page', type: 'ping', id: 'x' }, '*');
          }),
      );
      await other.close();
      assert(reply === 'no-relay', 'relay answered outside the app');
    });

    await check('leisure site without time is redirected to the block page', async () => {
      const url = await visit(page, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      assert(url.startsWith(`chrome-extension://${extId}/blocked.html`), `ended at ${url}`);
      const title = await page.locator('h1').textContent();
      assert(title?.includes('YouTube is closed'), `title was ${title}`);
      await shot(page, 'blocked-leisure');
    });

    await check('distraction sites stay open outside a session', async () => {
      const url = await visit(page, 'https://www.linkedin.com/feed/');
      assert(!url.startsWith('chrome-extension://'), `blocked: ${url}`);
    });

    const first = await api<{ sessionId: string }>('/api/sessions/start', user.idToken, {
      type: 'unlimited',
      mode: { kind: 'study' },
    });
    await relay(app, 'session-changed');

    await check('session blocks a distraction site and records a violation', async () => {
      const url = await visit(page, 'https://www.linkedin.com/feed/');
      assert(url.includes('blocked.html'), `ended at ${url}`);
      const title = await page.locator('h1').textContent();
      assert(title?.startsWith('Not during your study session'), `title was ${title}`);
      const note = await waitFor(() => page.locator('.note').textContent(), 'violation note');
      assert(note.includes('reset your rate'), `note was ${note}`);
      await shot(page, 'blocked-session');
      const sessions = await db
        .collection('sessions')
        .where('participants', 'array-contains', user.uid)
        .where('status', '==', 'active')
        .get();
      const member = sessions.docs[0]?.data().members?.[user.uid] as { violations: number };
      assert(member?.violations === 1, `violations ${member?.violations}`);
    });

    await check('the app itself stays reachable during a session', async () => {
      const url = await visit(page, `${APP}/session`);
      assert(url.startsWith(APP), `ended at ${url}`);
    });

    await check('popup shows the running session', async () => {
      const popup = await context!.newPage();
      await popup.goto(`chrome-extension://${extId}/popup.html`);
      const text = await waitFor(async () => {
        const t = await popup.locator('body').innerText();
        return t.includes('Study') ? t : null;
      }, 'popup session card');
      await popup.setViewportSize({ width: 360, height: 560 });
      await shot(popup, 'popup');
      await popup.close();
      assert(/End break|Take a break/i.test(text), 'no break control in popup');
    });

    await check('stopping the session lifts the block', async () => {
      await api('/api/sessions/stop', user.idToken, { sessionId: first.sessionId });
      await relay(app, 'session-changed');
      const url = await visit(page, 'https://www.linkedin.com/feed/');
      assert(!url.startsWith('chrome-extension://'), `still blocked: ${url}`);
    });

    await check('bought leisure time opens the site', async () => {
      await db.doc(`wallets/${user.uid}`).update({ coins: 1000 });
      await api('/api/leisure/buy', user.idToken, { siteId: 'youtube' });
      await relay(app, 'session-changed');
      const url = await visit(page, 'https://www.youtube.com/');
      assert(!url.startsWith('chrome-extension://'), `still blocked: ${url}`);
    });

    await check('a new session closes open leisure tabs without counting a violation', async () => {
      await api('/api/sessions/start', user.idToken, {
        type: 'unlimited',
        mode: { kind: 'study' },
      });
      await relay(app, 'session-changed');
      await waitFor(async () => (page.url().includes('blocked.html') ? true : null), 'redirect');
      assert(page.url().includes('nv=1'), `no nv flag: ${page.url()}`);
      await sleep(500);
      const sessions = await db
        .collection('sessions')
        .where('participants', 'array-contains', user.uid)
        .where('status', '==', 'active')
        .get();
      const member = sessions.docs[0]?.data().members?.[user.uid] as { violations: number };
      assert(member?.violations === 0, `violations ${member?.violations}`);
    });
  } finally {
    await context?.close().catch(() => undefined);
    rmSync(profile, { recursive: true, force: true });
  }
}
