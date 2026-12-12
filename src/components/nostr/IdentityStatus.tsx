import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFlowCurrentUser } from '@onflow/react-sdk';
import clsx from 'clsx';
import { ClipboardDocumentIcon, CheckIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { useNostr } from '../../contexts/NostrContext';
import { LOGIN_METHOD_LABEL, shortFlowAddress, shortNpub, toNpub } from './identity';
import RelayStatus from './RelayStatus';

const Dot: React.FC<{ on: boolean; warn?: boolean }> = ({ on, warn }) => (
  <span
    className={clsx(
      'inline-block h-2 w-2 rounded-full flex-shrink-0',
      on ? (warn ? 'bg-amber-400' : 'bg-green-400') : 'bg-gray-600'
    )}
    aria-hidden="true"
  />
);

/**
 * Compact "what am I connected to" panel for the sidebar:
 * Flow wallet (projects + on-chain logs) and Nostr identity (profile, encryption, messages).
 */
const IdentityStatus: React.FC = () => {
  const { user: flowUser } = useFlowCurrentUser();
  const { pubkey, profile, loginMethod, openNostrLoginModal, logoutNostr, isLoading } = useNostr();
  const [copied, setCopied] = useState(false);

  const flowConnected = !!flowUser?.loggedIn;
  const temporaryKey = loginMethod === 'generated' || loginMethod === 'imported';

  const copyNpub = async () => {
    if (!pubkey) return;
    try {
      await navigator.clipboard.writeText(toNpub(pubkey));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard can be unavailable (e.g. insecure context); nothing else to do */
    }
  };

  return (
    <div className="rounded-lg border border-gray-700/60 bg-gray-800/40 p-3 space-y-3 text-xs">
      {/* Flow wallet */}
      <div>
        <div className="flex items-center gap-2">
          <Dot on={flowConnected} />
          <span className="font-semibold text-gray-300">Flow wallet</span>
          <span className="ml-auto font-mono text-gray-500">{flowConnected ? shortFlowAddress(flowUser?.addr) : 'not connected'}</span>
        </div>
        <p className="mt-1 pl-4 text-[11px] leading-snug text-gray-500">
          {flowConnected
            ? 'Create projects and log results on-chain.'
            : 'Demo mode: browse and try the Demo Project. Connect to create projects.'}
        </p>
      </div>

      {/* Nostr identity */}
      <div>
        <div className="flex items-center gap-2">
          <Dot on={!!pubkey} warn={temporaryKey} />
          <span className="font-semibold text-gray-300">Nostr identity</span>
          {pubkey ? (
            <button
              onClick={copyNpub}
              className="ml-auto flex items-center gap-1 font-mono text-gray-400 hover:text-white"
              title="Copy your public key (npub)"
            >
              {shortNpub(pubkey)}
              {copied ? <CheckIcon className="h-3.5 w-3.5 text-green-400" /> : <ClipboardDocumentIcon className="h-3.5 w-3.5" />}
            </button>
          ) : (
            <span className="ml-auto text-gray-500">{isLoading ? 'connecting…' : 'not connected'}</span>
          )}
        </div>
        {pubkey ? (
          <div className="mt-1 pl-4 flex items-center justify-between gap-2">
            <p className="text-[11px] leading-snug text-gray-500 truncate">
              {profile?.name ? `${profile.name} · ` : ''}{loginMethod ? LOGIN_METHOD_LABEL[loginMethod] : 'Connected'}
            </p>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button onClick={openNostrLoginModal} className="text-[11px] text-gray-400 hover:text-white">Manage</button>
              <button onClick={() => logoutNostr()} className="text-[11px] text-gray-400 hover:text-red-300">Disconnect</button>
            </div>
          </div>
        ) : (
          <div className="mt-1.5 pl-4">
            <p className="text-[11px] leading-snug text-gray-500 mb-1.5">Needed for your profile, encrypted data, sharing and feedback.</p>
            <button
              onClick={openNostrLoginModal}
              disabled={isLoading}
              className="w-full flex items-center justify-center gap-1.5 rounded-md border border-purple-700/50 bg-purple-900/30 px-2 py-1.5 font-medium text-purple-200 hover:bg-purple-900/50 disabled:opacity-60"
            >
              {isLoading && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
              Connect Nostr identity
            </button>
          </div>
        )}
      </div>

      {pubkey && (
        <div className="flex justify-center">
          <RelayStatus align="left" />
        </div>
      )}

      <Link to="/how-it-works" className="block text-center text-[11px] text-gray-500 hover:text-purple-300">
        What do these do?
      </Link>
    </div>
  );
};

export default IdentityStatus;
