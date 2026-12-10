import React, { Fragment, useEffect, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { Link } from 'react-router-dom';
import { useFlowCurrentUser } from '@onflow/react-sdk';
import {
  WalletIcon,
  KeyIcon,
  PuzzlePieceIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  ArrowTopRightOnSquareIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';
import { XMarkIcon } from '@heroicons/react/20/solid';
import { useNostr } from '../contexts/NostrContext';
import { LOGIN_METHOD_LABEL, shortFlowAddress, shortNpub } from './nostr/identity';

/**
 * Explains and offers the three ways to get a Nostr identity in KintaGen.
 * Reads everything it needs from the Nostr and Flow contexts.
 */
const NostrLoginModal: React.FC = () => {
  const { user: flowUser, authenticate } = useFlowCurrentUser();
  const {
    showNostrLoginModal: isOpen,
    closeNostrLoginModal: onClose,
    openNostrLoginModal,
    connectWithFlow,
    connectWithExtension,
    generateAndConnectKeys,
    connectWithSecretKey,
    isLoading: isConnecting,
    connectError,
    clearConnectError,
    pubkey,
    profile,
    loginMethod,
    logoutNostr,
  } = useNostr();

  const flowLoggedIn = !!flowUser?.loggedIn;
  const [pending, setPending] = useState<'flow' | 'extension' | 'generate' | 'import' | null>(null);
  const [hasExtension, setHasExtension] = useState<boolean>(typeof window !== 'undefined' && !!window.nostr);
  const [showImport, setShowImport] = useState(false);
  const [secretInput, setSecretInput] = useState('');

  // Extensions inject window.nostr shortly after page load, so check again when the modal opens.
  useEffect(() => {
    if (!isOpen) return;
    setHasExtension(!!window.nostr);
    const timer = setTimeout(() => setHasExtension(!!window.nostr), 600);
    return () => clearTimeout(timer);
  }, [isOpen]);

  // Never keep a pasted key around after the modal closes.
  useEffect(() => {
    if (!isOpen) {
      setSecretInput('');
      setShowImport(false);
      setPending(null);
    }
  }, [isOpen]);

  const run = async (kind: NonNullable<typeof pending>, action: () => Promise<unknown>) => {
    clearConnectError();
    setPending(kind);
    try {
      await action();
    } finally {
      setPending(null);
    }
  };

  const handleImport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretInput.trim()) return;
    run('import', async () => {
      const result = await connectWithSecretKey(secretInput);
      if (result) setSecretInput('');
    });
  };

  // The wallet picker is its own overlay, so close this dialog while it is open and
  // come back for the signature step once the wallet is connected.
  const handleConnectWallet = async () => {
    clearConnectError();
    onClose();
    // Same rule as the sidebar: a newly connected wallet starts a fresh identity.
    if (pubkey && loginMethod !== 'flow') logoutNostr();
    try {
      const user = await authenticate();
      if (user?.loggedIn) openNostrLoginModal();
    } catch (error: any) {
      console.error('Flow wallet connection failed:', error?.message || error);
    }
  };

  const busy = isConnecting || pending !== null;
  const otherOptionsBlocked = flowLoggedIn;

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-50" onClose={onClose}>
        <Transition.Child
          as={Fragment}
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/75" />
        </Transition.Child>

        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <Dialog.Panel className="w-full max-w-lg transform overflow-hidden rounded-2xl bg-gray-800 p-6 text-left align-middle shadow-xl transition-all border border-gray-700">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-gray-700">
                  <div>
                    <Dialog.Title as="h3" className="text-xl font-bold text-white">
                      Your research identity (Nostr)
                    </Dialog.Title>
                    <p className="mt-1 text-sm text-gray-400 leading-relaxed">
                      Nostr is an open network for signed messages. KintaGen uses a Nostr key for your public profile,
                      to encrypt private data, and to send data-sharing requests and feedback. It holds no funds.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="rounded-md p-1 text-gray-400 hover:text-white hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    onClick={onClose}
                  >
                    <span className="sr-only">Close</span>
                    <XMarkIcon className="h-6 w-6" aria-hidden="true" />
                  </button>
                </div>

                {/* Current status */}
                {pubkey && (
                  <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-green-700/40 bg-green-900/20 px-4 py-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-green-300">
                        <CheckCircleIcon className="h-4 w-4" /> Connected
                        {loginMethod && <span className="font-normal text-green-400/80">· {LOGIN_METHOD_LABEL[loginMethod]}</span>}
                      </p>
                      <p className="text-xs text-gray-400 truncate">
                        {profile?.name ? `${profile.name} · ` : ''}<span className="font-mono">{shortNpub(pubkey)}</span>
                      </p>
                    </div>
                    <button
                      onClick={() => logoutNostr()}
                      className="flex-shrink-0 text-xs font-medium text-gray-300 hover:text-white bg-gray-700 hover:bg-gray-600 rounded-md px-3 py-1.5"
                    >
                      Disconnect
                    </button>
                  </div>
                )}

                {connectError && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-700/50 bg-red-900/30 px-3 py-2.5 text-sm text-red-200" role="alert">
                    <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0 text-red-400" />
                    <span>{connectError}</span>
                  </div>
                )}

                <div className="mt-5 space-y-3">
                  {pubkey && <p className="text-xs uppercase tracking-wider text-gray-500 font-semibold">Switch identity</p>}

                  {/* Option 1: Flow wallet */}
                  <div className="rounded-xl border border-purple-600/50 bg-purple-900/15 p-4">
                    <div className="flex items-center gap-2 mb-1">
                      <WalletIcon className="h-5 w-5 text-purple-300" />
                      <h4 className="font-semibold text-white">Use my Flow wallet</h4>
                      <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-purple-200 bg-purple-600/40 border border-purple-500/50 rounded-full px-2 py-0.5">
                        Recommended
                      </span>
                    </div>
                    <p className="text-sm text-gray-300 leading-relaxed">
                      Sign one message with your wallet. KintaGen turns that signature into your Nostr key, so the same
                      wallet gives you the same identity again. Nothing extra to store.
                    </p>
                    <p className="mt-1 text-xs text-gray-400">Unlocks everything: profile, logging to projects, Secure Mode encryption and data sharing.</p>
                    {flowLoggedIn ? (
                      <button
                        onClick={() => run('flow', connectWithFlow)}
                        disabled={busy}
                        className="mt-3 w-full flex items-center justify-center gap-2 rounded-lg bg-purple-600 hover:bg-purple-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {pending === 'flow' ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <WalletIcon className="h-4 w-4" />}
                        {pending === 'flow' ? 'Waiting for wallet signature…' : `Sign with ${shortFlowAddress(flowUser?.addr)}`}
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={handleConnectWallet}
                          disabled={busy}
                          className="mt-3 w-full flex items-center justify-center gap-2 rounded-lg bg-purple-600 hover:bg-purple-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <WalletIcon className="h-4 w-4" />
                          Step 1: connect Flow wallet
                        </button>
                        <p className="mt-1.5 text-xs text-gray-500 text-center">
                          Step 2, signing the message, appears here once the wallet is connected.
                          {pubkey && ' Your current Nostr session will end.'}
                        </p>
                      </>
                    )}
                  </div>

                  {otherOptionsBlocked && (
                    <div className="flex items-start gap-2 rounded-lg bg-gray-900/60 border border-gray-700 px-3 py-2.5 text-xs text-gray-400">
                      <InformationCircleIcon className="h-4 w-4 flex-shrink-0 text-gray-500 mt-0.5" />
                      <span>
                        The two options below are off while a Flow wallet is connected: KintaGen keeps one identity per wallet
                        so your projects, logs and encrypted files stay together. To use them, disconnect the wallet in the sidebar first.
                      </span>
                    </div>
                  )}

                  {/* Option 2: NIP-07 extension */}
                  <div className={`rounded-xl border border-gray-700 bg-gray-900/40 p-4 ${otherOptionsBlocked ? 'opacity-60' : ''}`}>
                    <div className="flex items-center gap-2 mb-1">
                      <PuzzlePieceIcon className="h-5 w-5 text-blue-300" />
                      <h4 className="font-semibold text-white">Use a Nostr browser extension</h4>
                    </div>
                    <p className="text-sm text-gray-300 leading-relaxed">
                      For people who already use Nostr (NIP-07 extensions such as Alby or nos2x). Your private key stays
                      in the extension; KintaGen only asks it to sign.
                    </p>
                    <p className="mt-1 text-xs text-gray-400">
                      Works for feedback, browsing and sending data requests. Encrypting or decrypting files and logging to projects need the Flow wallet option.
                    </p>
                    {hasExtension ? (
                      <button
                        onClick={() => run('extension', connectWithExtension)}
                        disabled={busy || otherOptionsBlocked}
                        className="mt-3 w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-blue-600"
                      >
                        {pending === 'extension' ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <PuzzlePieceIcon className="h-4 w-4" />}
                        {pending === 'extension' ? 'Waiting for extension…' : 'Connect extension'}
                      </button>
                    ) : (
                      <div className="mt-3 rounded-lg border border-dashed border-gray-600 px-3 py-2.5 text-xs text-gray-400">
                        No Nostr extension detected in this browser. Install one, then reload this page:{' '}
                        <a href="https://getalby.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-blue-400 hover:text-blue-300">
                          Alby <ArrowTopRightOnSquareIcon className="h-3 w-3" />
                        </a>{' '}
                        or{' '}
                        <a href="https://github.com/fiatjaf/nos2x" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-blue-400 hover:text-blue-300">
                          nos2x <ArrowTopRightOnSquareIcon className="h-3 w-3" />
                        </a>
                      </div>
                    )}
                  </div>

                  {/* Option 3: temporary key / saved key */}
                  <div className={`rounded-xl border border-gray-700 bg-gray-900/40 p-4 ${otherOptionsBlocked ? 'opacity-60' : ''}`}>
                    <div className="flex items-center gap-2 mb-1">
                      <KeyIcon className="h-5 w-5 text-green-300" />
                      <h4 className="font-semibold text-white">Create a temporary key</h4>
                    </div>
                    <p className="text-sm text-gray-300 leading-relaxed">
                      A new key made in this browser tab, good for trying the feedback chat.
                    </p>
                    <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-300/90">
                      <ExclamationTriangleIcon className="h-4 w-4 flex-shrink-0" />
                      It is kept only in memory and lost when you reload or close the tab, unless you save the private key (nsec) we show you afterwards.
                    </p>
                    <button
                      onClick={() => run('generate', generateAndConnectKeys)}
                      disabled={busy || otherOptionsBlocked}
                      className="mt-3 w-full flex items-center justify-center gap-2 rounded-lg bg-green-700 hover:bg-green-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-green-700"
                    >
                      {pending === 'generate' ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <KeyIcon className="h-4 w-4" />}
                      {pending === 'generate' ? 'Creating…' : 'Create temporary key'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowImport(v => !v)}
                      disabled={otherOptionsBlocked}
                      className="mt-3 text-xs text-gray-400 hover:text-gray-200 underline disabled:no-underline disabled:cursor-not-allowed"
                    >
                      {showImport ? 'Hide' : 'I saved a key before (nsec)'}
                    </button>
                    {showImport && !otherOptionsBlocked && (
                      <form onSubmit={handleImport} className="mt-2 space-y-2">
                        <input
                          type="password"
                          autoComplete="off"
                          spellCheck={false}
                          value={secretInput}
                          onChange={(e) => setSecretInput(e.target.value)}
                          placeholder="nsec1…"
                          className="w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2 font-mono text-sm text-white focus:border-purple-500 focus:outline-none"
                        />
                        <p className="text-[11px] text-gray-500">
                          The key stays in this tab's memory and is never sent to KintaGen or anyone else. If you use Nostr regularly, an extension is safer than pasting keys.
                        </p>
                        <button
                          type="submit"
                          disabled={busy || !secretInput.trim()}
                          className="w-full flex items-center justify-center gap-2 rounded-lg bg-gray-700 hover:bg-gray-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {pending === 'import' ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <KeyIcon className="h-4 w-4" />}
                          Use this key
                        </button>
                      </form>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-gray-700 flex items-center justify-between text-xs text-gray-500">
                  <span>No identity? You can still browse projects and run demo analyses.</span>
                  <Link to="/how-it-works#nostr" onClick={onClose} className="flex-shrink-0 ml-3 text-purple-400 hover:text-purple-300 font-medium">
                    How KintaGen uses Nostr
                  </Link>
                </div>
              </Dialog.Panel>
            </Transition.Child>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
};

export default NostrLoginModal;
