import { describe, expect, it } from 'vitest';
import type { ExtState } from '@studyfocus/shared';
import { buildRules, decide, youtubeAllowRegexes, type PolicyContext } from '../src/lib/policy';

function state(session: ExtState['session'] = null): ExtState {
  return {
    serverNowMs: 0,
    user: { username: 'alice' },
    session,
    blocking: {
      distractionSites: ['linkedin.com', 'web.whatsapp.com'],
      youtube: { playlists: ['PLstudy123'], videos: ['dQw4w9WgXcQ'] },
    },
    leisure: {
      day: '2026-12-21',
      sites: [
        {
          id: 'youtube',
          label: 'YouTube',
          domains: ['youtube.com', 'youtu.be'],
          balanceSeconds: 0,
          usedSeconds: 0,
          dailyCapMinutes: 60,
          usableSeconds: 0,
        },
        {
          id: 'instagram',
          label: 'Instagram',
          domains: ['instagram.com'],
          balanceSeconds: 600,
          usedSeconds: 0,
          dailyCapMinutes: 15,
          usableSeconds: 600,
        },
      ],
    },
  };
}

function session(mode: NonNullable<ExtState['session']>['mode']): NonNullable<ExtState['session']> {
  return {
    id: 's1',
    status: 'active',
    type: 'unlimited',
    group: false,
    mode,
    plannedMinutes: null,
    startedAtMs: 0,
    activity: 'active',
    breakStartedMs: null,
    activeSeconds: 0,
    curveSeconds: 0,
    idleSeconds: 0,
    coins: 0,
    rate: 1,
    endsAtMs: null,
    done: false,
    expectedPayout: 0,
  };
}

const study = session({ kind: 'study', name: 'Study', allowlist: [], blocklist: [] });
const coding = session({
  kind: 'focus',
  name: 'Coding',
  allowlist: ['github.com', 'developer.mozilla.org'],
  blocklist: [],
});
// A "block these sites" activity: Study blocking plus its own list.
const thesis = session({
  kind: 'study',
  name: 'Thesis',
  allowlist: [],
  blocklist: ['news.ycombinator.com', 'nu.nl'],
});
const ctx = (s: ExtState, usable: Record<string, number> = { instagram: 600 }): PolicyContext => ({
  state: s,
  appHosts: ['localhost', 'studyfocus.app'],
  usable,
});

describe('decide, no session', () => {
  it('blocks leisure sites without bought time, not as a violation', () => {
    expect(decide('https://www.youtube.com/watch?v=abc', ctx(state()))).toMatchObject({
      blocked: true,
      reason: 'leisure',
      violation: false,
    });
  });
  it('allows and meters leisure sites with time left', () => {
    expect(decide('https://www.instagram.com/', ctx(state()))).toEqual({
      blocked: false,
      leisureSiteId: 'instagram',
    });
    expect(decide('https://www.instagram.com/', ctx(state(), { instagram: 0 }))).toMatchObject({
      blocked: true,
    });
  });
  it('leaves distraction sites alone outside sessions', () => {
    expect(decide('https://www.linkedin.com/feed', ctx(state()))).toEqual({
      blocked: false,
      leisureSiteId: null,
    });
  });
  it('ignores non-web URLs', () => {
    expect(decide('chrome://extensions', ctx(state())).blocked).toBe(false);
  });
});

describe('decide, study session', () => {
  const s = state(study);
  it('blocks distraction and leisure sites as violations', () => {
    expect(decide('https://linkedin.com/', ctx(s))).toMatchObject({
      blocked: true,
      reason: 'session-blocklist',
      violation: true,
    });
    expect(decide('https://instagram.com/', ctx(s))).toMatchObject({
      blocked: true,
      reason: 'session-leisure',
    });
  });
  it('allows only allowlisted YouTube', () => {
    expect(decide('https://www.youtube.com/playlist?list=PLstudy123', ctx(s)).blocked).toBe(false);
    expect(decide('https://www.youtube.com/watch?v=xyz&list=PLstudy123', ctx(s)).blocked).toBe(
      false,
    );
    expect(decide('https://youtu.be/dQw4w9WgXcQ', ctx(s)).blocked).toBe(false);
    expect(decide('https://www.youtube.com/watch?v=other123', ctx(s))).toMatchObject({
      blocked: true,
      reason: 'session-youtube',
    });
    expect(decide('https://www.youtube.com/', ctx(s)).blocked).toBe(true);
  });
  it('always allows the app', () => {
    expect(decide('http://localhost:3000/session', ctx(s)).blocked).toBe(false);
  });
  it('leaves other sites open', () => {
    expect(decide('https://en.wikipedia.org/wiki/Calculus', ctx(s)).blocked).toBe(false);
  });
});

