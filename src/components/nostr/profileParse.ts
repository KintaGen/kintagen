// Parsing of kind-0 profile events. Profile content is written by anyone, so every field is
// checked before it reaches the UI (types, lengths, and only http(s) links/pictures).
import type { Event as NostrEvent } from 'nostr-tools/pure';
import type { NostrLink, NostrProfile } from '../../contexts/NostrContext';
import { NOSTR_APP_TAG } from './constants';

const MAX_TEXT = 2000;

const str = (v: unknown, max = MAX_TEXT): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v.slice(0, max) : undefined;

/** Returns the URL when it is a plain http(s) link, otherwise undefined. */
export const safeHttpUrl = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined;
  const v = value.trim();
  if (!v) return undefined;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined;
  } catch {
    return undefined;
  }
};

/** Picture URLs: http(s) or an inline data:image. */
export const safePictureUrl = (value: unknown): string | undefined => {
  if (typeof value === 'string' && /^data:image\/(png|jpe?g|gif|webp|svg\+xml);/i.test(value.trim())) return value.trim();
  return safeHttpUrl(value);
};

const parseLinks = (value: unknown): NostrLink[] => {
  if (!Array.isArray(value)) return [];
  return value
    .filter((l): l is Record<string, unknown> => !!l && typeof l === 'object')
    .map(l => ({ title: str(l.title, 80) ?? '', url: typeof l.url === 'string' ? l.url.slice(0, 500) : '' }))
    .filter(l => l.title || l.url)
    .slice(0, 20);
};

/** Turns a kind-0 event into a NostrProfile, or null when the content is not valid JSON. */
export const parseProfileEvent = (event: NostrEvent): NostrProfile | null => {
  let content: Record<string, unknown>;
  try {
    const parsed = JSON.parse(event.content);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    content = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const flowFromTag = event.tags.find(t => t[0] === 'f')?.[1];
  const links = parseLinks(content.links);
  const website = safeHttpUrl(content.website);
  if (website && !links.some(l => l.url === website)) links.push({ title: 'Website', url: website });

  return {
    name: str(content.name, 100) ?? str(content.display_name, 100) ?? str(content.displayName, 100),
    about: str(content.about),
    picture: safePictureUrl(content.picture),
    flowWalletAddress: str(content.flowWalletAddress, 40) ?? str(flowFromTag, 40),
    links,
    nip05: str(content.nip05, 200),
    pubkey: event.pubkey,
    created_at: event.created_at,
    isKintaGenProfile: event.tags.some(t => t[0] === 'A' && t[1] === NOSTR_APP_TAG),
    raw: content,
  };
};

/** Keeps the newest kind-0 per pubkey. */
export const newestProfiles = (events: NostrEvent[]): Map<string, NostrProfile> => {
  const newest = new Map<string, NostrEvent>();
  for (const e of events) {
    if (e.kind !== 0) continue;
    const prev = newest.get(e.pubkey);
    if (!prev || e.created_at > prev.created_at) newest.set(e.pubkey, e);
  }
  const out = new Map<string, NostrProfile>();
  newest.forEach((e, pk) => {
    const p = parseProfileEvent(e);
    if (p) out.set(pk, p);
  });
  return out;
};
