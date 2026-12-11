// Shared colours and number formats for the multi-sample statistics view.

/** Categorical slots in fixed order (validated for colour-vision deficiency on white). */
export const GROUP_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
/** Second encoding next to colour, so groups never rely on hue alone. */
export const GROUP_SYMBOLS = ['circle', 'diamond', 'square', 'triangle-up', 'x', 'star', 'cross', 'triangle-down'];

export const groupColor = (i: number) => GROUP_COLORS[i % GROUP_COLORS.length];
export const groupSymbol = (i: number) => GROUP_SYMBOLS[i % GROUP_SYMBOLS.length];

/** Higher / lower in the second group, not significant (on white cards). */
export const UP_COLOR = '#f47230';
export const DOWN_COLOR = '#257de0';
export const NS_COLOR = '#9ca3af';

/** Sequential blue, light to dark, for similarity (0 -> 1). */
export const SIMILARITY_SCALE: [number, string][] = [
  [0, '#f5f9ff'],
  [0.25, '#cce3fd'],
  [0.5, '#84b9f3'],
  [0.75, '#2370cd'],
  [1, '#0e3d7e'],
];

/** "< 0.001", "0.012", "0.41". */
export function formatP(p: number | null | undefined): string {
  if (p == null || !Number.isFinite(p)) return '—';
  if (p < 0.001) return '< 0.001';
  if (p < 0.1) return p.toFixed(3);
  return p.toFixed(2);
}

/** "2.30×" from a log2 fold change. */
export function formatFold(log2fc: number | null | undefined): string {
  if (log2fc == null || !Number.isFinite(log2fc)) return '—';
  const fc = 2 ** log2fc;
  return `${fc >= 10 ? fc.toFixed(0) : fc.toFixed(2)}×`;
}

export function shortName(name: string, max = 22): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

/** A readable feature label: the library name, else its retention time. */
export function featureLabel(f: { name: string | null; rt_min: number; id: string }, max = 40): string {
  return f.name ? shortName(f.name, max) : `${f.id} · ${f.rt_min.toFixed(2)} min`;
}

export function csvCell(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  return `"${String(value).replace(/"/g, '""')}"`;
}

export function downloadText(text: string, filename: string, type = 'text/csv;charset=utf-8;') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** A run's name without the .mzML / .mzML.gz extension the upload gave it. */
export function runLabel(name: string): string {
  return name.replace(/\.mzml(\.gz)?$/i, '') || name;
}
