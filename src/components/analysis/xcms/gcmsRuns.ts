// The GC-MS runs picked on the setup panel: file, label and group, plus the helpers the page
// needs to validate and upload them.

/** One uploaded GC-MS run. */
export interface GcmsRun {
  id: string;
  file: File;
  /** Name of the run in the results (max MAX_LABEL characters, unique). */
  label: string;
  /** Group of replicates (same name = replicates); empty = no group. */
  group: string;
}

export const MAX_GCMS_FILES = 10;
export const MAX_LABEL = 40;
export const MAX_GROUP_LENGTH = 40;

/** .mzML or gzip-compressed .mzML.gz */
export const MZML_PATTERN = /\.mzml(\.gz)?$/i;

export function stripMzmlExtension(name: string): string {
  return name.replace(MZML_PATTERN, '');
}

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The file name without extension, made unique among `taken`. */
export function defaultLabel(fileName: string, taken: string[]): string {
  const base = (stripMzmlExtension(fileName).replace(/[_]+/g, ' ').trim() || 'Run').slice(0, MAX_LABEL);
  let label = base;
  let i = 2;
  while (taken.includes(label)) {
    const suffix = ` (${i++})`;
    label = base.slice(0, MAX_LABEL - suffix.length) + suffix;
  }
  return label;
}

/** New runs for these files, labelled after their names. */
export function runsFromFiles(files: File[], existing: GcmsRun[], groups: string[] = []): GcmsRun[] {
  const taken = existing.map((r) => r.label);
  return files.map((file, i) => {
    const label = defaultLabel(file.name, taken);
    taken.push(label);
    return { id: newId(), file, label, group: groups[i] ?? '' };
  });
}

/** "ctrl_rep2.mzML.gz" / "Control 2" -> "ctrl" / "Control": without extension and replicate number. */
export function guessGroupFromName(name: string): string {
  const base = stripMzmlExtension(name).trim();
  const tail = /[\s_.-]+(?:rep(?:licate)?|r|run|inj(?:ection)?)?[\s_.-]*\d+$/i;
  const stripped = (tail.test(base) ? base.replace(tail, '') : base.replace(/(?:rep(?:licate)?|run|inj(?:ection)?)?\d+$/i, '')).trim();
  return (stripped || base).slice(0, MAX_GROUP_LENGTH);
}

function factorial(k: number): number {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return f;
}

/** Distinct ways to split the runs into groups of these sizes (equal-size groups are interchangeable). */
export function distinctPartitions(sizes: number[]): number {
  let total = factorial(sizes.reduce((a, b) => a + b, 0));
  for (const s of sizes) total /= factorial(s);
  const counts = new Map<number, number>();
  for (const s of sizes) counts.set(s, (counts.get(s) ?? 0) + 1);
  for (const c of counts.values()) total /= factorial(c);
  return Math.round(total);
}

/** The group labels to send, or null when the user gave none (or not for every run). */
export function groupsToSend(groups: string[], fileCount: number): string[] | null {
  const cleaned = groups.slice(0, fileCount).map((g) => g.trim());
  if (cleaned.length !== fileCount || cleaned.some((g) => !g)) return null;
  return cleaned;
}

/** Labels that are empty or used twice. */
export function badLabels(runs: GcmsRun[]): Set<string> {
  const labels = runs.map((r) => r.label.trim());
  return new Set(labels.filter((l, i) => !l || labels.indexOf(l) !== i));
}

/** True when every run has its own non-empty label. */
export function labelsAreValid(runs: GcmsRun[]): boolean {
  return badLabels(runs).size === 0 && runs.every((r) => r.label.trim());
}

/** Groups are valid when none or all runs have one. */
export function groupsAreValid(runs: GcmsRun[]): boolean {
  const filled = runs.filter((r) => r.group.trim()).length;
  return filled === 0 || filled === runs.length;
}

/** Distinct group names, in the order they first appear. */
export function groupNames(runs: GcmsRun[]): string[] {
  const out: string[] = [];
  for (const r of runs) {
    const g = r.group.trim();
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}

export interface DesignNote {
  groups: [string, number][];
  text: string;
  tone: 'ok' | 'warn';
}

/** What the grouping allows: the smallest possible PERMANOVA p and whether per-peak tests run. */
export function designNote(runs: GcmsRun[]): DesignNote | null {
  if (runs.length < 2 || !runs.every((r) => r.group.trim())) return null;
  const counts = new Map<string, number>();
  for (const r of runs) counts.set(r.group.trim(), (counts.get(r.group.trim()) ?? 0) + 1);
  const groups = [...counts.entries()];
  const sizes = groups.map(([, c]) => c);
  if (groups.length < 2) {
    return { groups, text: 'All runs are in one group: there is nothing to compare them with.', tone: 'warn' };
  }
  if (sizes.every((s) => s === 1)) {
    return { groups, text: 'One run per group: similarity only, no p-values.', tone: 'warn' };
  }
  const minP = 1 / distinctPartitions(sizes);
  const perGroupOk = sizes.every((s) => s >= 2);
  const shown = minP < 0.001 ? '< 0.001' : minP < 0.1 ? minP.toFixed(3) : minP.toFixed(2);
  let text =
    minP < 0.05
      ? `Smallest possible overall p = ${shown}: the group test can show a difference.`
      : `Smallest possible overall p = ${shown}: this design can never reach p < 0.05 (per-peak tests still run). ` +
        'Add replicates: 4 per group for two groups.';
  if (!perGroupOk) text += ' Per-peak tests need 2+ runs in every group.';
  return { groups, text, tone: minP < 0.05 && perGroupOk ? 'ok' : 'warn' };
}

/** True for gzip data (the first two bytes). */
export async function isGzip(file: Blob): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer());
  return head[0] === 0x1f && head[1] === 0x8b;
}

/**
 * The name the run is uploaded under: its label (the worker names samples after the file) with
 * the extension that matches the content. No commas (the job joins names with commas) or path
 * separators.
 */
export async function uploadName(run: GcmsRun, index: number): Promise<string> {
  const base = run.label.replace(/[,/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || `run_${index + 1}`;
  return `${base}${(await isGzip(run.file)) ? '.mzML.gz' : '.mzML'}`;
}
