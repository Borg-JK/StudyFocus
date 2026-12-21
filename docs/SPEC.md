# StudyFocus — build prompt for Claude Code

You are building **StudyFocus** in the repo `Borg-JK/StudyFocus`. It is a study-focus tool with a game attached: a Chrome extension blocks distracting sites during study sessions, study time earns coins, and coins are spent in a 2D top-down pixel-art village that friends can visit, trade with and study alongside.

Read this whole document before writing code. Build in the phases at the end. After each phase: run typecheck, lint and tests, commit with a clear message, and write a short summary of what works and what is stubbed. Then continue with the next phase. Ask me only if something below is contradictory or impossible. Otherwise make a reasonable choice and record it in `docs/DECISIONS.md`.

---

## 0. Skills to use

Load these skills, if they are installed, before the work they cover:

| Skill | When |
|---|---|
| `frontend-design` | Before building any page or UI component (dashboard, session screen, shop, settings, friends). Gives the app a distinctive look rather than a template. |
| `emil-design-eng` | UI polish: buttons, modals, toasts, the session timer, coin counters. |
| `animate` | Before adding any animation: coin gains, build completion, session start/end, block-page transitions. |
| `animation-performance` | If the village canvas or any animation drops frames. |
| `pick-ui-library` | Before choosing a library for toasts, drag and drop, number animation, state, forms. |
| `mobile-native` | The website must stay usable on a phone (village viewing, friends, shop), even though blocking is desktop-only. |
| `writing-human` and `human` | All user-facing copy: onboarding, block page, empty states, quest text. Short, plain, no hype. |
| `review-animations` | Once at the end of phase 6, on the whole codebase. |

If a skill isn't available, carry on without it.

---

## 1. Stack and repo layout

npm workspaces monorepo:

```
/apps/web          Next.js (App Router, TypeScript) — website + API route handlers, deployed on Vercel
/apps/extension    Chrome extension, Manifest V3, TypeScript, built with Vite (or esbuild)
/packages/shared   Pure TypeScript: economy formulas, types, content config, constants. No Firebase imports.
/firestore.rules   Already in the repo root: the security contract. Do not loosen it.
/docs              SPEC.md (copy of this file), DECISIONS.md
```

- **Web:** Next.js App Router, TypeScript strict mode, Tailwind (or CSS Modules if `frontend-design` suggests otherwise).
- **Firebase on the client:** Auth (Google sign-in) and Firestore reads plus the few writes the rules allow.
- **Firebase on the server:** `firebase-admin` inside route handlers under `apps/web/app/api/**`. Every write that touches the economy goes through these routes.
- **Village:** Phaser 3, loaded client-only via `next/dynamic` with `ssr: false`, inside a React component. React handles all menus and HUD; Phaser renders only the world.
- **Tests:** Vitest for `packages/shared` and the API logic. Use the Firestore emulator for rule tests if Java is available, otherwise skip them and note it.
- **Tooling:** ESLint and Prettier.
- **Vercel:** Root Directory will be `apps/web`. Make sure the build works from there with workspaces (`transpilePackages: ['@studyfocus/shared']`).

### Environment and secrets

- Provide `apps/web/.env.example` with:
  - `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID=studyfocus-5e6fc`, `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`, `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID`
  - `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`
  - `NEXT_PUBLIC_APP_URL`
- Parse the private key with `.replace(/\\n/g, '\n')`.
- `.gitignore` must include `.env*` (except `.env.example`), `*firebase-adminsdk*.json`, `node_modules`, `.next`, `dist`.
- **Never** read, print or commit a service-account JSON file. If one is in the working tree, leave it alone and make sure it's ignored.

---

## 2. Data model (must match `firestore.rules`)

| Path | Written by | Read by | Contents |
|---|---|---|---|
| `users/{uid}` | client (create/limited update) | signed-in | `username, displayName, photoURL, createdAt` |
| `usernames/{username}` | client (create) | signed-in | `{ uid }`, created in the same batch as `users/{uid}` |
| `users/{uid}/settings/{doc}` | client | owner | block lists, focus modes, YouTube study allowlist, timezone, UI prefs |
| `users/{uid}/friends/{friendUid}` | server | owner | `{ since }`, written on both sides |
| `friendRequests/{from_to}` | client create/delete | from/to | `{ from, to, status:'pending', createdAt }`; accepted via API |
| `wallets/{uid}` | server | owner | coins, inventory, tools, leisure settings and balances, pending price changes, builder slots |
| `villages/{uid}` | server | owner + friends | plots owned, tile map, placed objects, builds/crops in progress with effort done/required |
| `stats/{uid}` | server | owner + friends | study minutes per day and ISO week, streak |
| `sessions/{id}` | server | participants | see §3 |
| `trades/{id}` | server | from/to | gifts and sale offers |
| `ledger/{id}` | server | owner | every coin/resource change with reason (append-only) |
| `config/{doc}` | server/seed script | signed-in | economy parameters, items, recipes, bank prices, quests |
| `extensionTokens/{sha256}` | server | nobody | `{ uid, createdAt, lastSeenAt }` |

