// src/components/profiles/ProfileCard.tsx
import React from 'react';
import { Link } from 'react-router-dom';
import { LinkIcon, WalletIcon, ChevronRightIcon } from '@heroicons/react/24/solid';
import type { NostrProfile } from '../../contexts/NostrContext';
import { DEFAULT_AVATAR, fallbackToDefaultAvatar, shortFlowAddress, shortNpub } from '../nostr/identity';

interface ProfileCardProps {
  profile: NostrProfile;
  /** Smaller horizontal layout (used on logbook pages). */
  compact?: boolean;
}

/** Card for one researcher. The whole card links to their profile page. */
const ProfileCard: React.FC<ProfileCardProps> = ({ profile, compact = false }) => {
  const linkCount = profile.links?.length ?? 0;
  const updated = profile.created_at ? new Date(profile.created_at * 1000).toLocaleDateString() : null;

  return (
    <Link
      to={`/profile/${profile.pubkey}`}
      className="group block min-w-0 rounded-xl border border-gray-700 bg-gray-800/50 p-4 transition-colors hover:border-purple-500 hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
    >
      <div className="flex items-start gap-3">
        <img
          src={profile.picture || DEFAULT_AVATAR}
          alt=""
          className={`${compact ? 'h-12 w-12' : 'h-14 w-14'} flex-shrink-0 rounded-full border-2 border-purple-500/70 object-cover`}
          onError={fallbackToDefaultAvatar}
        />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold text-white" title={profile.name}>
            {profile.name || 'Unnamed researcher'}
          </h3>
          <p className="truncate font-mono text-xs text-gray-500">{profile.pubkey ? shortNpub(profile.pubkey) : ''}</p>
        </div>
        <ChevronRightIcon className="mt-1 h-4 w-4 flex-shrink-0 text-gray-600 group-hover:text-purple-300" />
      </div>

      {!compact && (
        <p className="mt-3 line-clamp-2 min-h-[2.5rem] break-words text-sm text-gray-400">
          {profile.about || <span className="italic text-gray-600">No bio yet.</span>}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
        {profile.flowWalletAddress ? (
          <span className="inline-flex items-center gap-1" title={profile.flowWalletAddress}>
            <WalletIcon className="h-3.5 w-3.5 text-green-400" />
            <span className="font-mono">{shortFlowAddress(profile.flowWalletAddress)}</span>
          </span>
        ) : (
          <span className="italic">No Flow wallet linked</span>
        )}
        {linkCount > 0 && (
          <span className="inline-flex items-center gap-1">
            <LinkIcon className="h-3.5 w-3.5 text-blue-400" /> {linkCount} link{linkCount === 1 ? '' : 's'}
          </span>
        )}
        {updated && !compact && <span className="ml-auto">Updated {updated}</span>}
      </div>
    </Link>
  );
};

export default ProfileCard;
