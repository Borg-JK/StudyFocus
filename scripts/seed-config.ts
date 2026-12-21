/**
 * Writes `config/*` in Firestore from packages/shared/content.
 *
 *   npm run seed               # uses FIREBASE_ADMIN_* from apps/web/.env.local
 *   npm run seed -- --dry-run  # lists what would be written
 *
 * With FIRESTORE_EMULATOR_HOST set, it writes to the emulator instead.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { CONTENT } from '../packages/shared/src/index';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Minimal .env parser: KEY=value, optional quotes. Values are never printed. */
function loadEnv(file: string): void {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith('#')) continue;
    const key = m[1]!;
    let value = m[2]!;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function docs(): Record<string, Record<string, unknown>> {
  return {
    economy: { ...CONTENT.economy },
    bank: { ...CONTENT.bank },
    items: { list: CONTENT.items },
    tools: { list: CONTENT.tools },
    nature: { list: CONTENT.nature },
    crops: { list: CONTENT.crops },
    buildings: { list: CONTENT.buildings },
    recipes: { list: CONTENT.recipes },
    quests: { list: CONTENT.quests },
  };
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const all = docs();

  if (dryRun) {
    for (const [id, data] of Object.entries(all)) {
      const size = Array.isArray(data.list)
        ? `${(data.list as unknown[]).length} entries`
        : 'object';
      console.log(`config/${id}: ${size}`);
    }
    return;
  }

  loadEnv(join(root, 'apps/web/.env.local'));
  const projectId =
    process.env.FIREBASE_ADMIN_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error('Set FIREBASE_ADMIN_PROJECT_ID (apps/web/.env.local).');

  if (process.env.FIRESTORE_EMULATOR_HOST) {
    initializeApp({ projectId });
  } else {
    const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');
    if (!clientEmail || !privateKey) {
      throw new Error(
        'Set FIREBASE_ADMIN_CLIENT_EMAIL and FIREBASE_ADMIN_PRIVATE_KEY (apps/web/.env.local).',
      );
    }
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId });
  }

  const db = getFirestore();
  const batch = db.batch();
  for (const [id, data] of Object.entries(all)) {
    batch.set(db.collection('config').doc(id), { ...data, updatedAtMs: Date.now() });
  }
  await batch.commit();
  console.log(
    `Wrote ${Object.keys(all).length} config docs to ${process.env.FIRESTORE_EMULATOR_HOST ? 'the emulator' : projectId}.`,
  );
}

main().catch((err: unknown) => {
  console.error((err as Error).message);
  process.exit(1);
});
