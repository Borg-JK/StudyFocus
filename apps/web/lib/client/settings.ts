'use client';

import { deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore';
import type { FocusCategory, FocusRule, UserSettings } from '@studyfocus/shared';
import { clientDb } from '@/lib/firebase/client';
import { useApp } from './store';

function uid(): string {
  const u = useApp.getState().user;
  if (!u) throw new Error('Sign in first.');
  return u.uid;
}

/** Writes part of settings/main (owner-only per the rules). */
export async function saveSettings(patch: Partial<UserSettings>): Promise<void> {
  await setDoc(doc(clientDb(), 'users', uid(), 'settings', 'main'), patch, { merge: true });
}

export async function createFocusMode(input: {
  name: string;
  category: FocusCategory;
  rule: FocusRule;
  allowlist: string[];
  blocklist: string[];
  skip: string[];
}) {
  const id = `fm_${Math.random().toString(36).slice(2, 12)}`;
  await setDoc(doc(clientDb(), 'users', uid(), 'settings', id), {
    ...input,
    createdAtMs: Date.now(),
  });
  return id;
}

/** Category is left out on purpose: the rules forbid changing it. */
export async function updateFocusMode(
  id: string,
  patch: {
    name?: string;
    rule?: FocusRule;
    allowlist?: string[];
    blocklist?: string[];
    skip?: string[];
  },
) {
  await updateDoc(doc(clientDb(), 'users', uid(), 'settings', id), patch);
}

export async function deleteFocusMode(id: string) {
  await deleteDoc(doc(clientDb(), 'users', uid(), 'settings', id));
}

export async function saveDisplayName(displayName: string) {
  await updateDoc(doc(clientDb(), 'users', uid()), { displayName });
}
