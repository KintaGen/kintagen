// Relay layer for KintaGen's Nostr features.
//
// Public relays come and go (relay.damus.io answered HTTP 503 for a while) and some of them
// prune old events, so this module:
//  - spreads reads and writes over several relays,
//  - never waits on a dead relay: every query has a deadline, failed relays are put on a
//    growing cool-down so the browser does not retry (and log) them on every request,
//  - de-duplicates events by id,
//  - reports which relays answered, so the UI can say "4/7 relays reachable" and offer a retry.
import { SimplePool } from 'nostr-tools/pool';
import type { Event as NostrEvent } from 'nostr-tools/pure';
import type { Filter } from 'nostr-tools/filter';

/**
 * Relays used for everything (profiles, feedback, data-sharing messages, app data).
 * Checked in December 2026: primal, nos.lol and snort accept connections; relay.nostr.net
 * still holds the app's older profiles, feedback and Secure Mode metadata; relay.nos.social
 * keeps profiles. relay.damus.io is kept last but is never waited on.
 */
export const GENERAL_RELAYS = [
  'wss://relay.primal.net',
  'wss://nos.lol',
  'wss://relay.nostr.net',
  'wss://relay.snort.social',
  'wss://relay.nos.social',
  'wss://relay.damus.io',
];

/** Extra relays that index profiles (kind 0) only. Used for profile reads and writes. */
export const PROFILE_ONLY_RELAYS = ['wss://purplepag.es', 'wss://relay.ditto.pub'];

export const PROFILE_RELAYS = [...GENERAL_RELAYS, ...PROFILE_ONLY_RELAYS];
export const ALL_RELAYS = PROFILE_RELAYS;

/** Default deadline for one query, in ms. */
export const DEFAULT_QUERY_MS = 6000;

// ---------------------------------------------------------------------------
// Relay health
// ---------------------------------------------------------------------------

export type RelayState = 'unknown' | 'ok' | 'failed';

export interface RelayHealth {
  url: string;
  state: RelayState;
  /** Consecutive connection failures. */
  failures: number;
  /** While in cool-down, no new connection is attempted before this time (ms epoch). */
  retryAt?: number;
  lastError?: string;
  lastOkAt?: number;
}

const COOLDOWN_STEPS_MS = [20_000, 60_000, 180_000, 600_000];

const normalize = (url: string) => url.replace(/\/+$/, '').toLowerCase();

class RelayHealthStore {
  private health = new Map<string, RelayHealth>();
  private listeners = new Set<() => void>();
  private snapshot: RelayHealth[] = [];

  constructor(urls: string[]) {
    urls.forEach(u => this.health.set(normalize(u), { url: normalize(u), state: 'unknown', failures: 0 }));
    this.rebuild();
  }

