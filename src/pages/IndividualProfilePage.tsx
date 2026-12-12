// src/pages/IndividualProfilePage.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { nip19 } from 'nostr-tools';
import { LinkIcon, ArrowTopRightOnSquareIcon, WalletIcon, PencilSquareIcon, LockClosedIcon, BeakerIcon } from '@heroicons/react/24/solid';
import { usePageTitle } from '../hooks/usePageTitle';
import { useNostr, RelaysUnreachableError, type NostrProfile } from '../contexts/NostrContext';
import { DEFAULT_AVATAR, fallbackToDefaultAvatar, shortNpub, toNpub } from '../components/nostr/identity';
import { safeHttpUrl } from '../components/nostr/profileParse';
import { useNftsByOwner } from '../flow/kintagen-nft';
import { useSecureLog, type SecureDataMeta } from '../hooks/useSecureLog';
import ProjectGrid from '../components/projects/ProjectGrid';
import CopyValue from '../components/nostr/CopyValue';
import RelayStatus from '../components/nostr/RelayStatus';
import { RelaysUnreachable } from '../components/nostr/RelayNotice';
import RequestAccessButton from '../components/profile/RequestAccessButton';
import InfoPopover from '../components/InfoPopover';

type Tab = 'projects' | 'datasets';
type LoadState = 'loading' | 'found' | 'not-found' | 'unreachable' | 'invalid';

const TYPE_LABEL: Record<string, string> = { ld50: 'LD50', gcms: 'GC-MS', nmr: 'NMR' };

/** Accepts a hex pubkey or an npub in the URL. */
const toHex = (value?: string): string | null => {
  if (!value) return null;
  const v = value.trim();
  if (/^[0-9a-f]{64}$/i.test(v)) return v.toLowerCase();
  if (v.startsWith('npub1')) {
    try {
      const d = nip19.decode(v);
      return d.type === 'npub' ? (d.data as string) : null;
    } catch {
      return null;
    }
  }
  return null;
};

