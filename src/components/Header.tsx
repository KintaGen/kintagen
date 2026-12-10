import { Bars3Icon } from '@heroicons/react/24/outline';
import { useNostr } from '../contexts/NostrContext';
import { shortNpub } from './nostr/identity';

// Mobile-only top bar. The full identity panel lives in the sidebar; this shows the Nostr status at a glance.
const Header = ({ toggleSidebar }: { toggleSidebar: () => void }) => {
  const { pubkey, openNostrLoginModal } = useNostr();

  return (
    <header className="bg-gray-900/95 backdrop-blur border-b border-gray-700/50 px-4 py-3 md:hidden flex items-center justify-between sticky top-0 z-20">
      <div className="flex items-center gap-3">
        {/* Brand icon */}
        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-purple-500 to-cyan-500 flex items-center justify-center shadow-glow-purple flex-shrink-0">
          <span className="text-white font-black text-xs">K</span>
        </div>
        <h1 className="text-base font-bold gradient-text">KintaGen</h1>
      </div>
      <div className="flex items-center gap-2">
        <button
          onClick={openNostrLoginModal}
          className="flex items-center gap-1.5 rounded-full border border-gray-700 bg-gray-800/80 px-2.5 py-1 text-[11px] text-gray-300 hover:text-white"
          title={pubkey ? 'Nostr identity connected' : 'Connect a Nostr identity'}
        >
          <span className={`h-2 w-2 rounded-full ${pubkey ? 'bg-green-400' : 'bg-gray-500'}`} aria-hidden="true" />
          {pubkey ? <span className="font-mono">{shortNpub(pubkey)}</span> : 'Nostr: off'}
        </button>
        <button
          onClick={toggleSidebar}
          className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
          aria-label="Open menu"
        >
          <Bars3Icon className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
};

export default Header;
