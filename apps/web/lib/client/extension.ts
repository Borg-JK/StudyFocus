'use client';

/**
 * Talks to the StudyFocus extension through its content script (relay.js), which runs on the
 * app's origins and forwards window.postMessage traffic to the extension's service worker.
 */
import { useApp } from './store';

const PAGE = 'studyfocus-page';
const EXT = 'studyfocus-ext';

type ExtReply = { ok: boolean; paired?: boolean; version?: string; error?: string };

interface ExtMessage {
  source: typeof EXT;
  type: 'hello' | 'reply';
  id?: string;
  payload?: ExtReply;
}

const pending = new Map<string, (reply: ExtReply) => void>();
let listening = false;

function ensureListener() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('message', (event: MessageEvent<ExtMessage>) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== EXT) return;
    if (msg.type === 'hello' && msg.payload) {
      useApp.getState().set({
        extension: {
          present: true,
          paired: Boolean(msg.payload.paired),
          version: msg.payload.version ?? null,
        },
      });
    }
    if (msg.type === 'reply' && msg.id) {
      pending.get(msg.id)?.(msg.payload ?? { ok: false });
      pending.delete(msg.id);
    }
  });
}

function send(type: string, payload?: unknown, timeoutMs = 1500): Promise<ExtReply | null> {
  ensureListener();
  const id = Math.random().toString(36).slice(2);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      resolve(null);
    }, timeoutMs);
    pending.set(id, (reply) => {
      window.clearTimeout(timer);
      resolve(reply);
    });
    window.postMessage({ source: PAGE, type, id, payload }, window.location.origin);
  });
}

/** True when the extension's content script runs in this tab, even if it hasn't answered. */
export function extensionScriptPresent(): boolean {
  return typeof document !== 'undefined' && 'studyfocusExt' in document.documentElement.dataset;
}

/**
 * Asks whether the extension is installed and paired. Updates the store. Tries a few times,
 * because the extension's service worker may be asleep and slow to wake.
 */
export async function pingExtension(attempts = 1): Promise<ExtReply | null> {
  let reply: ExtReply | null = null;
  for (let i = 0; i < attempts && !reply; i++) reply = await send('ping');
  useApp.getState().set({
    extension: reply
      ? { present: true, paired: Boolean(reply.paired), version: reply.version ?? null }
      : { present: false, paired: false, version: null },
  });
  return reply;
}

/** Hands a freshly minted pairing token to the extension. */
export async function sendPairingToken(token: string): Promise<boolean> {
  const reply = await send('pair', { token, appUrl: window.location.origin }, 4000);
  if (reply?.ok) {
    useApp
      .getState()
      .set({ extension: { present: true, paired: true, version: reply.version ?? null } });
  }
  return Boolean(reply?.ok);
}

/** Tells the extension that a session started, stopped or changed, so it syncs right away. */
export function notifySessionChanged(): void {
  void send('session-changed', undefined, 500);
}

export function startExtensionListener(): void {
  ensureListener();
}
