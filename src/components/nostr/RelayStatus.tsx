import React from 'react';
import clsx from 'clsx';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { ArrowPathIcon, SignalIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { useNostr, useRelayHealth } from '../../contexts/NostrContext';
import { GENERAL_RELAYS, shortRelay, summarizeHealth } from './relayPool';

interface RelayStatusProps {
  /** Called after cool-downs are cleared, to reload the page's data. */
  onRetry?: () => void;
  className?: string;
  /** Which relays to count (default: the general relays). */
  relays?: string[];
  align?: 'left' | 'right';
}

const STATE_DOT: Record<string, string> = {
  ok: 'bg-green-400',
  failed: 'bg-red-400',
  unknown: 'bg-gray-500',
};

/** Small "4/6 relays reachable" pill; click for per-relay details and a retry button. */
const RelayStatus: React.FC<RelayStatusProps> = ({ onRetry, className, relays = GENERAL_RELAYS, align = 'right' }) => {
  const health = useRelayHealth();
  const { retryRelays } = useNostr();
  const { list, ok, failed, total } = summarizeHealth(health, relays);
  const tone = ok === 0 && failed > 0 ? 'red' : failed > 0 ? 'amber' : ok > 0 ? 'green' : 'gray';
  const label = ok === 0 && failed === 0 ? 'Connecting to relays…' : `${ok}/${total} relays reachable`;

  return (
    <Popover className={clsx('relative inline-block', className)}>
      <PopoverButton
        className={clsx(
          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500',
          tone === 'green' && 'border-green-700/40 bg-green-900/20 text-green-300',
          tone === 'amber' && 'border-amber-700/40 bg-amber-900/20 text-amber-300',
          tone === 'red' && 'border-red-700/50 bg-red-900/30 text-red-300',
          tone === 'gray' && 'border-gray-700 bg-gray-800 text-gray-400'
        )}
        title="Nostr relay status"
      >
        {tone === 'red' ? <ExclamationTriangleIcon className="h-3.5 w-3.5" /> : <SignalIcon className="h-3.5 w-3.5" />}
        {label}
      </PopoverButton>
      <PopoverPanel
        className={clsx(
          'absolute z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-700 bg-gray-900 p-3 text-xs shadow-xl',
          align === 'right' ? 'right-0' : 'left-0'
        )}
      >
        <p className="mb-2 text-gray-400 leading-snug">
          KintaGen reads and writes Nostr data through several public relays. One relay being down is fine; data
          shows up as long as one of them answers.
        </p>
        <ul className="space-y-1">
          {list.map(h => (
            <li key={h.url} className="flex items-center gap-2">
              <span className={clsx('h-2 w-2 flex-shrink-0 rounded-full', STATE_DOT[h.state])} />
              <span className="min-w-0 truncate font-mono text-gray-300">{shortRelay(h.url)}</span>
              <span className="ml-auto flex-shrink-0 text-gray-500">
                {h.state === 'ok' ? 'reachable' : h.state === 'failed' ? 'unreachable' : 'not used yet'}
              </span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => { retryRelays(); onRetry?.(); }}
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-gray-600 bg-gray-800 px-2 py-1.5 font-medium text-gray-200 hover:bg-gray-700"
        >
          <ArrowPathIcon className="h-3.5 w-3.5" /> Retry all relays{onRetry ? ' and reload' : ''}
        </button>
      </PopoverPanel>
    </Popover>
  );
};

export default RelayStatus;
