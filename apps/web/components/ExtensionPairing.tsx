'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/client/api';
import { extensionScriptPresent, pingExtension, sendPairingToken } from '@/lib/client/extension';
import { useApp } from '@/lib/client/store';
import { Spinner } from './ui/Spinner';

function browserLabel(): string {
  const ua = navigator.userAgent;
  const os = /Mac/.test(ua)
    ? 'Mac'
    : /Windows/.test(ua)
      ? 'Windows'
      : /Linux|CrOS/.test(ua)
        ? 'Linux'
        : 'computer';
  return `Chrome on ${os}`;
}

/** Shows whether the extension is installed and connected, and connects it. */
export function ExtensionPairing({ onPaired }: { onPaired?: () => void }) {
  const ext = useApp((s) => s.extension);
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true);
    try {
      const present = await pingExtension(3);
      if (!present) {
        toast.error(
          extensionScriptPresent()
            ? "The extension is on this page but its background isn't answering. In chrome://extensions, check StudyFocus for errors and click its reload button."
            : "The extension isn't running on this page. Reload this page; if that doesn't help, click StudyFocus's reload button in chrome://extensions and reload again.",
          { duration: 10000 },
        );
        return;
      }
      const { token } = await api<{ token: string }>('/api/ext/pair', { label: browserLabel() });
      const ok = await sendPairingToken(token);
      if (!ok) {
        toast.error("The extension didn't answer. Reload the page and try again.");
        return;
      }
      toast.success('Extension connected.');
      onPaired?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span
          className={`size-2.5 rounded-full ${ext.paired ? 'bg-moss' : ext.present ? 'bg-gold' : 'bg-line-2'}`}
          aria-hidden
        />
        <p className="font-medium">
          {ext.paired
            ? 'Connected in this browser.'
            : ext.present
              ? 'Installed, not connected yet.'
              : 'Not detected in this browser.'}
        </p>
      </div>

      {!ext.present ? (
        <ol className="list-decimal space-y-1.5 pl-5 text-ink-2">
          <li>
            Build it with <code className="rounded bg-paper-2 px-1">npm run build:extension</code>.
          </li>
          <li>
            Open <code className="rounded bg-paper-2 px-1">chrome://extensions</code> and turn on
            Developer mode.
          </li>
          <li>
            Click <em>Load unpacked</em> and pick{' '}
            <code className="rounded bg-paper-2 px-1">apps/extension/dist</code>.
          </li>
          <li>
            Reload this page, then connect. After you reload or update the extension, reload this
            page again.
          </li>
        </ol>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={connect} disabled={busy}>
          {busy ? <Spinner /> : null}
          {ext.paired ? 'Reconnect' : 'Connect extension'}
        </button>
        {!ext.present ? (
          <button type="button" className="btn btn-secondary" onClick={() => void pingExtension(3)}>
            Check again
          </button>
        ) : null}
      </div>
    </div>
  );
}
