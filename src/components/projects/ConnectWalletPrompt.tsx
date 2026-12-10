import { Link } from 'react-router-dom';
import { useFlowCurrentUser } from '@onflow/react-sdk';
import { WalletIcon } from '@heroicons/react/24/solid';
import { useNostr } from '../../contexts/NostrContext'; // Import useNostr

const ConnectWalletPrompt = () => {
  const { authenticate } = useFlowCurrentUser();
  const { logoutNostr } = useNostr(); // Get logoutNostr from context

  const handleConnectFlowWallet = async () => {
    // Before authenticating with Flow, log out any existing Nostr session
    await logoutNostr();
    // Then proceed with Flow authentication
    authenticate();
  };

  return (
    <div className="bg-gray-800 p-8 rounded-lg shadow-lg mb-10 text-center">
      <h2 className="text-xl font-semibold mb-3">Connect a Flow wallet to create projects</h2>
      <p className="text-gray-400 mb-6 max-w-xl mx-auto text-sm leading-relaxed">
        Each project is an NFT on the Flow blockchain (testnet) that works as a permanent logbook. Your wallet owns it and
        signs every entry you add.
      </p>
      <button
        onClick={handleConnectFlowWallet} // Use the new handler
        className="inline-flex items-center justify-center bg-purple-600 text-white font-bold py-3 px-8 rounded-lg hover:bg-purple-500 transition-transform hover:scale-105"
      >
        <WalletIcon className="h-5 w-5 mr-2" />
        Connect Flow Wallet
      </button>
      <p className="mt-4 text-xs text-gray-500">
        Just exploring? You can browse all projects below and{' '}
        <Link to="/analysis" className="text-purple-400 hover:text-purple-300">run a demo analysis</Link> without a wallet.
      </p>
    </div>
  );
};

export default ConnectWalletPrompt;