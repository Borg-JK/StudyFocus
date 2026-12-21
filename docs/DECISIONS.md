# Decisions

Choices made where the spec was silent, ambiguous or impossible as written. Newest at the bottom of each section.

## Repo and tooling

- **`firestore.rules` did not exist.** The spec says it is already in the repo root, but the GitHub repo was empty and no StudyFocus rules file was on disk. I wrote it from the §2 table, as strict as the table allows. If you have your own version, replace mine and re-run `npm run test:rules`.
- **Extra rule detail beyond §2** (all tighter, none looser): usernames must match `^[a-z0-9_]{3,20}$`; a username can only be claimed in the same batch that creates the profile; `users/{uid}` updates may only touch `displayName` and `photoURL`; settings doc ids are limited to `main` and `fm_<id>`; a focus mode's `category` can't change after creation; friend requests can't target yourself, an existing friend, or someone who already has a pending request to you.
- **TypeScript 6.0**, not 7.x: `typescript-eslint` and `eslint-config-next` support `<6.1`.
- **Phaser 3.90** (latest 3.x). Phaser 4 is out, but the spec asks for 3.
- **Extension bundler: esbuild** (the spec allows it). Content scripts must be classic scripts, which is awkward with Vite's shared-chunk output.
- **Extension icons are generated** at build time from a 16×16 pixel design in `apps/extension/icon.ts`, so no binary icons live in git.
- **Work happens on branch `studyfocus-v1`**, one commit per phase. Nothing is pushed.

## Profile, settings and leisure (phase 2)

- **Onboarding is done when `users/{uid}` and `wallets/{uid}` both exist.** `POST /api/onboarding/complete` creates the wallet (50 coins), the starting village and the stats doc in one transaction. It's idempotent.
- **Settings layout:** `users/{uid}/settings/main` holds the distraction list, YouTube allowlist, timezone and UI prefs. Each focus mode is its own doc `settings/fm_<id>`, so the rules can lock its category.
- **Leisure prices live in the wallet** (server-owned), not in settings. Otherwise the client could skip the 7-day wait on cheaper prices.
- **What counts as "looser":** a lower price per minute (coins ÷ block minutes), a higher daily cap, or removing a leisure site. A mixed edit is split: the stricter part applies now, the looser part waits. A new edit to the same site replaces its earlier pending price change. Cancelling a pending change applies at once, since it's stricter.
- **Domains of an existing leisure site can't be edited.** Add a new site or remove one (removal waits 7 days).
- **The daily cap limits use and holding:** you can buy a block only if used today + current balance + the new block fit within the cap. Unused balance carries over to the next day.
- **Leisure prices are entered in study hours** (step 0.25 h) and stored as coins (×100).
- **Coins are stored with two decimals.** Per-minute earnings are fractional. The UI shows whole coins, rounded down.
- **UI libraries** (from `pick-ui-library`): Sonner for toasts, NumberFlow for coin counts, base-ui for dialogs and menus, zustand for client state, clsx for class names. Two picks are outside the list: zod for API input validation and lucide-react for icons.
- **Light theme only** for v1. The palette is warm paper, ink and moss, with Instrument Serif/Sans and Silkscreen for small pixel labels.
- **Rules tests run on the Firestore emulator** (`npm run test:rules`, needs Java). They are not part of `npm test`, so the default test run doesn't need Java.

## Economy and sessions (phase 3)

