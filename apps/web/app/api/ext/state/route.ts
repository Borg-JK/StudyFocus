import { buildExtState } from '@/lib/server/extState';
import { json, withExtAuth } from '@/lib/server/http';
import { settleActive } from '@/lib/server/world';

/** The extension polls this every 30 s and after the website signals a change. */
export const GET = withExtAuth(async (_req, { uid }) => {
  await settleActive(uid);
  return json(await buildExtState(uid));
});
