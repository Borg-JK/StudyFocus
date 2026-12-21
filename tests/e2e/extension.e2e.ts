/**
 * End-to-end check of the Chrome extension against local dev.
 *
 * Runs inside `firebase emulators:exec` (see `npm run test:e2e`): starts `next dev` on :3000 with
 * the Firestore and Auth emulators, loads apps/extension/dist into Playwright's Chromium, pairs it
 * through the real content-script relay and then opens blocked and allowed sites.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chromium, type BrowserContext, type Page, type Worker } from 'playwright';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const ROOT = path.resolve(import.meta.dirname, '../..');
const EXT_DIR = path.join(ROOT, 'apps/extension/dist');
const APP = 'http://localhost:3000';
const PROJECT = 'demo-studyfocus';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;

if (!process.env.FIRESTORE_EMULATOR_HOST || !AUTH_HOST) {
  console.error('Run with npm run test:e2e');
  process.exit(1);
}

const db = getFirestore(initializeApp({ projectId: PROJECT }));
const results: { name: string; ok: boolean; detail?: string }[] = [];

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, detail });
    console.log(`  ✗ ${name}\n    ${detail}`);
  }
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const SHOTS = process.env.E2E_SHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(fn: () => Promise<T | null | undefined>, what: string, ms = 15_000) {
  const until = Date.now() + ms;
  for (;;) {
    const value = await fn().catch(() => null);
    if (value) return value;
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
    await sleep(250);
  }
}

async function api<T>(route: string, token: string, body?: unknown): Promise<T> {
  const res = await fetch(`${APP}${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json()) as T;
  if (!res.ok) throw new Error(`${route} → ${res.status} ${JSON.stringify(data)}`);
  return data;
}

async function signUp() {
  const email = `e2e${Math.random().toString(36).slice(2)}@test.dev`;
  const res = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'password123', returnSecureToken: true }),
    },
  );
  const data = (await res.json()) as { localId: string; idToken: string };
  return { uid: data.localId, idToken: data.idToken };
}

function startNext(): ChildProcess {
  const child = spawn('npx', ['next', 'dev', '-p', '3000'], {
    cwd: path.join(ROOT, 'apps/web'),
    env: {
      ...process.env,
      FIREBASE_ADMIN_PROJECT_ID: PROJECT,
      NEXT_PUBLIC_APP_URL: APP,
      NEXT_TELEMETRY_DISABLED: '1',
    },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr?.on('data', (d: Buffer) => process.stderr.write(`[next] ${d}`));
  return child;
}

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

async function main() {
  const next = startNext();
  const profile = mkdtempSync(path.join(tmpdir(), 'sf-e2e-'));
  let context: BrowserContext | null = null;
  try {
    console.log('Waiting for next dev…');
    await waitFor(
      async () => (await fetch(`${APP}/api/ext/state`)).status === 401,
      'next dev on :3000',
      120_000,
    );

    const user = await signUp();
    await db
      .doc(`users/${user.uid}`)
      .set({ username: 'e2e', displayName: 'E2E', createdAt: new Date() });
    await api('/api/onboarding/complete', user.idToken, { leisure: {} });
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

    console.log('Extension checks:');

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
    if (next.pid) {
      try {
        process.kill(-next.pid, 'SIGTERM');
      } catch {
        // already gone
      }
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
