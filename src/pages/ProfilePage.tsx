// pages/ProfilePage.tsx
import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useNostr, type NostrLink, type PublishReport } from '../contexts/NostrContext';
import { useFlowCurrentUser } from '@onflow/react-sdk';
import { Link } from 'react-router-dom';
import {
    ArrowPathIcon,
    PencilSquareIcon,
    CheckCircleIcon,
    PlusIcon,
    TrashIcon,
    LinkIcon,
    ArrowTopRightOnSquareIcon,
    WalletIcon,
    ShareIcon,
    EnvelopeIcon,
    LockClosedIcon,
    ExclamationTriangleIcon
} from '@heroicons/react/24/solid';
import { Helmet } from 'react-helmet-async';
import { usePageTitle } from '../hooks/usePageTitle';
import NostrInfo from '../components/profile/NostrInfo';
import ProjectGrid from '../components/projects/ProjectGrid';
import { useNftsByOwner } from '../flow/kintagen-nft';
import DataSharingPanel from '../components/profile/DataSharingPanel';
import CopyValue from '../components/nostr/CopyValue';
import RelayStatus from '../components/nostr/RelayStatus';
import { RelaysUnreachable, PublishSummary } from '../components/nostr/RelayNotice';
import ConnectWalletPrompt from '../components/projects/ConnectWalletPrompt';
import SecureDataLogs from '../components/profile/SecureDataLogs';
import InfoPopover from '../components/InfoPopover';
import { DEFAULT_AVATAR, fallbackToDefaultAvatar, LOGIN_METHOD_LABEL, LOGIN_METHOD_NOTE, shortNpub, toNpub } from '../components/nostr/identity';
import { safeHttpUrl } from '../components/nostr/profileParse';

type ProfileTab = 'profile' | 'nfts' | 'sharing' | 'secure-logs';
const TAB_IDS: ProfileTab[] = ['profile', 'nfts', 'sharing', 'secure-logs'];

// One line per tab so it is clear what each one is for.
const TAB_HINTS: Record<ProfileTab, string> = {
    profile: 'Your public Nostr profile. Saving publishes a signed update to public relays; other Nostr apps can show it too.',
    nfts: 'Project NFTs (logbooks) owned by your connected Flow wallet.',
    sharing: 'Requests for your encrypted data, the requests you sent, and data others shared with you.',
    'secure-logs': 'Raw data you encrypted with Secure Mode. Files sit on IPFS, encrypted; only your key can open them.',
};

