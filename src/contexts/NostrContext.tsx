import React, { createContext, useContext, useState, useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { finalizeEvent, getPublicKey, type Event as NostrEvent, generateSecretKey } from 'nostr-tools/pure';
import type { WindowNostr } from 'nostr-tools/nip07';
import { useFlowCurrentUser } from '@onflow/react-sdk';
import * as fcl from "@onflow/fcl";
import { nip19 } from 'nostr-tools';
import { Buffer } from 'buffer'; // Required for Buffer.from(hexString, 'hex') if not polyfilled
import {
  KintaPool,
  GENERAL_RELAYS,
  PROFILE_RELAYS,
  PublishError,
  type PublishReport,
  type RelayHealth,
} from '../components/nostr/relayPool';
import { newestProfiles } from '../components/nostr/profileParse';
import {
  NOSTR_APP_TAG,
  NOSTR_SHARE_DATA_OP_TAG,
  NOSTR_SHARING_DATA_OP_TAG,
  NOSTR_DECLINE_DATA_OP_TAG,
  FEEDBACK_GROUP_CHAT_ID,
} from '../components/nostr/constants';

export {
  NOSTR_APP_TAG,
  NOSTR_SHARE_DATA_OP_TAG,
  NOSTR_SHARING_DATA_OP_TAG,
  NOSTR_DECLINE_DATA_OP_TAG,
  FEEDBACK_GROUP_CHAT_ID,
};
export type { PublishReport, RelayHealth };

// NIP-07 browser extensions (Alby, nos2x, ...) inject `window.nostr`.
declare global {
  interface Window {
    nostr?: WindowNostr;
  }
}

fcl.config()
  .put("accessNode.api", "https://rest-testnet.onflow.org")
  .put("discovery.wallet", "https://fcl-discovery.onflow.org/testnet/authn");

/** Relays used for feedback, data-sharing messages and app data (see relayPool.ts). */
const RELAYS = GENERAL_RELAYS;

/** How long a fetched profile is reused before asking the relays again. */
const PROFILE_TTL_MS = 5 * 60 * 1000;

/** How the current Nostr identity was obtained. */
export type NostrLoginMethod = 'flow' | 'extension' | 'generated' | 'imported';

/** Raised when no relay answered a query, so "not found" and "could not ask" stay distinct. */
export class RelaysUnreachableError extends Error {
  constructor(message = 'None of the Nostr relays answered. Check your connection and try again.') {
    super(message);
    this.name = 'RelaysUnreachableError';
  }
}

/** Accepts an `nsec1...` string or a 64-character hex secret key. Returns null when invalid. */
const parseSecretKey = (input: string): Uint8Array | null => {
  const value = input.trim();
  try {
    if (value.startsWith('nsec1')) {
      const decoded = nip19.decode(value);
      return decoded.type === 'nsec' ? (decoded.data as Uint8Array) : null;
    }
    if (/^[0-9a-fA-F]{64}$/.test(value)) {
      return Uint8Array.from(value.match(/.{2}/g)!.map(byte => parseInt(byte, 16)));
    }
  } catch {
    return null;
  }
  return null;
};

export interface NostrLink {
  title: string;
  url: string;
}

export interface NostrProfile {
  name?: string;
  about?: string;
  picture?: string;
  flowWalletAddress?: string;
  links?: NostrLink[];
  nip05?: string;
  pubkey?: string;
  created_at?: number;
  /** True when the profile event carries the KintaGen app tag. */
  isKintaGenProfile?: boolean;
  /** The parsed JSON content, kept so saving does not drop fields set by other Nostr apps. */
  raw?: Record<string, unknown>;
}

export interface AppNostrEvent extends NostrEvent {
  id: string;
  pubkey: string;
}

/** 'unreachable' means no relay answered, so we do not know whether a profile exists. */
export type ProfileStatus = 'idle' | 'loading' | 'found' | 'not-found' | 'unreachable';

export interface LoadStatus {
  state: 'idle' | 'loading' | 'ready' | 'unreachable';
  /** Relays that answered the last load. */
  answered: string[];
  failed: string[];
  updatedAt?: number;
}

const IDLE_STATUS: LoadStatus = { state: 'idle', answered: [], failed: [] };

interface NostrContextType {
  pubkey: string | null;
  privKey: Uint8Array | null;
  profile: NostrProfile | null;
  /** Whether the signed-in user's own profile was found, is loading, or could not be checked. */
  profileStatus: ProfileStatus;
  /** Load the signed-in user's profile again (e.g. after the relays were unreachable). */
  refreshProfile: () => Promise<void>;
  connectWithFlow: () => Promise<{ pubkey: string; privKey: Uint8Array } | null>;
  connectWithExtension: () => Promise<{ pubkey: string; privKey: Uint8Array } | null>;
  generateAndConnectKeys: () => Promise<{ pubkey: string; privKey: Uint8Array } | null>;
  /** Log in with an existing key (nsec or hex). The key is kept in memory only. */
  connectWithSecretKey: (secret: string) => Promise<{ pubkey: string; privKey: Uint8Array } | null>;
  /** Which method produced the current identity (null when not connected). */
  loginMethod: NostrLoginMethod | null;
  /** Last connection error, for display in the login modal. */
  connectError: string | null;
  clearConnectError: () => void;
  /** Publishes the profile; resolves with which relays accepted it, rejects if none did. */
  updateProfile: (name: string, about: string, links: NostrLink[], flowWalletAddress?: string, picture?: string) => Promise<PublishReport>;
  /** Profile linked to a Flow address, or null (also null when the relays are unreachable). */
  fetchProfileByFlowWalletAddress: (flowAddr: string) => Promise<NostrProfile | null>;
  /** All KintaGen profiles. Throws RelaysUnreachableError when no relay answered. */
  fetchAllProfiles: (opts?: { force?: boolean }) => Promise<NostrProfile[]>;
  /** One profile by hex pubkey. Null when not found; throws RelaysUnreachableError when no relay answered. */
  fetchProfileByPubkey: (pubkey: string, opts?: { force?: boolean }) => Promise<NostrProfile | null>;
  isLoading: boolean;
  feedbackMessages: AppNostrEvent[];
  isLoadingFeedbackMessages: boolean;
  feedbackStatus: LoadStatus;
  refreshFeedback: () => void;
  sendFeedback: (message: string, groupChatId: string) => Promise<PublishReport>;
  sendEncryptedDM: (recipientPubkey: string, message: string, dataCid: string, sharing: boolean | null, originalCID: string | null) => Promise<string | null>;
  /** Tell a requester their access request was declined (encrypted DM). */
  sendShareDecline: (requesterPubkey: string, requestedCid: string, requestEventId: string, note?: string) => Promise<PublishReport>;
  getNostrTime: (timestamp: number) => string;
  /** Cached profile; when missing it is fetched in the background (batched). */
  getProfileForMessage: (pubkey: string) => NostrProfile | undefined;
  showNostrLoginModal: boolean;
  openNostrLoginModal: () => void;
  closeNostrLoginModal: () => void;
  logoutFlow: () => Promise<void>;
  logoutNostr: () => void;
  /** Loads the data-sharing messages (kept for older callers; the arguments are ignored). */
  subscribeToDMs: (OP_TAG?: string, originalCID?: string | null) => Promise<() => void>;
  decryptDM: (event: AppNostrEvent) => Promise<string | null>;
  /** All data-sharing DMs to or from the signed-in user (requests, grants, declines). */
  encryptedMessages: NostrEvent[];
  shareStatus: LoadStatus;
  refreshShareMessages: () => Promise<void>;
  /** Result of the last publish (which relays accepted / failed). */
  lastPublish: PublishReport | null;
  /** Clears relay cool-downs so the next request tries every relay again. */
  retryRelays: () => void;
  pool: KintaPool;
  RELAYS: string[];
}

const NostrContext = createContext<NostrContextType | null>(null);

export const NostrProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // The react-sdk hook exposes `unauthenticate` (there is no `logOut`).
  const { user: flowUser, unauthenticate: flowLogOut } = useFlowCurrentUser();

  const [pool] = useState(() => new KintaPool());
  const [privKey, setPrivKey] = useState<Uint8Array | null>(null);
  const [pubkey, setPubkey] = useState<string | null>(null);
  const [profile, setProfile] = useState<NostrProfile | null>(null);
  const [profileStatus, setProfileStatus] = useState<ProfileStatus>('idle');
  const [isLoading, setIsLoading] = useState(false);
  const [loginMethod, setLoginMethod] = useState<NostrLoginMethod | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const clearConnectError = useCallback(() => setConnectError(null), []);
  const [lastPublish, setLastPublish] = useState<PublishReport | null>(null);
  // Wallet address a Flow-derived identity belongs to (see the effect below).
  const flowIdentityAddrRef = useRef<string | null>(null);

  const [feedbackMessages, setFeedbackMessages] = useState<AppNostrEvent[]>([]);
  const [isLoadingFeedbackMessages, setIsLoadingFeedbackMessages] = useState(true);
  const [feedbackStatus, setFeedbackStatus] = useState<LoadStatus>({ ...IDLE_STATUS, state: 'loading' });
  const [feedbackRound, setFeedbackRound] = useState(0);

  // Profile cache: state drives re-renders, refs give stable callbacks.
  const [cachedProfiles, setCachedProfiles] = useState<{ [pubkey: string]: NostrProfile }>({});
  const profileCacheRef = useRef(new Map<string, { profile: NostrProfile | null; at: number }>());
  const flowCacheRef = useRef(new Map<string, { pubkey: string | null; at: number }>());
  const inflightRef = useRef(new Map<string, Promise<NostrProfile | null>>());

  const [showNostrLoginModal, setShowNostrLoginModal] = useState(false);
  const openNostrLoginModal = useCallback(() => {
    setConnectError(null);
    setShowNostrLoginModal(true);
  }, []);
  const closeNostrLoginModal = useCallback(() => setShowNostrLoginModal(false), []);

  const [encryptedMessages, setEncryptedMessages] = useState<NostrEvent[]>([]);
  const [shareStatus, setShareStatus] = useState<LoadStatus>(IDLE_STATUS);
  const decryptedCacheRef = useRef(new Map<string, string>());

  const retryRelays = useCallback(() => pool.health.resetCooldowns(), [pool]);

  // --- Profile cache helpers ---
  const rememberProfiles = useCallback((profiles: NostrProfile[], missing: string[] = []) => {
    const now = Date.now();
    profiles.forEach(p => {
      if (!p.pubkey) return;
      profileCacheRef.current.set(p.pubkey, { profile: p, at: now });
      if (p.flowWalletAddress) flowCacheRef.current.set(p.flowWalletAddress.toLowerCase(), { pubkey: p.pubkey, at: now });
    });
    missing.forEach(pk => {
      if (!profileCacheRef.current.get(pk)?.profile) profileCacheRef.current.set(pk, { profile: null, at: now });
    });
    if (profiles.length) {
      setCachedProfiles(prev => {
        const next = { ...prev };
        profiles.forEach(p => { if (p.pubkey) next[p.pubkey] = p; });
        return next;
      });
    }
  }, []);

  const freshCached = (pk: string) => {
    const hit = profileCacheRef.current.get(pk);
    return hit && Date.now() - hit.at < PROFILE_TTL_MS ? hit : undefined;
  };

  /** Fetch several profiles in one query. Throws RelaysUnreachableError if no relay answered. */
  const loadProfiles = useCallback(async (pubkeys: string[]): Promise<Map<string, NostrProfile>> => {
    const report = await pool.query(PROFILE_RELAYS, { kinds: [0], authors: pubkeys }, {
      maxWait: 7000,
      // A single author is answered by the first relay that has it; batches wait a bit longer.
      settleAfterFirstMs: pubkeys.length === 1 ? 1200 : 2500,
    });
    if (report.answered.length === 0 && report.events.length === 0) throw new RelaysUnreachableError();
    const found = newestProfiles(report.events);
    rememberProfiles(Array.from(found.values()), pubkeys.filter(pk => !found.has(pk)));
    return found;
  }, [pool, rememberProfiles]);

  // Background batching for getProfileForMessage (feedback list, share lists, ...).
  const batchQueueRef = useRef(new Set<string>());
  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueProfileFetch = useCallback((pk: string) => {
    if (!/^[0-9a-f]{64}$/.test(pk)) return;
    if (freshCached(pk) || inflightRef.current.has(pk) || batchQueueRef.current.has(pk)) return;
    batchQueueRef.current.add(pk);
    if (batchTimerRef.current) return;
    batchTimerRef.current = setTimeout(() => {
      batchTimerRef.current = null;
      const batch = Array.from(batchQueueRef.current);
      batchQueueRef.current.clear();
      if (!batch.length) return;
      const p = loadProfiles(batch).catch(() => new Map<string, NostrProfile>());
      batch.forEach(pk2 => inflightRef.current.set(pk2, p.then(m => m.get(pk2) ?? null)));
      p.finally(() => batch.forEach(pk2 => inflightRef.current.delete(pk2)));
    }, 40);
  }, [loadProfiles]);

  const logoutNostr = useCallback(() => {
    if (pubkey) { // Only log out if there's an active Nostr pubkey
      setPubkey(null);
      setPrivKey(null);
      setProfile(null);
      setProfileStatus('idle');
      setLoginMethod(null);
      setEncryptedMessages([]);
      setShareStatus(IDLE_STATUS);
      setLastPublish(null);
      decryptedCacheRef.current.clear();
      // Profiles are public data, so the cache is kept; the feedback channel is public too.
    }
  }, [pubkey]);

  const logoutFlow = useCallback(async () => {
    if (flowUser?.loggedIn) {
      flowLogOut();
      // A Flow-derived identity must not outlive the wallet session.
      logoutNostr();
    }
  }, [flowUser?.loggedIn, flowLogOut, logoutNostr]);


  // A Flow-derived Nostr key belongs to one wallet. If that wallet disconnects or the
  // account changes (e.g. from inside the wallet), end the derived identity too.
  useEffect(() => {
    if (loginMethod !== 'flow') return;
    if (!flowUser?.loggedIn || flowUser.addr !== flowIdentityAddrRef.current) {
      logoutNostr();
    }
  }, [loginMethod, flowUser?.loggedIn, flowUser?.addr, logoutNostr]);

  // --- Helper Functions ---
  const deriveNostrKey = async (signatureHex: string): Promise<Uint8Array> => {
    const signatureBytes = Buffer.from(signatureHex, 'hex');
    const hash = await crypto.subtle.digest('SHA-256', signatureBytes);
    return new Uint8Array(hash);
  };

  /** Loads the signed-in user's own profile, always from the relays. */
  const fetchProfile = useCallback(async (pkHex: string) => {
    setProfileStatus('loading');
    try {
      const found = await loadProfiles([pkHex]);
      const p = found.get(pkHex) ?? null;
      setProfile(p);
      setProfileStatus(p ? 'found' : 'not-found');
    } catch {
      // Keep whatever we had; the UI offers a retry instead of showing an empty profile.
      setProfileStatus('unreachable');
    }
  }, [loadProfiles]);

  const refreshProfile = useCallback(async () => {
    if (!pubkey) return;
    pool.health.resetCooldowns();
    await fetchProfile(pubkey);
  }, [pubkey, pool, fetchProfile]);

  // --- Login Functions ---

  const connectWithFlow = useCallback(async () => {
    if (!flowUser?.loggedIn || !flowUser?.addr) {
      const message = "Connect your Flow wallet first, then sign to create your Nostr identity.";
      setConnectError(message);
      if (!showNostrLoginModal) alert(message);
      return null;
    }
    setConnectError(null);
    setIsLoading(true);
    try {
      logoutNostr(); // Clear any previous Nostr identity before connecting with Flow

      const messageToSign = "Sign this message to login to KintaGen via Nostr. This generates your deterministic keys.";

      const hexMessage = Array.from(new TextEncoder().encode(messageToSign))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');

      const signatures = await fcl.currentUser.signUserMessage(hexMessage);
      const userSignature = signatures.find((s: any) => s.addr === flowUser.addr);

      if (!userSignature) throw new Error("No signature found or signature cancelled.");

      const sk = await deriveNostrKey(userSignature.signature);
      const pk = getPublicKey(sk);

      setPrivKey(sk);
      setPubkey(pk);
      setLoginMethod('flow');
      flowIdentityAddrRef.current = flowUser.addr;
      closeNostrLoginModal();
      // The profile loads in the background; the pages show its status.
      void fetchProfile(pk);
      return { pubkey: pk, privKey: sk };

    } catch (error: any) {
      console.error("Nostr Login (Flow) Error:", error?.message || error);
      setConnectError("The wallet signature was cancelled or failed, so no identity was created. Try again and approve the signature request.");

      logoutNostr();
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [flowUser, fetchProfile, closeNostrLoginModal, logoutNostr, showNostrLoginModal]);

  const connectWithExtension = useCallback(async () => {
    if (!window.nostr) {
      setConnectError("No Nostr extension was found in this browser. Install one (for example Alby or nos2x), reload the page and try again.");
      return null;
    }
    setConnectError(null);
    setIsLoading(true);
    try {
      await logoutFlow();
      logoutNostr();

      const pk = await window.nostr.getPublicKey();
      setPrivKey(null); // Extensions do not expose private keys
      setPubkey(pk);
      setLoginMethod('extension');
      closeNostrLoginModal();
      void fetchProfile(pk);
      return { pubkey: pk, privKey: null as any };
    } catch (error: any) {
      console.error("Nostr Login (Extension) Error:", error?.message || error);
      setConnectError("The extension did not share a public key (the request was refused or failed). Unlock the extension and try again.");

      logoutNostr();
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [fetchProfile, closeNostrLoginModal, logoutFlow, logoutNostr]);

  const generateAndConnectKeys = useCallback(async () => {
    setIsLoading(true);
    try {
      await logoutFlow();
      logoutNostr();

      const newPrivKey = generateSecretKey();
      const newPubKey = getPublicKey(newPrivKey);

      setPrivKey(newPrivKey);
      setPubkey(newPubKey);
      setLoginMethod('generated');
      // A brand-new key has no profile; no need to ask the relays.
      setProfile(null);
      setProfileStatus('not-found');
      closeNostrLoginModal();
      // The key lives only in memory. Never log it: the UI offers an explicit backup step instead.

      return { pubkey: newPubKey, privKey: newPrivKey };
    } catch (error: any) {
      console.error("Nostr Key Generation Error:", error?.message || error);
      setConnectError("Could not create a new key. Please try again.");

      logoutNostr();
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [closeNostrLoginModal, logoutFlow, logoutNostr]);


  const connectWithSecretKey = useCallback(async (secret: string) => {
    const sk = parseSecretKey(secret);
    if (!sk) {
      setConnectError("That doesn't look like a Nostr private key. Paste an nsec1... key or a 64-character hex key.");
      return null;
    }
    setConnectError(null);
    setIsLoading(true);
    try {
      await logoutFlow();
      logoutNostr();

      const pk = getPublicKey(sk);
      setPrivKey(sk);
      setPubkey(pk);
      setLoginMethod('imported');
      closeNostrLoginModal();
      void fetchProfile(pk);
      return { pubkey: pk, privKey: sk };
    } catch (error: any) {
      // Never log the key itself, only the failure.
      console.error("Nostr Key Import Error:", error?.message || error);
      setConnectError("Could not use that key. Please check it and try again.");
      logoutNostr();
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [fetchProfile, closeNostrLoginModal, logoutFlow, logoutNostr]);

  // --- Signing / publishing ---
  const signEvent = useCallback(async (template: Omit<NostrEvent, 'id' | 'sig' | 'pubkey'>): Promise<NostrEvent> => {
    if (privKey) return finalizeEvent(template, privKey);
    if (window.nostr) return window.nostr.signEvent(template);
    throw new Error("No private key or Nostr extension available to sign the event.");
  }, [privKey]);

  const publish = useCallback(async (event: NostrEvent, relays: string[] = RELAYS): Promise<PublishReport> => {
    try {
      const report = await pool.publishWithReport(relays, event);
      setLastPublish(report);
      return report;
    } catch (err) {
      if (err instanceof PublishError) setLastPublish(err.report);
      throw err;
    }
  }, [pool]);

  // --- Profile Management ---
  const updateProfile = useCallback(async (name: string, about: string, links: NostrLink[], flowWalletAddress?: string, picture?: string) => {
    if (!pubkey) throw new Error("Not logged in to Nostr.");

    // Keep fields other Nostr apps may have set (nip05, lud16, banner, ...).
    const content = JSON.stringify({
      ...(profile?.raw ?? {}),
      name,
      about,
      picture,
      links,
      flowWalletAddress
    });
    const tags: string[][] = [];
    if (flowWalletAddress) {
      tags.push(["f", flowWalletAddress]);
    }
    tags.push(["A", NOSTR_APP_TAG]);

    const signedEvent = await signEvent({
      kind: 0,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content,
    });

    const report = await publish(signedEvent, PROFILE_RELAYS);
    const saved: NostrProfile = {
      name, about, picture, links, flowWalletAddress, pubkey,
      created_at: signedEvent.created_at,
      isKintaGenProfile: true,
      raw: JSON.parse(content),
    };
    setProfile(saved);
    setProfileStatus('found');
    rememberProfiles([saved]);
    return report;
  }, [pubkey, profile, signEvent, publish, rememberProfiles]);

  const fetchProfileByPubkey = useCallback(async (targetPubkey: string, opts: { force?: boolean } = {}): Promise<NostrProfile | null> => {
    if (!targetPubkey) return null;
    if (!opts.force) {
      const hit = freshCached(targetPubkey);
      if (hit) return hit.profile;
      const inflight = inflightRef.current.get(targetPubkey);
      if (inflight) return inflight;
    }
    const p = loadProfiles([targetPubkey]).then(m => m.get(targetPubkey) ?? null);
    inflightRef.current.set(targetPubkey, p);
    try {
      return await p;
    } finally {
      if (inflightRef.current.get(targetPubkey) === p) inflightRef.current.delete(targetPubkey);
    }
  }, [loadProfiles]);

  const fetchProfileByFlowWalletAddress = useCallback(async (flowAddr: string): Promise<NostrProfile | null> => {
    if (!flowAddr) return null;
    const key = flowAddr.toLowerCase();
    const hit = flowCacheRef.current.get(key);
    if (hit && Date.now() - hit.at < PROFILE_TTL_MS) {
      return hit.pubkey ? (profileCacheRef.current.get(hit.pubkey)?.profile ?? null) : null;
    }
    const inflightKey = `flow:${key}`;
    const existing = inflightRef.current.get(inflightKey);
    if (existing) return existing;

    const run = (async () => {
      // Addresses are stored as typed by the wallet ("0x…"); ask for the common spellings.
      const bare = key.replace(/^0x/, '');
      const variants = Array.from(new Set([flowAddr, key, `0x${bare}`, bare]));
      const report = await pool.query(PROFILE_RELAYS, { kinds: [0], '#f': variants }, { maxWait: 7000, settleAfterFirstMs: 1500 });
      if (report.answered.length === 0 && report.events.length === 0) return null;
      // Several pubkeys can claim the same wallet; prefer the most recently updated KintaGen profile.
      const candidates = Array.from(newestProfiles(report.events).values())
        .filter(p => p.flowWalletAddress?.toLowerCase().replace(/^0x/, '') === bare || !p.flowWalletAddress)
        .sort((a, b) => Number(!!b.isKintaGenProfile) - Number(!!a.isKintaGenProfile) || (b.created_at ?? 0) - (a.created_at ?? 0));
      const best = candidates[0] ?? null;
      rememberProfiles(candidates);
      flowCacheRef.current.set(key, { pubkey: best?.pubkey ?? null, at: Date.now() });
      return best;
    })();
    inflightRef.current.set(inflightKey, run);
    try {
      return await run;
    } catch (error) {
      console.warn("Could not look up the Nostr profile for a Flow address:", (error as Error)?.message);
      return null;
    } finally {
      inflightRef.current.delete(inflightKey);
    }
  }, [pool, rememberProfiles]);

  const fetchAllProfiles = useCallback(async (opts: { force?: boolean } = {}): Promise<NostrProfile[]> => {
    if (opts.force) pool.health.resetCooldowns();
    const report = await pool.query(PROFILE_RELAYS, { kinds: [0], '#A': [NOSTR_APP_TAG], limit: 500 }, { maxWait: 8000 });
    if (report.answered.length === 0 && report.events.length === 0) throw new RelaysUnreachableError();
    // Some relays ignore tag filters; keep only events that really carry the app tag.
    const tagged = report.events.filter(e => e.tags.some(t => t[0] === 'A' && t[1] === NOSTR_APP_TAG));
    const profiles = Array.from(newestProfiles(tagged).values())
      .sort((a, b) => (b.created_at ?? 0) - (a.created_at ?? 0));
    rememberProfiles(profiles);
    return profiles;
  }, [pool, rememberProfiles]);


  // --- Feedback Specific Logic ---

  const getNostrTime = useCallback((timestamp: number): string => {
    const date = new Date(timestamp * 1000);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffMinutes = Math.floor(diffTime / (1000 * 60));
    const diffHours = Math.floor(diffTime / (1000 * 60 * 60));
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    if (diffMinutes < 1) {
      return 'just now';
    } else if (diffMinutes < 60) {
      return `${diffMinutes}m ago`;
    } else if (diffHours < 24) {
      return `${diffHours}h ago`;
    } else if (diffDays < 7) {
      return `${diffDays}d ago`;
    } else {
      return date.toLocaleDateString();
    }
  }, []);

  const sendFeedback = useCallback(async (message: string, groupChatId: string) => {
    if (!pubkey) {
      throw new Error("User not logged in to Nostr.");
    }

    const signedEvent = await signEvent({
      kind: 42,
      created_at: Math.floor(Date.now() / 1000),
      tags: [
        ['e', groupChatId, '', 'root'],
        ['p', pubkey, ''],
        ['t', 'feedback'],
      ],
      content: message.trim(),
    });

    const report = await publish(signedEvent);
    setFeedbackMessages(prevMessages => prevMessages.some(msg => msg.id === signedEvent.id)
      ? prevMessages
      : [...prevMessages, signedEvent as AppNostrEvent].sort((a, b) => a.created_at - b.created_at));
    queueProfileFetch(pubkey);
    return report;
  }, [pubkey, signEvent, publish, queueProfileFetch]);

  const refreshFeedback = useCallback(() => {
    pool.health.resetCooldowns();
    setFeedbackRound(r => r + 1);
  }, [pool]);

  // One live subscription to the public feedback channel for the lifetime of the provider.
  useEffect(() => {
    setIsLoadingFeedbackMessages(true);
    setFeedbackStatus(s => ({ ...s, state: 'loading' }));
    const sub = pool.subscribeLive(RELAYS, {
      kinds: [42],
      '#e': [FEEDBACK_GROUP_CHAT_ID],
      limit: 100,
    }, {
      onevent: (event) => {
        const appEvent = event as AppNostrEvent;
        queueProfileFetch(appEvent.pubkey);
        setFeedbackMessages(prevMessages => prevMessages.some(msg => msg.id === appEvent.id)
          ? prevMessages
          : [...prevMessages, appEvent].sort((a, b) => a.created_at - b.created_at));
      },
      onready: ({ answered, failed }) => {
        setIsLoadingFeedbackMessages(false);
        setFeedbackStatus({ state: answered.length ? 'ready' : 'unreachable', answered, failed, updatedAt: Date.now() });
      },
    }, { maxWait: 7000 });

    return () => sub.close();
  }, [pool, queueProfileFetch, feedbackRound]);

  const getProfileForMessage = useCallback((targetPubkey: string): NostrProfile | undefined => {
    if (cachedProfiles[targetPubkey]) return cachedProfiles[targetPubkey];
    // Fetched in the background (batched with other lookups); the component re-renders when it arrives.
    queueProfileFetch(targetPubkey);
    return undefined;
  }, [cachedProfiles, queueProfileFetch]);

  // The provider lives as long as the app, so the pool is not closed on unmount: in React
  // StrictMode (dev) the simulated unmount would kill connections that are still opening and
  // mark every relay as failed. Idle connections are closed by the pool itself.


  // --- Encrypted Direct Messages (NIP-04) for data sharing ---

  /** The other party of a DM: the recipient if I sent it, otherwise the sender. */
  const dmPeer = useCallback((event: NostrEvent): string | undefined => {
    if (event.pubkey === pubkey) return event.tags.find(t => t[0] === 'p' && t[1] !== pubkey)?.[1];
    return event.pubkey;
  }, [pubkey]);

  const sendAppDM = useCallback(async (recipientPubkey: string, message: string, tags: string[][]): Promise<{ event: NostrEvent; report: PublishReport }> => {
    if (!pubkey) {
      throw new Error("You must be logged in to Nostr to send encrypted messages.");
    }
    if (!privKey && !window.nostr) {
      throw new Error("No private key or Nostr extension available to sign and encrypt event.");
    }
    if (pubkey === recipientPubkey) {
      throw new Error("Cannot send an encrypted message to yourself.");
    }

    let encryptedContent: string;
    if (privKey) {
      const { nip04 } = await import('nostr-tools');
      encryptedContent = await nip04.encrypt(privKey, recipientPubkey, message);
    } else {
      if (!window.nostr?.nip04) {
        throw new Error("Your Nostr extension does not support encrypted messages (NIP-04).");
      }
      encryptedContent = await window.nostr.nip04.encrypt(recipientPubkey, message);
    }

    const signedEvent = await signEvent({
      kind: 4, // NIP-04 Encrypted Direct Message
      created_at: Math.floor(Date.now() / 1000),
      tags: [['p', recipientPubkey], ['A', NOSTR_APP_TAG], ...tags],
      content: encryptedContent,
    });

    const report = await publish(signedEvent);
    // Show it right away instead of waiting for the next relay query.
    decryptedCacheRef.current.set(signedEvent.id, message);
    setEncryptedMessages(prev => prev.some(e => e.id === signedEvent.id) ? prev : [signedEvent, ...prev]);
    return { event: signedEvent, report };
  }, [pubkey, privKey, signEvent, publish]);

  const sendEncryptedDM = useCallback(async (
    recipientPubkey: string,
    message: string,
    dataCid: string,
    sharing: boolean | null,
    originalCID: string | null
  ): Promise<string | null> => {
    // Same tag layout as earlier versions: O = operation, C = data CID, I = original CID (grants).
    const tags = [
      ['O', sharing ? NOSTR_SHARING_DATA_OP_TAG : NOSTR_SHARE_DATA_OP_TAG],
      ['C', dataCid],
    ];
    if (sharing) tags.push(['I', originalCID as string]);
    try {
      const { event } = await sendAppDM(recipientPubkey, message, tags);
      return event.id;
    } catch (error: any) {
      console.error("Failed to send encrypted DM:", error?.message || error);
      throw new Error(`Failed to send encrypted message: ${error?.message || 'Unknown error'}`);
    }
  }, [sendAppDM]);

  const sendShareDecline = useCallback(async (requesterPubkey: string, requestedCid: string, requestEventId: string, note?: string) => {
    const message = note?.trim()
      ? note.trim()
      : `Your request for the encrypted data with IPFS CID ${requestedCid} was declined.`;
    const { report } = await sendAppDM(requesterPubkey, message, [
      ['O', NOSTR_DECLINE_DATA_OP_TAG],
      ['C', requestedCid],
      ['e', requestEventId],
    ]);
    return report;
  }, [sendAppDM]);

  /** Decrypts a NIP-04 DM sent to or by the signed-in user. Results are cached per event. */
  const decryptDM = useCallback(async (event: AppNostrEvent): Promise<string | null> => {
    if (event.kind !== 4) return event.content;
    const cached = decryptedCacheRef.current.get(event.id);
    if (cached !== undefined) return cached;
    if (!privKey && !window.nostr?.nip04) return null;

    const peer = dmPeer(event);
    if (!peer) return null;
    try {
      let text: string;
      if (privKey) {
        const { nip04 } = await import('nostr-tools');
        text = await nip04.decrypt(privKey, peer, event.content);
      } else {
        text = await window.nostr!.nip04!.decrypt(peer, event.content);
      }
      decryptedCacheRef.current.set(event.id, text);
      return text;
    } catch (error) {
      console.warn("Could not decrypt a direct message:", (error as Error)?.message);
      return null;
    }
  }, [privKey, dmPeer]);

  // Loads every data-sharing DM to or from me in two queries (one per direction).
  const shareLoadRef = useRef<Promise<void> | null>(null);
  const refreshShareMessages = useCallback(async () => {
    if (!pubkey) return;
    if (shareLoadRef.current) return shareLoadRef.current;
    const me = pubkey;
    const run = (async () => {
      setShareStatus(s => ({ ...s, state: 'loading' }));
      const [toMe, fromMe] = await Promise.all([
        pool.query(RELAYS, { kinds: [4], '#p': [me], '#A': [NOSTR_APP_TAG], limit: 500 }, { maxWait: 7000 }),
        pool.query(RELAYS, { kinds: [4], authors: [me], '#A': [NOSTR_APP_TAG], limit: 500 }, { maxWait: 7000 }),
      ]);
      const answered = Array.from(new Set([...toMe.answered, ...fromMe.answered]));
      const failed = Array.from(new Set([...toMe.failed, ...fromMe.failed].map(f => f.url))).filter(u => !answered.includes(u));
      const events = [...toMe.events, ...fromMe.events];
      setEncryptedMessages(prev => {
        const map = new Map(prev.map(e => [e.id, e]));
        events.forEach(e => map.set(e.id, e));
        return Array.from(map.values()).sort((a, b) => b.created_at - a.created_at);
      });
      events.forEach(e => queueProfileFetch(e.pubkey === me ? (e.tags.find(t => t[0] === 'p')?.[1] ?? '') : e.pubkey));
      setShareStatus({
        state: answered.length || events.length ? 'ready' : 'unreachable',
        answered,
        failed,
        updatedAt: Date.now(),
      });
    })();
    shareLoadRef.current = run;
    try {
      await run;
    } finally {
      shareLoadRef.current = null;
    }
  }, [pubkey, pool, queueProfileFetch]);

  // While signed in: load sharing messages once and listen for new ones addressed to me.
  useEffect(() => {
    if (!pubkey) return;
    void refreshShareMessages();
    const sub = pool.subscribeLive(RELAYS, {
      kinds: [4],
      '#p': [pubkey],
      '#A': [NOSTR_APP_TAG],
      since: Math.floor(Date.now() / 1000),
    }, {
      onevent: (event) => {
        queueProfileFetch(event.pubkey);
        setEncryptedMessages(prev => prev.some(e => e.id === event.id) ? prev : [event, ...prev]);
      },
    });
    return () => sub.close();
  }, [pubkey, pool, refreshShareMessages, queueProfileFetch]);

  /** Kept for older callers: makes sure the sharing messages are loaded. */
  const subscribeToDMs = useCallback(async () => {
    if (!pubkey) return () => { };
    await refreshShareMessages();
    return () => { };
  }, [pubkey, refreshShareMessages]);

  return (
    <NostrContext.Provider value={
      {
        pubkey,
        privKey,
        profile,
        profileStatus,
        refreshProfile,
        connectWithFlow,
        connectWithExtension,
        generateAndConnectKeys,
        connectWithSecretKey,
        loginMethod,
        connectError,
        clearConnectError,
        updateProfile,
        fetchProfileByFlowWalletAddress,
        fetchAllProfiles,
        fetchProfileByPubkey,
        isLoading,
        feedbackMessages,
        isLoadingFeedbackMessages,
        feedbackStatus,
        refreshFeedback,
        sendFeedback,
        sendEncryptedDM,
        sendShareDecline,
        getNostrTime,
        getProfileForMessage,
        showNostrLoginModal,
        openNostrLoginModal,
        closeNostrLoginModal,
        logoutFlow,
        logoutNostr,
        decryptDM,
        subscribeToDMs,
        encryptedMessages,
        shareStatus,
        refreshShareMessages,
        lastPublish,
        retryRelays,
        pool,
        RELAYS
      }
    }>
      {children}
    </NostrContext.Provider>
  );
};

export const useNostr = () => {
  const context = useContext(NostrContext);
  if (!context) throw new Error('useNostr must be used within NostrProvider');
  return context;
};

/** Live relay health (re-renders when a relay connects or fails). */
export const useRelayHealth = (): RelayHealth[] => {
  const { pool } = useNostr();
  // The server render (and hydration) see the pool as created: every relay still 'unknown'.
  return useSyncExternalStore(pool.health.subscribe, pool.health.getSnapshot, pool.health.getSnapshot);
};