  private rebuild() {
    this.snapshot = Array.from(this.health.values()).map(h => ({ ...h }));
    this.listeners.forEach(l => l());
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = () => this.snapshot;

  private get(url: string): RelayHealth {
    const key = normalize(url);
    let h = this.health.get(key);
    if (!h) {
      h = { url: key, state: 'unknown', failures: 0 };
      this.health.set(key, h);
    }
    return h;
  }

  markOk(url: string) {
    const h = this.get(url);
    if (h.state === 'ok' && h.failures === 0 && h.lastOkAt && Date.now() - h.lastOkAt < 5000) return;
    h.state = 'ok';
    h.failures = 0;
    h.retryAt = undefined;
    h.lastError = undefined;
    h.lastOkAt = Date.now();
    this.rebuild();
  }

  markFailed(url: string, reason?: string) {
    const h = this.get(url);
    h.failures += 1;
    h.state = 'failed';
    h.lastError = reason;
    h.retryAt = Date.now() + COOLDOWN_STEPS_MS[Math.min(h.failures - 1, COOLDOWN_STEPS_MS.length - 1)];
    this.rebuild();
  }

  /** False while a relay is cooling down after a failed connection. */
  canConnect(url: string): boolean {
    const h = this.health.get(normalize(url));
    return !h?.retryAt || Date.now() >= h.retryAt;
  }

  /** Lift every cool-down so the next request tries all relays again (manual "Retry"). */
  resetCooldowns() {
    this.health.forEach(h => { h.retryAt = undefined; });
    this.rebuild();
  }
}

// ---------------------------------------------------------------------------
// Pool
// ---------------------------------------------------------------------------

export interface QueryOptions {
  /** Hard deadline in ms (default 6 s). */
  maxWait?: number;
  /**
   * Resolve this long (ms) after the first relay that returned events has finished, instead of
   * waiting for every relay. Good for "latest profile of X"; leave unset for lists where a
   * slower relay may hold extra events.
   */
  settleAfterFirstMs?: number;
}

export interface QueryReport {
  events: NostrEvent[];
  /** Relays that finished the query (EOSE). */
  answered: string[];
  /** Relays that failed, refused the query or were cooling down. */
  failed: { url: string; reason: string }[];
  /** Relays that had not answered when the deadline passed. */
  pending: string[];
}

export interface PublishReport {
  eventId: string;
  ok: string[];
  failed: { url: string; reason: string }[];
}

export class PublishError extends Error {
  report: PublishReport;
  constructor(report: PublishReport) {
    super(
      report.failed.length
        ? `No Nostr relay accepted the event (${report.failed.map(f => `${shortRelay(f.url)}: ${f.reason}`).join('; ')}).`
        : 'No Nostr relay accepted the event.'
    );
    this.report = report;
  }
}

export const shortRelay = (url: string) => url.replace(/^wss?:\/\//, '').replace(/\/+$/, '');

const reasonText = (r: unknown) => {
  const s = r instanceof Error ? r.message : String(r ?? 'unknown error');
  return s.length > 120 ? `${s.slice(0, 117)}…` : s;
};

/**
 * SimplePool with deadlines, relay cool-downs and per-relay reports.
 * `querySync`, `get` and `publish` keep nostr-tools' signatures, so code that receives this
 * pool as a plain SimplePool (useSecureLog, SecureDataDisplay) gets the same robustness.
 */
export class KintaPool extends SimplePool {
  readonly health: RelayHealthStore;

  constructor() {
    // Reconnect dropped connections that had worked; never-connected relays use the cool-down.
    super({ enableReconnect: true });
    this.maxWaitForConnection = 4000;
    this.health = new RelayHealthStore(ALL_RELAYS);
    this.allowConnectingToRelay = (url) => this.health.canConnect(url);
    this.onRelayConnectionSuccess = (url) => this.health.markOk(url);
    this.onRelayConnectionFailure = (url) => this.health.markFailed(url, 'could not connect');
  }

  /** Query several relays; resolves by the deadline even if some relays never answer. */
  query(relays: string[], filter: Filter, opts: QueryOptions = {}): Promise<QueryReport> {
    const maxWait = opts.maxWait ?? DEFAULT_QUERY_MS;
    const urls = Array.from(new Set(relays.map(normalize)));

    return new Promise<QueryReport>((resolve) => {
      const events = new Map<string, NostrEvent>();
      const pending = new Set(urls);
      const answered: string[] = [];
      const failed: { url: string; reason: string }[] = [];
      const closers: { close: (reason?: string) => void }[] = [];
      let done = false;
      let firstDataTimer: ReturnType<typeof setTimeout> | undefined;
      let deadline: ReturnType<typeof setTimeout> | undefined;

      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(deadline);
        clearTimeout(firstDataTimer);
        closers.forEach(c => { try { c.close('query finished'); } catch { /* ignore */ } });
        resolve({ events: Array.from(events.values()), answered, failed, pending: Array.from(pending) });
      };

      const settle = () => {
        if (done) return;
        if (pending.size === 0) return finish();
        if (opts.settleAfterFirstMs !== undefined && events.size > 0 && answered.length > 0 && !firstDataTimer) {
          firstDataTimer = setTimeout(finish, opts.settleAfterFirstMs);
        }
      };

      for (const url of urls) {
        if (!this.health.canConnect(url)) {
          pending.delete(url);
          failed.push({ url, reason: 'unreachable recently, retrying later' });
          continue;
        }
        let closedWithError = false;
        const closer = this.subscribe([url], { ...filter }, {
          maxWait,
          onevent: (event: NostrEvent) => {
            if (!done) events.set(event.id, event);
          },
          // pool.subscribe reports a failed connection as "eose" and then "close" in the same
          // tick, so wait a tick before counting the relay as answered.
          oneose: () => {
            setTimeout(() => {
              if (done || closedWithError || !pending.has(url)) return;
              pending.delete(url);
              answered.push(url);
              settle();
            }, 0);
          },
          onclose: (reasons) => {
            if (done || !pending.has(url)) return;
            closedWithError = true;
            pending.delete(url);
            failed.push({ url, reason: reasonText(reasons[0]?.reason) });
            settle();
          },
        });
        closers.push(closer);
      }

      deadline = setTimeout(finish, maxWait);
      settle();
    });
  }

  /** Same signature as SimplePool.querySync, with a default deadline. */
  override async querySync(relays: string[], filter: Filter, params?: { maxWait?: number; label?: string; id?: string }): Promise<NostrEvent[]> {
    const report = await this.query(relays, filter, { maxWait: params?.maxWait });
    return report.events;
  }

  /** Same signature as SimplePool.get: newest matching event, or null. */
  override async get(relays: string[], filter: Filter, params?: { maxWait?: number; label?: string; id?: string }): Promise<NostrEvent | null> {
    const report = await this.query(relays, filter, { maxWait: params?.maxWait, settleAfterFirstMs: 1200 });
    return report.events.sort((a, b) => b.created_at - a.created_at)[0] ?? null;
  }

  /**
   * Publish to several relays. Resolves with the list of relays that accepted and those that
   * did not, as soon as every relay answered (or a few seconds after the first success).
   * Rejects with PublishError when no relay accepted the event.
   */
  publishWithReport(relays: string[], event: NostrEvent, opts: { maxWait?: number; graceAfterFirstOkMs?: number } = {}): Promise<PublishReport> {
    const maxWait = opts.maxWait ?? 9000;
    const grace = opts.graceAfterFirstOkMs ?? 2500;
    const urls = Array.from(new Set(relays.map(normalize)));

    return new Promise<PublishReport>((resolve, reject) => {
      const ok: string[] = [];
      const failed: { url: string; reason: string }[] = [];
      const pending = new Set(urls);
      let done = false;
      let graceTimer: ReturnType<typeof setTimeout> | undefined;

      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(deadline);
        clearTimeout(graceTimer);
        pending.forEach(url => failed.push({ url, reason: 'no answer in time' }));
        const report = { eventId: event.id, ok, failed };
        if (ok.length > 0) resolve(report);
        else reject(new PublishError(report));
      };
      const settle = () => {
        if (pending.size === 0) return finish();
        if (ok.length > 0 && !graceTimer) graceTimer = setTimeout(finish, grace);
      };

      const deadline = setTimeout(finish, maxWait);
      const promises = super.publish(urls, event);
      promises.forEach((p, i) => {
        const url = urls[i];
        p.then(
          () => { if (done) return; pending.delete(url); ok.push(url); settle(); },
          (err) => {
            if (done) return;
            pending.delete(url);
            const reason = reasonText(err);
            failed.push({
              url,
              reason: reason.includes('allowConnectingToRelay') ? 'unreachable recently, skipped' : reason,
            });
            settle();
          }
        );
      });
      if (urls.length === 0) finish();
    });
  }

