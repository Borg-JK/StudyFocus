/**
 * Runs the end-to-end suites inside `firebase emulators:exec` (see `npm run test:e2e`): one
 * `next dev` on :3000 against the Firestore and Auth emulators, shared by every suite.
 * Pass suite names to run a subset: `npm run test:e2e -- village`.
 */
import { extensionSuite } from './extension.e2e';
import { results, startNext, stopNext, waitForNext } from './harness';
import { socialSuite } from './social.e2e';
import { villageSuite } from './village.e2e';

const SUITES: Record<string, () => Promise<void>> = {
  extension: extensionSuite,
  village: villageSuite,
  social: socialSuite,
};

async function main() {
  const wanted = process.argv.slice(2).filter((a) => a in SUITES);
  const next = startNext();
  try {
    await waitForNext();
    for (const [name, suite] of Object.entries(SUITES)) {
      if (wanted.length && !wanted.includes(name)) continue;
      console.log(`\n${name}:`);
      await suite();
    }
  } finally {
    stopNext(next);
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
