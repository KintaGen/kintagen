import React from 'react';
import { ArrowPathIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { PublishReport } from '../../contexts/NostrContext';
import { shortRelay } from './relayPool';

/** "Relays unreachable — retry" block used by every page that loads Nostr data. */
export const RelaysUnreachable: React.FC<{ onRetry: () => void; what?: string; busy?: boolean }> = ({ onRetry, what = 'this data', busy }) => (
  <div className="flex flex-col items-start gap-3 rounded-lg border border-amber-700/50 bg-amber-900/20 p-4 text-sm text-amber-200 sm:flex-row sm:items-center">
    <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
    <p className="flex-1">
      None of the Nostr relays answered, so {what} could not be loaded. They may be busy or blocked on your network.
    </p>
    <button
      type="button"
      onClick={onRetry}
      disabled={busy}
      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-md bg-amber-700/40 px-3 py-1.5 font-medium text-amber-100 hover:bg-amber-700/60 disabled:opacity-60"
    >
      <ArrowPathIcon className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> Retry
    </button>
  </div>
);

/** One line saying where a publish went, e.g. "Saved to 4 relays (damus.io did not answer)". */
export const PublishSummary: React.FC<{ report: PublishReport | null; className?: string }> = ({ report, className }) => {
  if (!report) return null;
  const failed = report.failed.map(f => shortRelay(f.url));
  return (
    <p className={`text-xs ${report.ok.length ? 'text-gray-400' : 'text-red-300'} ${className ?? ''}`}>
      {report.ok.length
        ? `Sent to ${report.ok.length} relay${report.ok.length === 1 ? '' : 's'}`
        : 'No relay accepted it'}
      {failed.length > 0 && <> · not accepted by {failed.join(', ')}</>}
    </p>
  );
};
