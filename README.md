# StudyFocus

A Chrome extension blocks distracting sites while you study. Study time earns coins. Coins go into a small pixel-art village that friends can visit, trade with and study alongside.

- `apps/web`: Next.js website and API, deployed on Vercel
- `apps/extension`: Chrome extension (Manifest V3)
- `packages/shared`: economy formulas, session engine, types and game content
- `firestore.rules`, `firestore.indexes.json`: the security contract and the query indexes
- `docs/SPEC.md` is the spec; `docs/DECISIONS.md` lists the choices made along the way

## Run it locally

You need Node 20.19 or newer, and Java 21+ for the Firebase emulators (tests only).

```bash
npm install
cp apps/web/.env.example apps/web/.env.local   # then fill it in, see below
npm run seed                                   # writes config/* (economy, content) to Firestore
npm run dev                                    # http://localhost:3000
npm run build:extension                        # apps/extension/dist, load it unpacked
```

### Environment variables

All of them live in `apps/web/.env.local` locally and in the Vercel project settings in production. `.env.example` lists them.

| Variable                                                                                                            | Where it comes from                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID` | Firebase console → Project settings → Your apps → Web app                                                                                                                                                                      |
| `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_ADMIN_CLIENT_EMAIL`, `FIREBASE_ADMIN_PRIVATE_KEY`                            | The service-account JSON (Project settings → Service accounts → Generate new private key). Copy the three values over by hand and keep the JSON file out of the repo; `.gitignore` already ignores `*firebase-adminsdk*.json`. |
| `NEXT_PUBLIC_APP_URL`                                                                                               | The site's public URL, no trailing slash. `http://localhost:3000` locally.                                                                                                                                                     |

Put the private key on one line, in double quotes, with the line breaks written as `\n`. The server turns them back into newlines. In Vercel, paste the same one-line value without the surrounding quotes.

### Firebase project setup (once)

1. Authentication → Sign-in method: enable **Google** and **Email/Password**.
2. Firestore: create the database in production mode.
3. Deploy the rules and indexes from the repo root:
   ```bash
   npx firebase login
   npx firebase deploy --only firestore:rules,firestore:indexes --project studyfocus-5e6fc
   ```
   The indexes take a few minutes to build. Until then, History and the trades list show an error.
4. `npm run seed` writes the economy and game content to `config/*`. Run it again whenever `packages/shared/content` changes.

### Working without a Firebase project

Set `NEXT_PUBLIC_FIREBASE_EMULATORS=1` and the site talks to the Auth (9099) and Firestore (8080) emulators instead. Start them with `npx firebase emulators:start --only auth,firestore --project demo-studyfocus`, and point the admin SDK at them with `FIREBASE_ADMIN_PROJECT_ID=demo-studyfocus`, `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080` and `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`. Seed them with `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run seed`.

## Tests

```bash
npm run check          # typecheck, lint, unit tests, web and extension builds
npm run test:rules     # Firestore rules on the emulator
npm run test:api       # API routes on the emulators
npm run test:e2e       # Playwright: extension, village and social suites against next dev + emulators
npm run test:e2e -- social   # one suite
```

Set `E2E_SHOTS=/some/folder` to save screenshots from the end-to-end run.

## Deploy to Vercel

1. Import the GitHub repo in Vercel.
2. **Root Directory: `apps/web`.** Vercel detects Next.js and installs from the repo root, so the `@studyfocus/shared` workspace resolves. Leave the build and install commands on their defaults.
3. Add every variable from the table above under Settings → Environment Variables (Production and Preview). Set `NEXT_PUBLIC_APP_URL` to the production URL, for example `https://studyfocus.vercel.app`.
4. Deploy.
5. Firebase console → Authentication → Settings → **Authorized domains**: add the Vercel domain (and any custom domain). Google sign-in fails with `auth/unauthorized-domain` until you do. Preview deployments get their own URLs; add the ones you want to sign in on.
6. If you haven't yet, deploy `firestore.rules` and the indexes and run `npm run seed`, as above.

## The extension

Build it against the production site so that site can pair with it:

```bash
npm run build:extension   # works with localhost and https://studyfocus-wine.vercel.app
STUDYFOCUS_APP_URL=https://your-fork.vercel.app npm run build:extension   # a different deployment
```

Then open `chrome://extensions`, turn on Developer mode, click "Load unpacked" and pick `apps/extension/dist`. Pair it from the website under Settings → Extension. More detail, including what each permission is for, is in [apps/extension/README.md](apps/extension/README.md).
