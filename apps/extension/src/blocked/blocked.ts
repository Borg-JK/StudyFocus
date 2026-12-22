import { SESSION } from '@studyfocus/shared';
import { clock, h, minutesLeft } from '../lib/dom';
import type { BlockedInfo, Request } from '../lib/messages';

const root = document.getElementById('root')!;
const params = new URLSearchParams(location.search);
const noViolation = params.get('nv') === '1';
const rawTarget = decodeURIComponent(location.hash.slice(1));
// Only ever link back to web pages.
const target = /^https?:\/\//i.test(rawTarget) ? rawTarget : '';

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function send<T>(msg: Request): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}

function openApp(path: string) {
  void send({ type: 'open-app', path });
}

type Fact = [label: string, value: string];

/** The sign on its post, a small line above the title, and the title. */
function heading(kicker: string, title: string, closed: boolean) {
  return h(
    'div',
    { class: 'head' },
    h('div', { class: closed ? 'sign' : 'sign sign-open', 'aria-hidden': 'true' }),
    h('div', {}, h('p', { class: 'kicker' }, kicker), h('h1', {}, title)),
  );
}

function sessionCopy(info: BlockedInfo, name: string) {
  const session = info.sessionBefore;
  const { decision, violation } = info;
  const facts: Fact[] = [];
  let note: { text: string; tone: 'clay' | 'gold' } | null = null;
  const modeName = session?.mode.name ?? 'study';
  const title = `Not during your ${modeName.toLowerCase()} session`;
  let lead = `${name} stays blocked until the session ends.`;
  if (decision.blocked && decision.reason === 'session-allowlist') {
    lead = `${modeName} only allows ${session?.mode.allowlist.join(', ') || 'StudyFocus itself'}.`;
  } else if (decision.blocked && decision.reason === 'session-youtube') {
    lead = 'Only the videos and playlists on your study list are open during a session.';
  }
  if (violation === 'reset') {
    note = {
      text: 'Opening it reset your rate to the start. The coins you already earned are safe.',
      tone: 'gold',
    };
  } else if (violation === 'failed') {
    note = { text: 'This was a fixed session, so it ended here without a payout.', tone: 'clay' };
  }
  if (session && violation !== 'failed') {
    const now = Date.now() + info.clockOffsetMs;
    const live = info.state?.session ?? session;
    if (live.type === 'fixed' && live.endsAtMs) {
      facts.push(['Time left', clock((live.endsAtMs - now) / 1000)]);
    } else if (live.startedAtMs) {
      facts.push(['Session so far', clock((now - live.startedAtMs) / 1000)]);
    }
    facts.push([
      live.type === 'fixed' ? 'Coins held' : 'Coins earned',
      String(Math.floor(live.coins)),
    ]);
    if (live.breakStartedMs) {
      const left = (live.breakStartedMs + SESSION.maxBreakSeconds * 1000 - now) / 1000;
      facts.push(['Break left', clock(left)]);
    }
  }
  return { title, lead, note, facts, inSession: violation !== 'failed' && !!info.state?.session };
}

function render(info: BlockedInfo) {
  const { decision, state } = info;
  const siteId = decision.blocked ? decision.siteId : null;
  const site = siteId ? state?.leisure.sites.find((s) => s.id === siteId) : undefined;
  const name = site?.label ?? host(target);

  let title: string;
  let lead: string;
  let note: { text: string; tone: string } | null = null;
  let facts: Fact[] = [];
  let inSession = !!state?.session;
  let buy = false;

  if (decision.blocked && decision.reason !== 'leisure') {
    ({ title, lead, note, facts, inSession } = sessionCopy(info, name));
  } else if (decision.blocked && site) {
    const capLeft = Math.max(0, site.dailyCapMinutes * 60 - site.usedSeconds);
    buy = capLeft > 0;
    title = `${site.label} is closed for now`;
    lead = buy
      ? `You have no ${site.label} time left. You can buy more with coins.`
      : `You've used your ${site.dailyCapMinutes} minutes for today. It opens again after 4:00.`;
    facts.push([
      'Used today',
      `${Math.floor(site.usedSeconds / 60)} of ${site.dailyCapMinutes} min`,
    ]);
  } else if (decision.blocked) {
    title = `${name} is closed for now`;
    lead = 'Your screen time for it has run out.';
  } else {
    title = 'This page is open again';
    lead = 'It was blocked a moment ago. You can go back to it.';
  }

  const others = inSession
    ? []
    : (state?.leisure.sites ?? []).filter((s) => s.id !== siteId && (info.usable[s.id] ?? 0) > 0);

  const kicker = !decision.blocked
    ? 'StudyFocus'
    : decision.reason === 'leisure'
      ? 'Screen time'
      : info.violation === 'failed'
        ? 'Session over'
        : 'Session running';

  root.replaceChildren(
    h(
      'section',
      { class: 'card panel' },
      heading(kicker, title, decision.blocked),
      h('p', { class: 'host' }, lead),
      facts.length
        ? h(
            'dl',
            { class: 'facts' },
            ...facts.map(([k, v]) =>
              h('div', { class: 'slot' }, h('dt', {}, k), h('dd', { class: 'tabular' }, v)),
            ),
          )
        : null,
      note ? h('p', { class: `note note-${note.tone}` }, note.text) : null,
      others.length
        ? h(
            'p',
            { class: 'hint' },
            `Still open today: ${others.map((s) => `${s.label} ${minutesLeft(info.usable[s.id] ?? 0)}`).join(' · ')}`,
          )
        : null,
      h(
        'div',
        { class: 'actions' },
        buy && site
          ? h(
              'button',
              { class: 'btn btn-primary', onclick: () => openApp('/shop#screen-time') },
              `Buy ${site.label} time`,
            )
          : null,
        decision.blocked
          ? h(
              'button',
              {
                class: 'btn btn-secondary',
                onclick: () => (history.length > 1 ? history.back() : window.close()),
              },
              'Go back',
            )
          : h('a', { class: 'btn btn-primary', href: target }, 'Open it'),
        h(
          'button',
          { class: 'btn btn-ghost', onclick: () => openApp(inSession ? '/session' : '/village') },
          inSession ? 'Open session' : 'Open StudyFocus',
        ),
      ),
    ),
  );
  document.title = `${decision.blocked ? 'Blocked' : 'Open'} · ${name}`;
}

send<BlockedInfo>({ type: 'blocked-page', url: target, noViolation })
  .then(render)
  .catch(() => {
    root.replaceChildren(
      h(
        'section',
        { class: 'card panel' },
        heading('StudyFocus', 'Blocked for now', true),
        h('p', { class: 'host' }, host(target)),
      ),
    );
  });
