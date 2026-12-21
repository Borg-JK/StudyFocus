/**
 * Blocking policy. Pure functions: given the server state, the app's hosts and the local leisure
 * balance, decide whether a URL is blocked and build the declarativeNetRequest rules.
 */
import { hostMatches, hostMatchesAny, type ExtState } from '@studyfocus/shared';

export interface PolicyContext {
  state: ExtState | null;
  /** Hostnames of the StudyFocus website (always allowed). */
  appHosts: string[];
  /** Leisure seconds usable right now per site: server balance minus local unsynced use. */
  usable: Record<string, number>;
}

export type BlockReason =
  'session-blocklist' | 'session-allowlist' | 'session-youtube' | 'session-leisure' | 'leisure';

export type Decision =
  | { blocked: false; leisureSiteId: string | null }
  | {
      blocked: true;
      reason: BlockReason;
      /** Leisure site involved, if any. */
      siteId: string | null;
      /** Whether opening it during a session counts against the session. */
      violation: boolean;
    };

const YT_HOSTS = ['youtube.com', 'youtu.be'];

export function sessionRunning(state: ExtState | null): boolean {
  return state?.session?.status === 'active';
}

function parse(url: string): URL | null {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

/** True when a YouTube URL points at an allowlisted playlist or video. */
export function youtubeAllowed(url: URL, yt: { playlists: string[]; videos: string[] }): boolean {
  const host = url.hostname.replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') return yt.videos.includes(url.pathname.slice(1));
  if (!hostMatches(url.hostname, 'youtube.com')) return false;
  const list = url.searchParams.get('list');
  const v = url.searchParams.get('v');
  return Boolean((list && yt.playlists.includes(list)) || (v && yt.videos.includes(v)));
}

function leisureSiteFor(host: string, state: ExtState | null) {
  return state?.leisure.sites.find((s) => hostMatchesAny(host, s.domains)) ?? null;
}

export function decide(rawUrl: string, ctx: PolicyContext): Decision {
  const url = parse(rawUrl);
  if (!url) return { blocked: false, leisureSiteId: null };
  const host = url.hostname.toLowerCase();
  if (ctx.appHosts.some((h) => hostMatches(host, h)))
    return { blocked: false, leisureSiteId: null };
  const state = ctx.state;
  const leisure = leisureSiteFor(host, state);

  if (state && sessionRunning(state)) {
    const session = state.session!;
    if (session.mode.kind === 'focus') {
      if (hostMatchesAny(host, session.mode.allowlist))
        return { blocked: false, leisureSiteId: null };
      return {
        blocked: true,
        reason: 'session-allowlist',
        siteId: leisure?.id ?? null,
        violation: true,
      };
    }
    if (hostMatchesAny(host, YT_HOSTS)) {
      if (youtubeAllowed(url, state.blocking.youtube))
        return { blocked: false, leisureSiteId: null };
      return {
        blocked: true,
        reason: 'session-youtube',
        siteId: leisure?.id ?? null,
        violation: true,
      };
    }
    if (leisure)
      return { blocked: true, reason: 'session-leisure', siteId: leisure.id, violation: true };
    if (
      hostMatchesAny(host, state.blocking.distractionSites) ||
      hostMatchesAny(host, session.mode.blocklist ?? [])
    ) {
      return { blocked: true, reason: 'session-blocklist', siteId: null, violation: true };
    }
    return { blocked: false, leisureSiteId: null };
  }

  if (leisure) {
    if ((ctx.usable[leisure.id] ?? 0) > 0) return { blocked: false, leisureSiteId: leisure.id };
    return { blocked: true, reason: 'leisure', siteId: leisure.id, violation: false };
  }
  return { blocked: false, leisureSiteId: null };
}

type Rule = chrome.declarativeNetRequest.Rule;

const MAIN_FRAME = ['main_frame'] as chrome.declarativeNetRequest.ResourceType[];
const ANY_HTTP = '^https?://.*';

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Allow rules for allowlisted YouTube playlists and videos (matched on `list=` and `v=`). */
export function youtubeAllowRegexes(yt: { playlists: string[]; videos: string[] }): string[] {
  const safe = (ids: string[]) => ids.filter((id) => /^[A-Za-z0-9_-]{6,64}$/.test(id));
  const out: string[] = [];
  for (const ids of chunk(safe(yt.playlists), 20)) {
    out.push(`^https?://([a-z0-9-]+\\.)?youtube\\.com/[^#]*[?&]list=(${ids.join('|')})([&#].*)?$`);
  }
  const videos = safe(yt.videos);
  for (const ids of chunk(videos, 20)) {
    out.push(`^https?://([a-z0-9-]+\\.)?youtube\\.com/[^#]*[?&]v=(${ids.join('|')})([&#].*)?$`);
    out.push(`^https?://youtu\\.be/(${ids.join('|')})([?#].*)?$`);
  }
  return out;
}

/**
 * Dynamic declarativeNetRequest rules for the current state. Blocked navigations are redirected
 * to the extension's block page with the original URL in the fragment.
 */
export function buildRules(ctx: PolicyContext, blockedPage: string): Rule[] {
  const rules: Rule[] = [];
  let id = 1;
  const redirect = (priority: number, condition: chrome.declarativeNetRequest.RuleCondition) =>
    rules.push({
      id: id++,
      priority,
      action: {
        type: 'redirect' as chrome.declarativeNetRequest.RuleActionType,
        redirect: { regexSubstitution: `${blockedPage}#\\0` },
      },
      condition: { ...condition, regexFilter: ANY_HTTP, resourceTypes: MAIN_FRAME },
    });
  const allow = (priority: number, condition: chrome.declarativeNetRequest.RuleCondition) =>
    rules.push({
      id: id++,
      priority,
      action: { type: 'allow' as chrome.declarativeNetRequest.RuleActionType },
      condition: { ...condition, resourceTypes: MAIN_FRAME },
    });

  const state = ctx.state;
  if (!state) return rules;
  const leisureDomains = state.leisure.sites.flatMap((s) => s.domains);

  if (sessionRunning(state)) {
    const session = state.session!;
    allow(3, { requestDomains: ctx.appHosts });
    if (session.mode.kind === 'focus') {
      redirect(1, {});
      if (session.mode.allowlist.length) allow(2, { requestDomains: session.mode.allowlist });
      return rules;
    }
    const blocked = [
      ...new Set([
        ...state.blocking.distractionSites,
        ...(session.mode.blocklist ?? []),
        ...leisureDomains,
        ...YT_HOSTS,
      ]),
    ];
    redirect(1, { requestDomains: blocked });
    for (const regexFilter of youtubeAllowRegexes(state.blocking.youtube))
      allow(2, { regexFilter });
    return rules;
  }

  const empty = state.leisure.sites
    .filter((s) => (ctx.usable[s.id] ?? 0) <= 0)
    .flatMap((s) => s.domains);
  if (empty.length) redirect(1, { requestDomains: [...new Set(empty)] });
  return rules;
}
