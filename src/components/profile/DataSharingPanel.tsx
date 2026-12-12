// components/profile/DataSharingPanel.tsx
// The whole data-sharing flow in one place: requests to me, my requests, data shared with me.
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import {
  InboxArrowDownIcon,
  PaperAirplaneIcon,
  EnvelopeOpenIcon,
  BeakerIcon,
  ArrowDownTrayIcon,
  ExclamationTriangleIcon,
  LockClosedIcon,
} from '@heroicons/react/24/outline';
import { ArrowPathIcon, CheckCircleIcon, ClockIcon, XCircleIcon } from '@heroicons/react/24/solid';
import { useNostr, type AppNostrEvent, type PublishReport } from '../../contexts/NostrContext';
import { useSecureLog, type SecureDataMeta } from '../../hooks/useSecureLog';
import { buildShareModel, type ShareGrant, type ShareRequest, type ShareStatus } from './shareModel';
import CopyValue from '../nostr/CopyValue';
import RelayStatus from '../nostr/RelayStatus';
import { RelaysUnreachable, PublishSummary } from '../nostr/RelayNotice';
import { DEFAULT_AVATAR, fallbackToDefaultAvatar, shortNpub, toNpub } from '../nostr/identity';

type InnerTab = 'incoming' | 'outgoing' | 'shared';

const TYPE_LABEL: Record<string, string> = { ld50: 'LD50', gcms: 'GC-MS', nmr: 'NMR' };

const when = (ts: number) =>
  new Date(ts * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// ── Small building blocks ────────────────────────────────────────────────

const Person: React.FC<{ pubkey: string; role: string }> = ({ pubkey, role }) => {
  const { getProfileForMessage } = useNostr();
  const p = getProfileForMessage(pubkey);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Link to={`/profile/${pubkey}`} className="flex-shrink-0">
        <img src={p?.picture || DEFAULT_AVATAR} alt="" onError={fallbackToDefaultAvatar}
          className="h-9 w-9 rounded-full border border-gray-600 object-cover" />
      </Link>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-white">
          <span className="font-normal text-gray-500">{role} </span>
          <Link to={`/profile/${pubkey}`} className="hover:text-purple-300">{p?.name || shortNpub(pubkey)}</Link>
        </p>
        <CopyValue value={toNpub(pubkey)} head={12} tail={6} tone="text-gray-500" className="text-xs" />
      </div>
    </div>
  );
};

const StatusBadge: React.FC<{ status: ShareStatus }> = ({ status }) => {
  const map = {
    pending: { cls: 'bg-amber-400/10 text-amber-300 border-amber-400/25', icon: <ClockIcon className="h-3.5 w-3.5" />, label: 'Waiting for answer' },
    granted: { cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25', icon: <CheckCircleIcon className="h-3.5 w-3.5" />, label: 'Access granted' },
    declined: { cls: 'bg-red-500/10 text-red-300 border-red-500/25', icon: <XCircleIcon className="h-3.5 w-3.5" />, label: 'Declined' },
  }[status];
  return (
    <span className={clsx('inline-flex flex-shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold', map.cls)}>
      {map.icon}{map.label}
    </span>
  );
};

/** Which dataset a CID is: project / NFT / type when known, always the CID. */
const Dataset: React.FC<{ cid: string; meta?: SecureDataMeta; label?: string }> = ({ cid, meta, label = 'Dataset' }) => (
  <div className="min-w-0 rounded-lg border border-gray-700/60 bg-gray-800/70 px-3 py-2">
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <BeakerIcon className="h-4 w-4 flex-shrink-0 text-indigo-400" />
      <span className="font-medium text-gray-400">{label}</span>
      {meta?.project && <span className="font-semibold text-indigo-200">{meta.project}</span>}
      {meta?.nft_id && <span className="rounded-full border border-purple-500/25 bg-purple-500/10 px-2 py-0.5 text-purple-300">NFT #{meta.nft_id}</span>}
      {meta?.type && <span className="rounded-full border border-cyan-500/25 bg-cyan-500/10 px-2 py-0.5 font-bold text-cyan-300">{TYPE_LABEL[meta.type] ?? meta.type}</span>}
    </div>
    <CopyValue value={cid} head={12} tail={8} label="CID" tone="text-cyan-300" className="mt-1 text-xs" />
  </div>
);

/** Decrypts a DM's text on demand (cached in the context). */
const MessageText: React.FC<{ event: AppNostrEvent }> = ({ event }) => {
  const { decryptDM } = useNostr();
  const [text, setText] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    decryptDM(event).then(t => { if (alive) setText(t); }).catch(() => { if (alive) setText(null); });
    return () => { alive = false; };
  }, [event, decryptDM]);
  if (text === undefined) return <p className="text-xs italic text-gray-600">Decrypting message…</p>;
  if (text === null) return <p className="text-xs italic text-gray-600">Message could not be decrypted with this login.</p>;
  return <p className="line-clamp-3 break-words text-xs leading-relaxed text-gray-400">“{text}”</p>;
};