describe('decide, focus mode', () => {
  const s = state(coding);
  it('allows only the allowlist and the app', () => {
    expect(decide('https://github.com/x/y', ctx(s)).blocked).toBe(false);
    expect(decide('https://gist.github.com/', ctx(s)).blocked).toBe(false);
    expect(decide('https://studyfocus.app/village', ctx(s)).blocked).toBe(false);
    expect(decide('https://en.wikipedia.org/', ctx(s))).toMatchObject({
      blocked: true,
      reason: 'session-allowlist',
      violation: true,
    });
  });
});

describe('decide, block-list activity', () => {
  const s = state(thesis);
  it('blocks its own sites on top of the Study list', () => {
    expect(decide('https://news.ycombinator.com/item?id=1', ctx(s))).toMatchObject({
      blocked: true,
      reason: 'session-blocklist',
      violation: true,
    });
    expect(decide('https://www.nu.nl/', ctx(s)).blocked).toBe(true);
    expect(decide('https://www.linkedin.com/feed', ctx(s)).blocked).toBe(true);
    expect(decide('https://en.wikipedia.org/', ctx(s)).blocked).toBe(false);
  });
  it('adds them to the redirect rule', () => {
    const block = buildRules(ctx(s), 'chrome-extension://abc/blocked.html').find(
      (r) => r.action.type === 'redirect',
    )!;
    expect(block.condition.requestDomains).toEqual(
      expect.arrayContaining(['news.ycombinator.com', 'nu.nl', 'linkedin.com']),
    );
  });
});

describe('rules', () => {
  const page = 'chrome-extension://abc/blocked.html';

  it('blocks only empty leisure sites outside sessions', () => {
    const rules = buildRules(ctx(state()), page);
    expect(rules).toHaveLength(1);
    expect(rules[0]!.condition.requestDomains).toEqual(['youtube.com', 'youtu.be']);
    expect(rules[0]!.action.redirect?.regexSubstitution).toBe(`${page}#\\0`);
  });

  it('blocks distraction and leisure domains in a study session, with YouTube allow rules', () => {
    const rules = buildRules(ctx(state(study)), page);
    const block = rules.find((r) => r.action.type === 'redirect')!;
    expect(block.condition.requestDomains).toEqual(
      expect.arrayContaining(['linkedin.com', 'instagram.com', 'youtube.com']),
    );
    const allows = rules.filter((r) => r.action.type === 'allow');
    expect(allows.some((r) => r.condition.requestDomains?.includes('localhost'))).toBe(true);
    expect(allows.filter((r) => r.condition.regexFilter)).toHaveLength(3);
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
  });

  it('blocks everything but the allowlist in a focus session', () => {
    const rules = buildRules(ctx(state(coding)), page);
    const block = rules.find((r) => r.action.type === 'redirect')!;
    expect(block.condition.requestDomains).toBeUndefined();
    expect(block.priority).toBe(1);
    const allow = rules.find(
      (r) => r.action.type === 'allow' && r.condition.requestDomains?.includes('github.com'),
    )!;
    expect(allow.priority).toBeGreaterThan(block.priority!);
  });

  it('builds YouTube regexes that match list= and v=', () => {
    const [list, v, short] = youtubeAllowRegexes({
      playlists: ['PLstudy123'],
      videos: ['dQw4w9WgXcQ'],
    }).map((r) => new RegExp(r));
    expect(list!.test('https://www.youtube.com/watch?v=zzz&list=PLstudy123')).toBe(true);
    expect(list!.test('https://www.youtube.com/watch?list=PLstudy1234')).toBe(false);
    expect(v!.test('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10')).toBe(true);
    expect(short!.test('https://youtu.be/dQw4w9WgXcQ')).toBe(true);
    expect(youtubeAllowRegexes({ playlists: ['bad)id'], videos: [] })).toEqual([]);
  });
});
