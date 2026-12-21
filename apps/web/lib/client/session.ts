'use client';

import type { SessionType } from '@studyfocus/shared';
import { api } from './api';
import { notifySessionChanged } from './extension';

export type StartMode = { kind: 'study' } | { kind: 'focus'; focusModeId: string };

export async function startSession(input: {
  type: SessionType;
  plannedMinutes?: number;
  mode: StartMode;
}) {
  const res = await api<{ sessionId: string }>('/api/sessions/start', input);
  notifySessionChanged();
  return res.sessionId;
}

export async function stopSession(sessionId: string) {
  const res = await api<{ status: string; endReason: string }>('/api/sessions/stop', { sessionId });
  notifySessionChanged();
  return res;
}

export async function setBreak(sessionId: string, action: 'start' | 'end') {
  await api('/api/sessions/break', { sessionId, action });
  notifySessionChanged();
}

export async function syncSession(sessionId: string) {
  return api<{ status: string }>('/api/sessions/sync', { sessionId });
}
