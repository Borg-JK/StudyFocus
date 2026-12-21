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
