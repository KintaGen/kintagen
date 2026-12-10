import React from 'react';
import { ShieldCheckIcon } from '@heroicons/react/24/solid';
import InfoPopover from './InfoPopover';

interface Props {
    visible: boolean;
    checked: boolean;
    onChange: (checked: boolean) => void;
    hasIdentity: boolean;
    label?: string;
}

export const SecureModeBanner: React.FC<Props> = ({ 
    visible, checked, onChange, hasIdentity, 
    label = "Secure Mode: Encrypt raw data and link to your Nostr App Profile." 
}) => {
    if (!visible) return null;

    return (
        <div className="mb-4 flex items-center gap-3 bg-blue-900/20 border border-blue-800 p-3 rounded-lg animate-fade-in-up">
            <ShieldCheckIcon className={`h-5 w-5 ${hasIdentity ? 'text-green-400' : 'text-gray-400'}`} />
            <div className="flex-1">
                <p className="text-sm text-gray-200">
                    <strong>{label}</strong>
                    {!hasIdentity && (
                        <span className="text-xs text-blue-300 block">
                            Your Flow wallet will ask you to sign a message once, to unlock your Nostr key. No transaction, no fee.
                        </span>
                    )}
                </p>
            </div>
            <InfoPopover title="What Secure Mode does">
                <p>When you log the result, your browser encrypts the raw input file with a key derived from your Nostr key (NIP-44 key agreement + AES-GCM) and uploads only the encrypted file to IPFS.</p>
                <p>A public Nostr record under your key lists which projects have encrypted files and where they are (not their contents), so they show up in My Profile → Secure Logs. Other researchers can request access; you decide whether to share.</p>
                <p>Off: only the input's hash goes into the log; the raw file is not kept on IPFS.</p>
            </InfoPopover>
            <div className="flex items-center">
                <input 
                    type="checkbox" 
                    checked={checked} 
                    onChange={(e) => onChange(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-600 bg-gray-700 text-purple-600 focus:ring-purple-500 cursor-pointer"
                />
            </div>
        </div>
    );
};