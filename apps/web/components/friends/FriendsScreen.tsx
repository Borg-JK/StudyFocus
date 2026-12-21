'use client';

import { Menu } from '@base-ui/react/menu';
import { Ellipsis, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { studyWeek } from '@studyfocus/shared';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, PageHeader } from '@/components/ui/PageHeader';
import { Spinner } from '@/components/ui/Spinner';
import { errorMessage } from '@/lib/client/api';
import {
  acceptFriendRequest,
  dropFriendRequest,
  removeFriend,
  searchUsers,
  sendFriendRequest,
  usePeople,
  useSocial,
  useStatsOf,
  type Person,
} from '@/lib/client/social';
import { useApp } from '@/lib/client/store';
import { useNow } from '@/lib/client/useNow';
import { formatMinutes } from '@/lib/client/village';
import { GroupDialog } from './GroupDialog';
import { GiftDialog, SellDialog } from './TradeDialogs';
import { TradeList } from './TradeList';
import { PersonLine } from './parts';

export function FriendsScreen() {
  const me = useApp((s) => s.user?.uid ?? '');
  const social = useSocial();
  const friendIds = useMemo(() => social.friends.map((f) => f.uid), [social.friends]);
  const requestIds = useMemo(
    () => [...social.incoming.map((r) => r.from), ...social.outgoing.map((r) => r.to)],
    [social.incoming, social.outgoing],
  );
  const people = usePeople(useMemo(() => [...friendIds, ...requestIds], [friendIds, requestIds]));
  const friends = friendIds.map((u) => people[u]).filter((p): p is Person => Boolean(p));

  const [gift, setGift] = useState<Person | null>(null);
  const [sell, setSell] = useState<Person | null>(null);
  const [unfriend, setUnfriend] = useState<Person | null>(null);
  const [group, setGroup] = useState<{ open: boolean; with: string | null }>({
    open: false,
    with: null,
  });
  const inSession = useApp((s) => Boolean(s.wallet?.activeSessionId));

  return (
    <div>
      <PageHeader
        title="Friends"
        description="Visit their villages, send gifts, trade goods, and study together for a bigger payout."
        actions={
          friends.length ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={inSession}
              title={inSession ? 'Finish your current session first' : undefined}
              onClick={() => setGroup({ open: true, with: null })}
            >
              Study together
            </button>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {social.incoming.length ? (
            <section className="card p-5" aria-labelledby="incoming-title">
              <h2 id="incoming-title" className="eyebrow">
                Requests for you
              </h2>
              <ul className="mt-3 space-y-2">
                {social.incoming.map((r) => (
                  <RequestRow key={r.id} person={people[r.from]}>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        dropFriendRequest(r.id).catch((e) => toast.error(errorMessage(e)))
                      }
                    >
                      Decline
                    </button>
                    <AsyncButton
                      className="btn btn-sm btn-primary"
                      run={() => acceptFriendRequest(r.from)}
                      done="You’re friends now."
                    >
                      Accept
                    </AsyncButton>
                  </RequestRow>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="friends-title">
            <h2 id="friends-title" className="sr-only">
              Your friends
            </h2>
            {social.loading ? (
              <div className="grid place-items-center py-16 text-ink-3">
                <Spinner />
              </div>
            ) : friends.length === 0 ? (
              <EmptyState
                title="No friends yet"
                body="Search for a username to send a request. Once they accept, you can visit each other’s villages."
              />
            ) : (
              <ul className="card divide-y divide-line">
                {friends.map((f) => (
                  <li key={f.uid} className="flex items-center gap-3 px-4 py-3">
                    <PersonLine person={f} className="flex-1" />
                    <Link href={`/friends/visit/${f.uid}`} className="btn btn-sm btn-secondary">
                      Visit
                    </Link>
                    <Menu.Root>
                      <Menu.Trigger
                        className="btn btn-sm btn-ghost px-2"
                        aria-label={`More for ${f.displayName}`}
                      >
                        <Ellipsis size={18} aria-hidden />
                      </Menu.Trigger>
                      <Menu.Portal>
                        <Menu.Positioner sideOffset={6} align="end" className="z-50">
                          <Menu.Popup className="menu-popup">
                            <Menu.Item className="menu-item" onClick={() => setGift(f)}>
                              Send a gift
                            </Menu.Item>
                            <Menu.Item className="menu-item" onClick={() => setSell(f)}>
                              Offer goods
                            </Menu.Item>
                            <Menu.Item
                              className="menu-item"
                              disabled={inSession}
                              onClick={() => setGroup({ open: true, with: f.uid })}
                            >
                              Study together
                            </Menu.Item>
                            <Menu.Separator className="my-1 h-px bg-line" />
                            <Menu.Item className="menu-item" onClick={() => setUnfriend(f)}>
                              Remove friend
                            </Menu.Item>
                          </Menu.Popup>
                        </Menu.Positioner>
                      </Menu.Portal>
                    </Menu.Root>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <TradeList />
        </div>

        <aside className="space-y-6">
          <AddFriend
            me={me}
            friendIds={friendIds}
            outgoing={social.outgoing.map((r) => r.to)}
            incoming={social.incoming.map((r) => r.from)}
          />
          {social.outgoing.length ? (
            <section className="card p-5" aria-labelledby="outgoing-title">
              <h2 id="outgoing-title" className="eyebrow">
                Waiting for an answer
              </h2>
              <ul className="mt-3 space-y-2">
                {social.outgoing.map((r) => (
                  <RequestRow key={r.id} person={people[r.to]}>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() =>
                        dropFriendRequest(r.id).catch((e) => toast.error(errorMessage(e)))
                      }
                    >
                      Withdraw
                    </button>
                  </RequestRow>
                ))}
              </ul>
            </section>
          ) : null}
          <Leaderboard me={me} friends={friends} />
        </aside>
      </div>

      <GiftDialog friend={gift} onClose={() => setGift(null)} />
      <SellDialog friend={sell} onClose={() => setSell(null)} />
      <GroupDialog
        open={group.open}
        onOpenChange={(open) => setGroup((g) => ({ ...g, open }))}
        friends={friends}
        preselect={group.with}
      />
      <Dialog
        open={Boolean(unfriend)}
        onOpenChange={(o) => !o && setUnfriend(null)}
        title={unfriend ? `Remove ${unfriend.displayName}?` : 'Remove friend'}
        description="You won’t see each other’s villages or study time any more. Open offers between you stay open until someone answers or withdraws them."
      >
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => setUnfriend(null)}>
            Keep
          </button>
          {unfriend ? (
            <AsyncButton
              className="btn btn-danger"
              run={() => removeFriend(unfriend.uid)}
              done={`Removed ${unfriend.displayName}.`}
              after={() => setUnfriend(null)}
            >
              Remove
            </AsyncButton>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}

function RequestRow({ person, children }: { person?: Person; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <PersonLine person={person} className="flex-1" />
      {children}
    </li>
  );
}

function AsyncButton({
  run,
  done,
  after,
  className,
  children,
}: {
  run: () => Promise<unknown>;
  done: string;
  after?: () => void;
  className: string;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await run();
          toast.success(done);
          after?.();
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Spinner /> : null}
      {children}
    </button>
  );
}

function AddFriend({
  me,
  friendIds,
  outgoing,
  incoming,
}: {
  me: string;
  friendIds: string[];
  outgoing: string[];
  incoming: string[];
}) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<Person[] | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const q = text.trim();
    if (q.replace(/^@/, '').length < 2) return;
    let live = true;
    const t = window.setTimeout(() => {
      setSearching(true);
      searchUsers(q)
        .then((r) => live && setResults(r.filter((p) => p.uid !== me)))
        .catch((e) => live && toast.error(errorMessage(e)))
        .finally(() => live && setSearching(false));
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [text, me]);

  const short = text.trim().replace(/^@/, '').length < 2;

  return (
    <section className="card p-5" aria-labelledby="add-title">
      <h2 id="add-title" className="eyebrow">
        Add a friend
      </h2>
      <div className="relative mt-3">
        <Search
          size={16}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3"
          aria-hidden
        />
        <input
          type="search"
          className="field"
          style={{ paddingLeft: '2.25rem' }}
          placeholder="Username"
          aria-label="Search by username"
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="search"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {short ? null : searching && !results ? (
        <p className="hint mt-3">Searching…</p>
      ) : results && results.length === 0 ? (
        <p className="hint mt-3">Nobody with a username starting “{text.trim()}”.</p>
      ) : results ? (
        <ul className="mt-3 space-y-2">
          {results.map((p) => (
            <li key={p.uid} className="flex items-center gap-2">
              <PersonLine person={p} className="flex-1" />
              {friendIds.includes(p.uid) ? (
                <span className="hint">Friends</span>
              ) : outgoing.includes(p.uid) ? (
                <span className="hint">Requested</span>
              ) : incoming.includes(p.uid) ? (
                <AsyncButton
                  className="btn btn-sm btn-primary"
                  run={() => acceptFriendRequest(p.uid)}
                  done="You’re friends now."
                >
                  Accept
                </AsyncButton>
              ) : (
                <AsyncButton
                  className="btn btn-sm btn-secondary"
                  run={() => sendFriendRequest(me, p.uid)}
                  done={`Request sent to @${p.username}.`}
                >
                  Add
                </AsyncButton>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function Leaderboard({ me, friends }: { me: string; friends: Person[] }) {
  const tz = useApp((s) => s.settings?.timezone ?? 'UTC');
  const myProfile = useApp((s) => s.profile);
  const ids = useMemo(() => [me, ...friends.map((f) => f.uid)], [me, friends]);
  const stats = useStatsOf(ids);
  const now = useNow(60_000);
  const week = studyWeek(now, tz);
  const rows = ids
    .map((uid) => ({
      uid,
      person:
        uid === me
          ? myProfile
            ? {
                uid,
                username: myProfile.username,
                displayName: myProfile.displayName,
                photoURL: myProfile.photoURL ?? null,
              }
            : undefined
          : friends.find((f) => f.uid === uid),
      minutes: Math.floor(stats[uid]?.weeks?.[week] ?? 0),
    }))
    .sort((a, b) => b.minutes - a.minutes);

  return (
    <section className="card p-5" aria-labelledby="board-title">
      <h2 id="board-title" className="eyebrow">
        This week
      </h2>
      {friends.length === 0 ? (
        <p className="hint mt-3">Add friends to see who studied most since Monday.</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {rows.map((r, i) => (
            <li key={r.uid} className="flex items-center gap-3">
              <span className="w-5 text-right font-display text-lg text-ink-3 tabular">
                {i + 1}
              </span>
              <PersonLine person={r.person} className="flex-1" />
              <span
                className={r.uid === me ? 'font-semibold tabular' : 'tabular text-ink-2'}
                aria-label={`${r.minutes} minutes`}
              >
                {formatMinutes(r.minutes)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
