import React, { useState, useEffect, useRef } from 'react';
import { Helmet } from 'react-helmet-async';
import { usePageTitle } from '../hooks/usePageTitle';
import { useNostr, FEEDBACK_GROUP_CHAT_ID } from '../contexts/NostrContext';
import { PaperAirplaneIcon } from '@heroicons/react/24/solid';
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { Link } from 'react-router-dom';
import NostrEphemeralKeyInfo from '../components/feedback/NostrEphemeralKeyInfo'; // Your specific ephemeral key info component
import PageHeader from '../components/PageHeader';
import InfoPopover from '../components/InfoPopover';
import { shortNpub, DEFAULT_AVATAR, fallbackToDefaultAvatar } from '../components/nostr/identity';
import RelayStatus from '../components/nostr/RelayStatus';
import { RelaysUnreachable, PublishSummary } from '../components/nostr/RelayNotice';
import type { PublishReport } from '../contexts/NostrContext';

// After this long without any answer from the relays, tell the user instead of spinning forever.
const RELAY_SLOW_MS = 10000;

const FeedbackPage: React.FC = () => {
  usePageTitle('Feedback & Suggestions - KintaGen');

  const {
    pubkey: currentUserPubkey,
    privKey: currentUserPrivKey, // Access privKey from context
    isLoading: isNostrConnecting,
    feedbackMessages,
    isLoadingFeedbackMessages,
    feedbackStatus,
    refreshFeedback,
    sendFeedback,
    getNostrTime,
    getProfileForMessage,
    openNostrLoginModal,
    loginMethod,
  } = useNostr();

  const [feedbackText, setFeedbackText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendReport, setSendReport] = useState<PublishReport | null>(null);

  // Show the key backup/reuse help when the identity is a freshly generated key.
  const isEphemeralLogin = loginMethod === 'generated';
  const [relaysSlow, setRelaysSlow] = useState(false);

  useEffect(() => {
    if (!isLoadingFeedbackMessages) {
      setRelaysSlow(false);
      return;
    }
    const timer = setTimeout(() => setRelaysSlow(true), RELAY_SLOW_MS);
    return () => clearTimeout(timer);
  }, [isLoadingFeedbackMessages]);


  const messagesBoxRef = useRef<HTMLDivElement>(null);
  // Scroll the message box (not the whole page) to the newest message.
  useEffect(() => {
    const box = messagesBoxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [feedbackMessages, isLoadingFeedbackMessages]);


  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackText.trim()) return;

    if (!currentUserPubkey) {
      setSendError("Please log in to Nostr to send feedback.");
      openNostrLoginModal();
      return;
    }

    setIsSending(true);
    setSendError(null);
    setSendReport(null);

    try {
      setSendReport(await sendFeedback(feedbackText, FEEDBACK_GROUP_CHAT_ID));
      setFeedbackText('');
    } catch (err: any) {
      console.error("Failed to publish feedback:", err);
      setSendError(err.message || "Failed to send feedback. Please try again.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      <Helmet>
        <title>Feedback & Suggestions - KintaGen</title>
        <meta name="description" content="Share your feedback and suggestions for the KintaGen app." />
      </Helmet>

      <div className="max-w-3xl mx-auto p-4 md:p-8 text-white">
        <PageHeader
          title="Feedback & Suggestions"
          subtitle="Report bugs, ask questions or suggest features. Messages are public: anyone can read them."
          info={
            <InfoPopover title="How the feedback chat works" align="center">
              <p>This is a public group chat on Nostr. Each message is signed with your Nostr key and sent to several public relays, so it stays readable even outside KintaGen.</p>
              <p>You need a Nostr identity to post. Any login method works; a temporary key is fine for a quick message.</p>
            </InfoPopover>
          }
        />

        <div className="bg-gray-800 rounded-lg shadow-xl border border-gray-700 p-4 mb-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-gray-700 pb-3">
            <h2 className="text-xl font-semibold">Community Feedback</h2>
            <RelayStatus onRetry={refreshFeedback} />
          </div>

          <div ref={messagesBoxRef} className="messages-container h-96 overflow-y-auto pr-2 mb-4 custom-scrollbar">
            {isLoadingFeedbackMessages && !relaysSlow && (
              <div className="text-center text-gray-400 py-8">Loading messages from Nostr relays…</div>
            )}
            {isLoadingFeedbackMessages && relaysSlow && (
              <div className="mx-auto my-8 max-w-md flex items-start gap-2 rounded-lg border border-amber-700/50 bg-amber-900/20 p-3 text-sm text-amber-200">
                <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" />
                <span>The Nostr relays haven't answered yet. They may be slow or blocked on your network. Messages will appear here as soon as a relay responds; reloading the page can also help.</span>
              </div>
            )}
            {!isLoadingFeedbackMessages && feedbackMessages.length === 0 && feedbackStatus.state === 'unreachable' && (
              <div className="my-6"><RelaysUnreachable what="the feedback messages" onRetry={refreshFeedback} /></div>
            )}
            {!isLoadingFeedbackMessages && feedbackMessages.length === 0 && feedbackStatus.state !== 'unreachable' && (
              <div className="text-center text-gray-500 py-8">No feedback yet. Be the first!</div>
            )}
            {!isLoadingFeedbackMessages && feedbackMessages.map((msg) => {
              const senderProfile = getProfileForMessage(msg.pubkey);
              const isCurrentUser = currentUserPubkey === msg.pubkey;

              return (
                <div key={msg.id} className={`flex items-start gap-3 mb-4 ${isCurrentUser ? 'justify-end' : ''}`}>
                  {!isCurrentUser && (
                    <Link to={`/profile/${msg.pubkey}`} className="block flex-shrink-0">
                      <img
                        src={senderProfile?.picture || DEFAULT_AVATAR}
                        alt={senderProfile?.name || "Anonymous"}
                        className="w-10 h-10 rounded-full object-cover border border-purple-500"
                        onError={fallbackToDefaultAvatar}
                      />
                    </Link>
                  )}
                  <div className={`flex min-w-0 flex-col max-w-[75%] ${isCurrentUser ? 'items-end' : 'items-start'}`}>
                    <div className="flex min-w-0 max-w-full items-baseline gap-2 mb-1">
                      <span className={`truncate font-semibold ${isCurrentUser ? 'text-purple-300' : 'text-cyan-300'}`}>
                        {senderProfile?.name || shortNpub(msg.pubkey)}
                      </span>
                      <span className="flex-shrink-0 text-xs text-gray-500" title={new Date(msg.created_at * 1000).toLocaleString()}>{getNostrTime(msg.created_at)}</span>
                    </div>
                    <div className={`max-w-full p-3 rounded-lg ${isCurrentUser ? 'bg-purple-700' : 'bg-gray-700'} text-white whitespace-pre-wrap break-words [overflow-wrap:anywhere]`}>
                      {msg.content}
                    </div>
                  </div>
                  {isCurrentUser && (
                    <Link to={`/profile/${msg.pubkey}`} className="block flex-shrink-0">
                      <img
                        src={senderProfile?.picture || DEFAULT_AVATAR}
                        alt={senderProfile?.name || "Anonymous"}
                        className="w-10 h-10 rounded-full object-cover border border-purple-500"
                        onError={fallbackToDefaultAvatar}
                      />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>


          <form onSubmit={handleSubmitFeedback} className="flex flex-col gap-2 sm:flex-row">
            <textarea
              className="min-w-0 flex-grow p-3 rounded-lg bg-gray-700 border border-gray-600 focus:border-purple-500 focus:ring focus:ring-purple-500 focus:ring-opacity-50 text-white placeholder-gray-400 resize-none h-24"
              placeholder={currentUserPubkey ? "Type your feedback here (public)..." : "Connect a Nostr identity to post..."}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              disabled={isSending || !currentUserPubkey || isNostrConnecting}
            ></textarea>
            <button
              type="submit"
              className="px-6 py-3 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg flex items-center justify-center transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={isSending || !feedbackText.trim() || !currentUserPubkey || isNostrConnecting}
            >
              {isSending ? (
                <span className="animate-pulse">Sending...</span>
              ) : (
                <>
                  <PaperAirplaneIcon className="h-5 w-5 mr-2" />
                  Send
                </>
              )}
            </button>
          </form>
          {sendError && (
            <p className="text-red-400 text-sm mt-3 text-center break-words">{sendError}</p>
          )}
          {sendReport && <PublishSummary report={sendReport} className="mt-2 text-center" />}
          {!currentUserPubkey && (
             <p className="text-gray-400 text-sm mt-3 text-center">
                Reading is open to everyone. To post, connect a Nostr identity (any method works).
                <button
                    onClick={openNostrLoginModal}
                    className="ml-2 text-purple-400 hover:underline font-medium"
                    disabled={isNostrConnecting}
                >
                    Connect
                </button>
             </p>
          )}
          {currentUserPubkey && (
            <p className="text-gray-500 text-xs mt-3 text-center">
              Posting as <span className="font-mono">{shortNpub(currentUserPubkey)}</span>
            </p>
          )}
        </div>

        {/* --- CONDITIONAL RENDERING OF EPHEMERAL KEY INFO --- */}
        {/* Only show if the user logged in specifically by generating new keys AND we have the private key */}
        {isEphemeralLogin && currentUserPubkey && currentUserPrivKey && (
          <div className="mt-8"> {/* Added div for consistent styling margin-top */}
            <NostrEphemeralKeyInfo 
                pubkey={currentUserPubkey} 
                privKey={currentUserPrivKey} 
            />
          </div>
        )}
      </div>

    </>
  );
};

export default FeedbackPage;
