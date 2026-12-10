// Single place that decides which IPFS gateway the app reads from.
// Public gateways (dweb.link, ipfs.io) rate-limit with HTTP 429, so images and
// artifacts are read from the project's Pinata gateway, where they are pinned.
// Override with VITE_IPFS_GATEWAY (e.g. "https://my-gateway.mypinata.cloud").
const DEFAULT_GATEWAY = 'https://scarlet-additional-rabbit-987.mypinata.cloud';

const configured = (import.meta.env.VITE_IPFS_GATEWAY as string | undefined)?.trim();

export const IPFS_GATEWAY = (configured
  ? (/^https?:\/\//.test(configured) ? configured : `https://${configured}`)
  : DEFAULT_GATEWAY
).replace(/\/+$/, '').replace(/\/ipfs$/, '');

/** Full gateway URL for a CID (optionally with a path inside it). */
export const ipfsUrl = (cid: string, path = ''): string =>
  `${IPFS_GATEWAY}/ipfs/${cid}${path ? `/${path.replace(/^\/+/, '')}` : ''}`;
