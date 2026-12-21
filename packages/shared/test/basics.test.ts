import { describe, expect, it } from 'vitest';
import {
  applyDuePendingChanges,
  canBuyBlock,
  hostMatches,
  isoWeekOfDay,
  extractDomains,
  normalizeDomain,
  parseYoutubeRef,
  planPriceChange,
  rollBalance,
  studyDay,
  studyWeek,
  usableSecondsToday,
  COINS_PER_STUDY_HOUR,
  type LeisureSite,
} from '../src';

describe('study day (04:00 reset)', () => {
  const tz = 'Europe/Amsterdam';
  it('counts 02:30 local as the previous day', () => {
    // 2026-03-10 01:30 UTC = 02:30 CET
    expect(studyDay(Date.UTC(2026, 2, 10, 1, 30), tz)).toBe('2026-03-09');
  });
  it('counts 04:00 local as the new day', () => {
    // 2026-03-10 03:00 UTC = 04:00 CET
    expect(studyDay(Date.UTC(2026, 2, 10, 3, 0), tz)).toBe('2026-03-10');
  });
  it('handles summer time', () => {
    // 2026-07-01 01:59 UTC = 03:59 CEST → still June 30
    expect(studyDay(Date.UTC(2026, 6, 1, 1, 59), tz)).toBe('2026-06-30');
    expect(studyDay(Date.UTC(2026, 6, 1, 2, 0), tz)).toBe('2026-07-01');
  });
  it('falls back to Amsterdam for an unknown timezone', () => {
    expect(studyDay(Date.UTC(2026, 2, 10, 3, 0), 'Not/AZone')).toBe('2026-03-10');
  });
  it('computes ISO weeks across year ends', () => {
    expect(isoWeekOfDay('2026-01-01')).toBe('2026-W01');
    expect(isoWeekOfDay('2027-01-01')).toBe('2026-W53');
    expect(isoWeekOfDay('2026-12-21')).toBe('2026-W52');
    // Monday 03:00 local still belongs to the previous ISO week.
    expect(studyWeek(Date.UTC(2026, 11, 21, 2, 0), tz)).toBe('2026-W51');
  });
});

describe('domains', () => {
  it('normalizes URLs and hosts', () => {
    expect(normalizeDomain('https://www.YouTube.com/watch?v=abc')).toBe('youtube.com');
    expect(normalizeDomain('web.whatsapp.com')).toBe('web.whatsapp.com');
    expect(normalizeDomain('localhost')).toBeNull();
    expect(normalizeDomain('not a domain')).toBeNull();
  });
  it('reads links the way people copy them', () => {
    expect(normalizeDomain('<https://www.reddit.com/r/x>')).toBe('reddit.com');
    expect(normalizeDomain('"nu.nl"')).toBe('nu.nl');
    expect(normalizeDomain('(see x.com).')).toBeNull();
    expect(normalizeDomain('x.com).')).toBe('x.com');
    expect(normalizeDomain('https://user:pw@mail.example.com:8080/a')).toBe('mail.example.com');
    expect(normalizeDomain('https://münchen.de/')).toBe('xn--mnchen-3ya.de');
    expect(
      extractDomains('[Reddit](https://reddit.com/r/a) and https://www.nu.nl, x.com\nhello').sites,
    ).toEqual(['reddit.com', 'nu.nl', 'x.com']);
    expect(extractDomains('[Reddit](https://reddit.com/r/a) and hello').bad).toEqual([]);
    expect(extractDomains('reddit').bad).toEqual(['reddit']);
    expect(extractDomains('see reddit.c0m').bad).toEqual(['reddit.c0m']);
  });
  it('matches subdomains but not lookalikes', () => {
    expect(hostMatches('m.youtube.com', 'youtube.com')).toBe(true);
    expect(hostMatches('notyoutube.com', 'youtube.com')).toBe(false);
  });
  it('parses YouTube links', () => {
    expect(parseYoutubeRef('https://www.youtube.com/playlist?list=PLabc12345')).toEqual({
      kind: 'playlist',
      id: 'PLabc12345',
    });
    expect(parseYoutubeRef('https://youtu.be/dQw4w9WgXcQ')).toEqual({
      kind: 'video',
      id: 'dQw4w9WgXcQ',
    });
    expect(parseYoutubeRef('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLx123456')).toEqual({
      kind: 'playlist',
      id: 'PLx123456',
    });
  });
});

describe('leisure pricing', () => {
  const base = { blockMinutes: 30, priceCoins: 300, dailyCapMinutes: 60 };

  it('uses 100 coins per study hour', () => {
    expect(COINS_PER_STUDY_HOUR).toBe(100);
  });

  it('applies stricter changes now', () => {
    const plan = planPriceChange(base, { blockMinutes: 30, priceCoins: 400, dailyCapMinutes: 30 });
    expect(plan.pending).toBeNull();
    expect(plan.immediate).toEqual({ blockMinutes: 30, priceCoins: 400, dailyCapMinutes: 30 });
  });

  it('delays cheaper prices', () => {
    const plan = planPriceChange(base, { blockMinutes: 30, priceCoins: 200, dailyCapMinutes: 60 });
    expect(plan.immediate).toEqual(base);
    expect(plan.pending).toEqual({ blockMinutes: 30, priceCoins: 200, dailyCapMinutes: 60 });
  });

  it('treats a longer block for the same price as cheaper', () => {
    const plan = planPriceChange(base, { blockMinutes: 45, priceCoins: 300, dailyCapMinutes: 60 });
    expect(plan.pending).not.toBeNull();
  });

  it('splits a mixed change', () => {
    const plan = planPriceChange(base, { blockMinutes: 30, priceCoins: 600, dailyCapMinutes: 90 });
    expect(plan.immediate).toEqual({ blockMinutes: 30, priceCoins: 600, dailyCapMinutes: 60 });
    expect(plan.pending?.dailyCapMinutes).toBe(90);
  });

  it('applies due pending changes only', () => {
    const sites: Record<string, LeisureSite> = {
      youtube: { id: 'youtube', label: 'YouTube', domains: ['youtube.com'], ...base },
    };
    const result = applyDuePendingChanges(
      sites,
      [
        {
          id: 'a',
          kind: 'price',
          siteId: 'youtube',
          price: { ...base, priceCoins: 100 },
          createdAtMs: 0,
          effectiveAtMs: 10,
        },
        { id: 'b', kind: 'remove-site', siteId: 'youtube', createdAtMs: 0, effectiveAtMs: 1000 },
      ],
      500,
    );
    expect(result.changed).toBe(true);
    expect(result.sites.youtube?.priceCoins).toBe(100);
    expect(result.pending.map((p) => p.id)).toEqual(['b']);
  });

  it('enforces the daily cap', () => {
    const yt = { blockMinutes: 30, priceCoins: 300, dailyCapMinutes: 60 };
    let bal = rollBalance(undefined, '2026-12-21');
    expect(canBuyBlock(yt, bal)).toBe(true);
    bal = { ...bal, balanceSeconds: 1800 };
    expect(canBuyBlock(yt, bal)).toBe(true);
    bal = { ...bal, balanceSeconds: 3600 };
    expect(canBuyBlock(yt, bal)).toBe(false);
    bal = { ...bal, balanceSeconds: 600, usedSeconds: 3000 };
    expect(usableSecondsToday(yt, bal)).toBe(600);
    bal = { ...bal, balanceSeconds: 1800, usedSeconds: 3000 };
    expect(usableSecondsToday(yt, bal)).toBe(600);
    expect(rollBalance(bal, '2026-12-22').usedSeconds).toBe(0);
  });
});
