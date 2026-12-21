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
