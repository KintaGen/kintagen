// Server-side reads of the chain for SEO: a project logbook for the page metadata (title and
// description of /logbook/[ownerAddress]/[nftId]) and the latest projects for the sitemap. Runs the app's own Cadence script through the Flow access
// node's REST API, with a short timeout: when the chain is slow or the NFT does not exist the
// page falls back to generic metadata, and the browser still loads the logbook itself.
import { getLatestNftsScript, getNftLogbookScript } from '../flow/cadence';
import { flowConfig } from '../flow/config';

export interface LogbookSummary {
  projectName: string;
  entries: number;
}

type Cdc = { type: string; value?: unknown };

/** JSON-Cadence value -> plain JS (structs become objects of their fields). */
function fromCdc(v: Cdc | null | undefined): unknown {
  if (!v || typeof v !== 'object') return null;
  switch (v.type) {
    case 'Optional':
      return v.value == null ? null : fromCdc(v.value as Cdc);
    case 'Array':
      return Array.isArray(v.value) ? v.value.map((x) => fromCdc(x as Cdc)) : [];
    case 'Struct':
    case 'Resource':
    case 'Event': {
      const fields = (v.value as { fields?: { name: string; value: Cdc }[] })?.fields ?? [];
      return Object.fromEntries(fields.map((f) => [f.name, fromCdc(f.value)]));
    }
    case 'Dictionary': {
      const entries = (v.value as { key: Cdc; value: Cdc }[]) ?? [];
      return Object.fromEntries(entries.map((e) => [String(fromCdc(e.key)), fromCdc(e.value)]));
    }
    default:
      return v.value ?? null;
  }
}

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');

/** Runs a read-only Cadence script on the access node and returns its result as plain JS. */
async function runScript(script: string, args: Cdc[], timeoutMs: number): Promise<{ ok: true; value: unknown } | { ok: false; status: number }> {
  const res = await fetch(`${flowConfig.accessNodeUrl}/v1/scripts?block_height=sealed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ script: b64(script), arguments: args.map((a) => b64(JSON.stringify(a))) }),
    signal: AbortSignal.timeout(timeoutMs),
    // Logbooks only grow; a few minutes of caching keeps crawlers from hitting the node on every view.
    next: { revalidate: 300 },
  });
  if (!res.ok) return { ok: false, status: res.status };
  const encoded = (await res.json()) as string;
  return { ok: true, value: fromCdc(JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as Cdc) };
}

/**
 * Name and number of entries of a project logbook; null when the NFT does not exist; throws when
 * the access node cannot be reached or answers with an error.
 */
export async function fetchLogbookSummary(ownerAddress: string, nftId: string, timeoutMs = 2500): Promise<LogbookSummary | null> {
  if (!/^0x[0-9a-fA-F]{16}$/.test(ownerAddress) || !/^\d{1,20}$/.test(nftId)) return null;
  const result = await runScript(
    getNftLogbookScript(flowConfig.addresses),
    [
      { type: 'Address', value: ownerAddress },
      { type: 'UInt64', value: nftId },
    ],
    timeoutMs
  );
  if (!result.ok) {
    // A script that panics (e.g. an id that is not in the collection) means "no such logbook".
    if (result.status === 400) return null;
    throw new Error(`Flow access node answered HTTP ${result.status}`);
  }
  const value = result.value as { projectName?: unknown; story?: unknown } | null;
  if (!value || typeof value.projectName !== 'string') return null;
  return {
    projectName: value.projectName.trim().slice(0, 120),
    entries: Array.isArray(value.story) ? value.story.length : 0,
  };
}

/** Owner and id of the newest projects (for the sitemap); empty when the chain cannot be read. */
export async function fetchLatestLogbooks(limit = 50, timeoutMs = 4000): Promise<{ owner: string; id: string }[]> {
  try {
    const result = await runScript(getLatestNftsScript(flowConfig.addresses), [{ type: 'Int', value: String(limit) }], timeoutMs);
    if (!result.ok || !Array.isArray(result.value)) return [];
    return (result.value as { owner?: unknown; id?: unknown }[])
      .filter((n) => typeof n.owner === 'string' && n.id != null)
      .map((n) => ({ owner: n.owner as string, id: String(n.id) }));
  } catch {
    return [];
  }
}
