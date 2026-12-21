/**
 * Firestore security rules tests. Run with `npm run test:rules` (needs Java for the emulator).
 * Every client write the web app makes is exercised here, plus the writes it must never make.
 */
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  documentId,
  endAt,
  getDocs,
  limit,
  orderBy,
  query,
  startAt,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-studyfocus',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;

async function seed(path: string, data: Record<string, unknown>) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore() as unknown as Firestore, path), data);
  });
}

function profileBatch(
  db: Firestore,
  uid: string,
  username: string,
  extra: Record<string, unknown> = {},
) {
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid), {
    username,
    displayName: 'Ada',
    photoURL: null,
    createdAt: serverTimestamp(),
    ...extra,
  });
  batch.set(doc(db, 'usernames', username), { uid });
  return batch;
}

describe('profiles and usernames', () => {
  it('creates a profile and username in one batch', async () => {
    await assertSucceeds(profileBatch(as('alice'), 'alice', 'alice_1').commit());
  });

  it('rejects a profile without its username doc', async () => {
    const db = as('alice');
    await assertFails(
      setDoc(doc(db, 'users', 'alice'), {
        username: 'alice_1',
        displayName: 'A',
        createdAt: serverTimestamp(),
      }),
    );
  });

  it('rejects a taken username', async () => {
    await seed('usernames/taken', { uid: 'bob' });
    await assertFails(profileBatch(as('alice'), 'alice', 'taken').commit());
  });

  it('rejects bad usernames and extra fields', async () => {
    await assertFails(profileBatch(as('alice'), 'alice', 'Bad Name').commit());
    await assertFails(profileBatch(as('alice'), 'alice', 'alice_1', { coins: 9999 }).commit());
  });

  it('rejects writing someone else’s profile', async () => {
    await assertFails(profileBatch(as('mallory'), 'alice', 'alice_1').commit());
  });

  it('rejects a second username once the profile exists', async () => {
    await assertSucceeds(profileBatch(as('alice'), 'alice', 'alice_1').commit());
    await assertFails(setDoc(doc(as('alice'), 'usernames', 'alice_2'), { uid: 'alice' }));
  });

  it('allows changing only the display name and photo', async () => {
    await assertSucceeds(profileBatch(as('alice'), 'alice', 'alice_1').commit());
    await assertSucceeds(updateDoc(doc(as('alice'), 'users', 'alice'), { displayName: 'Ada L.' }));
    await assertFails(updateDoc(doc(as('alice'), 'users', 'alice'), { username: 'other' }));
    await assertFails(updateDoc(doc(as('bob'), 'users', 'alice'), { displayName: 'x' }));
  });

  it('lets signed-in users read profiles, not anonymous ones', async () => {
    await seed('users/alice', { username: 'alice_1', displayName: 'A' });
    await assertSucceeds(getDoc(doc(as('bob'), 'users', 'alice')));
    await assertFails(getDoc(doc(anon(), 'users', 'alice')));
  });
});

describe('settings', () => {
  it('lets the owner write main settings', async () => {
    const db = as('alice');
    await assertSucceeds(
      setDoc(doc(db, 'users/alice/settings/main'), {
        timezone: 'Europe/Amsterdam',
        distractionSites: ['linkedin.com'],
        youtubeAllowlist: { playlists: [], videos: [] },
        ui: { reduceMotion: 'system' },
      }),
    );
    await assertSucceeds(
      setDoc(doc(db, 'users/alice/settings/main'), { distractionSites: [] }, { merge: true }),
    );
    await assertFails(getDoc(doc(as('bob'), 'users/alice/settings/main')));
    await assertFails(setDoc(doc(as('bob'), 'users/alice/settings/main'), { timezone: 'UTC' }));
  });

  it('saves block-list and one-site activities exactly as the client writes them', async () => {
    const db = as('alice');
    const ref = doc(db, 'users/alice/settings/fm_thesis1');
    await assertSucceeds(
      setDoc(ref, {
        name: 'Thesis',
        category: 'work',
        rule: 'block',
        allowlist: [],
        blocklist: ['nu.nl', 'news.ycombinator.com'],
        skip: ['youtube.com'],
        createdAtMs: 1,
      }),
    );
    await assertSucceeds(
      updateDoc(ref, { name: 'Thesis', rule: 'allow', allowlist: ['overleaf.com'], blocklist: [] }),
    );
    await assertFails(updateDoc(ref, { category: 'hobby' }));
  });

  it('only allows known settings doc ids', async () => {
    await assertFails(setDoc(doc(as('alice'), 'users/alice/settings/wallet'), { coins: 1 }));
  });

  it('keeps a focus mode category fixed', async () => {
    const db = as('alice');
    const ref = doc(db, 'users/alice/settings/fm_abc123');
    await assertSucceeds(
      setDoc(ref, { name: 'Coding', category: 'work', allowlist: ['github.com'], createdAtMs: 1 }),
    );
    await assertSucceeds(updateDoc(ref, { name: 'Code', allowlist: [] }));
    await assertFails(updateDoc(ref, { category: 'hobby' }));
    await assertFails(
      setDoc(doc(db, 'users/alice/settings/fm_bad'), {
        name: 'X',
        category: 'study',
        allowlist: [],
        createdAtMs: 1,
      }),
    );
    await assertSucceeds(deleteDoc(ref));
  });

  it('lists all settings docs for the owner', async () => {
    await seed('users/alice/settings/main', { timezone: 'UTC' });
    await assertSucceeds(getDocs(collection(as('alice'), 'users/alice/settings')));
  });
});

