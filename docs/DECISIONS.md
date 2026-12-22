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
- **App URLs are baked in at build time** (`http://localhost:3000`, plus the production site: `https://studyfocus-wine.vercel.app` unless `STUDYFOCUS_APP_URL` names another, or `none`). The default used to be localhost only, and every test run rebuilt `dist` that way, so a reloaded extension silently stopped working on the live site. Only those origins can pair the extension or nudge it to sync, and the token is only ever sent to the origin that paired it.
- **Pairing goes through a content script** on the app's origin (`window.postMessage` → `chrome.runtime.sendMessage`), not `externally_connectable`, so the production URL doesn't need a fixed extension ID.
- **The website nudges the extension** (`session-changed`) after a start, stop or break, so blocking turns on within a second. The 30 s poll is the fallback.
- **Open tabs on a blocked site are redirected when a session starts**, with `?nv=1`, and that redirect is never a violation. Only navigating to a blocked site counts. Repeat loads of the same URL within 10 s count once.
- **Leisure metering counts seconds while a leisure site is the active tab of the focused window** and the screen isn't locked. Usage is sent in batches with an id, so a retried batch isn't counted twice. When local time runs out, a one-shot alarm re-applies the rules and the open tab goes to the block page.
- **During a break the extension checks for input** with `chrome.idle.queryState(30)` once a minute, after a 45 s grace period. Activity ends the break. The 15-minute idle detection still runs outside breaks.
- **A 401 from the API unpairs the extension** (the token was revoked on the website) and clears all blocking rules.
- **Buying screen time happens on the website** (Bank → Screen time). The popup and block page link there and don't spend coins themselves.
- **End-to-end test** (`npm run test:e2e`): Playwright's Chromium with the built extension, `next dev` and the emulators. It covers pairing, leisure blocking, session blocking with a violation, the app staying reachable, the popup, stopping, buying time, and redirecting open tabs without a violation. Heartbeat crediting is covered by the API tests with a faked clock, not here.

## Village (phase 5)

- **Art is drawn in code**, not taken from a tileset. Kenney's CC0 16×16 packs have no sawmill, quarry, beehive, market stall or matching furniture at our footprints, so they'd have covered half the content with a mismatched look for the rest. `apps/web/lib/village/art.ts` draws every tile, sprite and icon from one palette with a few pixel primitives (shaded blobs, lines, character maps). Phaser and the React item icons share it. `public/assets/LICENSES.md` says so.
- **One action route** (`POST /api/village/action`) handles every village, bank and quest action. The logic is pure (`packages/shared/src/actions.ts`, unit-tested) and the route runs it in one transaction over the wallet and village, with a ledger entry for every coin or item change. Paths, decorations and moves are free but still go through it.
- **Crafts queue per station:** one craft at a time per built station, one by hand. Without this, crafts started in parallel would each get the full effort rate, and the no-arbitrage bound only holds per chain. Crops still run in parallel (no slot limit, per the spec); gathering takes turns (see below). They feed crafting, which is the only path to coins. With at most five stations, the worst case is a little extra income that only accrues during study.
- **Crafting several at once** is one job with the inputs, outputs and effort multiplied (up to 20).
- **Upgrades replace in place:** the tent becomes a hut site and keeps its id. A failed fixed session restores the old building (`job.replaced`).
- **Stopping a job refunds nothing.** Otherwise you could start jobs during a fixed session and cancel them just before failing to dodge the loss.
- **Nature doesn't regrow.** Each new plot brings 20–30 trees, rocks and bushes; the bank sells wood, stone and fiber as a fallback.
- **Plot k costs 200·1.6^(k−1)**, where k counts extra plots (the start plot is free), up to 25 plots. Builder n costs 250·2^(n−1), up to 5.
- **Storage caps resources only** (60 each, plus 200 per storehouse). Seeds, goods and decorations don't count. The bank refuses purchases past the cap; gathering past it loses the surplus, and the ledger note says so.
- **Walking is client-side only.** The server doesn't track where the player stands; you can act on anything you own from anywhere. Clicking an object selects it and walks you next to it.
- **Placement on touch:** the first tap puts the ghost on a tile, a second tap on the same tile confirms. On desktop, one click places.
- **Camera zoom is a whole number** (2–5), picked to show about 20×12 tiles, so pixels stay square.
- **The build-complete moment** is the one celebration in the village: the building settles from 94% scale in 240 ms with a puff of dust. It's skipped with reduced motion. Job progress isn't animated: it changes once a minute.
- **Local dev against the emulators:** `NEXT_PUBLIC_FIREBASE_EMULATORS=1` points the web client at the Auth (9099) and Firestore (8080) emulators and exposes an email sign-in hook for the end-to-end tests. The hook doesn't exist otherwise.
- **The village e2e suite** (`npm run test:e2e`, suite `village`) signs in, walks, chops, builds, plants, places a bench, buys land, lays a path, and uses the bank, crafting and quests. It reads the results from Firestore. It skips the effort wait by marking a build finished directly; effort itself is covered by the unit and API tests.

