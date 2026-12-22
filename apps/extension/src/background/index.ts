/**
 * StudyFocus service worker.
 *
 * - Heartbeat every minute while a session runs (chrome.alarms), reporting active / idle / break.
 * - Polls /api/ext/state every 30 s, and right away when the website signals a change.
 * - Applies dynamic declarativeNetRequest rules and catches in-page (SPA) navigations.
 * - Meters bought leisure time while a leisure site is the active tab of the focused window.
 */
import { SESSION, type ExtState } from '@studyfocus/shared';
import { ExtApiError, extFetch } from '../lib/api';
import { APP_HOSTS, APP_ORIGINS, isAppOrigin } from '../lib/config';
import type { BlockedInfo, PingReply, PopupState, Request } from '../lib/messages';
import { buildRules, decide, sessionRunning, type PolicyContext } from '../lib/policy';
import { load, randomId, save, type Stored, type UsageEntry } from '../lib/storage';

const BLOCKED_PAGE = chrome.runtime.getURL('blocked.html');
const VERSION = chrome.runtime.getManifest().version;

// ---- Policy context ------------------------------------------------------------

function usableMap(s: Stored, now = Date.now()): Record<string, number> {
  const out: Record<string, number> = {};
  for (const site of s.state?.leisure.sites ?? []) {
    let usable = site.usableSeconds;
    for (const p of s.pendingUsage) if (p.siteId === site.id) usable -= p.seconds;
    if (s.meter?.siteId === site.id) usable -= (now - s.meter.sinceMs) / 1000;
    out[site.id] = Math.max(0, usable);
  }
  return out;
}

function ctxOf(s: Stored, now = Date.now()): PolicyContext {
  return { state: s.token ? s.state : null, appHosts: APP_HOSTS, usable: usableMap(s, now) };
}

function blockedUrl(url: string, noViolation: boolean): string {
  return `${BLOCKED_PAGE}${noViolation ? '?nv=1' : ''}#${url}`;
}

// ---- Rules -----------------------------------------------------------------------

let lastRulesJson: string | null = null;

async function applyRules(s: Stored): Promise<boolean> {
  const rules = buildRules(ctxOf(s), BLOCKED_PAGE);
  const json = JSON.stringify(rules);
  if (json === lastRulesJson) return false;
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    addRules: rules,
  });
  lastRulesJson = json;
  return true;
}

/** Sends already-open tabs of newly blocked sites to the block page. Not a violation. */
async function enforceOpenTabs(s: Stored): Promise<void> {
  const ctx = ctxOf(s);
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  await Promise.all(
    tabs.map(async (tab) => {
      if (tab.id === undefined || !tab.url) return;
      if (decide(tab.url, ctx).blocked) {
        await chrome.tabs.update(tab.id, { url: blockedUrl(tab.url, true) }).catch(() => undefined);
      }
    }),
  );
}

async function updateBadge(s: Stored): Promise<void> {
  const session = s.token ? s.state?.session : null;
  const running = session?.status === 'active';
  const text = running ? (session?.breakStartedMs ? 'II' : 'ON') : s.token ? '' : '!';
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color: running ? '#355e3f' : '#a6563a' });
  await chrome.action.setTitle({
    title: running
      ? `StudyFocus: ${session?.mode.name} session`
      : s.token
        ? 'StudyFocus'
        : 'StudyFocus: not connected',
  });
}

// ---- State -------------------------------------------------------------------------

async function setState(state: ExtState | null, extra: Partial<Stored> = {}): Promise<void> {
  const before = await load();
  const wasRunning = sessionRunning(before.state);
  await save({ state, stateAtMs: Date.now(), lastError: null, ...extra });
  await refreshMeter();
  const s = await load();
  const changed = await applyRules(s);
  if (changed || (!wasRunning && sessionRunning(state))) await enforceOpenTabs(s);
  await updateBadge(s);
  await scheduleSessionEnd(state);
}

