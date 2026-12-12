// The app used to run with hash routing (https://kintagendemo.vercel.app/#/logbook/0x…/0), and
// such links are stored in on-chain and IPFS records. These helpers turn an old hash route into
// the path the app has now, including the pages that were renamed.

/** Old path -> new path, for pages that changed name. */
export const RENAMED_ROUTES: Record<string, string> = {
  '/analysis': '/ld50',
  '/analysis-xcms': '/gcms',
};

/** The path of a renamed page, or the path itself. */
export function renamedPath(pathname: string): string {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return RENAMED_ROUTES[clean] ?? pathname;
}

/**
 * The current URL for an old hash route such as `#/my-profile?tab=sharing` (query and a second
 * `#section` kept), or null when the hash is not a route (e.g. an in-page anchor `#nostr`).
 */
export function pathFromLegacyHash(hash: string): string | null {
  if (!hash.startsWith('#/')) return null;
  const route = hash.slice(1);
  const match = /^([^?#]*)(.*)$/.exec(route);
  const pathname = match?.[1] || '/';
  const rest = match?.[2] ?? '';
  return `${renamedPath(pathname)}${rest}`;
}
