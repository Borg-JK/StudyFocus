import { SESSION } from '@studyfocus/shared';
import { clock, h, minutesLeft } from '../lib/dom';
import type { PopupState, Request } from '../lib/messages';

const root = document.getElementById('root')!;
const status = document.getElementById('status')!;
let current: PopupState | null = null;
let busy = false;

function send<T>(msg: Request): Promise<T> {
  return chrome.runtime.sendMessage(msg) as Promise<T>;
}

function openApp(path: string) {
  void send({ type: 'open-app', path }).then(() => window.close());
}

async function refresh() {
  current = await send<PopupState>({ type: 'popup-state' });
  render();
}

function render() {
  const s = current;
  if (!s) return;
  root.replaceChildren();

  if (!s.paired) {
    status.textContent = 'Not connected';
    root.append(
      h(
        'div',
        { class: 'card empty' },
        h('h2', {}, 'Connect StudyFocus'),
        h('p', { class: 'hint' }, 'Open the website, go to Settings and press Connect extension.'),
        h(
          'button',
          { class: 'btn btn-primary', onclick: () => openApp('/settings#extension') },
          'Open StudyFocus',
        ),
      ),
    );
    return;
  }

  status.textContent = s.lastError
    ? 'Offline'
    : s.state?.user.username
      ? `@${s.state.user.username}`
      : '';
  const session = s.state?.session;
  const serverNow = Date.now() + s.clockOffsetMs;

  if (session && session.status === 'active') {
    const onBreak = session.breakStartedMs !== null;
    const fixed = session.type === 'fixed';
    const seconds = onBreak
      ? (session.breakStartedMs! + SESSION.maxBreakSeconds * 1000 - serverNow) / 1000
      : fixed && session.endsAtMs
        ? (session.endsAtMs - serverNow) / 1000
        : (serverNow - (session.startedAtMs ?? serverNow)) / 1000;
    const caption = onBreak ? 'Break left' : fixed ? 'Left' : 'Elapsed';
    const activity = onBreak
      ? h('span', { class: 'pill pill-sky' }, 'On a break')
      : session.activity === 'idle'
        ? h('span', { class: 'pill pill-gold' }, 'Paused, no input')
        : h('span', { class: 'pill pill-moss' }, 'Focused');

    root.append(
      h(
        'section',
        { class: 'card session' },
        h(
          'div',
          { class: 'meta' },
          h('span', { class: 'pill', style: 'background:var(--paper-2)' }, session.mode.name),
          h(
            'span',
            { class: 'pill', style: 'background:var(--paper-2)' },
            fixed ? `Fixed · ${session.plannedMinutes} min` : 'Open-ended',
          ),
          activity,
        ),
        h('div', { class: 'eyebrow', style: 'margin-top:12px' }, caption),
        h('div', { class: 'clock serif tabular', role: 'timer' }, clock(seconds)),
        h(
          'div',
          { class: 'stats' },
          h(
            'div',
            {},
            h('span', { class: 'eyebrow' }, fixed ? 'Held' : 'Earned'),
            h('strong', { class: 'tabular' }, String(Math.floor(session.coins))),
          ),
          h(
            'div',
            {},
            h('span', { class: 'eyebrow' }, 'Rate'),
            h('strong', { class: 'tabular' }, `${onBreak ? '0.00' : session.rate.toFixed(2)}/min`),
          ),
        ),
        h(
          'div',
          { class: 'actions' },
          session.done
            ? null
            : h(
                'button',
                {
                  class: 'btn btn-secondary',
                  disabled: busy,
                  onclick: () => void toggleBreak(onBreak ? 'end' : 'start'),
                },
                onBreak ? 'End break' : 'Take a break',
              ),
          h(
            'button',
            { class: 'btn btn-ghost', onclick: () => openApp('/session') },
            'Open session',
          ),
        ),
      ),
    );
    if (onBreak) {
      root.append(
        h(
          'p',
          { class: 'note note-sky' },
          'Step away from the screen. Touching the keyboard or mouse ends the break.',
        ),
      );
    }
  } else {
    root.append(
      h(
        'div',
        { class: 'card empty' },
        h('h2', {}, 'No session running'),
        h(
          'p',
          { class: 'hint' },
          'Start one on the website. Blocking begins within a few seconds.',
        ),
        h(
          'button',
          { class: 'btn btn-primary', onclick: () => openApp('/session') },
          'Start a session',
        ),
      ),
    );
  }

  if (s.breakEndedByInputMs && Date.now() - s.breakEndedByInputMs < 10 * 60_000) {
    root.append(
      h(
        'p',
        { class: 'note note-gold' },
        'Your break ended because you were back at the keyboard. Breaks are for time away from the screen.',
      ),
    );
  }

  const sites = s.state?.leisure.sites ?? [];
  if (sites.length) {
    root.append(
      h(
        'section',
        {},
        h('div', { class: 'eyebrow', style: 'margin-bottom:6px' }, 'Screen time today'),
        h(
          'ul',
          { class: 'leisure' },
          ...sites.map((site) => {
            const usable = s.usable[site.id] ?? 0;
            const capLeft = Math.max(0, site.dailyCapMinutes * 60 - site.usedSeconds);
            return h(
              'li',
              {},
              h('span', {}, site.label),
              usable > 0
                ? h('span', { class: 'tabular' }, `${minutesLeft(usable)} left`)
                : capLeft <= 0
                  ? h('span', { class: 'hint' }, 'Daily cap reached')
                  : h(
                      'button',
                      {
                        class: 'btn btn-ghost',
                        style: 'height:26px;padding:0 8px',
                        onclick: () => openApp('/shop#screen-time'),
                      },
                      'Buy time',
                    ),
            );
          }),
        ),
      ),
    );
  }
}

async function toggleBreak(action: 'start' | 'end') {
  busy = true;
  render();
  try {
    await send({ type: 'break', action });
  } finally {
    busy = false;
    await refresh();
  }
}

void refresh();
window.setInterval(render, 1000);
window.setInterval(() => void refresh(), 5000);
