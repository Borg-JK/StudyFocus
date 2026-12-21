/**
 * Shared helpers for the end-to-end suites: a `next dev` server wired to the emulators, the
 * Admin SDK on the emulator, user sign-up and a tiny check/assert reporter.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import type { Page } from 'playwright';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

export const ROOT = path.resolve(import.meta.dirname, '../..');
export const APP = 'http://localhost:3000';
export const PROJECT = 'demo-studyfocus';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;

if (!process.env.FIRESTORE_EMULATOR_HOST || !AUTH_HOST) {
  console.error('Run with npm run test:e2e');
  process.exit(1);
}

export const db = getFirestore(initializeApp({ projectId: PROJECT }));
export const results: { name: string; ok: boolean; detail?: string }[] = [];

let currentPage: Page | null = null;

/** The page to screenshot when a check fails (with E2E_SHOTS set). */
export function watchPage(page: Page | null) {
  currentPage = page;
}

export async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, detail });
    console.log(`  ✗ ${name}\n    ${detail}`);
    if (currentPage)
      await shot(currentPage, `fail-${name.replace(/\W+/g, '-')}`).catch(() => undefined);
  }
}

export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const SHOTS = process.env.E2E_SHOTS;

export async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitFor<T>(
  fn: () => Promise<T | null | undefined>,
  what: string,
  ms = 15_000,
) {
  const until = Date.now() + ms;
  for (;;) {
    const value = await fn().catch(() => null);
    if (value) return value;
    if (Date.now() > until) throw new Error(`Timed out waiting for ${what}`);
    await sleep(250);
  }
}

export async function api<T>(route: string, token: string, body?: unknown): Promise<T> {
  const res = await fetch(`${APP}${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json()) as T;
  if (!res.ok) throw new Error(`${route} → ${res.status} ${JSON.stringify(data)}`);
  return data;
}

export interface TestUser {
  uid: string;
  idToken: string;
  email: string;
  password: string;
}

/** Creates an auth user, claims a username and finishes onboarding through the API. */
export async function onboardedUser(username: string): Promise<TestUser> {
  const email = `${username}${Math.random().toString(36).slice(2, 8)}@test.dev`;
  const password = 'password123';
  const res = await fetch(
    `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  const data = (await res.json()) as { localId: string; idToken: string };
  const user = { uid: data.localId, idToken: data.idToken, email, password };
  await db
    .doc(`users/${user.uid}`)
    .set({ username, displayName: username, photoURL: null, createdAt: new Date() });
  await db.doc(`usernames/${username}`).set({ uid: user.uid });
  await api('/api/onboarding/complete', user.idToken, { leisure: {} });
  return user;
}

export function startNext(): ChildProcess {
  const child = spawn('npx', ['next', 'dev', '-p', '3000'], {
    cwd: path.join(ROOT, 'apps/web'),
    env: {
      ...process.env,
      FIREBASE_ADMIN_PROJECT_ID: PROJECT,
      NEXT_PUBLIC_APP_URL: APP,
      NEXT_PUBLIC_FIREBASE_EMULATORS: '1',
      NEXT_PUBLIC_FIREBASE_API_KEY: 'fake-api-key',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT,
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${PROJECT}.firebaseapp.com`,
      NEXT_PUBLIC_FIREBASE_APP_ID: '1:000000000000:web:e2e',
      NEXT_TELEMETRY_DISABLED: '1',
    },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stderr?.on('data', (d: Buffer) => process.stderr.write(`[next] ${d}`));
  return child;
}

export function stopNext(child: ChildProcess) {
  if (!child.pid) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    // already gone
  }
}

export async function waitForNext() {
  console.log('Waiting for next dev…');
  await waitFor(
    async () => (await fetch(`${APP}/api/ext/state`)).status === 401,
    'next dev on :3000',
    120_000,
  );
}

/** Signs the page into the app through the emulator-only test hook. */
export async function signInPage(page: Page, user: TestUser) {
  await page.goto(`${APP}/`);
  await page.waitForFunction(() => '__sfTestSignIn' in window, null, { timeout: 60_000 });
  await page.evaluate(
    ([e, p]) =>
      (
        window as unknown as { __sfTestSignIn: (e: string, p: string) => Promise<boolean> }
      ).__sfTestSignIn(e, p),
    [user.email, user.password] as const,
  );
}