const ProfilePage: React.FC = () => {
    usePageTitle('My Profile - KintaGen');

    const { user: flowUser } = useFlowCurrentUser();
    const {
        pubkey,
        privKey,
        profile,
        profileStatus,
        refreshProfile,
        encryptedMessages,
        connectWithFlow,
        updateProfile,
        isLoading: isNostrLoading,
        connectError,
        loginMethod,
        openNostrLoginModal
    } = useNostr();

    // The tab is kept in the URL (e.g. #/my-profile?tab=sharing) so it can be linked to.
    const [searchParams, setSearchParams] = useSearchParams();
    const tabParam = searchParams.get('tab') as ProfileTab | null;
    const activeTab: ProfileTab = tabParam && TAB_IDS.includes(tabParam) ? tabParam : 'profile';
    const setActiveTab = (tab: ProfileTab) => setSearchParams(tab === 'profile' ? {} : { tab }, { replace: true });
    const [saveReport, setSaveReport] = useState<PublishReport | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [isEditing, setIsEditing] = useState(false);
    const [name, setName] = useState('');
    const [about, setAbout] = useState('');
    const [flowWalletAddress, setFlowWalletAddress] = useState('');
    const [picture, setPicture] = useState('');
    const [links, setLinks] = useState<NostrLink[]>([]);
    const [isSaving, setIsSaving] = useState(false);

    const { ownedNfts, isLoading: isLoadingNfts } = useNftsByOwner(flowUser?.addr);

    useEffect(() => {
        if (profile) {
            setName(profile.name || '');
            setAbout(profile.about || '');
            setFlowWalletAddress(profile.flowWalletAddress || flowUser?.addr || '');
            setPicture(profile.picture || '');
            setLinks(profile.links || []);
        } else if (flowUser?.loggedIn) {
            setFlowWalletAddress(flowUser.addr || '');
        }
    }, [profile, flowUser]);

    const addLink = () => setLinks([...links, { title: '', url: '' }]);

    const removeLink = (index: number) => {
        const newLinks = [...links];
        newLinks.splice(index, 1);
        setLinks(newLinks);
    };

    const updateLink = (index: number, field: keyof NostrLink, value: string) => {
        const newLinks = [...links];
        newLinks[index] = { ...newLinks[index], [field]: value };
        setLinks(newLinks);
    };

    const handleSave = async () => {
        if (profileStatus === 'unreachable' && !window.confirm(
            "Your existing profile could not be loaded, so saving now may replace it with only what is in this form. Save anyway?"
        )) return;
        setIsSaving(true);
        setSaveError(null);
        setSaveReport(null);
        try {
            const validLinks = links
                .map(l => ({ title: l.title.trim(), url: l.url.trim() }))
                .filter(l => l.title !== '' && l.url !== '')
                .map(l => ({ ...l, url: /^[a-z]+:\/\//i.test(l.url) ? l.url : `https://${l.url}` }));
            const report = await updateProfile(name, about, validLinks, flowWalletAddress, picture);
            setSaveReport(report);
            setLinks(validLinks);
            setIsEditing(false);
        } catch (err: any) {
            setSaveError(err?.message || 'Could not save your profile: no Nostr relay accepted it.');
        } finally {
            setIsSaving(false);
        }
    };

    const pendingRequests = (() => {
        if (!pubkey) return 0;
        // Requests addressed to me without a later grant from me (cheap count for the tab badge).
        const granted = new Set(encryptedMessages
            .filter(e => e.pubkey === pubkey && e.tags.some(t => t[0] === 'O' && t[1].endsWith('-datasharing')))
            .map(e => `${e.tags.find(t => t[0] === 'p')?.[1]}|${e.tags.find(t => t[0] === 'I')?.[1]}`));
        return new Set(encryptedMessages
            .filter(e => e.pubkey !== pubkey && e.tags.some(t => t[0] === 'O' && t[1].endsWith('-datashare')))
            .map(e => `${e.pubkey}|${e.tags.find(t => t[0] === 'C')?.[1]}`)
            .filter(k => !granted.has(k))).size;
    })();

    const currentProfilePicture = picture || profile?.picture || DEFAULT_AVATAR;


    if (!flowUser?.loggedIn) {
        return (
            <div className="max-w-7xl mx-auto p-4 md:p-8">
                <div className="mb-6">
                    <h1 className="text-3xl font-extrabold gradient-text mb-1">My Profile</h1>
                    <p className="text-gray-500 text-sm max-w-2xl">
                        Your profile links your Nostr identity to your Flow wallet, so other researchers can see who owns which projects.
                        It needs a connected Flow wallet.
                    </p>
                </div>
                {pubkey && (
                    <div className="max-w-2xl mb-6 rounded-lg border border-gray-700 bg-gray-800/60 p-4 text-sm text-gray-300">
                        You're connected to Nostr as <span className="font-mono">{shortNpub(pubkey)}</span>
                        {loginMethod ? ` (${LOGIN_METHOD_LABEL[loginMethod].toLowerCase()})` : ''}. That's enough for feedback,
                        browsing profiles and requesting data. Editing a profile, Secure Mode and opening shared files use the
                        Nostr key derived from a Flow wallet.
                    </div>
                )}
                <div className="mt-6"><ConnectWalletPrompt /></div>
                {pubkey && (
                    <div className="mt-8 max-w-3xl bg-gray-800 p-4 sm:p-6 rounded-xl border border-gray-700/60 shadow-card min-w-0">
                        <DataSharingPanel />
                    </div>
                )}
            </div>
        );
    }

    if (!pubkey) {
        return (
            <div className="max-w-md mx-auto text-center p-8 mt-10">
                <div className="relative overflow-hidden bg-gray-800 border border-gray-700/60 rounded-2xl p-8 shadow-card">
                    <div className="absolute inset-0 bg-gradient-to-br from-purple-900/20 via-transparent to-violet-900/10 pointer-events-none rounded-2xl" />
                    <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 to-violet-500 rounded-t-2xl" />
                    <div className="relative">
                        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-600 to-violet-600 mb-5 shadow-glow-purple">
                            <svg className="h-8 w-8 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
                            </svg>
                        </div>
                        <h1 className="text-2xl font-bold text-white mb-2">Create your research identity</h1>
                        <p className="text-gray-400 mb-4 text-sm leading-relaxed">
                            Your wallet will ask you to sign a short message. It is not a transaction and costs nothing.
                            KintaGen turns the signature into your Nostr key, which signs your profile and encrypts your private data.
                        </p>
                        <p className="text-gray-500 mb-7 text-xs leading-relaxed">
                            The key is never stored. Next time, sign again with the same wallet to get the same identity back.
                        </p>
                        <button
                            onClick={connectWithFlow}
                            disabled={isNostrLoading}
                            className="w-full bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white font-semibold py-3 px-6 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-purple-900/40 transition-all"
                        >
                            {isNostrLoading ? <ArrowPathIcon className="h-5 w-5 animate-spin" /> : null}
                            {isNostrLoading ? 'Waiting for wallet signature…' : 'Sign with my wallet'}
                        </button>
                        {connectError && (
                            <p className="mt-4 flex items-start gap-2 text-left text-sm text-red-300">
                                <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0 text-red-400" />
                                {connectError}
                            </p>
                        )}
                        <button
                            onClick={openNostrLoginModal}
                            className="mt-5 text-xs text-gray-500 hover:text-gray-300 underline"
                        >
                            Compare the ways to connect
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <>
            <Helmet>
                <title>{profile?.name ? `${profile.name}'s Profile` : 'My Profile'} - KintaGen</title>
                <meta name="description" content="Manage your KintaGen Nostr profile and view your minted NFTs." />
            </Helmet>

            {/* ── Gradient Page Banner ── */}
            <div className="relative overflow-hidden -mx-4 md:-mx-8 -mt-4 md:-mt-8 mb-8 px-4 md:px-8 py-8 bg-gradient-to-br from-gray-900 via-purple-950/30 to-gray-900 border-b border-gray-700/40">
                <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute top-0 left-1/4 w-64 h-32 bg-purple-600/10 rounded-full blur-3xl" />
                    <div className="absolute top-0 right-1/4 w-48 h-24 bg-violet-600/10 rounded-full blur-2xl" />
                </div>
                <div className="relative max-w-3xl mx-auto">
                    <div className="flex flex-wrap justify-between items-start gap-3">
                        <div className="min-w-0">
                            <div className="flex items-center">
                                <h1 className="text-3xl font-extrabold gradient-text mb-1">My Profile</h1>
                                <InfoPopover title="Where your profile lives" align="right">
                                    <p>Your profile is a signed Nostr message stored on public relays, not on a KintaGen server. Anyone can read it, and other Nostr apps can show it.</p>
                                    <p>It also records your Flow wallet address, which links you to the projects you own.</p>
                                </InfoPopover>
                            </div>
                            <p className="text-gray-500 text-sm">
                                Your research identity
                                {loginMethod && <> · signed in with {LOGIN_METHOD_LABEL[loginMethod].toLowerCase()}</>}
                            </p>
                            {pubkey && (
                                <CopyValue value={toNpub(pubkey)} head={14} tail={8} label="npub:" className="mt-1 text-xs" tone="text-gray-300" />
                            )}
                        </div>
                        {pubkey && (
                            <div className="flex flex-wrap items-center gap-2">
                                <RelayStatus onRetry={() => void refreshProfile()} />
                                <Link
                                    to={`/profile/${pubkey}`}
                                    className="text-sm text-purple-400 hover:text-purple-300 font-medium flex items-center gap-1.5 bg-purple-900/30 border border-purple-700/40 rounded-lg px-3 py-1.5 transition-colors hover:bg-purple-900/50"
                                >
                                    <ShareIcon className="h-3.5 w-3.5" /> View public profile
                                </Link>
                            </div>
                        )}
                    </div>
                    {loginMethod && <p className="mt-2 text-xs text-gray-500">{LOGIN_METHOD_NOTE[loginMethod]}</p>}
                </div>
            </div>

            <div className="max-w-3xl mx-auto px-4 md:px-8 pb-8">
                {/* ── Tab Navigation ── */}
                <div className="mb-6">
                    <div className="flex gap-1 bg-gray-900/70 p-1 rounded-xl border border-gray-700/50 overflow-x-auto">
                        {([
                            { id: 'profile', label: 'Profile', icon: <PencilSquareIcon className="h-4 w-4" /> },
                            { id: 'nfts', label: `Projects (${ownedNfts.length})`, icon: <WalletIcon className="h-4 w-4" /> },
                            { id: 'sharing', label: pendingRequests ? `Data sharing (${pendingRequests})` : 'Data sharing', icon: <EnvelopeIcon className="h-4 w-4" /> },
                            { id: 'secure-logs', label: 'Secure Logs', icon: <LockClosedIcon className="h-4 w-4" /> },
                        ] as const).map(tab => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`flex items-center gap-1.5 whitespace-nowrap py-2 px-3 rounded-lg text-sm font-medium transition-all duration-200
                                    ${activeTab === tab.id
                                        ? 'bg-gradient-to-r from-purple-600 to-violet-600 text-white shadow-lg shadow-purple-900/30'
                                        : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/60'
                                    }`}
                            >
                                {tab.icon}{tab.label}
                            </button>
                        ))}
                    </div>
                </div>

                <p className="-mt-3 mb-5 text-xs text-gray-500 leading-relaxed">{TAB_HINTS[activeTab]}</p>

                {/* ── Profile Tab ── */}
                {activeTab === 'profile' && profileStatus === 'unreachable' && (
                    <div className="mb-4"><RelaysUnreachable what="your saved profile" onRetry={() => void refreshProfile()} /></div>
                )}
                {activeTab === 'profile' && saveReport && !isEditing && (
                    <div className="mb-4 rounded-lg border border-green-700/40 bg-green-900/20 px-4 py-2 text-sm text-green-200">
                        Profile saved. <PublishSummary report={saveReport} className="inline" />
                    </div>
                )}
                {activeTab === 'profile' && (
                    <div className="bg-gray-800 p-4 sm:p-6 md:p-8 rounded-xl shadow-card border border-gray-700/60 min-w-0">
                        {/* Header */}
                        <div className="flex flex-col sm:flex-row items-start gap-4 sm:gap-6 mb-8 border-b border-gray-700/60 pb-8">
                            <div className="flex-shrink-0 relative">
                                <img
                                    src={currentProfilePicture}
                                    alt={name || 'Nostr User'}
                                    className="h-24 w-24 rounded-full object-cover border-2 border-purple-500 shadow-glow-purple"
                                    onError={fallbackToDefaultAvatar}
                                />
                            </div>
                            <div className="flex-1 w-full min-w-0">
                                <label className="text-xs uppercase tracking-wider text-gray-500 font-bold mb-1 block">Display Name</label>
                                {isEditing ? (
                                    <input
                                        type="text"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        className="text-2xl font-bold bg-gray-900 p-3 rounded-lg border border-gray-600 text-white w-full focus:ring-2 focus:ring-purple-500 outline-none"
                                        placeholder="e.g. Dr. Jane Doe"
                                    />
                                ) : (
                                    <h2 className="text-2xl sm:text-3xl font-bold text-white break-words">
                                        {profileStatus === 'loading' ? <span className="inline-block h-8 w-48 animate-pulse rounded bg-gray-700 align-middle" /> : (profile?.name || 'Anonymous User')}
                                    </h2>
                                )}
                                {isEditing && (
                                    <div className="mt-4">
                                        <label className="text-xs uppercase tracking-wider text-gray-500 font-bold mb-1 block">Picture URL</label>
                                        <input
                                            type="url"
                                            value={picture}
                                            onChange={(e) => setPicture(e.target.value)}
                                            className="w-full bg-gray-900 p-2 rounded-lg border border-gray-600 text-sm text-gray-200 focus:ring-2 focus:ring-purple-500 outline-none font-mono"
                                            placeholder="https://… (a link to an image, e.g. your institution photo)"
                                        />
                                        <p className="mt-1 text-xs text-gray-500">Nostr profiles store a link to the picture, not the image itself.</p>
                                    </div>
                                )}
                                {!isEditing && !profile && profileStatus === 'not-found' && (
                                    <p className="mt-2 text-sm text-gray-500">
                                        No profile saved yet. Click <strong className="text-gray-300">Edit Profile</strong> to add your name, bio and academic links.
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* About */}
                        <div className="mb-8">
                            <label className="text-xs uppercase tracking-wider text-gray-500 font-bold mb-2 block">About</label>
                            {isEditing ? (
                                <textarea
                                    value={about}
                                    onChange={(e) => setAbout(e.target.value)}
                                    className="w-full bg-gray-900 p-4 rounded-lg border border-gray-600 text-gray-200 min-h-[120px] focus:ring-2 focus:ring-purple-500 outline-none"
                                    placeholder="Tell us about your research, academic background, or interests..."
                                />
                            ) : (
                                <p className="text-gray-300 whitespace-pre-wrap break-words leading-relaxed">
                                    {profile?.about || <span className="italic text-gray-500">No bio set.</span>}
                                </p>
                            )}
                        </div>

                        {/* Flow Wallet */}
                        <div className="mb-8">
                            <label className="text-xs uppercase tracking-wider text-gray-500 font-bold mb-2 block">Linked Flow Wallet</label>
                            <div className="flex items-center gap-2 min-w-0">
                                <WalletIcon className="h-5 w-5 text-green-400 flex-shrink-0" />
                                {isEditing ? (
                                    <input
                                        type="text"
                                        value={flowWalletAddress}
                                        onChange={(e) => setFlowWalletAddress(e.target.value)}
                                        className="w-full bg-gray-900 p-3 rounded-lg border border-gray-600 text-gray-200 focus:ring-2 focus:ring-purple-500 outline-none font-mono"
                                        placeholder="Your Flow wallet address"
                                        readOnly
                                    />
                                ) : (
                                    <p className="text-gray-300 font-mono break-all text-sm">
                                        {profile?.flowWalletAddress || <span className="italic text-gray-500">Not linked yet. Saving your profile links {flowUser?.addr}.</span>}
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Links */}
                        <div className="mb-8">
                            <div className="flex justify-between items-end mb-3">
                                <label className="text-xs uppercase tracking-wider text-gray-500 font-bold block">Academic & Social Links</label>
                                {isEditing && (
                                    <button onClick={addLink} className="text-xs flex items-center gap-1 text-purple-400 hover:text-purple-300 font-bold">
                                        <PlusIcon className="h-4 w-4" /> Add Link
                                    </button>
                                )}
                            </div>
                            {isEditing ? (
                                <div className="space-y-3">
                                    {links.map((link, index) => (
                                        <div key={index} className="flex gap-2 items-start">
                                            <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-2">
                                                <div className="md:col-span-1">
                                                    <input
                                                        type="text"
                                                        value={link.title}
                                                        onChange={(e) => updateLink(index, 'title', e.target.value)}
                                                        placeholder="Label (e.g. ORCID)"
                                                        className="w-full bg-gray-900 border border-gray-600 rounded-lg p-2 text-sm text-white focus:border-purple-500 outline-none"
                                                    />
                                                </div>
                                                <div className="md:col-span-2">
                                                    <input
                                                        type="text"
                                                        value={link.url}
                                                        onChange={(e) => updateLink(index, 'url', e.target.value)}
                                                        placeholder="URL (https://...)"
                                                        className="w-full bg-gray-900 border border-gray-600 rounded-lg p-2 text-sm text-gray-300 focus:border-purple-500 outline-none font-mono"
                                                    />
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => removeLink(index)}
                                                className="p-2 text-red-400 hover:bg-gray-700 rounded-lg"
                                                title="Remove Link"
                                            >
                                                <TrashIcon className="h-5 w-5" />
                                            </button>
                                        </div>
                                    ))}
                                    {links.length === 0 && (
                                        <div className="text-center p-4 border border-dashed border-gray-700 rounded-lg text-gray-500 text-sm">
                                            No links added yet. Click "Add Link" to verify your credentials.
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    {profile?.links && profile.links.length > 0 ? (
                                        profile.links.map((link, index) => (
                                            <a
                                                key={index}
                                                href={safeHttpUrl(link.url) ?? '#'}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex items-center justify-between p-3 bg-gray-700/50 hover:bg-gray-700 border border-gray-600 hover:border-gray-500 rounded-xl transition-all group"
                                            >
                                                <div className="flex items-center gap-2 overflow-hidden min-w-0">
                                                    <LinkIcon className="h-4 w-4 text-purple-400 flex-shrink-0" />
                                                    <span className="min-w-0">
                                                        <span className="block font-medium text-white truncate text-sm">{link.title || link.url}</span>
                                                        <span className="block truncate text-xs text-gray-500">{link.url.replace(/^https?:\/\//, '')}</span>
                                                    </span>
                                                </div>
                                                <ArrowTopRightOnSquareIcon className="h-4 w-4 text-gray-500 group-hover:text-white flex-shrink-0" />
                                            </a>
                                        ))
                                    ) : (
                                        <p className="text-gray-500 text-sm italic col-span-2">No links provided.</p>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Actions Footer */}
                        {saveError && (
                            <p className="mt-6 flex items-start gap-2 text-sm text-red-300">
                                <ExclamationTriangleIcon className="h-5 w-5 flex-shrink-0" /> {saveError}
                            </p>
                        )}
                        <div className="mt-8 pt-6 border-t border-gray-700/60 flex justify-end">
                            {isEditing ? (
                                <div className="flex gap-4">
                                    <button
                                        onClick={() => {
                                            setIsEditing(false);
                                            setName(profile?.name || '');
                                            setAbout(profile?.about || '');
                                            setFlowWalletAddress(profile?.flowWalletAddress || flowUser?.addr || '');
                                            setPicture(profile?.picture || '');
                                            setLinks(profile?.links || []);
                                        }}
                                        className="px-4 py-2 text-gray-400 hover:text-white font-medium"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={handleSave}
                                        disabled={isSaving}
                                        className="bg-gradient-to-r from-green-600 to-teal-600 hover:from-green-500 hover:to-teal-500 text-white font-bold py-2 px-6 rounded-xl flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-green-900/20 transition-all"
                                    >
                                        {isSaving ? <ArrowPathIcon className="h-5 w-5 animate-spin" /> : <CheckCircleIcon className="h-5 w-5" />}
                                        Save Profile
                                    </button>
                                </div>
                            ) : (
                                <button
                                    onClick={() => { setSaveReport(null); setIsEditing(true); }}
                                    disabled={profileStatus === 'loading'}
                                    className="bg-gray-700 text-white hover:bg-gray-600 font-semibold py-2 px-6 rounded-xl flex items-center gap-2 border border-gray-600 transition-all"
                                >
                                    <PencilSquareIcon className="h-5 w-5" />
                                    Edit Profile
                                </button>
                            )}
                        </div>

                        {/* Nostr Info */}
                        {pubkey && privKey && (
                            <div className="mt-8">
                                <NostrInfo pubkey={pubkey} privKey={privKey} derivedFromWallet={loginMethod === 'flow'} />
                            </div>
                        )}
                    </div>
                )}

                {/* ── NFTs Tab ── */}
                {activeTab === 'nfts' && (
                    <ProjectGrid
                        projects={ownedNfts}
                        isLoading={isLoadingNfts}
                        onCardClick={() => { }}
                        emptyMessage={flowUser?.addr ? `You haven't minted any NFTs with Flow wallet ${flowUser.addr}.` : 'Connect your Flow wallet to view your minted NFTs.'}
                    />
                )}

                {/* ── Data Sharing Tab ── */}
                {activeTab === 'sharing' && (
                    <div className="bg-gray-800 p-4 sm:p-6 rounded-xl border border-gray-700/60 shadow-card min-w-0">
                        <DataSharingPanel />
                    </div>
                )}

                {/* ── Secure Logs Tab ── */}
                {activeTab === 'secure-logs' && (
                    <div className="bg-gray-800 p-4 sm:p-6 rounded-xl border border-gray-700/60 shadow-card min-w-0">
                        <SecureDataLogs />
                    </div>
                )}
            </div>
        </>
    );
};

export default ProfilePage;