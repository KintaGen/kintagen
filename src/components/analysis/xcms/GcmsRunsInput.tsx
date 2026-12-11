import React, { useState } from 'react';
import { ArrowPathIcon, DocumentArrowUpIcon, TrashIcon } from '@heroicons/react/24/outline';
import InfoPopover from '../../InfoPopover';
import { groupColor } from '../gcms/statsFormat';
import { loadGcmsExamples } from './gcmsExamples';
import {
  MAX_GCMS_FILES,
  MAX_GROUP_LENGTH,
  MAX_LABEL,
  MZML_PATTERN,
  badLabels,
  designNote,
  groupNames,
  groupsAreValid,
  guessGroupFromName,
  runsFromFiles,
  type GcmsRun,
} from './gcmsRuns';

interface GcmsRunsInputProps {
  runs: GcmsRun[];
  onChange: (runs: GcmsRun[]) => void;
  disabled?: boolean;
}

function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const GcmsRunsInput: React.FC<GcmsRunsInputProps> = ({ runs, onChange, disabled }) => {
  const [errors, setErrors] = useState<string[]>([]);
  const [loadingExample, setLoadingExample] = useState(false);
  const [dragging, setDragging] = useState(false);

  const addFiles = (files: File[]) => {
    const problems: string[] = [];
    const accepted = files.filter((f) => {
      if (MZML_PATTERN.test(f.name)) return true;
      problems.push(`${f.name}: not an .mzML or .mzML.gz file.`);
      return false;
    });
    const room = MAX_GCMS_FILES - runs.length;
    if (accepted.length > room) {
      problems.push(
        `At most ${MAX_GCMS_FILES} runs can be analysed together; ${accepted.length - Math.max(room, 0)} file(s) were not added.`
      );
    }
    setErrors(problems);
    const added = accepted.slice(0, Math.max(room, 0));
    if (!added.length) return;
    // New runs join the current grouping: empty group when the others have none.
    onChange([...runs, ...runsFromFiles(added, runs)]);
  };

  const handleFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    addFiles(files);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    addFiles(Array.from(event.dataTransfer.files ?? []));
  };

  const loadExample = async () => {
    setErrors([]);
    setLoadingExample(true);
    try {
      onChange(await loadGcmsExamples());
    } catch (err: any) {
      setErrors([`The example could not be loaded: ${err?.message ?? err}`]);
    } finally {
      setLoadingExample(false);
    }
  };

  const update = (id: string, patch: Partial<GcmsRun>) => onChange(runs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const remove = (id: string) => onChange(runs.filter((r) => r.id !== id));
  const setGroups = (fn: (r: GcmsRun, i: number) => string) =>
    onChange(runs.map((r, i) => ({ ...r, group: fn(r, i).slice(0, MAX_GROUP_LENGTH) })));

  const bad = badLabels(runs);
  const names = groupNames(runs);
  const note = designNote(runs);
  const partialGroups = !groupsAreValid(runs);
  const n = runs.length;

  return (
    <div className="space-y-4 rounded-lg bg-gray-700/50 p-4">
      <div className="space-y-2">
        <label
          htmlFor="gcms-files"
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed p-5 text-center transition-colors hover:bg-gray-700 ${
            dragging ? 'border-blue-400 bg-gray-700' : 'border-gray-600 bg-gray-800'
          } ${disabled || n >= MAX_GCMS_FILES ? 'pointer-events-none opacity-50' : ''}`}
        >
          <DocumentArrowUpIcon className="mb-2 h-8 w-8 text-gray-400" />
          <span className="font-semibold text-blue-400">Add files</span>
          <span className="mt-1 text-xs text-gray-400">
            .mzML or .mzML.gz · one run per file · up to {MAX_GCMS_FILES}
          </span>
          <input
            id="gcms-files"
            type="file"
            multiple
            className="hidden"
            accept=".mzml,.mzML,.gz"
            onChange={handleFiles}
            disabled={disabled}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={loadExample}
            disabled={disabled || loadingExample}
            className="inline-flex items-center text-xs text-blue-300 underline-offset-2 hover:underline disabled:opacity-50"
          >
            {loadingExample && <ArrowPathIcon className="mr-1 h-3.5 w-3.5 animate-spin" />}
            Or load an example (4 control vs 4 treated runs)
          </button>
          <span className="inline-flex items-center text-xs text-gray-400">
            Instrument files need converting first
            <InfoPopover title="Getting .mzML files" size="sm">
              <p>
                Most instruments save data in a vendor format. Convert it to .mzML with{' '}
                <a
                  href="https://proteowizard.sourceforge.io/download.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-blue-400 hover:underline"
                >
                  ProteoWizard msConvert
                </a>
                . Gzip-compressed .mzML.gz files are accepted too, and upload faster.
              </p>
            </InfoPopover>
          </span>
        </div>
      </div>

      {errors.length > 0 && (
        <div className="space-y-1 text-sm text-red-400">
          {errors.map((e) => <p key={e}>{e}</p>)}
        </div>
      )}

      {n > 0 ? (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-gray-200">
              {n} run{n === 1 ? '' : 's'}
              {n > 1 ? ' — all will be aligned and compared' : ''}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {n > 1 && (
                <>
                  <span className="text-gray-400">Groups:</span>
                  {(
                    [
                      ['None', () => setGroups(() => '')],
                      ['A / B halves', () => setGroups((_, i) => (i < Math.ceil(n / 2) ? 'A' : 'B'))],
                      ['From labels', () => setGroups((r) => guessGroupFromName(r.label))],
                    ] as [string, () => void][]
                  ).map(([label, apply]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={apply}
                      disabled={disabled}
                      className="rounded bg-gray-600 px-2 py-1 text-gray-100 hover:bg-gray-500 disabled:opacity-50"
                    >
                      {label}
                    </button>
                  ))}
                  <span className="mx-1 h-4 w-px bg-gray-600" aria-hidden />
                </>
              )}
              <button
                type="button"
                onClick={() => { onChange([]); setErrors([]); }}
                disabled={disabled}
                className="rounded bg-gray-600 px-2 py-1 text-gray-200 hover:bg-gray-500 disabled:opacity-50"
              >
                Clear all
              </button>
            </div>
          </div>

          <datalist id="gcms-group-names">
            {names.map((g) => <option key={g} value={g} />)}
          </datalist>
          <ul className="divide-y divide-gray-700 rounded-md border border-gray-700 bg-gray-900/40">
            <li className="hidden gap-3 px-3 py-1.5 text-[11px] uppercase tracking-wide text-gray-500 sm:flex">
              <span className="w-5" />
              <span className="w-52">Label</span>
              {n > 1 && <span className="w-40">Group</span>}
              <span className="flex-1">File</span>
            </li>
            {runs.map((r, i) => {
              const k = names.indexOf(r.group.trim());
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                  <span className="w-5 text-right text-xs text-gray-500">{i + 1}.</span>
                  <input
                    value={r.label}
                    maxLength={MAX_LABEL}
                    onChange={(e) => update(r.id, { label: e.target.value.slice(0, MAX_LABEL) })}
                    disabled={disabled}
                    aria-label={`Label for ${r.file.name}`}
                    className={`w-52 rounded border bg-gray-800 px-2 py-1 text-sm text-white focus:ring-2 focus:ring-blue-500 ${
                      bad.has(r.label.trim()) || !r.label.trim() ? 'border-amber-500' : 'border-gray-600'
                    }`}
                  />
                  {n > 1 && (
                    <div className="relative w-40">
                      <span
                        className="pointer-events-none absolute left-2 top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full"
                        style={{ backgroundColor: k >= 0 ? groupColor(k) : 'transparent', border: k >= 0 ? 'none' : '1px dashed #6b7280' }}
                        aria-hidden
                      />
                      <input
                        list="gcms-group-names"
                        value={r.group}
                        maxLength={MAX_GROUP_LENGTH}
                        placeholder="no group"
                        onChange={(e) => update(r.id, { group: e.target.value.slice(0, MAX_GROUP_LENGTH) })}
                        disabled={disabled}
                        aria-label={`Group of ${r.label || r.file.name}`}
                        className={`w-full rounded border bg-gray-800 py-1 pl-6 pr-2 text-sm text-white placeholder-gray-500 focus:ring-2 focus:ring-blue-500 ${
                          partialGroups && !r.group.trim() ? 'border-amber-500' : 'border-gray-600'
                        }`}
                      />
                    </div>
                  )}
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-gray-400" title={r.file.name}>
                    {r.file.name}
                  </span>
                  <span className="text-xs text-gray-500">{fileSize(r.file.size)}</span>
                  <button
                    type="button"
                    onClick={() => remove(r.id)}
                    disabled={disabled}
                    className="text-gray-400 hover:text-red-400 disabled:opacity-50"
                    aria-label={`Remove ${r.file.name}`}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-2 space-y-1 text-xs">
            {bad.size > 0 && <p className="text-amber-300">Give every run its own, non-empty label.</p>}
            {partialGroups && (
              <p className="text-amber-300">Give every run a group, or none of them (“None”).</p>
            )}
            {note && (
              <div className="flex flex-wrap items-center gap-2">
                {note.groups.map(([g, c]) => (
                  <span key={g} className="inline-flex items-center rounded-full border border-gray-600 bg-gray-800 px-2 py-0.5 text-gray-200">
                    <span className="mr-1.5 h-2 w-2 rounded-full" style={{ backgroundColor: groupColor(names.indexOf(g)) }} aria-hidden />
                    {g} · {c} run{c > 1 ? 's' : ''}
                  </span>
                ))}
                <span className={note.tone === 'ok' ? 'text-emerald-300' : 'text-amber-300'}>{note.text}</span>
              </div>
            )}
            {n === 1 && (
              <p className="text-gray-400">Add more runs to compare samples (for example replicates of a control and a treated sample).</p>
            )}
            {n > 1 && names.length === 0 && (
              <p className="text-gray-400">
                No groups: the runs are compared by similarity only. Give replicates the same group name to test whether
                groups differ.
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-gray-400">
          No runs yet. Each file is one full-scan GC-MS run (EI); add replicate runs to compare samples statistically.
        </p>
      )}
    </div>
  );
};
