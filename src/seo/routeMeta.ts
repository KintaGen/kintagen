// Title and description of every page, in one place. RouteSeo picks the entry for the current
// route; a page can refine it with <PageSeo> once it knows more (e.g. a project's name).

export const SITE_URL = 'https://kintagendemo.vercel.app';
export const SITE_NAME = 'KintaGen';
/** 1200x630 card shown when a link is shared (public/og-image.png). */
export const OG_IMAGE = `${SITE_URL}/og-image.png`;
export const DEFAULT_DESCRIPTION =
  'KintaGen is a verifiable research logbook on the Flow blockchain: run GC-MS and LD50 dose-response analyses, record SHA-256 fingerprints of the inputs, keep results on IPFS, and share raw data encrypted with your Nostr identity.';

export interface RouteMeta {
  title: string;
  description: string;
  /** Pages with personal or per-user content that should not be indexed. */
  noindex?: boolean;
}

interface RouteEntry extends RouteMeta {
  /** react-router style pattern; `:name` matches one path segment. */
  pattern: string;
  /** Builds the title from the route parameters. */
  dynamicTitle?: (params: Record<string, string>) => string;
}

const short = (v: string, head = 6, tail = 4) => (v.length > head + tail + 1 ? `${v.slice(0, head)}…${v.slice(-tail)}` : v);

export const ROUTES: RouteEntry[] = [
  {
    pattern: '/',
    title: 'KintaGen - Verifiable research logbook on Flow',
    description: DEFAULT_DESCRIPTION,
  },
  {
    pattern: '/analysis',
    title: 'LD50 dose-response analysis - KintaGen',
    description:
      'Estimate LD10, LD50 and LD90 with 95% confidence intervals from one or more dose-response files (probit and logit fits), compare curves statistically, and log the result to a Flow logbook.',
  },
  {
    pattern: '/analysis-xcms',
    title: 'GC-MS analysis - KintaGen',
    description:
      'Find, integrate and identify GC-MS peaks from mzML runs, align and compare replicate groups (PERMANOVA, per-peak tests, PCA), and log the result with the input hash to a Flow logbook.',
  },
  {
    pattern: '/custom',
    title: 'Field observations - KintaGen',
    description:
      'Record a photo, custom attributes and a location as a permanent, hashed entry in a project logbook on the Flow blockchain.',
  },
  {
    pattern: '/projects',
    title: 'Projects - KintaGen',
    description:
      'Research projects minted as NFTs on Flow testnet, each with an append-only logbook of analyses and observations.',
  },
  {
    pattern: '/logbook/:ownerAddress/:nftId',
    title: 'Project logbook - KintaGen',
    description:
      'The public, append-only on-chain history of a KintaGen research project: analyses, observations, IPFS results and input hashes.',
    dynamicTitle: ({ nftId, ownerAddress }) =>
      `Logbook of project #${nftId}${ownerAddress ? ` (${short(ownerAddress)})` : ''} - KintaGen`,
  },
  {
    pattern: '/verify',
    title: 'Verify input data - KintaGen',
    description:
      'Check in your browser that a data file is byte-for-byte the input of a logged KintaGen result, by comparing its SHA-256 hash with the result metadata.',
  },
  {
    pattern: '/how-it-works',
    title: 'How KintaGen works',
    description:
      'What Nostr, the Flow blockchain, IPFS and the analysis worker each do in KintaGen, and what you need to use them.',
  },
  {
    pattern: '/profiles',
    title: 'Researcher profiles - KintaGen',
    description: 'Public Nostr profiles of KintaGen researchers and the projects owned by their Flow wallets.',
  },
  {
    pattern: '/profile/:pubkey',
    title: 'Researcher profile - KintaGen',
    description: 'A KintaGen researcher: Nostr profile, links and the research projects owned by their Flow wallet.',
    dynamicTitle: ({ pubkey }) => `Researcher ${short(pubkey, 8, 4)} - KintaGen`,
  },
  {
    pattern: '/my-profile',
    title: 'My profile - KintaGen',
    description: 'Your KintaGen identity: Nostr profile, linked Flow wallet, encrypted data and sharing requests.',
    noindex: true,
  },
  {
    pattern: '/feedback',
    title: 'Feedback - KintaGen',
    description: 'Report bugs, ask questions or suggest features for KintaGen. Messages are public Nostr notes.',
  },
];

export const NOT_FOUND: RouteMeta = {
  title: 'Page not found - KintaGen',
  description: DEFAULT_DESCRIPTION,
  noindex: true,
};

/** Parameters of `pathname` if it matches `pattern`, else null. */
export function matchPattern(pattern: string, pathname: string): Record<string, string> | null {
  const clean = (p: string) => p.replace(/\/+$/, '') || '/';
  const a = clean(pattern).split('/');
  const b = clean(pathname).split('/');
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) {
      if (!b[i]) return null;
      try {
        params[a[i].slice(1)] = decodeURIComponent(b[i]);
      } catch {
        params[a[i].slice(1)] = b[i];
      }
    } else if (a[i] !== b[i]) {
      return null;
    }
  }
  return params;
}

/** The meta of the page at `pathname` (the part after `#` with HashRouter). */
export function metaForPath(pathname: string): RouteMeta {
  for (const route of ROUTES) {
    const params = matchPattern(route.pattern, pathname);
    if (params) {
      return {
        title: route.dynamicTitle ? route.dynamicTitle(params) : route.title,
        description: route.description,
        noindex: route.noindex,
      };
    }
  }
  return NOT_FOUND;
}

/** Shareable URL of a route. The app uses hash routing, so the path goes after `#`. */
export function urlForPath(pathname: string): string {
  return pathname === '/' || pathname === '' ? `${SITE_URL}/` : `${SITE_URL}/#${pathname}`;
}
