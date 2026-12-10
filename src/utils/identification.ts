import type { LibraryMatchEntry } from '../types/gcms';

/** Library score on the 0–1000 scale; older reports only have a 0–1 similarity. */
export function matchScore(match: LibraryMatchEntry | undefined | null): number | null {
  if (!match) return null;
  if (typeof match.match_score === 'number' && Number.isFinite(match.match_score)) return Math.round(match.match_score);
  if (typeof match.similarity_score === 'number' && Number.isFinite(match.similarity_score)) {
    return Math.round(match.similarity_score * 1000);
  }
  return null;
}

export function formatPpm(ppm: number): string {
  if (!Number.isFinite(ppm)) return '—';
  return `${ppm > 0 ? '+' : ''}${ppm.toFixed(1)}`;
}

/** PubChem search page for a name or InChIKey (no lookup needed). */
export function pubchemSearchUrl(query: string): string {
  return `https://pubchem.ncbi.nlm.nih.gov/#query=${encodeURIComponent(query)}`;
}