/**
 * A fixed session completes on the server when a heartbeat credits its last minutes. Heartbeats
 * come once a minute, so without this the page sat at 00:00 for up to a minute. Check in just
 * after the timer runs out. (Chrome may still delay an alarm by up to 30 s.)
 */
async function scheduleSessionEnd(state: ExtState | null): Promise<void> {
  const session = state?.session;
  if (!session || session.status !== 'active' || session.type !== 'fixed' || session.done) {
    await chrome.alarms.clear('session-end');
    return;
  }
  if (!session.endsAtMs) return;
  // endsAtMs is on the server clock; convert to ours.
  const when = Math.max(Date.now() + 1000, session.endsAtMs - state!.serverNowMs + Date.now() + 1500);
  const existing = await chrome.alarms.get('session-end');
  if (existing && Math.abs(existing.scheduledTime - when) < 2000) return;
  await chrome.alarms.create('session-end', { when });
}

async function handleError(err: unknown): Promise<void> {
  if (err instanceof ExtApiError && err.status === 401) {
    // Revoked or never paired: stop blocking and show "not connected".
    await save({
      token: null,
      state: null,
      meter: null,
      pendingUsage: [],
      lastError: 'Not connected.',
    });
    const s = await load();
    await applyRules(s);
    await updateBadge(s);
    return;
  }
  await save({ lastError: err instanceof Error ? err.message : 'Network error' });
}

async function sync(): Promise<void> {
  const s = await load();
  if (!s.token) return;
  try {
    await flushUsage();
    await setState(await extFetch('/api/ext/state'));
  } catch (err) {
    await handleError(err);
  }
}

// ---- Heartbeats, idle and breaks ---------------------------------------------------

async function currentActivity(s: Stored): Promise<'active' | 'idle' | 'break'> {
  if (s.state?.session?.breakStartedMs) return 'break';
  const idle = await chrome.idle.queryState(SESSION.idleDetectionSeconds);
  return idle === 'active' ? 'active' : 'idle';
}

async function heartbeat(): Promise<void> {
  const s = await load();
  if (!s.token || !sessionRunning(s.state)) return;
  try {
    const state = await extFetch('/api/ext/heartbeat', {
      state: await currentActivity(s),
      sessionId: s.state!.session!.id,
    });
    await setState(state);
  } catch (err) {
    await handleError(err);
  }
}

/** Breaks are for away from the screen: input after a short grace period ends the break. */
async function checkBreakInput(): Promise<void> {
  const s = await load();
  const breakStart = s.state?.session?.breakStartedMs;
  if (!s.token || !breakStart || !sessionRunning(s.state)) return;
  const offset = s.state!.serverNowMs - s.stateAtMs;
  if (Date.now() + offset - breakStart < SESSION.breakGraceSeconds * 1000) return;
  if ((await chrome.idle.queryState(30)) !== 'active') return;
  try {
    const state = await extFetch('/api/ext/break', { action: 'end' });
    await setState(state, { breakEndedByInputMs: Date.now() });
  } catch (err) {
    await handleError(err);
  }
}

// ---- Leisure metering -------------------------------------------------------------

function addUsage(list: UsageEntry[], siteId: string, seconds: number): UsageEntry[] {
  const out = [...list];
  let left = Math.round(seconds * 100) / 100;
  while (left > 0) {
    const part = Math.min(left, 3600);
    out.push({ id: randomId(), siteId, seconds: part });
    left -= part;
  }
  return out.slice(-200);
}

/** The leisure site in the active tab of the focused window, if it's open and metered. */
async function currentLeisureSite(s: Stored): Promise<string | null> {
  if (!s.token || sessionRunning(s.state)) return null;
  if ((await chrome.idle.queryState(SESSION.idleDetectionSeconds)) === 'locked') return null;
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win?.focused || win.id === undefined) return null;
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  if (!tab?.url) return null;
  const d = decide(tab.url, ctxOf(s));
  return d.blocked ? null : d.leisureSiteId;
}

