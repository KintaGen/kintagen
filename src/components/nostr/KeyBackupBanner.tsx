import React, { useMemo, useState } from 'react';
import { nip19 } from 'nostr-tools';
import {
  ExclamationTriangleIcon,
  EyeIcon,
  EyeSlashIcon,
  ClipboardDocumentIcon,
  CheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { useNostr } from '../../contexts/NostrContext';

/**
 * Shown while a freshly generated (memory-only) key is in use, until the user
 * confirms they saved it. The key is only displayed on request and never logged.
 */
const KeyBackupBanner: React.FC = () => {
  const { pubkey, privKey, loginMethod } = useNostr();
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [reveal, setReveal] = useState(false);
  const [copied, setCopied] = useState(false);

  const nsec = useMemo(() => {
    if (!privKey) return '';
    try {
      return nip19.nsecEncode(privKey);
    } catch {
      return '';
    }
  }, [privKey]);

  if (loginMethod !== 'generated' || !pubkey || !nsec || dismissedFor === pubkey) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(nsec);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setReveal(true); // fall back to letting the user select it manually
    }
  };

  return (
    <div className="mb-6 rounded-xl border border-amber-600/50 bg-amber-900/20 p-4" role="status">
      <div className="flex items-start gap-3">
        <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0 text-amber-400 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-amber-200">Save your temporary key, or it is gone when you reload</p>
          <p className="mt-1 text-xs text-amber-100/80 leading-relaxed">
            This Nostr key was created in your browser and exists only in this tab. Copy the private key (nsec) to a password
            manager to reuse this identity later ("I saved a key before" in the connect dialog, or a Nostr extension).
            Anyone with the nsec can act as you, so never share it.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-[12rem] truncate rounded-md border border-gray-700 bg-gray-900 px-3 py-1.5 font-mono text-xs">
              {reveal ? <span className="text-yellow-300 select-all">{nsec}</span> : <span className="text-gray-500">nsec1 •••••••••••••••••••••••</span>}
            </code>
            <button
              onClick={() => setReveal(r => !r)}
              className="flex items-center gap-1 rounded-md bg-gray-800 hover:bg-gray-700 px-2.5 py-1.5 text-xs text-gray-200"
            >
              {reveal ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
              {reveal ? 'Hide' : 'Show'}
            </button>
            <button
              onClick={copy}
              className="flex items-center gap-1 rounded-md bg-gray-800 hover:bg-gray-700 px-2.5 py-1.5 text-xs text-gray-200"
            >
              {copied ? <CheckIcon className="h-4 w-4 text-green-400" /> : <ClipboardDocumentIcon className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy nsec'}
            </button>
            <button
              onClick={() => { setDismissedFor(pubkey); setReveal(false); }}
              className="flex items-center gap-1 rounded-md border border-amber-600/50 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-900/40"
            >
              <XMarkIcon className="h-4 w-4" />
              I saved it / don't need it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default KeyBackupBanner;