All economy mutations use Firestore **transactions** in the API and append a `ledger` entry. Add `scripts/seed-config.ts`, which writes `config/*` from `packages/shared/content`.

---

## 3. Sessions

### Starting
The user clicks **Start session** on the website and picks:
- **Mode:** *Study* (block list) or a user-defined *Focus mode* (allowlist, e.g. Chess, Coding).
- **Type:**
  - **Unlimited:** stop whenever you like; coins follow the curve.
  - **Fixed:** commit to $T$ minutes (25–240); all-or-nothing.

`POST /api/sessions/start` creates `sessions/{id}` with `startedAt: FieldValue.serverTimestamp()`. The extension learns about the session within seconds (see §6).

### Crediting (server-side, heartbeat-based)
The extension sends a heartbeat every 60 s (`chrome.alarms`) to `POST /api/ext/heartbeat` with its state: `active | idle | break`. The server credits at most the time elapsed since the last accepted heartbeat, capped at 70 s. The server never trusts client clocks. Active minutes $t$ count only `active` time.

### Earning curve
Per active minute $t$ in a session:
$$r(t) = r_0\, m_{\text{mode}} \left(1 + \frac{t}{\tau}\right)^{\alpha}, \qquad r_0 = 1,\ \tau = 30,\ \alpha = 0.8$$

The mode multiplier $m_{\text{mode}}$ is:
- 1.0 for Study
- 1.0 for focus modes of category *work*
- 0.2 for focus modes of category *hobby*

The user picks the category when creating a focus mode and can't change it afterwards.

Total for an unbroken unlimited session of $T$ minutes:
$$C(T) = \frac{r_0\, m_{\text{mode}}\, \tau}{\alpha + 1}\left[\left(1 + \frac{T}{\tau}\right)^{\alpha+1} - 1\right]$$

Sanity values with $m = 1$: $C(25)=33$, $C(60)=104$, $C(120)=285$, $C(180)=537$. Put these in tests.

### Unlimited sessions
- Coins accrue live and are banked with each heartbeat.
- **Violation** (an attempt to open a blocked or non-allowlisted site): the attempt is blocked and $t$ resets to 0 (the multiplier resets). Coins already earned are kept.

### Fixed sessions
- Coins and build effort are held in escrow on the session doc and paid out only on completion. The payout is $\beta(T)\cdot C(T)$, with
  $$\beta(T) = 1.3 + 0.5\cdot\frac{\ln(T/30)}{\ln 6}, \quad \text{clamped to } [1.3, 1.8].$$
- **Failure** happens on quitting early or on a single violation, with no grace period. On failure:
  - the escrowed coins are lost;
  - all build and crop progress made during the session is reverted;
  - any build or crop **started** since the session began is destroyed, and the coins spent on it are lost.

### Breaks and idle
- **Break button:** pauses the session for up to 15 minutes; no coins or effort accrue during it. Breaks are meant to be taken away from the screen. If keyboard or mouse input is detected during the break (`chrome.idle` reports `active`), the break ends and the session resumes. Show a gentle "breaks are for away from the screen" note.
- **Idle:** use `chrome.idle.setDetectionInterval(900)`. After 15 minutes without input outside a break, the session pauses (unlimited and fixed alike). In a fixed session the end time moves back by the paused time. If idle time in one session passes 30 minutes in total:
  - an unlimited session ends normally;
  - a fixed session fails.
- **Heartbeats stop for more than 3 minutes** (extension disabled, browser closed, laptop asleep): unlimited ends normally at the last heartbeat; fixed fails. This is the anti-cheat backstop.

### Group sessions
- A host creates a fixed group session, invites friends, and everyone uses the same $T$.
- The session starts when all participants are ready.
- Bonus: $\beta_{\text{group}} = \beta(T) + 0.2$.
- **If one participant fails, everyone fails.**