- **No-arbitrage "minutes needed":** `m = total effort / r(240 min)`, where r(240) ≈ 5.80 is the fastest rate a fixed session reaches. That's the conservative choice (fewest minutes, so the most profit per minute). Every production path is checked: buying an input from the bank, gathering it, growing it or producing it. Outputs shared between items (a rusty rock gives ore _and_ stone) split their cost over all units, which understates cost, again the safe direction. Bank buy prices are set just under each recipe's limit.
- **Parallel jobs:** every in-progress job gets the full effort rate at once, so several chains in parallel multiply crafting income. The rule is checked per chain. Parallelism is bounded by land, per-village caps on producer buildings (2 quarries, 2 beehives) and builder slots. Crafting is meant for building, quests and trades with friends, not as a coin source.
- **The session engine is pure TypeScript in `packages/shared/src/session.ts`.** API routes load a "world" (the session plus every participant's wallet, village, stats and timezone) in one Firestore transaction, call the engine, and write it all back. The Vitest suite tests every rule in §3 directly.
- **No cron.** Time-driven outcomes (lost heartbeats, the idle limit, fixed sessions completing, lobby timeouts) are applied lazily by `settle()` on any heartbeat, state poll, website sync (`POST /api/sessions/sync`, every 30 s while the session page is open) or new session start.
- **Heartbeat windows:** a heartbeat credits `[max(last, now − 70 s), now]`. Break time inside that window is paused. The rest counts as the reported activity (`active` earns, `idle` pauses, `break` with no break running counts as idle). Break start, break end, a violation and Stop all credit the open window first, so no time is lost between heartbeats.
- **Fixed sessions complete on credited active time**, when active seconds reach T×60. `endsAtMs` is a display estimate that moves back with idle and break time. The coins held during the session follow the curve, so the UI can show them. The payout is exactly β(T)·C(T)·m, as the spec says.
- **Effort in fixed sessions is held per job** (and per producer building) on the session doc. On completion it's applied; on failure it's discarded, and jobs started during the session are removed. An upgrade (tent → hut) restores the old building. Coins and items spent on removed jobs are lost.
- **β is not applied to effort**, only to coins.
- **Group sessions are fixed-only** and use the same engine with several members. A member who reaches the end waits (`done`) until everyone has. One failure fails everyone and rolls back every member's village in the same transaction.
- **Leisure sites stay blocked during a session**, even with bought time. Opening one counts as a violation, like any blocked site.
- **Violations only count during a session.** Opening a leisure site without bought time outside a session just shows the block page.
- **Ledger:** unlimited sessions write a `session-earn` entry for every heartbeat that earns coins (about one a minute), as "every coin change" asks. Leisure usage (seconds of bought time used) isn't a coin or resource change, so it isn't in the ledger. Purchases are.
- **Stats count actual study time**, including time in a fixed session that later fails.
- **Content on the server comes from `config/*`** (seeded by `npm run seed`), cached for 60 s, with the bundled content as fallback. The curve shape in the engine always uses the bundled values.
- **API tests** (`npm run test:api`) run the real route handlers against the Firestore and Auth emulators with a faked clock.

## Extension (phase 4)

- **Built with esbuild** from a small `build.ts`, which also writes `manifest.json` and draws the icons. No framework: the popup and block page build their DOM with `textContent`, so user-entered labels can never be read as HTML.
- **Host permission is `<all_urls>`.** Block lists are user-edited, so the extension can't know the sites ahead of time. Asking for each new domain at runtime would let a user dodge a block by declining.
- **App URLs are baked in at build time** (`http://localhost:3000`, plus `STUDYFOCUS_APP_URL`). Only those origins can pair the extension or nudge it to sync, and the token is only ever sent to the origin that paired it.
- **Pairing goes through a content script** on the app's origin (`window.postMessage` → `chrome.runtime.sendMessage`), not `externally_connectable`, so the production URL doesn't need a fixed extension ID.
- **The website nudges the extension** (`session-changed`) after a start, stop or break, so blocking turns on within a second. The 30 s poll is the fallback.
- **Open tabs on a blocked site are redirected when a session starts**, with `?nv=1`, and that redirect is never a violation. Only navigating to a blocked site counts. Repeat loads of the same URL within 10 s count once.
- **Leisure metering counts seconds while a leisure site is the active tab of the focused window** and the screen isn't locked. Usage is sent in batches with an id, so a retried batch isn't counted twice. When local time runs out, a one-shot alarm re-applies the rules and the open tab goes to the block page.
- **During a break the extension checks for input** with `chrome.idle.queryState(30)` once a minute, after a 45 s grace period. Activity ends the break. The 15-minute idle detection still runs outside breaks.
- **A 401 from the API unpairs the extension** (the token was revoked on the website) and clears all blocking rules.
- **Buying screen time happens on the website** (Bank → Screen time). The popup and block page link there and don't spend coins themselves.
- **End-to-end test** (`npm run test:e2e`): Playwright's Chromium with the built extension, `next dev` and the emulators. It covers pairing, leisure blocking, session blocking with a violation, the app staying reachable, the popup, stopping, buying time, and redirecting open tabs without a violation. Heartbeat crediting is covered by the API tests with a faked clock, not here.
