// Turns the raw data-sharing DMs (kind 4, tagged with the app tag) into requests and grants.
//
// Message formats (unchanged from earlier versions, so old messages still match):
//  - request: from requester to owner, tags p=owner, O=<app>-datashare, C=<requested CID>
//  - grant:   from owner to requester, tags p=requester, O=<app>-datasharing,
//             C=<re-encrypted CID>, I=<original CID>
//  - decline (new, optional): from owner to requester, O=<app>-datadecline, C=<requested CID>
import type { Event as NostrEvent } from 'nostr-tools/pure';
import {
  NOSTR_APP_TAG,
  NOSTR_DECLINE_DATA_OP_TAG,
  NOSTR_SHARE_DATA_OP_TAG,
  NOSTR_SHARING_DATA_OP_TAG,
} from '../nostr/constants';

export type ShareStatus = 'pending' | 'granted' | 'declined';

export interface ShareGrant {
  id: string;
  owner: string;
  recipient: string;
  sharedCid: string;
  originalCid: string;
  createdAt: number;
  event: NostrEvent;
}

export interface ShareDecline {
  id: string;
  owner: string;
  requester: string;
  cid: string;
  createdAt: number;
  event: NostrEvent;
}

export interface ShareRequest {
  id: string;
  requester: string;
  owner: string;
  cid: string;
  createdAt: number;
  event: NostrEvent;
  status: ShareStatus;
  grant?: ShareGrant;
  decline?: ShareDecline;
}

export interface ShareModel {
  /** Requests other people sent to me (I own the data). */
  incoming: ShareRequest[];
  /** Requests I sent to owners. */
  outgoing: ShareRequest[];
  /** Grants owners sent me (data shared with me), including grants without a matching request. */
  sharedWithMe: ShareGrant[];
}

const tag = (e: NostrEvent, name: string) => e.tags.find(t => t[0] === name)?.[1];
const hasOp = (e: NostrEvent, op: string) => e.tags.some(t => t[0] === 'O' && t[1] === op);
const isApp = (e: NostrEvent) => e.kind === 4 && e.tags.some(t => t[0] === 'A' && t[1] === NOSTR_APP_TAG);

const key = (owner: string, requester: string, cid: string) => `${owner}|${requester}|${cid}`;

export const buildShareModel = (events: NostrEvent[], me: string | null): ShareModel => {
  if (!me) return { incoming: [], outgoing: [], sharedWithMe: [] };

  const unique = Array.from(new Map(events.filter(isApp).map(e => [e.id, e])).values());

  // Latest grant / decline per (owner, requester, original CID).
  const grants = new Map<string, ShareGrant>();
  const declines = new Map<string, ShareDecline>();
  const sharedWithMe: ShareGrant[] = [];

  for (const e of unique) {
    const p = tag(e, 'p');
    if (!p) continue;
    if (hasOp(e, NOSTR_SHARING_DATA_OP_TAG)) {
      const sharedCid = tag(e, 'C');
      const originalCid = tag(e, 'I');
      if (!sharedCid || !originalCid) continue;
      const g: ShareGrant = { id: e.id, owner: e.pubkey, recipient: p, sharedCid, originalCid, createdAt: e.created_at, event: e };
      const k = key(e.pubkey, p, originalCid);
      const prev = grants.get(k);
      if (!prev || g.createdAt > prev.createdAt) grants.set(k, g);
      if (p === me && e.pubkey !== me) sharedWithMe.push(g);
    } else if (hasOp(e, NOSTR_DECLINE_DATA_OP_TAG)) {
      const cid = tag(e, 'C');
      if (!cid) continue;
      const d: ShareDecline = { id: e.id, owner: e.pubkey, requester: p, cid, createdAt: e.created_at, event: e };
      const k = key(e.pubkey, p, cid);
      const prev = declines.get(k);
      if (!prev || d.createdAt > prev.createdAt) declines.set(k, d);
    }
  }

  // One request per (owner, requester, CID): keep the latest, people sometimes ask twice.
  const requests = new Map<string, ShareRequest>();
  for (const e of unique) {
    if (!hasOp(e, NOSTR_SHARE_DATA_OP_TAG)) continue;
    const owner = tag(e, 'p');
    const cid = tag(e, 'C');
    if (!owner || !cid || owner === e.pubkey) continue;
    if (owner !== me && e.pubkey !== me) continue;
    const k = key(owner, e.pubkey, cid);
    const prev = requests.get(k);
    if (prev && prev.createdAt >= e.created_at) continue;
    const grant = grants.get(k);
    const decline = declines.get(k);
    // The most recent answer wins (an owner can approve after declining).
    let status: ShareStatus = 'pending';
    if (grant && (!decline || grant.createdAt >= decline.createdAt)) status = 'granted';
    else if (decline) status = 'declined';
    requests.set(k, { id: e.id, requester: e.pubkey, owner, cid, createdAt: e.created_at, event: e, status, grant, decline });
  }

  const all = Array.from(requests.values()).sort((a, b) => b.createdAt - a.createdAt);
  return {
    incoming: all.filter(r => r.owner === me),
    outgoing: all.filter(r => r.requester === me),
    sharedWithMe: sharedWithMe.sort((a, b) => b.createdAt - a.createdAt),
  };
};

/** Status of my own request for a given owner + CID, if any. */
export const findMyRequest = (model: ShareModel, owner: string, cid: string): ShareRequest | undefined =>
  model.outgoing.find(r => r.owner === owner && r.cid === cid);

/** A grant for this owner + original CID addressed to me, even without a matching request. */
export const findGrantForMe = (model: ShareModel, owner: string, cid: string): ShareGrant | undefined =>
  model.sharedWithMe.find(g => g.owner === owner && g.originalCid === cid);
