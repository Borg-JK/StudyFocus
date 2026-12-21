# StudyFocus

A Chrome extension blocks distracting sites while you study. Study time earns coins. Coins go into a small pixel-art village that friends can visit.

- `apps/web`: Next.js website and API (deployed on Vercel)
- `apps/extension`: Chrome extension (Manifest V3)
- `packages/shared`: economy formulas, types and game content
- `docs/SPEC.md`: the spec, `docs/DECISIONS.md`: choices made along the way

```bash
npm install
npm run dev            # website on http://localhost:3000
npm run build:extension
npm run check          # typecheck, lint, tests, builds
```

Full setup and deployment notes are added in phase 6.
