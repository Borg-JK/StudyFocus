/**
 * Builds the extension into ./dist.
 *
 * App URLs are build-time config: the production site is added next to http://localhost:3000.
 * It defaults to the deployed app, so every build (tests included) works there; point it at
 * another deployment with STUDYFOCUS_APP_URL, or set it to "none" for a local-only build:
 *   STUDYFOCUS_APP_URL=https://my-fork.vercel.app npm run build -w apps/extension
 */
import { build, context, type BuildOptions } from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconPng } from './icon';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
const watch = process.argv.includes('--watch');

const DEV_URL = 'http://localhost:3000';
const DEFAULT_PROD_URL = 'https://studyfocus-wine.vercel.app';
const envUrl = process.env.STUDYFOCUS_APP_URL?.trim();
const prodUrl = (envUrl === 'none' ? '' : envUrl || DEFAULT_PROD_URL).replace(/\/+$/, '');
const appUrls = [DEV_URL, ...(prodUrl ? [prodUrl] : [])];
const appMatches = appUrls.map((u) => `${new URL(u).origin}/*`);

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };

const manifest = {
  manifest_version: 3,
  name: 'StudyFocus',
  version: pkg.version,
  description: 'Blocks distracting sites during study sessions and meters bought leisure time.',
  minimum_chrome_version: '120',
  permissions: ['declarativeNetRequest', 'storage', 'alarms', 'idle', 'tabs', 'scripting'],
  host_permissions: ['<all_urls>'],
  background: { service_worker: 'background.js', type: 'module' },
  action: { default_popup: 'popup.html', default_title: 'StudyFocus' },
  icons: { '16': 'icon16.png', '48': 'icon48.png', '128': 'icon128.png' },
  content_scripts: [
    {
      matches: appMatches,
      js: ['relay.js'],
      run_at: 'document_start',
    },
  ],
  web_accessible_resources: [
    {
      resources: [
        'blocked.html',
        'blocked.js',
        'game.css',
        'blocked.css',
        'fonts/*',
        'icon16.png',
        'icon48.png',
      ],
      matches: ['<all_urls>'],
    },
  ],
};

const common: BuildOptions = {
  bundle: true,
  target: 'chrome120',
  sourcemap: watch ? 'inline' : false,
  minify: !watch,
  define: {
    __APP_URLS__: JSON.stringify(appUrls),
  },
  logLevel: 'info',
};

const entries: BuildOptions[] = [
  {
    ...common,
    entryPoints: [join(root, 'src/background/index.ts')],
    outfile: join(dist, 'background.js'),
    format: 'esm',
  },
  {
    ...common,
    entryPoints: [join(root, 'src/content/relay.ts')],
    outfile: join(dist, 'relay.js'),
    format: 'iife',
  },
  {
    ...common,
    entryPoints: [join(root, 'src/popup/popup.ts')],
    outfile: join(dist, 'popup.js'),
    format: 'iife',
  },
  {
    ...common,
    entryPoints: [join(root, 'src/blocked/blocked.ts')],
    outfile: join(dist, 'blocked.js'),
    format: 'iife',
  },
];

function copyStatic() {
  cpSync(join(root, 'static'), dist, { recursive: true });
  writeFileSync(join(dist, 'manifest.json'), JSON.stringify(manifest, null, 2));
  for (const size of [16, 48, 128]) writeFileSync(join(dist, `icon${size}.png`), iconPng(size));
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
copyStatic();

if (watch) {
  for (const opts of entries) {
    const ctx = await context(opts);
    await ctx.watch();
  }
  console.log(`Watching. App URLs: ${appUrls.join(', ')}`);
} else {
  await Promise.all(entries.map((opts) => build(opts)));
  console.log(`Built extension to ${dist}. App URLs: ${appUrls.join(', ')}`);
}