const IndividualProfilePage: React.FC = () => {
  const { pubkey: param } = useParams<{ pubkey: string }>();
  const pubkey = useMemo(() => toHex(param), [param]);
  const { fetchProfileByPubkey, pubkey: myPubkey } = useNostr();
  const { getAllSecureDataForPubkey } = useSecureLog(false);

  const [profile, setProfile] = useState<NostrProfile | null>(null);
  const [state, setState] = useState<LoadState>('loading');
  const [tab, setTab] = useState<Tab>('projects');

  const [datasets, setDatasets] = useState<SecureDataMeta[]>([]);
  const [datasetState, setDatasetState] = useState<'loading' | 'ready' | 'unreachable'>('loading');

  const loadProfile = useCallback(async (force = false) => {
    if (!pubkey) { setState('invalid'); return; }
    setState('loading');
    try {
      const p = await fetchProfileByPubkey(pubkey, { force });
      setProfile(p);
      setState(p ? 'found' : 'not-found');
    } catch (err) {
      setState(err instanceof RelaysUnreachableError ? 'unreachable' : 'not-found');
    }
  }, [pubkey, fetchProfileByPubkey]);

  const loadDatasets = useCallback(async () => {
    if (!pubkey) return;
    setDatasetState('loading');
    try {
      setDatasets(await getAllSecureDataForPubkey(pubkey));
      setDatasetState('ready');
    } catch {
      setDatasetState('unreachable');
    }
    // getAllSecureDataForPubkey is recreated on every render; pubkey is the real input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pubkey]);

  useEffect(() => { void loadProfile(); }, [loadProfile]);
  useEffect(() => { void loadDatasets(); }, [loadDatasets]);

  const flowWalletAddress = profile?.flowWalletAddress;
  const { ownedNfts, isLoading: isLoadingNfts } = useNftsByOwner(flowWalletAddress);
  const isMe = !!pubkey && pubkey === myPubkey;
  const displayName = profile?.name || (pubkey ? shortNpub(pubkey) : 'Nostr profile');

  usePageTitle(profile?.name ? `${profile.name}'s Profile` : 'Nostr Profile');

  const retryAll = () => { void loadProfile(true); void loadDatasets(); };

  if (state === 'invalid' || !pubkey) {
    return (
      <div className="max-w-3xl mx-auto p-4 md:p-8 text-center text-gray-400">
        <h1 className="text-2xl font-bold text-white mb-2">Not a valid profile link</h1>
        <p>The address should end with a Nostr public key (64 hex characters or an npub).</p>
        <Link to="/profiles" className="mt-4 inline-block text-purple-300 hover:underline">Browse researcher profiles</Link>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>{`${displayName} - KintaGen`}</title>
        <meta name="description" content={`Nostr profile, projects and datasets of ${displayName} on KintaGen.`} />
      </Helmet>
      <div className="max-w-5xl mx-auto p-4 md:p-8 min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <Link to="/profiles" className="text-sm text-gray-400 hover:text-white">← All profiles</Link>
          <RelayStatus onRetry={retryAll} />
        </div>

        {/* ── Identity ── */}
        <section className="rounded-xl border border-gray-700 bg-gray-800/60 p-4 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {state === 'loading' ? (
              <div className="h-20 w-20 flex-shrink-0 animate-pulse rounded-full bg-gray-700" />
            ) : (
              <img src={profile?.picture || DEFAULT_AVATAR} alt="" onError={fallbackToDefaultAvatar}
                className="h-20 w-20 flex-shrink-0 rounded-full border-2 border-purple-500 object-cover" />
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              {state === 'loading' ? (
                <div className="h-8 w-56 max-w-full animate-pulse rounded bg-gray-700" />
              ) : (
                <h1 className="break-words text-2xl font-bold text-white sm:text-3xl">{displayName}</h1>
              )}
              <CopyValue value={toNpub(pubkey)} head={14} tail={8} label="npub:" className="text-xs" tone="text-gray-300" />
              {profile?.nip05 && <p className="truncate text-xs text-gray-500">NIP-05: {profile.nip05}</p>}
              {flowWalletAddress && (
                <div className="flex min-w-0 items-center gap-1.5 text-xs">
                  <WalletIcon className="h-4 w-4 flex-shrink-0 text-green-400" />
                  <CopyValue value={flowWalletAddress} head={8} tail={6} label="Flow wallet:" tone="text-green-300" />
                </div>
              )}
            </div>
            {isMe && (
              <Link to="/my-profile" className="inline-flex flex-shrink-0 items-center gap-1.5 self-start rounded-lg border border-purple-700/50 bg-purple-900/30 px-3 py-1.5 text-sm text-purple-200 hover:bg-purple-900/50">
                <PencilSquareIcon className="h-4 w-4" /> This is you · edit
              </Link>
            )}
          </div>

          {state === 'unreachable' && <div className="mt-4"><RelaysUnreachable what="this profile" onRetry={retryAll} /></div>}
          {state === 'not-found' && (
            <p className="mt-4 rounded-lg bg-gray-900/60 p-3 text-sm text-gray-400">
              No Nostr profile was found for this key on the relays that answered. The person may not have saved one yet, or the relays dropped it.
              Their datasets are listed below if they have any.
            </p>
          )}

          {profile && (
            <div className="mt-5 space-y-4">
              <p className="whitespace-pre-wrap break-words leading-relaxed text-gray-300">
                {profile.about || <span className="italic text-gray-500">No bio set.</span>}
              </p>
              {profile.links && profile.links.length > 0 && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {profile.links.map((link, index) => {
                    const href = safeHttpUrl(link.url);
                    return (
                      <a key={index} href={href ?? undefined} target="_blank" rel="noopener noreferrer"
                        className="group flex min-w-0 items-center justify-between gap-2 rounded-lg border border-gray-600 bg-gray-700/40 p-3 hover:border-gray-500 hover:bg-gray-700">
                        <span className="flex min-w-0 items-center gap-2">
                          <LinkIcon className="h-4 w-4 flex-shrink-0 text-blue-400" />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-white">{link.title || link.url}</span>
                            <span className="block truncate text-xs text-gray-500">{href ? link.url.replace(/^https?:\/\//, '') : 'not a web link'}</span>
                          </span>
                        </span>
                        <ArrowTopRightOnSquareIcon className="h-4 w-4 flex-shrink-0 text-gray-500 group-hover:text-white" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>

        {/* ── Projects / datasets ── */}
        <div className="mt-6 mb-4 flex gap-1 rounded-xl border border-gray-700/50 bg-gray-900/70 p-1">
          {([
            ['projects', `Projects (${ownedNfts.length})`],
            ['datasets', `Encrypted datasets (${datasets.length})`],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)}
              className={`flex-1 rounded-lg px-2 py-2 text-sm font-medium ${tab === id ? 'bg-purple-600 text-white' : 'text-gray-400 hover:bg-gray-800/60 hover:text-white'}`}>
              {label}
            </button>
          ))}
        </div>

        {tab === 'projects' && (
          <ProjectGrid
            projects={ownedNfts}
            isLoading={isLoadingNfts && !!flowWalletAddress}
            onCardClick={() => { }}
            emptyMessage={flowWalletAddress
              ? 'No projects (NFTs) owned by this Flow wallet yet.'
              : 'This profile does not list a Flow wallet, so its projects cannot be shown.'}
          />
        )}

        {tab === 'datasets' && (
          <div className="space-y-3">
            <p className="flex items-center text-xs text-gray-500">
              Raw data this researcher encrypted with Secure Mode. You can ask for a copy; if they approve, it is re-encrypted for your key and appears in My Profile → Data sharing.
              <InfoPopover title="What a request sends" align="left" size="sm">
                <p>An encrypted Nostr message (NIP-04) to the owner naming the dataset's IPFS CID. Only the owner can read it.</p>
                <p>Nothing is shared until the owner approves in their own browser.</p>
              </InfoPopover>
            </p>
            {datasetState === 'loading' && [0, 1].map(i => <div key={i} className="h-20 animate-pulse rounded-xl border border-gray-700/50 bg-gray-800/60" />)}
            {datasetState === 'unreachable' && <RelaysUnreachable what="the dataset list" onRetry={() => void loadDatasets()} />}
            {datasetState === 'ready' && datasets.length === 0 && (
              <p className="rounded-lg bg-gray-800/50 p-6 text-center text-sm text-gray-400">No encrypted datasets published by this researcher.</p>
            )}
            {datasetState === 'ready' && datasets.map(d => (
              <div key={d.inputHash || d.ipfs_cid} className="flex min-w-0 flex-col gap-3 rounded-xl border border-gray-700/60 bg-gray-900/60 p-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="flex-shrink-0 rounded-lg border border-indigo-500/20 bg-indigo-500/10 p-2">
                    {d.type ? <BeakerIcon className="h-4 w-4 text-indigo-400" /> : <LockClosedIcon className="h-4 w-4 text-indigo-400" />}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
                      <span className="min-w-0 truncate">{d.project || 'Untitled project'}</span>
                      {d.type && <span className="rounded-full border border-cyan-500/25 bg-cyan-500/10 px-2 py-0.5 text-xs font-bold text-cyan-300">{TYPE_LABEL[d.type] ?? d.type}</span>}
                      {d.nft_id && <span className="text-xs font-normal text-purple-300">NFT #{d.nft_id}</span>}
                    </p>
                    <p className="text-xs text-gray-500">{d.timestamp ? new Date(d.timestamp).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Date unknown'}</p>
                    <CopyValue value={d.ipfs_cid} head={12} tail={8} label="CID" tone="text-cyan-300" className="text-xs" />
                  </div>
                </div>
                <div className="flex-shrink-0 self-end sm:self-center">
                  <RequestAccessButton owner={pubkey} cid={d.ipfs_cid} sourceEventId={d.nostr_event_id} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
};

export default IndividualProfilePage;