## Social (phase 6)

- **Friend requests are client writes**, exactly as the rules allow (`friendRequests/{from}_{to}`); declining or withdrawing is a client delete. Accepting goes through `POST /api/friends/accept`, which writes both friend docs and deletes the request in one batch. Unfriending is `POST /api/friends/remove`.
- **Search is a username prefix query** on `usernames` (document id range, 8 results, at least 2 characters). Usernames are public to signed-in users already, so this exposes nothing new.
- **Gifts move anything** (coins up to 1,000, and items) and complete at once. A gift is refused, not trimmed, if it would push one of the receiver's resources past their storage cap.
- **Sales are for crafted goods and decorations only**, at a price from 1 to 5,000. The seller's items go into escrow on the trade doc when the offer is made, so they can't be spent twice. Declining or withdrawing returns them. Buying pays the seller and hands over the goods in one transaction.
- **Unfriending leaves open offers open.** Either side can still answer or withdraw them; nothing is stuck in escrow.
- **The leaderboard uses each friend's `stats.weeks[week]`**, where `week` is the ISO week in the viewer's own timezone. A friend far away may be a few hours into a different week on Monday morning; that's accepted.
- **Group sessions are fixed-length and in study mode only**, so every member earns on the same curve and the group β bonus (+0.2) means the same thing to all. Up to five invitees. Creating the lobby puts it on every member's wallet as their active session; the host starts ready, the session starts when everyone is, a non-host leaving drops out, and the host leaving (or the lobby falling under two people) cancels it.
- **Visiting is read-only in the game itself**, not only in the rules: the scene gets `readonly: true`, so land isn't offered for sale and the panel only describes what you clicked.
- **History reads the ledger and sessions directly**, 20 at a time, newest first, using the indexes in `firestore.indexes.json`.
- **Motion review (end of phase 6):** the village selection panel no longer animates, because E/Space opens it; the header session pill lost its looping ping. The forced reduce-motion setting keeps spinners turning.
- **Mobile pass:** no pull-to-refresh or page bounce (`overscroll-behavior: none`), `touch-action: manipulation` and no text selection on controls, inputs stay at 16px wherever there's no fine pointer (iPads included), and the keyboard resizes the layout on Android (`interactive-widget=resizes-content`). These need a check on a real phone; the e2e suite only runs a phone-sized Chromium.

## Deploying to Vercel

- **Vercel's Root Directory is `apps/web`**, and `apps/web/vercel.json` sets the framework to Next.js. With the preset left on "Other" the build succeeded but every page returned NOT_FOUND.
- **`apps/web` lists `typescript`, `@types/node` and `vitest` itself.** Vercel installs only the workspace's own dependencies, so the root devDependencies aren't there at build time.
- **Node is pinned to 24.x** (`engines` in `apps/web/package.json`); the project setting said 26.
- **`firebase-admin` gets `jwks-rsa` 3.x** through a root `overrides` entry. jwks-rsa 4 `require()`s jose 6, which is ESM-only, and every API route failed with `ERR_REQUIRE_ESM` on Vercel's runtime. 3.2.2 uses jose 4, which still ships CommonJS.

## Activities, session length and the game look

