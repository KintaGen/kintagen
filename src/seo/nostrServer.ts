// Server-side read of a researcher's Nostr profile (kind 0) for the page metadata of
// /profile/[pubkey]. One short REQ to a few relays at once; the first valid (signed) profile that
// arrives is used. On timeout the page falls back to the short npub, and the browser still loads
// the full, newest profile itself.
import { nip19 } from 'nostr-tools';
import { verifyEvent, type Event as NostrEvent } from 'nostr-tools/pure';
import { parseProfileEvent } from '../components/nostr/profileParse';

/** Relays that answer profile queries quickly (profile indexers first). */
const RELAYS = ['wss://purplepag.es', 'wss://relay.primal.net', 'wss://relay.damus.io', 'wss://nos.lol'];

/** Hex public key from a hex key or an npub; null if neither. */
export function pubkeyFromParam(value: string): string | null {
  const v = decodeURIComponent(value).trim();
  if (/^[0-9a-f]{64}$/i.test(v)) return v.toLowerCase();
  if (v.startsWith('npub1')) {
    try {
      const d = nip19.decode(v);
      return d.type === 'npub' ? d.data : null;
    } catch {
      return null;
    }
  }
  return null;
}

export interface ProfileSummary {
  name?: string;
  about?: string;
}

/** The newest valid kind-0 profile of `pubkey` seen within `timeoutMs`, or null. */
export async function fetchProfileSummary(pubkey: string, timeoutMs = 2500): Promise<ProfileSummary | null> {
  if (typeof WebSocket === 'undefined') return null; // Node < 22
  return new Promise((resolve) => {
    const sockets: WebSocket[] = [];
    let newest: NostrEvent | null = null;
    let pending = RELAYS.length;
    let done = false;

    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      for (const ws of sockets) {
        try {
          ws.close();
        } catch {
          /* already closed */
        }
      }
      const profile = newest ? parseProfileEvent(newest) : null;
      resolve(profile ? { name: profile.name, about: profile.about } : null);
    };
    // A relay is finished after EOSE, an error or a close; once every relay is, answer early.
    const relayDone = () => {
      pending -= 1;
      if (pending <= 0) finish();
    };
    const timer = setTimeout(finish, timeoutMs);

    for (const url of RELAYS) {
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        relayDone();
        continue;
      }
      sockets.push(ws);
      let finished = false;
      const once = () => {
        if (finished) return;
        finished = true;
        relayDone();
      };
      ws.onopen = () => ws.send(JSON.stringify(['REQ', 'p', { kinds: [0], authors: [pubkey], limit: 1 }]));
      ws.onmessage = (msg) => {
        try {
          const data = JSON.parse(String(msg.data));
          if (data[0] === 'EVENT' && data[2]?.pubkey === pubkey && data[2]?.kind === 0) {
            const event = data[2] as NostrEvent;
            if ((!newest || event.created_at > newest.created_at) && verifyEvent(event)) {
              newest = event;
              // The first profile found is enough for a title: answer without waiting for the rest.
              finish();
            }
          } else if (data[0] === 'EOSE' || data[0] === 'CLOSED') {
            once();
          }
        } catch {
          /* ignore malformed messages */
        }
      };
      ws.onerror = once;
      ws.onclose = once;
    }
  });
}