const Empty: React.FC<{ icon: React.ReactNode; title: string; text: React.ReactNode }> = ({ icon, title, text }) => (
  <div className="flex flex-col items-center justify-center py-12 text-center">
    <div className="mb-3 text-gray-600">{icon}</div>
    <p className="text-sm font-semibold text-gray-300">{title}</p>
    <p className="mt-1 max-w-sm text-xs text-gray-500">{text}</p>
  </div>
);

const Card: React.FC<{ children: React.ReactNode; tone?: 'default' | 'good' | 'bad' }> = ({ children, tone = 'default' }) => (
  <div className={clsx(
    'min-w-0 space-y-3 rounded-xl border p-4',
    tone === 'good' && 'border-emerald-700/30 bg-emerald-900/10',
    tone === 'bad' && 'border-red-800/30 bg-red-900/5',
    tone === 'default' && 'border-gray-700/60 bg-gray-900/60'
  )}>{children}</div>
);

// ── Panel ────────────────────────────────────────────────────────────────

const DataSharingPanel: React.FC = () => {
  const {
    pubkey: me,
    privKey,
    loginMethod,
    encryptedMessages,
    shareStatus,
    refreshShareMessages,
    retryRelays,
    sendShareDecline,
  } = useNostr();
  const { shareSecureData, decryptAndDownloadSharedData, getSecureDataByCid } = useSecureLog(true);

  const [tab, setTab] = useState<InnerTab>('incoming');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null);
  const [actionReport, setActionReport] = useState<{ id: string; report: PublishReport | null; text: string } | null>(null);
  const [downloaded, setDownloaded] = useState<Set<string>>(new Set());

  // Dataset metadata (project / NFT / type), from each owner's public Secure Mode index.
  const [metaByOwner, setMetaByOwner] = useState<Record<string, Map<string, SecureDataMeta> | 'error'>>({});

  const model = useMemo(() => buildShareModel(encryptedMessages, me), [encryptedMessages, me]);

  const owners = useMemo(() => {
    const s = new Set<string>();
    if (me) s.add(me);
    model.outgoing.forEach(r => s.add(r.owner));
    model.sharedWithMe.forEach(g => s.add(g.owner));
    return Array.from(s);
  }, [model, me]);

  useEffect(() => {
    owners.filter(o => !(o in metaByOwner)).forEach(owner => {
      setMetaByOwner(prev => ({ ...prev, [owner]: new Map() }));
      getSecureDataByCid(owner)
        .then(map => setMetaByOwner(prev => ({ ...prev, [owner]: map })))
        .catch(() => setMetaByOwner(prev => ({ ...prev, [owner]: 'error' })));
    });
    // getSecureDataByCid is recreated every render; owners is the real trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owners]);

  const metaFor = (owner: string, cid: string) => {
    const m = metaByOwner[owner];
    return m && m !== 'error' ? m.get(cid) : undefined;
  };
  const myIndex = me ? metaByOwner[me] : undefined;

  const reload = () => { retryRelays(); void refreshShareMessages(); };

  const approve = async (req: ShareRequest) => {
    setBusyId(req.id);
    setActionError(null);
    try {
      const meta = metaFor(req.owner, req.cid);
      const base = (meta?.project || 'kintagen-data').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      await shareSecureData(req.cid, req.requester, `${base || 'kintagen-data'}-shared-${req.id.slice(0, 6)}.enc`);
      setActionReport({ id: req.id, report: null, text: 'Access granted. The requester can now decrypt and download the file.' });
    } catch (err: any) {
      setActionError({ id: req.id, message: err?.message || 'Could not share the data.' });
    } finally {
      setBusyId(null);
    }
  };

  const decline = async (req: ShareRequest) => {
    if (!window.confirm('Decline this request? The requester gets an encrypted message saying so. You can still approve later.')) return;
    setBusyId(req.id);
    setActionError(null);
    try {
      const report = await sendShareDecline(req.requester, req.cid, req.id);
      setActionReport({ id: req.id, report, text: 'Request declined.' });
    } catch (err: any) {
      setActionError({ id: req.id, message: err?.message || 'Could not send the answer.' });
    } finally {
      setBusyId(null);
    }
  };

  const download = async (id: string, sharedCid: string, owner: string, originalCid: string) => {
    setBusyId(id);
    setActionError(null);
    try {
      const meta = metaFor(owner, originalCid);
      const label = (meta?.project || meta?.type || 'shared_data').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      await decryptAndDownloadSharedData(sharedCid, owner, `kintagen_${label || 'shared_data'}_${new Date().toISOString().slice(0, 10)}.zip`);
      setDownloaded(prev => new Set(prev).add(id));
    } catch (err: any) {
      setActionError({ id, message: `Download failed: ${err?.message || 'unknown error'}` });
    } finally {
      setBusyId(null);
    }
  };

  if (!me) {
    return <Empty icon={<LockClosedIcon className="h-10 w-10" />} title="Nostr identity needed" text="Connect a Nostr identity to see and answer data-sharing requests." />;
  }

  const canUseFiles = !!privKey;
  const pendingIncoming = model.incoming.filter(r => r.status === 'pending').length;
  const tabs: { id: InnerTab; label: string; count: number; icon: React.ReactNode }[] = [
    { id: 'incoming', label: 'Requests to me', count: pendingIncoming, icon: <InboxArrowDownIcon className="h-4 w-4" /> },
    { id: 'outgoing', label: 'My requests', count: model.outgoing.length, icon: <PaperAirplaneIcon className="h-4 w-4" /> },
    { id: 'shared', label: 'Shared with me', count: model.sharedWithMe.length, icon: <EnvelopeOpenIcon className="h-4 w-4" /> },
  ];

  const loading = shareStatus.state === 'loading' && encryptedMessages.length === 0;
  const unreachable = shareStatus.state === 'unreachable' && encryptedMessages.length === 0;

  const errorLine = (id: string) => actionError?.id === id
    ? <p className="flex items-start gap-1.5 text-xs text-red-300"><ExclamationTriangleIcon className="h-4 w-4 flex-shrink-0" />{actionError.message}</p>
    : null;
  const doneLine = (id: string) => actionReport?.id === id
    ? <div><p className="text-xs text-emerald-300">{actionReport.text}</p><PublishSummary report={actionReport.report} /></div>
    : null;

  const fileButton = (id: string, sharedCid: string, owner: string, originalCid: string) => (
    canUseFiles ? (
      <button
        type="button"
        onClick={() => download(id, sharedCid, owner, originalCid)}
        disabled={busyId === id}
        className={clsx('inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-white',
          downloaded.has(id) ? 'bg-emerald-700/50 hover:bg-emerald-700/70' : 'bg-indigo-600 hover:bg-indigo-500', 'disabled:opacity-60')}
      >
        {busyId === id ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : downloaded.has(id) ? <CheckCircleIcon className="h-4 w-4" /> : <ArrowDownTrayIcon className="h-4 w-4" />}
        {busyId === id ? 'Decrypting…' : downloaded.has(id) ? 'Download again' : 'Decrypt & download'}
      </button>
    ) : (
      <p className="text-xs text-gray-500">Opening the file needs the private key in this tab (Flow wallet, saved or temporary key). Browser extensions cannot decrypt files.</p>
    )
  );

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white">Data sharing</h2>
          <p className="text-xs text-gray-500">Requests and grants are encrypted Nostr messages between you and the other researcher.</p>
        </div>
        <div className="flex items-center gap-2">
          <RelayStatus onRetry={() => void refreshShareMessages()} />
          <button type="button" onClick={reload} disabled={shareStatus.state === 'loading'}
            className="inline-flex items-center gap-1 rounded-md border border-gray-700 px-2 py-1 text-xs text-gray-400 hover:text-white disabled:opacity-60" title="Reload messages">
            <ArrowPathIcon className={clsx('h-3.5 w-3.5', shareStatus.state === 'loading' && 'animate-spin')} /> Refresh
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1 rounded-xl border border-gray-700/50 bg-gray-900/70 p-1">
        {tabs.map(t => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)}
            className={clsx('flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-xs font-medium sm:flex-row sm:text-sm',
              tab === t.id ? 'bg-purple-600 text-white' : 'text-gray-400 hover:bg-gray-800/60 hover:text-gray-200')}>
            {t.icon}
            <span className="truncate">{t.label}</span>
            {t.count > 0 && <span className={clsx('rounded-full px-1.5 text-xs font-bold', tab === t.id ? 'bg-white/20' : 'bg-gray-700 text-gray-200')}>{t.count}</span>}
          </button>
        ))}
      </div>

      {loading && (
        <div className="space-y-3">{[0, 1].map(i => <div key={i} className="h-32 animate-pulse rounded-xl border border-gray-700/50 bg-gray-800/60" />)}</div>
      )}
      {unreachable && <RelaysUnreachable what="your data-sharing messages" onRetry={reload} />}

      {!loading && !unreachable && tab === 'incoming' && (
        <div className="space-y-3">
          <p className="text-xs text-gray-500">
            Approving decrypts the file in your browser, re-encrypts it with a key shared only between you and the requester (NIP-44 key agreement), uploads that copy to IPFS and sends them its address in an encrypted Nostr DM (NIP-04).
          </p>
          {!canUseFiles && model.incoming.length > 0 && (
            <p className="rounded-lg border border-amber-700/40 bg-amber-900/20 p-3 text-xs text-amber-200">
              {loginMethod === 'extension'
                ? 'You are signed in with a browser extension, which cannot re-encrypt files. Sign in with the Flow wallet key that owns the data to approve requests. You can still decline.'
                : 'Approving needs the private key that encrypted the data.'}
            </p>
          )}
          {model.incoming.length === 0 ? (
            <Empty icon={<InboxArrowDownIcon className="h-10 w-10" />} title="No requests yet"
              text="When a researcher asks for one of your encrypted datasets (from a logbook or your profile), the request appears here." />
          ) : model.incoming.map(req => {
            const meta = metaFor(req.owner, req.cid);
            const notMine = myIndex instanceof Map && myIndex.size > 0 && !myIndex.has(req.cid);
            return (
              <Card key={req.id} tone={req.status === 'granted' ? 'good' : req.status === 'declined' ? 'bad' : 'default'}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <Person pubkey={req.requester} role="From" />
                  <StatusBadge status={req.status} />
                </div>
                <p className="text-xs text-gray-500">
                  Requested {when(req.createdAt)}
                  {req.grant && <> · granted {when(req.grant.createdAt)}</>}
                  {req.status === 'declined' && req.decline && <> · declined {when(req.decline.createdAt)}</>}
                </p>
                <Dataset cid={req.cid} meta={meta} label="Asks for" />
                {notMine && <p className="text-xs text-amber-300">This CID is not in your Secure Logs, so it may not be yours to share.</p>}
                <MessageText event={req.event as AppNostrEvent} />
                {errorLine(req.id)}
                {doneLine(req.id)}
                <div className="flex flex-wrap justify-end gap-2 border-t border-gray-700/40 pt-3">
                  {req.status !== 'granted' && (
                    <>
                      {req.status === 'pending' && (
                        <button type="button" onClick={() => decline(req)} disabled={busyId === req.id}
                          className="rounded-lg border border-gray-600 px-3 py-1.5 text-sm text-gray-300 hover:border-red-500/50 hover:text-red-300 disabled:opacity-60">
                          Decline
                        </button>
                      )}
                      <button type="button" onClick={() => approve(req)} disabled={busyId === req.id || !canUseFiles}
                        className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-500 disabled:cursor-not-allowed disabled:opacity-50">
                        {busyId === req.id ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <CheckCircleIcon className="h-4 w-4" />}
                        {busyId === req.id ? 'Working…' : req.status === 'declined' ? 'Approve anyway' : 'Approve'}
                      </button>
                    </>
                  )}
                  {req.status === 'granted' && req.grant && (
                    <CopyValue value={req.grant.sharedCid} head={10} tail={6} label="Shared copy:" tone="text-emerald-300" className="text-xs" />
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {!loading && !unreachable && tab === 'outgoing' && (
        <div className="space-y-3">
          {model.outgoing.length === 0 ? (
            <Empty icon={<PaperAirplaneIcon className="h-10 w-10" />} title="You have not asked for any data yet"
              text={<>Find a dataset on a researcher's <Link to="/profiles" className="text-purple-300 hover:underline">profile</Link> or in a project logbook and press “Request access”.</>} />
          ) : model.outgoing.map(req => (
            <Card key={req.id} tone={req.status === 'granted' ? 'good' : req.status === 'declined' ? 'bad' : 'default'}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <Person pubkey={req.owner} role="To" />
                <StatusBadge status={req.status} />
              </div>
              <p className="text-xs text-gray-500">
                Sent {when(req.createdAt)}
                {req.grant && <> · granted {when(req.grant.createdAt)}</>}
                {req.status === 'declined' && req.decline && <> · declined {when(req.decline.createdAt)}</>}
              </p>
              <Dataset cid={req.cid} meta={metaFor(req.owner, req.cid)} />
              {req.status === 'declined' && req.decline && <MessageText event={req.decline.event as AppNostrEvent} />}
              {errorLine(req.id)}
              {req.status === 'granted' && req.grant && (
                <div className="flex justify-end border-t border-gray-700/40 pt-3">
                  {fileButton(req.id, req.grant.sharedCid, req.owner, req.cid)}
                </div>
              )}
              {req.status === 'pending' && (
                <p className="text-xs text-gray-500">The owner has not answered yet. You will see the file here once they approve.</p>
              )}
            </Card>
          ))}
        </div>
      )}

      {!loading && !unreachable && tab === 'shared' && (
        <div className="space-y-3">
          {model.sharedWithMe.length === 0 ? (
            <Empty icon={<EnvelopeOpenIcon className="h-10 w-10" />} title="Nothing shared with you yet"
              text="When an owner approves one of your requests, the re-encrypted file appears here." />
          ) : model.sharedWithMe.map((g: ShareGrant) => (
            <Card key={g.id} tone="good">
              <Person pubkey={g.owner} role="From" />
              <p className="text-xs text-gray-500">Shared {when(g.createdAt)}</p>
              <Dataset cid={g.originalCid} meta={metaFor(g.owner, g.originalCid)} label="Original" />
              <CopyValue value={g.sharedCid} head={12} tail={8} label="Your copy:" tone="text-emerald-300" className="text-xs" />
              <MessageText event={g.event as AppNostrEvent} />
              {errorLine(g.id)}
              <div className="flex justify-end border-t border-gray-700/40 pt-3">
                {fileButton(g.id, g.sharedCid, g.owner, g.originalCid)}
              </div>
            </Card>
          ))}
        </div>
      )}

      {shareStatus.updatedAt && (
        <p className="text-right text-[11px] text-gray-600">
          Checked {new Date(shareStatus.updatedAt).toLocaleTimeString()} · {shareStatus.answered.length} relay{shareStatus.answered.length === 1 ? '' : 's'} answered. Public relays may drop old messages.
        </p>
      )}
    </div>
  );
};

export default DataSharingPanel;
