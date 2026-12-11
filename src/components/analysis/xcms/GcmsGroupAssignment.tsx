import React, { useMemo } from 'react';

export const MAX_GCMS_FILES = 10;
const MAX_GROUP_LENGTH = 40;

interface GcmsGroupAssignmentProps {
  fileNames: string[];
  groups: string[];
  onChange: (groups: string[]) => void;
}

/** "ctrl_rep2.mzML.gz" -> "ctrl": the name without extension and trailing replicate number. */
export function guessGroupFromName(name: string): string {
  const base = name.replace(/\.mzml(\.gz)?$/i, '');
  // "ctrl_rep2", "ctrl-r2", "ctrl 2" -> "ctrl"; "ctrl2", "ctrlrep2" -> "ctrl"
  const stripped = (
    /[\s_.-]+(?:rep(?:licate)?|r|run|inj(?:ection)?)?[\s_.-]*\d+$/i.test(base)
      ? base.replace(/[\s_.-]+(?:rep(?:licate)?|r|run|inj(?:ection)?)?[\s_.-]*\d+$/i, '')
      : base.replace(/(?:rep(?:licate)?|run|inj(?:ection)?)?\d+$/i, '')
  ).trim();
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

/** The group labels to send, or null when the user gave none (or not for every file). */
export function groupsToSend(groups: string[], fileCount: number): string[] | null {
  const cleaned = groups.slice(0, fileCount).map((g) => g.trim());
  if (cleaned.length !== fileCount || cleaned.some((g) => !g)) return null;
  return cleaned;
}

export const GcmsGroupAssignment: React.FC<GcmsGroupAssignmentProps> = ({ fileNames, groups, onChange }) => {
  const n = fileNames.length;
  const current = fileNames.map((_, i) => groups[i] ?? '');
  const filled = current.filter((g) => g.trim()).length;
  const partial = filled > 0 && filled < n;

  const design = useMemo(() => {
    if (filled !== n) return null;
    const counts = new Map<string, number>();
    for (const g of current) counts.set(g.trim(), (counts.get(g.trim()) ?? 0) + 1);
    const entries = [...counts.entries()];
    const sizes = entries.map(([, c]) => c);
    if (entries.length < 2) {
      return { entries, text: 'All files are in one group: there is nothing to compare them with.', tone: 'warn' as const };
    }
    if (sizes.every((s) => s === 1)) {
      return { entries, text: 'One file per group: similarity only, no p-values.', tone: 'warn' as const };
    }
    const minP = 1 / distinctPartitions(sizes);
    const perGroupOk = sizes.every((s) => s >= 2);
    const text =
      minP < 0.05
        ? `Smallest possible overall p = ${minP < 0.001 ? '< 0.001' : minP.toFixed(3)}: the group test can show a difference.`
        : `Smallest possible overall (PERMANOVA) p = ${minP.toFixed(2)}: this design can never reach p < 0.05 (per-peak tests still run). Add replicates: 4+ per group for two groups.`;
    return {
      entries,
      text: perGroupOk ? text : `${text} Per-peak tests need 2+ runs in every group.`,
      tone: minP < 0.05 && perGroupOk ? ('ok' as const) : ('warn' as const),
    };
  }, [current, filled, n]);

  const setAt = (i: number, value: string) => {
    const next = [...current];
    next[i] = value.slice(0, MAX_GROUP_LENGTH);
    onChange(next);
  };
  const existing = [...new Set(current.map((g) => g.trim()).filter(Boolean))];

  const presets: [string, () => void][] = [
    ['Each file alone', () => onChange(fileNames.map(() => ''))],
    ['A / B (first half, second half)', () => onChange(fileNames.map((_, i) => (i < Math.ceil(n / 2) ? 'A' : 'B')))],
    ['From file names', () => onChange(fileNames.map(guessGroupFromName))],
  ];

  return (
    <div className="md:col-span-2 bg-gray-700/50 p-4 rounded-lg">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
        <h4 className="text-gray-200 font-semibold">Groups (optional, for statistics)</h4>
        <div className="flex flex-wrap gap-1.5">
          {presets.map(([label, apply]) => (
            <button
              key={label}
              type="button"
              onClick={apply}
              className="px-2.5 py-1 text-xs rounded-md bg-gray-800 border border-gray-600 text-gray-200 hover:bg-gray-700"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-gray-400 mb-3 max-w-3xl">
        Give replicate runs of the same sample the same group name (e.g. <em>control</em>, <em>treated</em>). p-values need
        2+ groups with replicates: with two groups, 4 runs per group are needed to reach p &lt; 0.05. Leave all empty to compare
        similarity only.
      </p>

      <datalist id="gcms-group-names">
        {existing.map((g) => (
          <option key={g} value={g} />
        ))}
      </datalist>
      <ol className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-2">
        {fileNames.map((name, i) => (
          <li key={`${name}-${i}`} className="flex items-center gap-2 text-sm">
            <span className="w-5 text-right text-xs text-gray-500">{i + 1}.</span>
            <span className="flex-1 min-w-0 truncate text-gray-300" title={name}>
              {name}
            </span>
            <input
              type="text"
              list="gcms-group-names"
              value={current[i]}
              maxLength={MAX_GROUP_LENGTH}
              placeholder="group"
              aria-label={`Group of ${name}`}
              onChange={(e) => setAt(i, e.target.value)}
              className="w-36 px-2 py-1 bg-gray-900/70 border border-gray-600 rounded-md text-white text-sm focus:ring-2 focus:ring-blue-500"
            />
          </li>
        ))}
      </ol>

      {partial && (
        <p className="text-xs text-amber-300 mt-3">Name the group of every file, or clear them all (“Each file alone”).</p>
      )}
      {design && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          {design.entries.map(([g, c]) => (
            <span key={g} className="px-2 py-0.5 rounded bg-gray-800 border border-gray-600 text-gray-200">
              {g}: {c} run{c > 1 ? 's' : ''}
            </span>
          ))}
          <span className={design.tone === 'ok' ? 'text-emerald-300' : 'text-amber-300'}>{design.text}</span>
        </div>
      )}
    </div>
  );
};
