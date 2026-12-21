'use client';

import {
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { clientAuth, useEmulators } from '@/lib/firebase/client';

// End-to-end tests sign in with email and password. Only against the local emulators.
if (useEmulators && typeof window !== 'undefined') {
  (window as unknown as { __sfTestSignIn?: unknown }).__sfTestSignIn = (
    email: string,
    password: string,
  ) => signInWithEmailAndPassword(clientAuth(), email, password).then(() => true);
}

export async function signInWithGoogle(): Promise<void> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(clientAuth(), provider);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(clientAuth(), provider);
      return;
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
    throw err;
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(clientAuth());
}
