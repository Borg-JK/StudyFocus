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