- **Focus modes are now "activities", with a rule.** `rule: 'block'` means Study blocking plus the activity's own `blocklist`; `rule: 'allow'` (the old behaviour, and the default for docs without a rule) blocks everything except the `allowlist`. The rules' `validFocusMode` uses `hasAll` for required keys, so the two new fields needed no rules change. The rules test writes both kinds exactly as the client does.
- **The extension gets a resolved mode.** `extState` sends a block-list activity as `kind: 'study'` with an extra `blocklist`, so the extension's Study path handles it and the one-site path is unchanged. `sessions/start` copies the rule and both lists onto the session, normalised and capped at 200, so editing an activity mid-session changes nothing.
- **Site lists take pasted links.** The editor splits a paste on spaces, commas and semicolons, keeps only the host (`reddit.com/r/x` → `reddit.com`), adds what's valid and names what wasn't. The Study block list can be edited right on the session page.
- **Fixed sessions take any length from 25 to 240 minutes**: a number field, a slider and five presets. A typed value is clamped on blur or Enter, not on every keystroke.
- **Paths are worth laying:** walking on a path is 1.6× faster. The Paths button and banner say so. Paths stay free.
- **The game look:** parchment windows with 3px pixel frames and a hard drop shadow over the village's meadow, square buttons with a bevel that presses down 2px, choice tiles instead of toggles, and an inventory-slot style for item icons. Headings, buttons and labels use Tiny5; body text stays Instrument Sans. Pixelify Sans was tried first and dropped because its 5 is identical to its S, which doesn't work for a timer and a coin count. Tiny5 has one weight, so faux bold is off (`font-synthesis-weight: none`).
- **Block-list activities pick from the general list.** "Blocked during sessions" is the list of distracting sites; plain Study blocks all of it, and a block-sites activity shows it as toggles. The activity stores what it leaves open (`skip`), not what it picks, so a site added to the general list later is blocked by every activity too, which is the safer default for a blocker. Activities saved before this have no `skip` and keep blocking everything. Sites only one activity should block go in its own `blocklist`. The server applies `skip` when it builds the extension's state (only while that activity's session is active), so the extension needed no change.
- **Open StudyFocus tabs get the relay when the extension is installed or reloaded.** Chrome only runs content scripts on pages loaded after the extension, so a tab left open across a reload couldn't see it and "Connect" failed until the tab was reloaded. `onInstalled` now injects `relay.js` into open app tabs (the `scripting` permission). The relay ignores a second copy, and a copy orphaned by a reload stops answering. It also marks `<html data-studyfocus-ext>`, so the page can tell "not running here" from "running but not answering" and say which. The page tries the ping three times, since a sleeping service worker can be slow to wake.
- **The extension's pages wear the game look.** `game.css` holds the shared look (the web palette, pixel frames, bevel buttons, sunken slots) and replaces the old `ui.css`; `blocked.css` and `popup.css` only lay out their pages. The popup gets a wooden title bar, a pixel clock and screen-time rows like the village's quest log. Tiny5 ships inside the extension (`static/fonts`, Latin and Latin-extended subsets, with its OFL licence) because an extension page shouldn't fetch fonts from Google on every block. The sign is an inline 16×16 SVG: red bar when blocked, green when the page is open again.

## Gathering takes study minutes

- **Clearing nature is timed in study minutes, not effort:** bush 30, tree 60, rock 60, rusty rock 90. Effort follows the coin curve, so "5 effort" was about five minutes and meant nothing to a player. `NatureDef.minutes` replaces `effort`, gather jobs carry `unit: 'minutes'`, and each heartbeat moves them by the active minutes times the activity's coin multiplier (a hobby activity counts 20%). Builds, crops and crafts still run on effort. Gather jobs still run in parallel.
- **Old config docs keep working:** a seeded `config/nature` without `minutes` falls back to the bundled values, so the code can deploy before the re-seed. Gather jobs started before this change have no `unit` and finish on effort as before.
- **Gather jobs started before the change are converted, not left on effort.** Leaving them meant a bush showed "0 of 5 effort" with no time on it. `upgradeLegacyGather` turns such a job into minutes (bush 30, tree 60…) and keeps the share already done. The server converts it whenever it loads the village and then saves it; the website and friends' visits show the converted job right away. Effort a fixed session was holding for such a job lands as that many minutes, a small undercount accepted for a one-off.
- **Gathering takes turns.** Running every gather job at once meant 30 minutes cleared three bushes together, so queuing more cost nothing. Now only the oldest gather job counts minutes, and what's left of a heartbeat after one finishes goes to the next, so two bushes take an hour. In a fixed session the held minutes fill the queue the same way. Starting a job behind others says how long the whole line takes.
- **The extension checks in when a fixed session's timer runs out.** Completion needs a heartbeat to credit the last minutes, and heartbeats come once a minute, so the page could sit at 00:00 ("Wrapping up…") for up to a minute. A one-shot `session-end` alarm at `endsAtMs` (converted from the server clock) sends a heartbeat then. Chrome can delay alarms by up to 30 s.
- **The arbitrage check** prices a gather minute as effort at the reference rate, so the anti-farming bound still holds (all recipes pass).