### Daily reset
Daily caps and stats reset at **04:00** in the user's timezone (stored in settings; default `Europe/Amsterdam`).

---

## 4. Leisure time (bought screen time)

**Leisure sites** (default: youtube.com, instagram.com, tiktok.com) are **always blocked** unless the user has bought time. **Distraction sites** (default: web.whatsapp.com, mail.google.com, linkedin.com, outlook.live.com, outlook.office.com, krillion.io) are blocked only during sessions. Both lists are editable.

**Pricing** is set by the user, expressed in study hours and converted at **1 study hour = 100 coins**. Each leisure site has `{ blockMinutes, priceCoins, dailyCapMinutes }`. Defaults:

| Site | Block | Price | Daily cap |
|---|---|---|---|
| Instagram | 15 min | 300 coins | 15 min |
| TikTok | 15 min | 300 coins | 15 min |
| YouTube | 30 min | 300 coins | 60 min |

**Price changes:**
- Changes that make leisure **cheaper** or **raise a cap** take effect after **7 days**. Store them in `pendingChanges` with `effectiveAt`, and show them in settings with a countdown.
- Stricter changes apply immediately.
- Show a "suggested price" from `config` (my defaults for now; later the average of all users).

**Metering:**
- Bought time runs down only while the leisure site is the **active tab in the focused window**.
- The extension keeps a local balance, counts it down, blocks at zero, and syncs usage to `POST /api/ext/leisure-usage`. The server deducts and never goes below zero.
- This works whether or not the website is open.

**Studying on YouTube:** in Study mode, YouTube is allowed only for **allowlisted playlist IDs and video IDs**. Match these with `declarativeNetRequest` regex conditions on the `list=` and `v=` parameters. Anything else on YouTube during a session counts as a violation.

---

## 5. The village (Phaser 3)

