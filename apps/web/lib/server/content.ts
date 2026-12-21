import 'server-only';
import { CONTENT, indexContent, type ContentIndex, type GameContent } from '@studyfocus/shared';
import { refs } from './db';

const LIST_DOCS = ['items', 'tools', 'nature', 'crops', 'buildings', 'recipes', 'quests'] as const;
const TTL_MS = 60_000;

let cache: { at: number; idx: ContentIndex } | null = null;

/**
 * Game content from `config/*` (written by scripts/seed-config.ts), cached for a minute.
 * Falls back to the bundled content for any doc that hasn't been seeded.
 */
export async function contentIndex(): Promise<ContentIndex> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.idx;
  const content: GameContent = { ...CONTENT };
  try {
    const ids = ['economy', 'bank', ...LIST_DOCS];
    const snaps = await refs
      .config('economy')
      .firestore.getAll(...ids.map((id) => refs.config(id)));
    for (const snap of snaps) {
      if (!snap.exists) continue;
      const data = snap.data() as Record<string, unknown>;
      if (snap.id === 'economy') content.economy = data as unknown as GameContent['economy'];
      else if (snap.id === 'bank') content.bank = data as unknown as GameContent['bank'];
      else if ((LIST_DOCS as readonly string[]).includes(snap.id) && Array.isArray(data.list)) {
        (content as unknown as Record<string, unknown>)[snap.id] = data.list;
      }
    }
  } catch (err) {
    console.warn('[content] using bundled content:', (err as Error).message);
  }
  cache = { at: Date.now(), idx: indexContent(content) };
  return cache.idx;
}
