import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/** API integration tests. Run through `npm run test:api` (starts the Firestore and Auth emulators). */
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
      'server-only': fileURLToPath(new URL('./test/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    include: ['test/**/*.emulator.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    env: {
      FIREBASE_ADMIN_PROJECT_ID: 'demo-studyfocus',
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: 'demo-studyfocus',
    },
  },
});
