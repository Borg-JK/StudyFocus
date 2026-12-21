'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { DEFAULT_SETTINGS, normalizeDomainList } from '@studyfocus/shared';
import { ConnectedBrowsers } from '@/components/settings/ConnectedBrowsers';
import { DomainListEditor } from '@/components/settings/DomainListEditor';
import { FocusModes } from '@/components/settings/FocusModes';
import { LeisureSettings } from '@/components/settings/LeisureSettings';
import { Section } from '@/components/settings/Section';
import { YoutubeAllowlist } from '@/components/settings/YoutubeAllowlist';
import { TimezoneSelect } from '@/components/TimezoneSelect';
import { PageHeader } from '@/components/ui/PageHeader';
import { errorMessage } from '@/lib/client/api';
import { saveDisplayName, saveSettings } from '@/lib/client/settings';
import { useApp } from '@/lib/client/store';

const TOC = [
  ['blocking', 'Blocking'],
  ['focus', 'Focus modes'],
  ['youtube', 'YouTube'],
  ['leisure', 'Screen time'],
  ['extension', 'Extension'],
  ['account', 'Account'],
] as const;

async function save(patch: Parameters<typeof saveSettings>[0]) {
  try {
    await saveSettings(patch);
  } catch (err) {
    toast.error(errorMessage(err));
  }
}

export default function SettingsPage() {
  const settings = useApp((s) => s.settings) ?? DEFAULT_SETTINGS;
  const session = useApp((s) => s.activeSession);
  const locked = session?.status === 'active';

  return (
    <div className="grid gap-8 lg:grid-cols-[11rem_1fr]">
      <nav className="hidden lg:block" aria-label="Settings sections">
        <ul className="sticky top-24 space-y-1 text-[14px]">
          {TOC.map(([id, label]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="block rounded-lg px-2.5 py-1.5 text-ink-2 hover:bg-paper-2 hover:text-ink"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 space-y-6">
        <PageHeader title="Settings" />

        <Section
          id="blocking"
          title="Blocked during sessions"
          description="These sites are blocked while a Study session runs. Your screen-time sites are always blocked on top of these."
        >
          {locked ? (
            <p className="mb-3 rounded-lg bg-gold-soft px-3 py-2 text-sm">
              A session is running. Changes apply to your next session.
            </p>
          ) : null}
          <DomainListEditor
            value={settings.distractionSites}
            onChange={(list) => void save({ distractionSites: normalizeDomainList(list) })}
            placeholder="news.ycombinator.com"
          />
        </Section>

        <Section
          id="focus"
          title="Focus modes"
          description="Instead of a block list, a focus mode allows only the sites you name."
        >
          <FocusModes />
        </Section>

        <Section
          id="youtube"
          title="YouTube for studying"
          description="In a Study session, these videos and playlists stay open. Any other YouTube page counts as leaving your session."
        >
          <YoutubeAllowlist value={settings.youtubeAllowlist} />
        </Section>

        <Section
          id="leisure"
          title="Screen time"
          description="These sites are blocked unless you've bought time. Bought time only runs down while the site is the tab you're looking at."
        >
          <LeisureSettings />
        </Section>

        <Section
          id="extension"
          title="Extension"
          description="The Chrome extension blocks sites and keeps the session clock."
        >
          <ConnectedBrowsers />
        </Section>

        <Section id="account" title="Account">
          <AccountSettings />
        </Section>
      </div>
    </div>
  );
}

function AccountSettings() {
  const profile = useApp((s) => s.profile);
  const settings = useApp((s) => s.settings) ?? DEFAULT_SETTINGS;
  const [name, setName] = useState(profile?.displayName ?? '');

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div>
        <label className="label" htmlFor="display-name">
          Display name
        </label>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const clean = name.trim().slice(0, 50);
            if (!clean) return;
            try {
              await saveDisplayName(clean);
              toast.success('Saved.');
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
        >
          <input
            id="display-name"
            className="field"
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-secondary"
            disabled={!name.trim() || name === profile?.displayName}
          >
            Save
          </button>
        </form>
        <p className="hint mt-1.5">Username: @{profile?.username}</p>
      </div>
      <div>
        <label className="label" htmlFor="tz">
          Time zone
        </label>
        <TimezoneSelect
          id="tz"
          value={settings.timezone}
          onChange={(tz) => void save({ timezone: tz })}
        />
        <p className="hint mt-1.5">Your day resets at 4:00 here.</p>
      </div>
      <div>
        <label className="label" htmlFor="motion">
          Motion
        </label>
        <select
          id="motion"
          className="field"
          value={settings.ui.reduceMotion}
          onChange={(e) =>
            void save({
              ui: { ...settings.ui, reduceMotion: e.target.value as 'system' | 'on' | 'off' },
            })
          }
        >
          <option value="system">Follow my system</option>
          <option value="on">Reduce motion</option>
          <option value="off">Full motion</option>
        </select>
      </div>
    </div>
  );
}