/** Closes the running meter segment, starts a new one for the current tab and schedules zero. */
async function refreshMeter(): Promise<void> {
  const s = await load();
  const now = Date.now();
  let pendingUsage = s.pendingUsage;
  if (s.meter) {
    const seconds = (now - s.meter.sinceMs) / 1000;
    if (seconds > 0.5) pendingUsage = addUsage(pendingUsage, s.meter.siteId, seconds);
  }
  const site = await currentLeisureSite({ ...s, meter: null, pendingUsage });
  const meter = site ? { siteId: site, sinceMs: now } : null;
  await save({ meter, pendingUsage });
  await chrome.alarms.clear('leisure-zero');
  if (site) {
    const usable = usableMap({ ...s, meter, pendingUsage }, now)[site] ?? 0;
    await chrome.alarms.create('leisure-zero', { when: now + Math.max(1, usable) * 1000 });
  }
}

async function flushUsage(): Promise<void> {
  await refreshMeter();
  const s = await load();
  const entries = s.pendingUsage.slice(0, 50);
  if (entries.length === 0) return;
  const state = await extFetch('/api/ext/leisure-usage', { entries });
  const sent = new Set(entries.map((e) => e.id));
  const after = await load();
  await setState(state, { pendingUsage: after.pendingUsage.filter((e) => !sent.has(e.id)) });
}

async function onLeisureZero(): Promise<void> {
  await refreshMeter();
  const s = await load();
  await applyRules(s);
  await enforceOpenTabs(s);
  await sync();
}

// ---- Alarms -----------------------------------------------------------------------

async function ensureAlarms(): Promise<void> {
  chrome.idle.setDetectionInterval(SESSION.idleDetectionSeconds);
  if (!(await chrome.alarms.get('heartbeat'))) {
    await chrome.alarms.create('heartbeat', { periodInMinutes: SESSION.heartbeatSeconds / 60 });
  }
  if (!(await chrome.alarms.get('poll'))) {
    await chrome.alarms.create('poll', { periodInMinutes: SESSION.pollSeconds / 60 });
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'heartbeat' || alarm.name === 'session-end') void heartbeat();
  if (alarm.name === 'poll') void sync().then(checkBreakInput);
  if (alarm.name === 'leisure-zero') void onLeisureZero();
});

chrome.runtime.onInstalled.addListener(() => {
  void ensureAlarms().then(sync);
  void injectRelayIntoOpenTabs();
});

/**
 * Chrome only runs content scripts on pages loaded after the extension. Without this, a
 * StudyFocus tab that was open while the extension was installed or reloaded can't see it
 * until the user reloads that tab.
 */
async function injectRelayIntoOpenTabs() {
  const tabs = await chrome.tabs.query({ url: APP_ORIGINS.map((o) => `${o}/*`) });
  await Promise.all(
    tabs.map((tab) =>
      tab.id === undefined
        ? undefined
        : chrome.scripting
            .executeScript({ target: { tabId: tab.id }, files: ['relay.js'] })
            .catch(() => undefined),
    ),
  );
}
chrome.runtime.onStartup.addListener(() => void ensureAlarms().then(sync));
void ensureAlarms();
void load().then(async (s) => {
  await applyRules(s);
  await updateBadge(s);
});

// ---- Tabs, windows and idle ---------------------------------------------------------

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url) {
    void load().then(async (s) => {
      // Catches navigations that don't load a new page (YouTube is a single-page app).
      if (decide(info.url!, ctxOf(s)).blocked) {
        await chrome.tabs
          .update(tabId, { url: blockedUrl(info.url!, false) })
          .catch(() => undefined);
      }
      if (tab.active) await refreshMeter();
    });
  }
});
chrome.tabs.onActivated.addListener(() => void refreshMeter());
chrome.windows.onFocusChanged.addListener(() => void refreshMeter());
chrome.idle.onStateChanged.addListener(() => {
  void refreshMeter();
  void heartbeat();
});