  /**
   * Long-lived subscription that survives relays that are down when it starts: relays that
   * fail are retried after their cool-down. `onready` fires once, when the stored events have
   * arrived from the relays that answer (or after `maxWait`).
   */
  subscribeLive(
    relays: string[],
    filter: Filter,
    handlers: { onevent: (event: NostrEvent) => void; onready?: (report: { answered: string[]; failed: string[] }) => void },
    opts: { maxWait?: number } = {}
  ): { close: () => void } {
    const urls = Array.from(new Set(relays.map(normalize)));
    const maxWait = opts.maxWait ?? DEFAULT_QUERY_MS;
    const subs = new Map<string, { close: (reason?: string) => void }>();
    const retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const answered = new Set<string>();
    const failedOnce = new Set<string>();
    const seen = new Set<string>();
    let closed = false;
    let ready = false;
    let newestSeen = 0;

    const fireReady = () => {
      if (ready || closed) return;
      ready = true;
      clearTimeout(readyTimer);
      handlers.onready?.({ answered: Array.from(answered), failed: Array.from(failedOnce) });
    };
    const checkReady = () => {
      if (answered.size + failedOnce.size >= urls.length) fireReady();
    };

    const scheduleRetry = (url: string) => {
      if (closed || retryTimers.has(url)) return;
      const h = this.health.getSnapshot().find(x => x.url === url);
      const wait = Math.max(5000, (h?.retryAt ?? Date.now()) - Date.now() + 500);
      retryTimers.set(url, setTimeout(() => { retryTimers.delete(url); open(url); }, wait));
    };

    const open = (url: string) => {
      if (closed) return;
      if (!this.health.canConnect(url)) {
        failedOnce.add(url);
        checkReady();
        scheduleRetry(url);
        return;
      }
      let closedWithError = false;
      const f: Filter = { ...filter };
      // After a reconnect only ask for what we have not seen yet.
      if (newestSeen > 0 && failedOnce.has(url)) f.since = Math.max(filter.since ?? 0, newestSeen - 60);
      const sub = this.subscribe([url], f, {
        maxWait,
        onevent: (event: NostrEvent) => {
          if (closed || seen.has(event.id)) return;
          seen.add(event.id);
          newestSeen = Math.max(newestSeen, event.created_at);
          handlers.onevent(event);
        },
        oneose: () => {
          setTimeout(() => {
            if (closed || closedWithError) return;
            answered.add(url);
            failedOnce.delete(url);
            checkReady();
          }, 0);
        },
        onclose: () => {
          if (closed) return;
          closedWithError = true;
          subs.delete(url);
          answered.delete(url);
          failedOnce.add(url);
          checkReady();
          scheduleRetry(url);
        },
      });
      subs.set(url, sub);
    };

    const readyTimer = setTimeout(fireReady, maxWait);
    urls.forEach(open);

    return {
      close: () => {
        closed = true;
        clearTimeout(readyTimer);
        retryTimers.forEach(t => clearTimeout(t));
        subs.forEach(s => { try { s.close('closed by app'); } catch { /* ignore */ } });
        subs.clear();
      },
    };
  }
}

/** Summary for status indicators. */
export const summarizeHealth = (health: RelayHealth[], relays: string[] = GENERAL_RELAYS) => {
  const wanted = new Set(relays.map(normalize));
  const list = health.filter(h => wanted.has(h.url));
  const ok = list.filter(h => h.state === 'ok').length;
  const failed = list.filter(h => h.state === 'failed').length;
  const unknown = list.length - ok - failed;
  return { list, ok, failed, unknown, total: list.length };
};
