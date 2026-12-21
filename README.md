# StudyFocus

A Chrome extension blocks distracting sites while you study. Study time earns coins. Coins go into a small pixel-art village that friends can visit.

- `apps/web`: Next.js website and API (deployed on Vercel)
- `apps/extension`: Chrome extension (Manifest V3)
- `packages/shared`: economy formulas, types and game content
- `docs/SPEC.md`: the spec, `docs/DECISIONS.md`: choices made along the way

Loading the extension: see [apps/extension/README.md](apps/extension/README.md).

```bash
npm install
npm run dev            # website on http://localhost:3000
npm run build:extension
npm run check          # typecheck, lint, tests, builds
npm run test:rules     # Firestore rules on the emulator (needs Java)
npm run test:api       # API routes on the emulators
npm run test:e2e       # the built extension against next dev + emulators
```

Full setup and deployment notes are added in phase 6.
