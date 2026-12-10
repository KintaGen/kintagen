// Plain-language description of each building block of KintaGen.
// Used by the home page summary and the /how-it-works page, so the copy stays in one place.
import React from 'react';
import {
  KeyIcon,
  CubeTransparentIcon,
  CircleStackIcon,
  CpuChipIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';

export type RoleId = 'nostr' | 'flow' | 'ipfs' | 'worker' | 'ai';

export interface Role {
  id: RoleId;
  name: string;
  /** Short label for what the piece is for. */
  role: string;
  /** One-sentence summary for cards. */
  summary: string;
  /** Bullet points for the detailed page. */
  details: React.ReactNode[];
  icon: React.ElementType;
  accent: { text: string; border: string; bg: string };
  planned?: boolean;
}

export const ROLES: Role[] = [
  {
    id: 'nostr',
    name: 'Nostr',
    role: 'Identity, privacy and messages',
    summary: 'Your portable research profile, the keys that encrypt your private data, and the messages used to request and share it.',
    icon: KeyIcon,
    accent: { text: 'text-violet-300', border: 'border-violet-600/40', bg: 'bg-violet-900/20' },
    details: [
      <><strong>Profile.</strong> Your name, bio and academic links (ORCID, Google Scholar…) are published as a signed Nostr profile on public relays. The same key works in other Nostr apps, so the profile is not locked into KintaGen.</>,
      <><strong>Private data.</strong> With Secure Mode on, your browser encrypts the raw input file before upload, using a key derived from your Nostr key (NIP-44 key agreement + AES-GCM). The encrypted file goes to IPFS; only you can open it.</>,
      <><strong>Sharing.</strong> Another researcher asks for access with an encrypted Nostr direct message. If you grant it, your browser re-encrypts the file for their key and sends them where to find it. You can see requests in My Profile.</>,
      <><strong>Feedback.</strong> The feedback page is a public Nostr group chat.</>,
    ],
  },
  {
    id: 'flow',
    name: 'Flow blockchain',
    role: 'Permanent logbook',
    summary: 'Each project is an NFT on Flow (testnet) that works as a logbook. Every analysis or observation you log is added as an entry that cannot be changed later.',
    icon: CubeTransparentIcon,
    accent: { text: 'text-green-300', border: 'border-green-600/40', bg: 'bg-green-900/20' },
    details: [
      <><strong>Project = NFT.</strong> Creating a project mints an NFT owned by your Flow wallet. It is the project's logbook.</>,
      <><strong>Entries are provenance.</strong> Logging a result appends an entry with the agent, a title, the SHA-256 hash of the input data and the IPFS address (CID) of the result files, stamped with the time. Entries cannot be edited or removed.</>,
      <><strong>Public verification.</strong> Anyone can open a project's logbook page. The Verify page re-hashes an input file and checks it against the hash recorded in a result's metadata.</>,
      <><strong>Wallet needed to write.</strong> Creating projects and adding entries are blockchain transactions signed by your wallet. Reading is open to everyone.</>,
    ],
  },
  {
    id: 'ipfs',
    name: 'IPFS',
    role: 'Where files live',
    summary: 'Result bundles, project images and encrypted data files are stored on IPFS. The chain keeps only their address and hashes.',
    icon: CircleStackIcon,
    accent: { text: 'text-cyan-300', border: 'border-cyan-600/40', bg: 'bg-cyan-900/20' },
    details: [
      <><strong>Content-addressed.</strong> A file's IPFS address (CID) is computed from its content, so the CID recorded on chain points to exactly those bytes. Change one byte and the CID changes.</>,
      <><strong>What is stored.</strong> Result bundles (metadata.json with hashes, metrics, plots), project images, and Secure Mode files (already encrypted in your browser). Files are pinned through Pinata.</>,
      <><strong>Public by default.</strong> Anyone with a CID can download that file. Unencrypted result bundles are therefore public; turn on Secure Mode for raw data you want to keep private.</>,
    ],
  },
  {
    id: 'worker',
    name: 'Analysis worker',
    role: 'Where the analysis runs',
    summary: 'LD50 dose-response and GC-MS analyses run on a Python worker. Jobs are queued, results come back to your browser, and their hashes go into the log.',
    icon: CpuChipIcon,
    accent: { text: 'text-blue-300', border: 'border-blue-600/40', bg: 'bg-blue-900/20' },
    details: [
      <><strong>LD50.</strong> Fits dose-response models (probit and logit) to your CSV, TSV or Excel file and estimates the LD50 with a confidence interval and a plot.</>,
      <><strong>GC-MS.</strong> Reads mzML files, detects and integrates chromatogram peaks, suggests compound identifications from a local EI spectral library (linked to PubChem), and compares two runs statistically when you upload more than one.</>,
      <><strong>How a job runs.</strong> Your browser hashes the input (SHA-256) and uploads it to cloud file storage; the job is queued with QStash and processed by the Python worker; the results return to your browser, where you review them.</>,
      <><strong>Logging is your choice.</strong> Nothing goes on chain until you click to log a result to a project. Demo Mode runs never get logged.</>,
    ],
  },
  {
    id: 'ai',
    name: 'AI assistant',
    role: 'Planned, not available yet',
    summary: 'Coming later: plain-language summaries of results, help reading GC-MS peaks and identifications, and an assistant over your logbook.',
    icon: SparklesIcon,
    accent: { text: 'text-fuchsia-300', border: 'border-fuchsia-600/40', bg: 'bg-fuchsia-900/20' },
    planned: true,
    details: [
      <>Not part of KintaGen today. Nothing you do in the app is sent to an AI model.</>,
      <><strong>Planned:</strong> short written summaries of an analysis result; help interpreting GC-MS peaks and library matches; questions answered over the entries in your logbook.</>,
      <>When it arrives, AI output will be labelled as such and presented as suggestions to check, not as results.</>,
    ],
  },
];

/** What each feature needs. Used for the "what do I need?" table. */
export const REQUIREMENTS: { feature: string; needs: string; level: 'none' | 'nostr' | 'flow' | 'both' }[] = [
  { feature: 'Browse projects, logbooks and profiles; verify a file', needs: 'Nothing', level: 'none' },
  { feature: 'Run LD50 or GC-MS analyses in Demo Mode', needs: 'Nothing (results are not logged)', level: 'none' },
  { feature: 'Send feedback, request access to someone’s data', needs: 'Nostr identity (any method)', level: 'nostr' },
  { feature: 'Create a project, log analyses and observations', needs: 'Flow wallet', level: 'flow' },
  { feature: 'Edit your profile, Secure Mode encryption, grant or open shared data', needs: 'Flow wallet + Nostr key from that wallet', level: 'both' },
];
