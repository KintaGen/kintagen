// src/hooks/useSecureLog.tsx
import { useState, useEffect } from 'react';
import { useNostr, RelaysUnreachableError } from '../contexts/NostrContext';
import { useLighthouse } from './useLighthouse';
import { encryptLargeFile, decryptLargeFile } from '../utils/encryption';
import { fetchIpfsData } from '../utils/ipfsHelpers';
import * as nip44 from 'nostr-tools/nip44';
import { finalizeEvent } from 'nostr-tools/pure';

const KINTAGEN_APP_DATA_TAG = 'kintagen_science_data';

export interface SecureDataMeta {
    ipfs_cid: string;
    nostr_event_id: string;
    nostr_pubkey: string;
    encryption_algo: string;
    storage_type: string;
    type?: 'ld50' | 'gcms';
    project?: string;
    nft_id?: string;
    timestamp?: string;
    inputHash?: string;
}

export interface StoredSecureData {
    [inputHash: string]: {
        type: 'ld50' | 'gcms';
        project: string;
        nft_id: string;
        ipfs_cid: string;
        timestamp: string;
        algo: 'aes-gcm-nip44';
    };
}

export const useSecureLog = (hasInputData: boolean) => {
    const { pubkey, privKey, pool, RELAYS, sendEncryptedDM } = useNostr();
    const { uploadFile } = useLighthouse();
    const [includeSecureData, setIncludeSecureData] = useState(true);

    useEffect(() => {
        if (pubkey && privKey) setIncludeSecureData(true);
    }, [pubkey, privKey]);

    const processSecureLog = async (
        dataBuffer: ArrayBuffer,
        inputHash: string,
        project: { name: string; nft_id: string },
        dataType: 'ld50' | 'gcms'
    ): Promise<SecureDataMeta | null> => {

        if (!includeSecureData || !hasInputData) return null;

        let userPubkey = pubkey;
        let userPrivKey = privKey;

        if (!userPubkey || !userPrivKey) {
            console.warn("User not logged in or private key not available for secure logging.");
            return null;
        }

        // 1. Read the current index first. It is one replaceable event, so publishing without the
        //    existing entries would drop them; if no relay answers we stop before uploading anything.
        let currentData: StoredSecureData = {};
        const existing = await pool.query(RELAYS, {
            kinds: [30078],
            authors: [userPubkey],
            '#d': [KINTAGEN_APP_DATA_TAG]
        }, { maxWait: 8000 });
        if (existing.answered.length === 0 && existing.events.length === 0) {
            throw new Error("No Nostr relay answered, so your Secure Mode index could not be updated safely. Try again in a moment.");
        }
        // Merge every copy found (oldest first) so an entry kept by only one relay is not lost.
        for (const ev of existing.events.sort((a, b) => a.created_at - b.created_at)) {
            try {
                currentData = { ...currentData, ...(JSON.parse(ev.content) as StoredSecureData) };
            } catch {
                console.warn("Skipping an unreadable Secure Mode index event.");
            }
        }

        // 2. Encrypt with owner's key
        const ownerConversationKey = nip44.v2.utils.getConversationKey(userPrivKey, userPubkey);
        const encryptedBlob = await encryptLargeFile(dataBuffer, ownerConversationKey);

        // 3. Upload to IPFS
        const encFile = new File([encryptedBlob], `${dataType}_data_${inputHash.substring(0, 6)}.enc`);
        const encCid = await uploadFile(encFile);

        if (!encCid) throw new Error("Failed to upload encrypted data to IPFS");

        // 4. Update Nostr App Data (Kind 30078)
        currentData[inputHash] = {
            type: dataType,
            project: project.name,
            nft_id: project.nft_id,
            ipfs_cid: encCid,
            timestamp: new Date().toISOString(),
            algo: 'aes-gcm-nip44'
        };

        const eventTemplate = {
            kind: 30078,
            created_at: Math.floor(Date.now() / 1000),
            tags: [['d', KINTAGEN_APP_DATA_TAG], ['t', 'scientific-data']],
            content: JSON.stringify(currentData)
        };

        const signedEvent = finalizeEvent(eventTemplate, userPrivKey);
        await pool.publishWithReport(RELAYS, signedEvent);

        return {
            ipfs_cid: encCid,
            nostr_event_id: signedEvent.id,
            nostr_pubkey: userPubkey,
            encryption_algo: "aes-gcm-nip44",
            storage_type: "kind:30078",
            type: dataType,
            project: project.name,
            nft_id: project.nft_id,
            timestamp: new Date().toISOString(),
            inputHash: inputHash
        };
    };

    const getAllSecureDataForPubkey = async (targetPubkey: string): Promise<SecureDataMeta[]> => {
        if (!targetPubkey) {
            console.error("No public key provided to retrieve secure data.");
            return [];
        }

        const allSecureData: SecureDataMeta[] = [];
        const report = await pool.query(RELAYS, {
            kinds: [30078],
            authors: [targetPubkey],
            '#d': [KINTAGEN_APP_DATA_TAG]
        }, { maxWait: 7000 });
        if (report.answered.length === 0 && report.events.length === 0) throw new RelaysUnreachableError();
        const events = report.events;
        if (events.length === 0) return [];

        // Merge every copy (oldest first): relays may hold different versions of the index.
        events.sort((a, b) => a.created_at - b.created_at);
        let aggregatedData: StoredSecureData = {};
        for (const event of events) {
            try {
                aggregatedData = { ...aggregatedData, ...(JSON.parse(event.content) as StoredSecureData) };
            } catch {
                console.warn(`Skipping unreadable Secure Mode index event ${event.id}.`);
            }
        }
        const newestId = events[events.length - 1]?.id || 'N/A';

        for (const inputHash in aggregatedData) {
            const dataEntry = aggregatedData[inputHash];
            if (!dataEntry || typeof dataEntry !== 'object' || typeof dataEntry.ipfs_cid !== 'string') continue;
            allSecureData.push({
                ipfs_cid: dataEntry.ipfs_cid,
                nostr_event_id: newestId,
                nostr_pubkey: targetPubkey,
                encryption_algo: dataEntry.algo,
                storage_type: "kind:30078",
                type: dataEntry.type,
                project: dataEntry.project,
                nft_id: dataEntry.nft_id,
                timestamp: dataEntry.timestamp,
                inputHash: inputHash
            });
        }
        allSecureData.sort((x, y) => (y.timestamp ?? '').localeCompare(x.timestamp ?? ''));

        return allSecureData;
    };

    /**
     * Handles the sharing of secure data with a recipient.
     * @param originalCid The IPFS CID of the original encrypted data.
     * @param recipientPubkey The Nostr public key of the user to share the data with.
     * @param fileName The original filename or a descriptive name for the re-encrypted file.
     * @returns The IPFS CID of the newly encrypted file and the Nostr event ID of the DM, or null if failure.
     */
    const shareSecureData = async (
        originalCid: string,
        recipientPubkey: string,
        fileName: string = "shared_data.enc"
    ): Promise<{ sharedCid: string; dmEventId: string } | null> => {
        if (!pubkey || !privKey) {
            console.error("Owner not logged in or private key not available to share data.");
            throw new Error("You must be logged in with your private key to share data.");
        }
        if (pubkey === recipientPubkey) {
            throw new Error("Cannot share data with yourself directly via this method.");
        }

        try {
            console.log(`🔑 Decrypting data from original CID: ${originalCid}`);
            // 1. Fetch original encrypted data from IPFS
            const encryptedDataBuffer = await fetchIpfsData(originalCid);

            // 2. Decrypt the data using the owner's keys (owner -> owner conversation key)
            const ownerConversationKey = nip44.v2.utils.getConversationKey(privKey, pubkey);
            const decryptedDataBuffer = await decryptLargeFile(encryptedDataBuffer, ownerConversationKey);
            console.log("🔓 Data decrypted successfully.");

            // 3. Re-encrypt the decrypted data using owner's privKey and recipient's pubkey
            console.log(`🔒 Re-encrypting data for recipient: ${recipientPubkey}`);
            const recipientConversationKey = nip44.v2.utils.getConversationKey(privKey, recipientPubkey);
            const reEncryptedBlob = await encryptLargeFile(decryptedDataBuffer, recipientConversationKey);
            console.log("✨ Data re-encrypted for recipient.");

            // 4. Upload the newly encrypted data to IPFS
            const reEncryptedFile = new File([reEncryptedBlob], fileName);
            const sharedCid = await uploadFile(reEncryptedFile);

            if (!sharedCid) {
                throw new Error("Failed to upload re-encrypted data to IPFS.");
            }
            console.log(`⬆️ Re-encrypted data uploaded to new CID: ${sharedCid}`);

            // 5. Send an encrypted Nostr DM to the recipient
            const dmMessage = `Here is the secure data you requested. You can access it via IPFS CID: ${sharedCid}`;
            const dmEventId = await sendEncryptedDM(recipientPubkey, dmMessage, sharedCid, true, originalCid);

            if (!dmEventId) {
                throw new Error("Failed to send encrypted DM to recipient.");
            }
            console.log(`✉️ Encrypted DM sent to ${recipientPubkey} with event ID: ${dmEventId}`);

            return { sharedCid, dmEventId };

        } catch (error) {
            console.error("Error sharing secure data:", error);
            throw error;
        }
    };

    /**
     * Decrypts shared data received from another user and allows downloading it.
     * @param cid The IPFS CID of the encrypted shared data.
     * @param senderPubkey The public key of the user who shared the data with us.
     * @param suggestedFileName A suggested filename for the downloaded file.
     * @returns Promise that resolves when the file is downloaded, or rejects on error.
     */
    const decryptAndDownloadSharedData = async (
        cid: string,
        senderPubkey: string,
        suggestedFileName: string = "kintagen_shared_data.zip"
    ): Promise<void> => {
        if (!pubkey || !privKey) {
            console.error("User not logged in or private key not available to decrypt data.");
            throw new Error("You must be logged in with your private key to decrypt data.");
        }
        if (pubkey === senderPubkey) {
            console.warn("Attempting to decrypt data sent by self. This method expects data shared by another party.");
            // Potentially handle this case differently or still allow if it was re-encrypted for self.
        }

        try {
            console.log(`⬇️ Fetching encrypted shared data from CID: ${cid}`);
            // 1. Fetch the encrypted data from IPFS
            const encryptedDataBuffer = await fetchIpfsData(cid);

            console.log(`🔑 Decrypting shared data using conversation key with ${senderPubkey}`);
            // 2. Decrypt the data using our private key and the sender's public key
            // This is the conversation key used to decrypt messages *from* the sender.
            const conversationKey = nip44.v2.utils.getConversationKey(privKey, senderPubkey);
            const decryptedDataBuffer = await decryptLargeFile(encryptedDataBuffer, conversationKey);
            console.log("🔓 Shared data decrypted successfully.");

            // 3. Package decrypted bytes into a zip so downloaded files are easier to manage.
            const { default: JSZip } = await import('jszip');
            const normalizedName = (suggestedFileName || 'kintagen_shared_data.zip').trim();
            const baseName = normalizedName.replace(/\.zip$/i, '').replace(/\.[a-z0-9]{1,8}$/i, '') || 'kintagen_shared_data';
            const zipFileName = normalizedName.toLowerCase().endsWith('.zip') ? normalizedName : `${baseName}.zip`;
            const innerFileName = `${baseName}.bin`;

            const zip = new JSZip();
            zip.file(innerFileName, decryptedDataBuffer);
            zip.file('metadata.json', JSON.stringify({
                source_cid: cid,
                sender_pubkey: senderPubkey,
                downloaded_at: new Date().toISOString(),
                encryption: 'aes-gcm-nip44',
            }, null, 2));
            const zipBlob = await zip.generateAsync({ type: 'blob' });

            // 4. Create a download link and trigger the download
            const url = URL.createObjectURL(zipBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = zipFileName;
            document.body.appendChild(a); // Append to body to make it clickable
            a.click(); // Programmatically click the link to trigger download
            document.body.removeChild(a); // Clean up the DOM
            URL.revokeObjectURL(url); // Revoke the object URL to free up memory

            console.log(`✅ Decrypted data downloaded as ${zipFileName}`);

        } catch (error) {
            console.error("Error decrypting and downloading shared data:", error);
            throw error; // Re-throw to be handled by the calling component
        }
    };


    /**
     * Returns a Map from ipfs_cid → SecureDataMeta for any pubkey.
     * Useful for looking up which project/NFT a given CID belongs to.
     */
    const getSecureDataByCid = async (targetPubkey: string): Promise<Map<string, SecureDataMeta>> => {
        const map = new Map<string, SecureDataMeta>();
        if (!targetPubkey) return map;
        const all = await getAllSecureDataForPubkey(targetPubkey);
        for (const entry of all) {
            if (entry.ipfs_cid) map.set(entry.ipfs_cid, entry);
        }
        return map;
    };

    return {

        includeSecureData,
        setIncludeSecureData,
        processSecureLog,
        getAllSecureDataForPubkey,
        getSecureDataByCid,
        shareSecureData,
        decryptAndDownloadSharedData,
        hasNostrIdentity: !!pubkey
    };
};
