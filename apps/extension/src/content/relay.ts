/**
 * Runs on the StudyFocus website only. Relays window.postMessage traffic between the page and
 * the extension's service worker: pairing, "session changed" and presence pings.
 */
// The background injects this into tabs that were already open when the extension was
// (re)installed, so a copy may run twice; only the copy whose extension context is alive answers.
const alive = () => {
  try {
    return Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
};
const flagged = globalThis as typeof globalThis & { __studyfocusRelay?: () => boolean };
if (flagged.__studyfocusRelay?.()) throw new Error('StudyFocus relay already running');
flagged.__studyfocusRelay = alive;

// Lets the page tell "extension not running here" apart from "extension not answering".
document.documentElement.dataset.studyfocusExt = chrome.runtime.getManifest().version;

const PAGE = 'studyfocus-page';
const EXT = 'studyfocus-ext';
const ALLOWED = new Set(['ping', 'pair', 'session-changed']);

interface PageMessage {
  source: typeof PAGE;
  type: string;
  id?: string;
  payload?: { token?: string; appUrl?: string };
}

function post(type: 'hello' | 'reply', id: string | undefined, payload: unknown) {
  window.postMessage({ source: EXT, type, id, payload }, window.location.origin);
}

window.addEventListener('message', (event: MessageEvent<PageMessage>) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const msg = event.data;
  if (!msg || msg.source !== PAGE || !ALLOWED.has(msg.type)) return;
  if (!alive()) return; // An orphaned copy from before the extension was reloaded.
  const request =
    msg.type === 'pair'
      ? {
          type: 'pair',
          token: String(msg.payload?.token ?? ''),
          appUrl: String(msg.payload?.appUrl ?? ''),
        }
      : { type: msg.type };
  chrome.runtime
    .sendMessage(request)
    .then((reply: unknown) => post('reply', msg.id, reply ?? { ok: false }))
    .catch(() => post('reply', msg.id, { ok: false }));
});

// Announce ourselves so the page knows the extension is installed.
chrome.runtime
  .sendMessage({ type: 'ping' })
  .then((reply: unknown) => post('hello', undefined, reply))
  .catch(() => undefined);
