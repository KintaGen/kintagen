// src/pages/AllProfilesPage.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { usePageTitle } from '../hooks/usePageTitle';
import { useNostr, type NostrProfile } from '../contexts/NostrContext';
import ProfileCard from '../components/profiles/ProfileCard';
import PageHeader from '../components/PageHeader';
import InfoPopover from '../components/InfoPopover';
import RelayStatus from '../components/nostr/RelayStatus';
import { RelaysUnreachable } from '../components/nostr/RelayNotice';
import { toNpub } from '../components/nostr/identity';

type Filter = 'all' | 'with-wallet';

const AllProfilesPage: React.FC = () => {
  usePageTitle('All KintaGen Profiles - Nostr');

  const { fetchAllProfiles } = useNostr();
  const [profiles, setProfiles] = useState<NostrProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(async (force = false) => {
    setIsLoading(true);
    setError(null);
    try {
      setProfiles(await fetchAllProfiles({ force }));
    } catch (err) {
      setError(err as Error);
    } finally {
      setIsLoading(false);
    }
  }, [fetchAllProfiles]);

  useEffect(() => { void load(); }, [load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter(p => {
      if (filter === 'with-wallet' && !p.flowWalletAddress) return false;
      if (!q) return true;
      return [p.name, p.about, p.flowWalletAddress, p.pubkey, p.pubkey ? toNpub(p.pubkey) : '']
        .some(v => v?.toLowerCase().includes(q));
    });
  }, [profiles, search, filter]);

  return (
    <>
      <Helmet>
        <title>All KintaGen Profiles - Nostr</title>
        <meta name="description" content="Discover all KintaGen users and their Nostr profiles linked to Flow wallets." />
      </Helmet>
      <div className="max-w-7xl mx-auto p-4 md:p-8">
        <PageHeader
          title="Researcher Profiles"
          subtitle="Public Nostr profiles of people using KintaGen. Open one to see their links, projects and datasets you can request."
          info={
            <InfoPopover title="Where these profiles come from" align="right">
              <p>KintaGen asks public Nostr relays for profiles tagged as KintaGen profiles. Nothing here is stored by KintaGen itself.</p>
              <p>A profile can list a Flow wallet address; that is how projects are linked to people.</p>
            </InfoPopover>
          }
          actions={<RelayStatus onRetry={() => void load(true)} />}
        />

        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative block flex-1">
            <span className="sr-only">Search profiles</span>
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, bio, npub or Flow address"
              className="w-full rounded-lg border border-gray-700 bg-gray-900 py-2 pl-9 pr-3 text-sm text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
            />
          </label>
          <div className="flex items-center gap-1 rounded-lg border border-gray-700 bg-gray-900 p-1 text-xs">
            {([['all', 'All'], ['with-wallet', 'With Flow wallet']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-md px-3 py-1.5 font-medium ${filter === id ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {isLoading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-36 rounded-xl border border-gray-700 bg-gray-800/50 animate-pulse" />
            ))}
          </div>
        )}

        {!isLoading && error && <RelaysUnreachable what="the profiles" onRetry={() => void load(true)} />}

        {!isLoading && !error && profiles.length === 0 && (
          <div className="text-center text-gray-400 bg-gray-800/50 p-6 rounded-lg">
            <p>No KintaGen profiles were found on the relays that answered.</p>
            <p className="text-sm text-gray-500 mt-1">Create yours in My Profile (needs a Flow wallet). Public relays can also drop old data.</p>
          </div>
        )}

        {!isLoading && !error && profiles.length > 0 && (
          <>
            <p className="mb-3 text-xs text-gray-500">
              {visible.length === profiles.length
                ? `${profiles.length} profile${profiles.length === 1 ? '' : 's'}, most recently updated first`
                : `${visible.length} of ${profiles.length} profiles match`}
            </p>
            {visible.length === 0 ? (
              <p className="rounded-lg bg-gray-800/50 p-6 text-center text-sm text-gray-400">No profile matches your search.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {visible.map(p => <ProfileCard key={p.pubkey} profile={p} />)}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
};

export default AllProfilesPage;
