/**
 * Turns user input like "https://www.YouTube.com/watch?v=x" into "youtube.com".
 * Returns null when the input isn't a usable domain.
 */
export function normalizeDomain(input: string): string | null {
  let s = input.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  s = s.split(/[/?#]/)[0] ?? '';
  s = s.replace(/:\d+$/, '');
  s = s.replace(/^www\./, '');
  s = s.replace(/\.$/, '');
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)) return null;
  return s;
}

/** Normalizes, drops invalid entries and de-duplicates a domain list. */
export function normalizeDomainList(list: readonly string[]): string[] {
  const out = new Set<string>();
  for (const item of list) {
    const d = normalizeDomain(item);
    if (d) out.add(d);
  }
  return [...out];
}

/** True when `host` is `domain` or one of its subdomains. */
export function hostMatches(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  return h === domain || h.endsWith(`.${domain}`);
}

export function hostMatchesAny(host: string, domains: readonly string[]): boolean {
  return domains.some((d) => hostMatches(host, d));
}

const YT_ID = /^[A-Za-z0-9_-]{6,64}$/;

/**
 * Accepts a YouTube URL or a raw id. Returns the playlist id (`list=`) or video id (`v=`, youtu.be/…).
 */
export function parseYoutubeRef(input: string): { kind: 'playlist' | 'video'; id: string } | null {
  const s = input.trim();
  if (!s) return null;
  try {
    const url = new URL(s.includes('://') ? s : `https://${s}`);
    const host = url.hostname.replace(/^www\.|^m\./, '');
    if (host === 'youtube.com' || host === 'music.youtube.com') {
      const list = url.searchParams.get('list');
      if (list && YT_ID.test(list)) return { kind: 'playlist', id: list };
      const v = url.searchParams.get('v');
      if (v && YT_ID.test(v)) return { kind: 'video', id: v };
      return null;
    }
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1);
      if (YT_ID.test(id)) return { kind: 'video', id };
      return null;
    }
  } catch {
    // fall through to raw ids
  }
  if (YT_ID.test(s))
    return { kind: s.startsWith('PL') || s.length > 20 ? 'playlist' : 'video', id: s };
  return null;
}

export function isYoutubeId(id: string): boolean {
  return YT_ID.test(id);
}
