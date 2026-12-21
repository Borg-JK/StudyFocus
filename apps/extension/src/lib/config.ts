/** App URLs baked in at build time (localhost:3000 plus the production URL, if set). */
export const APP_URLS: string[] = __APP_URLS__;
export const APP_ORIGINS = APP_URLS.map((u) => new URL(u).origin);
export const APP_HOSTS = APP_URLS.map((u) => new URL(u).hostname);

export function isAppOrigin(origin: string | undefined | null): boolean {
  return Boolean(origin && APP_ORIGINS.includes(origin));
}
