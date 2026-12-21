'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ExtensionPairing } from '@/components/ExtensionPairing';
import { api, errorMessage } from '@/lib/client/api';
import { useApp } from '@/lib/client/store';

interface TokenRow {
  id: string;
  label: string;
  createdAtMs: number;
  lastSeenAtMs: number;
}

function ago(ms: number): string {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 600) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export function ConnectedBrowsers() {
  const paired = useApp((s) => s.extension.paired);
  const [tokens, setTokens] = useState<TokenRow[] | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ tokens: TokenRow[] }>('/api/ext/tokens');
      setTokens(res.tokens);
    } catch (err) {
      toast.error(errorMessage(err));
      setTokens([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    api<{ tokens: TokenRow[] }>('/api/ext/tokens')
      .then((res) => !cancelled && setTokens(res.tokens))
      .catch(() => !cancelled && setTokens([]));
    return () => {
      cancelled = true;
    };
  }, [paired]);

  async function revoke(id: string) {
    try {
      await api('/api/ext/tokens', { id }, 'DELETE');
      setTokens((t) => t?.filter((x) => x.id !== id) ?? null);
      toast.success('Disconnected.');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <ExtensionPairing onPaired={() => void load()} />
      <div>
        <p className="label">Connected browsers</p>
        {tokens === null ? (
          <p className="hint">Loading…</p>
        ) : tokens.length === 0 ? (
          <p className="hint">None yet.</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {tokens.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div>
                  <p className="font-medium">{t.label}</p>
                  <p className="hint">Last seen {ago(t.lastSeenAtMs)}</p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-clay"
                  onClick={() => void revoke(t.id)}
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