// ---- Messages ------------------------------------------------------------------------

const recentViolations = new Map<string, number>();

async function onBlockedPage(url: string, noViolation: boolean): Promise<BlockedInfo> {
  const s = await load();
  const decision = decide(url, ctxOf(s));
  const sessionBefore = s.state?.session ?? null;
  let violation: BlockedInfo['violation'] = 'none';
  if (
    decision.blocked &&
    decision.violation &&
    !noViolation &&
    s.token &&
    sessionRunning(s.state)
  ) {
    const last = recentViolations.get(url) ?? 0;
    if (Date.now() - last > 10_000) {
      recentViolations.set(url, Date.now());
      try {
        const res = await extFetch<{ result: 'reset' | 'failed' | 'ignored'; state: ExtState }>(
          '/api/ext/violation',
          {
            url: url.slice(0, 2048),
          },
        );
        violation = res.result;
        await setState(res.state);
      } catch (err) {
        await handleError(err);
      }
    }
  }
  const after = await load();
  return {
    decision,
    state: after.state,
    usable: usableMap(after),
    violation,
    sessionBefore,
    clockOffsetMs: after.state ? after.state.serverNowMs - after.stateAtMs : 0,
    apiBase: after.apiBase,
  };
}

async function popupState(): Promise<PopupState> {
  const s = await load();
  return {
    paired: Boolean(s.token),
    apiBase: s.apiBase,
    state: s.state,
    usable: usableMap(s),
    clockOffsetMs: s.state ? s.state.serverNowMs - s.stateAtMs : 0,
    breakEndedByInputMs: s.breakEndedByInputMs,
    lastError: s.lastError,
  };
}

async function handle(msg: Request, sender: chrome.runtime.MessageSender): Promise<unknown> {
  switch (msg.type) {
    case 'ping': {
      if (!isAppOrigin(sender.origin)) return { ok: false };
      const s = await load();
      return { ok: true, paired: Boolean(s.token), version: VERSION } satisfies PingReply;
    }
    case 'pair': {
      // Only the StudyFocus website may hand over a token, and only for its own origin.
      if (!isAppOrigin(sender.origin) || new URL(msg.appUrl).origin !== sender.origin)
        return { ok: false };
      if (!/^[A-Za-z0-9_-]{40,64}$/.test(msg.token)) return { ok: false };
      await save({
        token: msg.token,
        apiBase: sender.origin!,
        lastError: null,
        pendingUsage: [],
        meter: null,
      });
      await sync();
      const s = await load();
      return {
        ok: Boolean(s.token),
        paired: Boolean(s.token),
        version: VERSION,
      } satisfies PingReply;
    }
    case 'session-changed': {
      if (!isAppOrigin(sender.origin)) return { ok: false };
      await sync();
      return { ok: true };
    }
    case 'popup-state':
      return popupState();
    case 'break': {
      try {
        await setState(await extFetch('/api/ext/break', { action: msg.action }), {
          breakEndedByInputMs: null,
        });
      } catch (err) {
        await handleError(err);
        return { ok: false, error: err instanceof Error ? err.message : 'Failed' };
      }
      return { ok: true };
    }
    case 'blocked-page':
      return onBlockedPage(msg.url, msg.noViolation);
    case 'open-app': {
      const s = await load();
      const base = s.apiBase ?? __APP_URLS__[__APP_URLS__.length - 1]!;
      await chrome.tabs.create({ url: `${base}${msg.path.startsWith('/') ? msg.path : '/'}` });
      return { ok: true };
    }
  }
}

chrome.runtime.onMessage.addListener((msg: Request, sender, sendResponse) => {
  handle(msg, sender)
    .then(sendResponse)
    .catch((err: unknown) =>
      sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Failed' }),
    );
  return true;
});
