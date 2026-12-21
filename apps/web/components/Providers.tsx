'use client';

import { Toaster } from 'sonner';
import { DataSync } from './DataSync';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      <DataSync />
      {children}
      <Toaster
        position="bottom-center"
        // Clear of the village toolbar, and on phones of the bottom tab bar too.
        offset={{ bottom: 96 }}
        mobileOffset={{ bottom: 'calc(9.5rem + env(safe-area-inset-bottom))' }}
        toastOptions={{
          style: {
            background: 'var(--color-ink)',
            color: '#f3eee4',
            border: 'none',
            borderRadius: '12px',
            fontFamily: 'var(--font-sans)',
          },
        }}
      />
    </>
  );
}