describe('friends', () => {
  beforeEach(async () => {
    await seed('users/alice', { username: 'alice_1' });
    await seed('users/bob', { username: 'bob_1' });
  });

  const request = (from: string, to: string) => ({
    from,
    to,
    status: 'pending',
    createdAt: serverTimestamp(),
  });

  it('sends, reads, declines and cancels requests', async () => {
    await assertSucceeds(
      setDoc(doc(as('alice'), 'friendRequests/alice_bob'), request('alice', 'bob')),
    );
    await assertSucceeds(getDoc(doc(as('bob'), 'friendRequests/alice_bob')));
    await assertFails(getDoc(doc(as('carol'), 'friendRequests/alice_bob')));
    await assertSucceeds(
      getDocs(query(collection(as('bob'), 'friendRequests'), where('to', '==', 'bob'))),
    );
    await assertSucceeds(deleteDoc(doc(as('bob'), 'friendRequests/alice_bob')));
  });

  it('rejects forged, self, crossing and accepted requests', async () => {
    await assertFails(
      setDoc(doc(as('mallory'), 'friendRequests/alice_bob'), request('alice', 'bob')),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'friendRequests/alice_alice'), request('alice', 'alice')),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'friendRequests/alice_nobody'), request('alice', 'nobody')),
    );
    await assertFails(
      setDoc(doc(as('alice'), 'friendRequests/alice_bob'), {
        ...request('alice', 'bob'),
        status: 'accepted',
      }),
    );
    await seed('friendRequests/bob_alice', { from: 'bob', to: 'alice', status: 'pending' });
    await assertFails(
      setDoc(doc(as('alice'), 'friendRequests/alice_bob'), request('alice', 'bob')),
    );
  });

  it('never lets clients accept or write friend docs', async () => {
    await seed('friendRequests/alice_bob', { from: 'alice', to: 'bob', status: 'pending' });
    await assertFails(
      updateDoc(doc(as('bob'), 'friendRequests/alice_bob'), { status: 'accepted' }),
    );
    await assertFails(setDoc(doc(as('bob'), 'users/bob/friends/alice'), { since: 1 }));
  });

  it('rejects a request to an existing friend', async () => {
    await seed('users/alice/friends/bob', { since: 1 });
    await assertFails(
      setDoc(doc(as('alice'), 'friendRequests/alice_bob'), request('alice', 'bob')),
    );
  });
});

