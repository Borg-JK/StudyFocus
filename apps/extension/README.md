# StudyFocus extension

Chrome extension (Manifest V3). It blocks distracting sites during a study session, meters bought leisure time, and sends heartbeats so the server can credit study time.

## Build and load it

```bash
npm run build:extension                                   # talks to http://localhost:3000
STUDYFOCUS_APP_URL=https://your-app.vercel.app npm run build:extension   # another deployment (default: studyfocus-wine.vercel.app)
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick `apps/extension/dist`.
3. Open the website, sign in, and finish onboarding (or go to Settings → Connected browsers). The site hands the extension a pairing token through the content script. No copy-pasting.

After a rebuild, click the reload icon on the extension's card.

## How it works

| Piece          | File                      | Job                                                                                                                      |
| -------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Service worker | `src/background/index.ts` | Polls `/api/ext/state` every 30 s, sends a heartbeat every minute, keeps the blocking rules in sync, meters leisure time |
| Policy         | `src/lib/policy.ts`       | Pure functions: is this URL blocked, and why. Turns state into `declarativeNetRequest` rules. Unit-tested                |
| Relay          | `src/content/relay.ts`    | Runs only on the StudyFocus site. Forwards `ping`, `pair` and `session-changed` from the page to the worker              |
| Block page     | `src/blocked/blocked.ts`  | Says why a page was blocked, reports a violation if it counts                                                            |
| Popup          | `src/popup/popup.ts`      | Session timer, break button, screen time left                                                                            |

Blocking uses dynamic `declarativeNetRequest` redirect rules on main-frame requests. The StudyFocus site is always allowed. During a session, allowed YouTube videos and playlists (and a focus mode's allowlist) get higher-priority allow rules.

The server is the source of truth. The extension never decides what a session earns. It reports activity (`active`, `idle`, `break`) and the server credits time on its own clock.

## Permissions

- `declarativeNetRequest`: the redirect rules.
- `tabs`: send open tabs on a blocked site to the block page when a session starts, and see which site the active tab is on for leisure metering.
- `idle`: idle detection (15 min) and checking for input during a break.
- `alarms`: heartbeats and polling, which keep working while the service worker sleeps.
- `storage`: the pairing token and the last known state.
- Host access to all sites: needed to redirect any site on your block lists, which you can edit at any time.

## Tests

```bash
npm test -w apps/extension   # policy unit tests
npm run test:e2e             # from the repo root: real extension + next dev + emulators
```

`test:e2e` builds the extension, starts the Firestore and Auth emulators and `next dev` on port 3000 (stop your own dev server first), loads the extension into Playwright's Chromium, pairs it through the relay and opens blocked and allowed sites. Set `E2E_SHOTS=<dir>` to save screenshots of the block page and popup.