- **Look:** 2D top-down pixel art on a 16×16 tile grid with an integer-scaled camera. Use a CC0 tileset (for example one of Kenney's 16×16 town or farm packs). Check the licence, keep the attribution file in `apps/web/public/assets/LICENSES.md`, and fall back to code-drawn placeholder tiles if no suitable pack is available.
- **Controls:** the player character walks with WASD or the arrow keys and interacts with E or a click. On phones, use tap-to-walk.
- **Start state:** one 16×16 plot with trees, rocks, grass, a small tent, 50 coins and no tools.

### Effort and building
**Effort:** builds and crops progress only during sessions. Each in-progress item gains effort at the same rate $r(t)$ as coins (the same curve and mode multiplier), on top of the coins.
- **Builds** need builder slots: you start with 1 and can buy more, so they progress in parallel up to the slot count.
- **Crops** have no slot limit.
- When a session pauses or stops, all progress halts.

**Actions cost coins and effort.** Examples:
- Chopping a tree needs an axe; it takes coins plus a small effort job and yields wood.
- Mining a rock needs a pickaxe and yields stone.
- Planting needs a hoe and seeds bought from the bank; the crop grows by effort and is then harvested.

### Content (v1)
Put all content in `packages/shared/content`, as data rather than code:
- about 6 tools,
- about 8 resources,
- about 10 buildings (tent → hut → house, workshop, sawmill, farm plot, storehouse, well, market stall, bridge, decorations),
- about 12 recipes (planks, stone bricks, bread, furniture…),
- about 10 quests with coin or item rewards.

**Income buildings:** farms and mines produce **resources, never coins**, and only during sessions.

### Land
Buy adjacent plots. The $k$-th extra plot costs
$$c_k = 200 \cdot 1.6^{\,k-1}.$$

### Free building
Placing decorations and paths, and rearranging what you own, is free, but goes through the API so the server stays the source of truth.

### The bank (the app)
- Sells seeds, tools and basic resources, and buys crafted goods at prices in `config`.
- **No-arbitrage rule:** for every recipe sold to the bank, with bank price $P$, total input coin cost $c$ and study minutes $m$ needed to produce it,
  $$\frac{P - c}{m} \le 0.25\, r_0.$$
  Add a Vitest test that checks every recipe in the content against this rule.

---

## 6. Chrome extension (Manifest V3)

**Permissions:** `declarativeNetRequest`, `storage`, `alarms`, `idle`, `tabs`, plus host permissions for the app domains and the blocked domains.

### Blocking
- Use dynamic `declarativeNetRequest` rules.
- Blocked navigations are redirected to an extension page `blocked.html`. It shows what was blocked, the session state and remaining leisure time, and offers a "buy time" link to the website. It also reports the violation to `POST /api/ext/violation`.
- Study mode uses block lists; focus modes use **allowlists** (block everything except the listed domains, the app domain and `chrome://` pages).

### Pairing (no Firebase Auth in the extension)
1. On the website, Settings → **Connect extension** calls `POST /api/ext/pair`, which returns a random 32-byte token once. The server stores only its SHA-256 hash in `extensionTokens`.
2. The website passes the token to the extension through a content script that runs on the app's origins and relays `window.postMessage` to the extension.
3. The extension stores the token in `chrome.storage.local` and sends it as `Authorization: Bearer` on every `/api/ext/*` call.
4. Users can revoke tokens from settings.

### Syncing with the website
- The website notifies the extension of session start and stop through the same content-script relay.
- As a fallback, the extension polls `GET /api/ext/state` every 30 s (via `chrome.alarms`).

### Popup
Shows the current session (mode, type, timer, coins earned, current rate), the leisure balances, and the Break button.

### Build and load
`npm run build -w apps/extension` produces `apps/extension/dist`, which loads as an unpacked extension. Put the app URLs in a build-time config (`localhost:3000` plus the production URL). Write a short `apps/extension/README.md` on loading it unpacked.

---

## 7. Friends and social

- **Friends:**
  - Search by username, send a request (client write), and accept via `POST /api/friends/accept`, which writes both `friends` docs and deletes the request.
  - Decline or cancel by deleting the request.
  - Unfriend via the API.
- **Visit villages:** read-only Phaser view of a friend's `villages/{uid}`.
- **Gifts:** send coins or resources to a friend via the API, logged in `trades` and `ledger`.
- **Sales:** offer crafted goods to a friend for coins; the friend accepts or declines; the transfer is atomic in a transaction.
- **Leaderboard:** friends ranked by **study minutes** this ISO week (not coins, since gifts would distort coin totals).
- **Group sessions:** as in §3.

---

## 8. Pages

The landing page explains the idea in three short sections and has a Google sign-in button. Onboarding then asks for a username, timezone and leisure prices (pre-filled with the defaults), and walks through connecting the extension.

After onboarding, the app has these pages:
- **Village:** the main screen, with a HUD showing coins, a session button and inventory.
- **Session:** start and run sessions; a large timer, the current rate and earnings, the Break button, and a stop button that clearly warns when it would fail a fixed session.
- **Shop / Bank.**
- **Crafting.**
- **Quests.**
- **Friends:** list, requests, leaderboard, visiting, gifts and trades, group sessions.
- **Settings:** block lists, focus modes, YouTube study allowlist, leisure prices with pending changes, extension pairing, timezone.
- **History:** sessions and the ledger.

The design should be calm and focused, not a slot machine. Apply `frontend-design` and `emil-design-eng`. Respect `prefers-reduced-motion`.

---

## 9. Phases

1. **Scaffold:** set up the monorepo, Next.js app, shared package, extension skeleton, lint, test and CI-free scripts, `.env.example`, `.gitignore`, and copy this file to `docs/SPEC.md`. Make sure `apps/web` builds.
2. **Auth and profile:** Google sign-in, onboarding with a unique username (batch write per the rules), the settings page, and the Admin SDK helper with an auth-verifying wrapper for route handlers (it verifies the Firebase ID token from `Authorization: Bearer`).
3. **Economy core:** the curve, $\beta$, plot costs and no-arbitrage checks in `packages/shared` with tests; then the session API (start, stop, heartbeat, violation, break), escrow, failure rollback, the ledger and the seed script.
4. **Extension:** pairing, blocking (block lists and allowlists), heartbeats, idle and break, leisure metering, the block page and the popup. Test it end to end against local dev.
5. **Village:** the Phaser world, movement, chopping, mining, farming, building with effort, builder slots, land plots, the bank, crafting and quests.
6. **Social and polish:** friends, visiting, gifts, trades, the leaderboard, group sessions, history; then run `review-animations` and a mobile pass with `mobile-native`, and finish with a final README covering local setup and Vercel deployment (Root Directory `apps/web`, the environment variables, adding the Vercel domain to Firebase Authorized domains, and deploying `firestore.rules`).

**Definition of done for each phase:** typecheck, lint and tests pass; `apps/web` builds; the extension builds; and nothing in the client writes a field that `firestore.rules` forbids.