describe('server-owned data', () => {
  beforeEach(async () => {
    await seed('wallets/alice', { coins: 50 });
    await seed('villages/alice', { plots: ['0,0'] });
    await seed('stats/alice', { totalMinutes: 0 });
    await seed('users/alice/friends/bob', { since: 1 });
    await seed('sessions/s1', { participants: ['alice'], status: 'active' });
    await seed('trades/t1', { from: 'alice', to: 'bob' });
    await seed('ledger/l1', { uid: 'alice', coins: 50 });
    await seed('config/economy', { curve: {} });
    await seed('extensionTokens/abc', { uid: 'alice' });
  });

  it('lets owners read and never write the economy', async () => {
    const db = as('alice');
    await assertSucceeds(getDoc(doc(db, 'wallets/alice')));
    await assertFails(setDoc(doc(db, 'wallets/alice'), { coins: 1e9 }));
    await assertFails(updateDoc(doc(db, 'wallets/alice'), { coins: 1e9 }));
    await assertFails(setDoc(doc(db, 'villages/alice'), { plots: [] }));
    await assertFails(setDoc(doc(db, 'stats/alice'), { totalMinutes: 1e6 }));
    await assertFails(setDoc(doc(db, 'sessions/s2'), { participants: ['alice'] }));
    await assertFails(setDoc(doc(db, 'ledger/l2'), { uid: 'alice', coins: 1 }));
    await assertFails(setDoc(doc(db, 'trades/t2'), { from: 'alice', to: 'bob' }));
    await assertFails(setDoc(doc(db, 'config/economy'), { curve: {} }));
  });

  it('shares villages and stats with friends only', async () => {
    await assertSucceeds(getDoc(doc(as('bob'), 'villages/alice')));
    await assertSucceeds(getDoc(doc(as('bob'), 'stats/alice')));
    await assertFails(getDoc(doc(as('carol'), 'villages/alice')));
    await assertFails(getDoc(doc(as('carol'), 'stats/alice')));
    await assertFails(getDoc(doc(as('bob'), 'wallets/alice')));
  });

  it('scopes sessions, trades and the ledger', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'sessions/s1')));
    await assertFails(getDoc(doc(as('bob'), 'sessions/s1')));
    await assertSucceeds(
      getDocs(
        query(
          collection(as('alice'), 'sessions'),
          where('participants', 'array-contains', 'alice'),
        ),
      ),
    );
    await assertSucceeds(getDoc(doc(as('bob'), 'trades/t1')));
    await assertFails(getDoc(doc(as('carol'), 'trades/t1')));
    await assertSucceeds(
      getDocs(query(collection(as('alice'), 'ledger'), where('uid', '==', 'alice'))),
    );
    await assertFails(getDocs(query(collection(as('alice'), 'ledger'))));
    await assertFails(getDoc(doc(as('bob'), 'ledger/l1')));
  });

  it('allows exactly the queries the friends and history pages make', async () => {
    await seed('usernames/alice_1', { uid: 'alice' });
    await seed('usernames/alicia', { uid: 'carol' });
    const bob = as('bob');
    const found = await assertSucceeds(
      getDocs(
        query(
          collection(bob, 'usernames'),
          orderBy(documentId()),
          startAt('ali'),
          endAt('ali\uf8ff'),
          limit(8),
        ),
      ),
    );
    if (found.size !== 2) throw new Error(`expected 2 usernames, got ${found.size}`);
    await assertSucceeds(
      getDocs(query(collection(bob, 'friendRequests'), where('from', '==', 'bob'))),
    );
    await assertFails(getDocs(query(collection(bob, 'friendRequests'))));
    await assertSucceeds(getDocs(collection(as('alice'), 'users/alice/friends')));
    await assertFails(getDocs(collection(bob, 'users/alice/friends')));
    for (const side of ['from', 'to'] as const) {
      await assertSucceeds(
        getDocs(
          query(
            collection(bob, 'trades'),
            where(side, '==', 'bob'),
            orderBy('createdAt', 'desc'),
            limit(40),
          ),
        ),
      );
    }
    await assertFails(getDocs(query(collection(bob, 'trades'), where('from', '==', 'alice'))));
    await assertSucceeds(
      getDocs(
        query(
          collection(as('alice'), 'sessions'),
          where('participants', 'array-contains', 'alice'),
          orderBy('createdAt', 'desc'),
          limit(20),
        ),
      ),
    );
    await assertSucceeds(
      getDocs(
        query(
          collection(as('alice'), 'ledger'),
          where('uid', '==', 'alice'),
          orderBy('createdAt', 'desc'),
          limit(20),
        ),
      ),
    );
  });

  it('lets signed-in users read config', async () => {
    await assertSucceeds(getDoc(doc(as('bob'), 'config/economy')));
    await assertFails(getDoc(doc(anon(), 'config/economy')));
  });

  it('hides extension tokens from everyone', async () => {
    await assertFails(getDoc(doc(as('alice'), 'extensionTokens/abc')));
    await assertFails(setDoc(doc(as('alice'), 'extensionTokens/new'), { uid: 'alice' }));
  });
});
