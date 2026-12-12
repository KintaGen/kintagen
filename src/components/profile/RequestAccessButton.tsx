// components/profile/RequestAccessButton.tsx
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowPathIcon, CheckCircleIcon, ClockIcon, KeyIcon, XCircleIcon } from '@heroicons/react/24/solid';
import { useNostr } from '../../contexts/NostrContext';
import { buildShareModel, findGrantForMe, findMyRequest } from './shareModel';
import { PublishSummary } from '../nostr/RelayNotice';

interface Props {
  owner: string;
  cid: string;
  /** Nostr event id of the owner's Secure Mode index, quoted in the request text like before. */
  sourceEventId?: string;
}

/**
 * "Request access" for one encrypted dataset, with the request's current status.
 * Sends the same encrypted request message as the logbook pages, so owners see it in My Profile.
 */
const RequestAccessButton: React.FC<Props> = ({ owner, cid, sourceEventId }) => {
  const { pubkey, encryptedMessages, sendEncryptedDM, openNostrLoginModal, lastPublish } = useNostr();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const model = useMemo(() => buildShareModel(encryptedMessages, pubkey), [encryptedMessages, pubkey]);
  const mine = pubkey ? findMyRequest(model, owner, cid) : undefined;
  const grant = pubkey ? findGrantForMe(model, owner, cid) : undefined;

  if (pubkey === owner) return <span className="text-xs text-gray-500">Your dataset</span>;

  if (!pubkey) {
    return (
      <button type="button" onClick={openNostrLoginModal}
        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600/50 px-3 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-900/30">
        <KeyIcon className="h-3.5 w-3.5" /> Connect to request access
      </button>
    );
  }

  if (grant || mine?.status === 'granted') {
    return (
      <Link to="/my-profile?tab=sharing" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700/30 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-700/50">
        <CheckCircleIcon className="h-3.5 w-3.5" /> Access granted · open in My Profile
      </Link>
    );
  }

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const message = `Hello, I would like to request access to your encrypted data with IPFS CID: ${cid}${sourceEventId ? ` (Nostr event ID: ${sourceEventId})` : ''}. Please grant me access.`;
      await sendEncryptedDM(owner, message, cid, false, null);
    } catch (err: any) {
      setError(err?.message || 'Could not send the request.');
    } finally {
      setBusy(false);
    }
  };

  if (mine?.status === 'pending') {
    return (
      <div className="text-right">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-300">
          <ClockIcon className="h-3.5 w-3.5" /> Requested {new Date(mine.createdAt * 1000).toLocaleDateString()} · waiting
        </span>
        <PublishSummary report={lastPublish?.eventId === mine.id ? lastPublish : null} className="mt-1" />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {mine?.status === 'declined' && (
        <span className="inline-flex items-center gap-1 text-xs text-red-300"><XCircleIcon className="h-3.5 w-3.5" /> Your last request was declined</span>
      )}
      <button type="button" onClick={send} disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60">
        {busy ? <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" /> : <KeyIcon className="h-3.5 w-3.5" />}
        {busy ? 'Sending…' : mine?.status === 'declined' ? 'Ask again' : 'Request access'}
      </button>
      {error && <p className="max-w-xs text-right text-xs text-red-300">{error}</p>}
    </div>
  );
};

export default RequestAccessButton;
