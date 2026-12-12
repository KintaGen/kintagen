// Title, description and social tags of every page, in one place. Each route's page.tsx exports
// `metadata = pageMetadata(PAGES.x)` (or builds it in generateMetadata for dynamic pages).
import type { Metadata } from 'next';

export const SITE_URL = 'https://kintagendemo.vercel.app';
export const SITE_NAME = 'KintaGen';
/** 1200x630 card shown when a link is shared (public/og-image.png). */
export const OG_IMAGE = {
  url: '/og-image.png',
  width: 1200,
  height: 630,
  alt: 'KintaGen: verifiable research logbook on Flow',
};
export const DEFAULT_TITLE = 'KintaGen - Verifiable research logbook on Flow';
export const DEFAULT_DESCRIPTION =
  'KintaGen is a verifiable research logbook on the Flow blockchain: run GC-MS and LD50 dose-response analyses, record SHA-256 fingerprints of the inputs, keep results on IPFS, and share raw data encrypted with your Nostr identity.';

export interface PageMeta {
  /** Full title, as shown in the tab and in search results. */
  title: string;
  description: string;
  /** Path of the page, for the canonical URL. */
  path: string;
  /** Pages with personal or per-user content that should not be indexed. */
  noindex?: boolean;
}

export const PAGES = {
  home: { path: '/', title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION },
  ld50: {
    path: '/ld50',
    title: 'LD50 dose-response analysis - KintaGen',
    description:
      'Estimate LD10, LD50 and LD90 with 95% confidence intervals from one or more dose-response files (probit and logit fits), compare curves statistically, and log the result to a Flow logbook.',
  },
  gcms: {
    path: '/gcms',
    title: 'GC-MS analysis - KintaGen',
    description:
      'Find, integrate and identify GC-MS peaks from mzML runs, align and compare replicate groups (PERMANOVA, per-peak tests, PCA), and log the result with the input hash to a Flow logbook.',
  },
  custom: {
    path: '/custom',
    title: 'Field observations - KintaGen',
    description:
      'Record a photo, custom attributes and a location as a permanent, hashed entry in a project logbook on the Flow blockchain.',
  },
  projects: {
    path: '/projects',
    title: 'Projects - KintaGen',
    description:
      'Research projects minted as NFTs on Flow testnet, each with an append-only logbook of analyses and observations.',
  },
  logbook: {
    path: '/logbook',
    title: 'Project logbook - KintaGen',
    description:
      'The public, append-only on-chain history of a KintaGen research project: analyses, observations, IPFS results and input hashes.',
  },
  verify: {
    path: '/verify',
    title: 'Verify input data - KintaGen',
    description:
      'Check in your browser that a data file is byte-for-byte the input of a logged KintaGen result, by comparing its SHA-256 hash with the result metadata.',
  },
  howItWorks: {
    path: '/how-it-works',
    title: 'How KintaGen works',
    description:
      'What Nostr, the Flow blockchain, IPFS and the analysis worker each do in KintaGen, and what you need to use them.',
  },
  profiles: {
    path: '/profiles',
    title: 'Researcher profiles - KintaGen',
    description: 'Public Nostr profiles of KintaGen researchers and the projects owned by their Flow wallets.',
  },
  profile: {
    path: '/profile',
    title: 'Researcher profile - KintaGen',
    description: 'A KintaGen researcher: Nostr profile, links and the research projects owned by their Flow wallet.',
  },
  myProfile: {
    path: '/my-profile',
    title: 'My profile - KintaGen',
    description: 'Your KintaGen identity: Nostr profile, linked Flow wallet, encrypted data and sharing requests.',
    noindex: true,
  },
  feedback: {
    path: '/feedback',
    title: 'Feedback - KintaGen',
    description: 'Report bugs, ask questions or suggest features for KintaGen. Messages are public Nostr notes.',
  },
  notFound: {
    path: '/404',
    title: 'Page not found - KintaGen',
    description: DEFAULT_DESCRIPTION,
    noindex: true,
  },
} satisfies Record<string, PageMeta>;

/** Pages listed in the sitemap. */
export const INDEXED_PATHS = Object.values(PAGES as Record<string, PageMeta>)
  .filter((p) => !p.noindex && !['/logbook', '/profile', '/404'].includes(p.path))
  .map((p) => p.path);

/** Short form of a long identifier, e.g. 0x3c16…b81b. */
export const shortId = (v: string, head = 6, tail = 4) =>
  v.length > head + tail + 1 ? `${v.slice(0, head)}…${v.slice(-tail)}` : v;

/** Next.js metadata of a page: title, description, canonical URL, robots, Open Graph and Twitter card. */
export function pageMetadata({ title, description, path, noindex }: PageMeta): Metadata {
  return {
    // The titles are complete already ("… - KintaGen"), so the layout's template is skipped.
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    robots: noindex ? { index: false, follow: true } : { index: true, follow: true },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title,
      description,
      url: path,
      images: [OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [OG_IMAGE.url],
    },
  };
}
