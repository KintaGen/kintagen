// Small display helpers shared by the Nostr identity UI (modal, sidebar, profile).
import { nip19 } from 'nostr-tools';
import type { NostrLoginMethod } from '../../contexts/NostrContext';

/** Full npub for a hex public key, or the hex itself if encoding fails. */
export const toNpub = (pubkeyHex: string): string => {
  try {
    return nip19.npubEncode(pubkeyHex);
  } catch {
    return pubkeyHex;
  }
};

/** Short, readable form such as `npub1abcd…wxyz`. */
export const shortNpub = (pubkeyHex: string): string => {
  const npub = toNpub(pubkeyHex);
  return npub.length > 20 ? `${npub.slice(0, 10)}…${npub.slice(-6)}` : npub;
};

export const shortFlowAddress = (addr?: string | null): string =>
  addr ? (addr.length > 12 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr) : '';

export const LOGIN_METHOD_LABEL: Record<NostrLoginMethod, string> = {
  flow: 'Flow wallet key',
  extension: 'Browser extension',
  generated: 'Temporary key',
  imported: 'Saved key',
};

/** One line on what the current login method can and cannot do. */
export const LOGIN_METHOD_NOTE: Record<NostrLoginMethod, string> = {
  flow: 'Derived from your wallet signature. Sign again with the same wallet to get it back.',
  extension: 'Your key stays in the extension. File encryption and project logging need the Flow wallet option.',
  generated: 'Kept only in this tab. Save your private key or it is lost when you reload.',
  imported: 'Kept only in this tab. Paste it again next time you visit.',
};

/** Neutral local avatar (no external request) used when a profile has no picture. */
export const DEFAULT_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#374151"/>' +
    '<circle cx="32" cy="25" r="11" fill="#9CA3AF"/><path d="M12 56c2-11 10-17 20-17s18 6 20 17z" fill="#9CA3AF"/></svg>'
  );

/** onError handler for avatar <img>: swap to the default once (avoids error loops). */
export const fallbackToDefaultAvatar = (e: { currentTarget: HTMLImageElement }) => {
  if (e.currentTarget.src !== DEFAULT_AVATAR) e.currentTarget.src = DEFAULT_AVATAR;
};
