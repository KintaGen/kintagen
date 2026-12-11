import React, { useCallback, useState } from 'react';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { DocumentArrowUpIcon, TrashIcon } from '@heroicons/react/24/outline';
import { ColumnMappingModal, type MappingOptions } from './ColumnMappingModal';

/** One dose-response table, already in the worker's canonical form (dose, affected, total). */
export interface Ld50Dataset {
  id: string;
  /** Name of this curve in the results and the comparison (max 40 characters). */
  label: string;
  /** The file it came from. */
  fileName: string;
  /** Canonical CSV sent to the worker. */
  csv: string;
  doseCount: number;
  individuals: number;
  hasControl: boolean;
}

interface DataInputProps {
  datasets: Ld50Dataset[];
  onChange: (datasets: Ld50Dataset[]) => void;
  disabled?: boolean;
}

export const MAX_LABEL = 40;
export const MAX_FILES = 8;
const REQUIRED_COLUMNS = ['dose', 'response', 'total'];

// Header words, as in the worker (English, Portuguese, Spanish).
const DOSE_WORDS = ['dose', 'doses', 'dosis', 'dosage', 'concentration', 'concentracao', 'concentração', 'concentracion',
  'concentración', 'conc', 'exposure', 'dosagem', 'nivel', 'nível'];
const RESPONSE_WORDS = ['response', 'responses', 'responded', 'affected', 'dead', 'deaths', 'death', 'died', 'killed',
  'mortality', 'mortalidade', 'mortos', 'morto', 'mortes', 'obitos', 'óbitos', 'positive', 'positives', 'events',
  'incidence', 'muertos', 'muertes', 'r'];
const TOTAL_WORDS = ['total', 'n', 'n total', 'ntotal', 'group size', 'size', 'exposed', 'animals', 'animais', 'organisms',
  'subjects', 'individuals', 'individuos', 'indivíduos', 'number tested', 'tested', 'insects', 'larvae', 'larvas', 'nobs'];
const DEATH_WORDS = ['dead', 'death', 'deaths', 'died', 'killed', 'mortality', 'mortalidade', 'mortos', 'morto', 'mortes',
  'obitos', 'óbitos', 'muertos', 'muertes', 'lethal', 'letal'];

function normHeader(text: string): string {
  return text
    .toLowerCase()
    .replace(/[([][^)\]]*[)\]]/g, ' ')
    .replace(/[_\-./]+/g, ' ')
    .replace(/[^a-z0-9%àáâãéêíóôõúüç ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function headerScore(header: string, words: string[]): number {
  const norm = normHeader(header);
  if (!norm) return 0;
  let best = 0;
  for (const word of words) {
    if (norm === word) return 3;
    if (norm.startsWith(`${word} `) || norm.endsWith(` ${word}`)) best = Math.max(best, 2);
    else if (word.length > 2 && norm.includes(word)) best = Math.max(best, 1);
  }
  return best;
}

/** Best column for each field, each column used once. */
function guessMapping(headers: string[]): { mapping: Record<string, string>; percent: boolean } {
  const mapping: Record<string, string> = {};
  const used = new Set<string>();
  const pick = (field: string, words: string[]) => {
    let best: [number, string] | null = null;
    for (const h of headers) {
      if (used.has(h)) continue;
      const s = headerScore(h, words);
      if (s > 0 && (!best || s > best[0])) best = [s, h];
    }
    if (best) {
      mapping[field] = best[1];
      used.add(best[1]);
    }
  };
  pick('dose', DOSE_WORDS);
  pick('response', RESPONSE_WORDS);
  pick('total', TOTAL_WORDS);
  const percent = Boolean(mapping.response && /%|percent|porcent/i.test(mapping.response));
  return { mapping, percent };
}

/** '1,5', '1 234.5', '12%', '> 100' → number. */
function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined) return null;
  let text = String(value).replace(/ /g, ' ').replace('%', '').trim().replace(/^[<>~≈=]+\s*/, '');
  if (!text) return null;
  if (text.includes(',') && text.includes('.')) {
    text = text.lastIndexOf(',') > text.lastIndexOf('.') ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '');
  } else if (text.includes(',')) {
    text = /^\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, '') : text.replace(',', '.');
  }
  const n = Number(text.replace(/\s/g, ''));
  return Number.isFinite(n) ? n : null;
}

function stem(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]{1,5}$/i, '').trim();
}

function defaultLabel(fileName: string, taken: string[]): string {
  const base = (stem(fileName).replace(/[_]+/g, ' ').trim() || 'Sample').slice(0, MAX_LABEL);
  let label = base;
  let i = 2;
  while (taken.includes(label)) {
    const suffix = ` (${i++})`;
    label = base.slice(0, MAX_LABEL - suffix.length) + suffix;
  }
  return label;
}

interface ParsedTable {
  fileName: string;
  headers: string[];
  rows: Record<string, unknown>[];
}

/** The header row: the first of the first 25 rows naming a dose column, else the first non-empty row. */
function tableFromRows(fileName: string, raw: unknown[][]): ParsedTable {
  const rows = raw.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
  if (!rows.length) throw new Error('The file is empty.');
  let headerIndex = rows.slice(0, 25).findIndex((r) => r.some((c) => headerScore(String(c ?? ''), DOSE_WORDS) > 0));
  if (headerIndex < 0) headerIndex = 0;
  const seen = new Map<string, number>();
  const headers = rows[headerIndex].map((c, i) => {
    let h = String(c ?? '').trim() || `column ${i + 1}`;
    const count = seen.get(h) ?? 0;
    seen.set(h, count + 1);
    if (count) h = `${h} (${count + 1})`;
    return h;
  });
  const records = rows.slice(headerIndex + 1).map((r) => {
    const rec: Record<string, unknown> = {};
    headers.forEach((h, i) => { rec[h] = r[i]; });
    return rec;
  });
  return { fileName, headers, rows: records };
}

async function readTable(file: File): Promise<ParsedTable> {
  if (/\.(xlsx|xlsm|xls)$/i.test(file.name)) {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    if (!sheet) throw new Error('The workbook has no sheet.');
    return tableFromRows(file.name, XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true }) as unknown[][]);
  }
  return tableFromText(file.name, await file.text());
}

function tableFromText(fileName: string, text: string): ParsedTable {
  const parsed = Papa.parse<string[]>(text.trim(), { skipEmptyLines: true, delimitersToGuess: [',', ';', '\t', '|'] });
  if (!parsed.data.length) throw new Error('No rows could be read.');
  return tableFromRows(fileName, parsed.data);
}

/** The canonical CSV, keeping the dose unit and whether the response counts deaths in the headers. */
function buildDataset(
  table: ParsedTable,
  mapping: Record<string, string>,
  options: MappingOptions,
  label: string
): Ld50Dataset {
  const unit = mapping.dose.match(/[([]([^)\]]{1,20})[)\]]/)?.[1]?.trim();
  const responseName = DEATH_WORDS.some((w) => normHeader(mapping.response).includes(w)) ? 'dead' : 'response';
  const lines = [`${unit ? `dose (${unit})` : 'dose'},${responseName},total`];
  let doseCount = 0;
  let individuals = 0;
  let hasControl = false;
  let skipped = 0;
  for (const row of table.rows) {
    const dose = parseNumber(row[mapping.dose]);
    const value = parseNumber(row[mapping.response]);
    const total = options.fixedTotal ?? parseNumber(row[mapping.total]);
    if (dose === null || value === null || total === null || dose < 0 || total <= 0) {
      skipped += 1;
      continue;
    }
    let affected = options.percent ? (value / 100) * total : value;
    if (options.percent && value <= 1 && value > 0 && table.rows.every((r) => (parseNumber(r[mapping.response]) ?? 0) <= 1)) {
      affected = value * total; // fractions 0-1 in a "percent" column
    }
    if (affected < 0 || affected > total + 1e-9) {
      throw new Error(`Dose ${dose}: ${value} affected out of ${total} is impossible. Check the column mapping.`);
    }
    lines.push(`${dose},${Number(affected.toFixed(6))},${total}`);
    individuals += total;
    if (dose > 0) doseCount += 1;
    else hasControl = true;
  }
  if (doseCount < 2) {
    throw new Error(
      `Fewer than two usable doses above zero${skipped ? ` (${skipped} row(s) without numbers were skipped)` : ''}. ` +
        'Check the column mapping.'
    );
  }
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label,
    fileName: table.fileName,
    csv: `${lines.join('\n')}\n`,
    doseCount,
    individuals,
    hasControl,
  };
}

/** Two compounds with clearly different potency, for trying the comparison. */
const EXAMPLES: { name: string; csv: string }[] = [
  {
    name: 'compound_A.csv',
    csv: 'dose (mg/kg),dead,total\n0,1,20\n2,1,20\n4,3,20\n8,8,20\n16,13,20\n32,18,20\n64,20,20\n',
  },
  {
    name: 'compound_B.csv',
    csv: 'dose (mg/kg),dead,total\n0,0,20\n1,2,20\n2,5,20\n4,10,20\n8,16,20\n16,19,20\n32,20,20\n',
  },
];

interface PendingMapping {
  table: ParsedTable;
  mapping: Record<string, string>;
  percent: boolean;
}

export const DataInput: React.FC<DataInputProps> = ({ datasets, onChange, disabled }) => {
  const [errors, setErrors] = useState<string[]>([]);
  const [queue, setQueue] = useState<PendingMapping[]>([]);
  const [pasted, setPasted] = useState('');

  const add = useCallback(
    (items: Omit<Ld50Dataset, 'label'>[] | Ld50Dataset[]) => {
      const taken = datasets.map((d) => d.label);
      const next = [...datasets];
      for (const item of items) {
        if (next.length >= MAX_FILES) {
          setErrors((e) => [...e, `At most ${MAX_FILES} files can be compared at once; ${item.fileName} was not added.`]);
          continue;
        }
        const label = 'label' in item && item.label ? item.label : defaultLabel(item.fileName, taken);
        taken.push(label);
        next.push({ ...item, label } as Ld50Dataset);
      }
      onChange(next);
    },
    [datasets, onChange]
  );

  /** Import directly when every column is recognised, otherwise ask for the mapping. */
  const ingest = useCallback(
    (tables: ParsedTable[]) => {
      const ready: Omit<Ld50Dataset, 'label'>[] = [];
      const toMap: PendingMapping[] = [];
      for (const table of tables) {
        const { mapping, percent } = guessMapping(table.headers);
        if (REQUIRED_COLUMNS.every((c) => mapping[c])) {
          try {
            const { label: _l, ...rest } = buildDataset(table, mapping, { percent }, '');
            void _l;
            ready.push(rest);
            continue;
          } catch {
            // fall through: let the user check the mapping
          }
        }
        toMap.push({ table, mapping, percent });
      }
      if (ready.length) add(ready);
      if (toMap.length) setQueue((q) => [...q, ...toMap]);
    },
    [add]
  );

  const handleFiles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    setErrors([]);
    const tables: ParsedTable[] = [];
    const problems: string[] = [];
    for (const file of files) {
      if (!/\.(csv|tsv|txt|xlsx|xlsm|xls)$/i.test(file.name)) {
        problems.push(`${file.name}: unsupported file type. Use CSV, TSV or Excel (.xlsx).`);
        continue;
      }
      try {
        tables.push(await readTable(file));
      } catch (err: any) {
        problems.push(`${file.name}: ${err?.message ?? 'could not be read.'}`);
      }
    }
    setErrors(problems);
    ingest(tables);
  };

  const current = queue[0];
  const confirmMapping = (mapping: Record<string, string>, options: MappingOptions = {}) => {
    if (!current) return;
    try {
      const { label: _l, ...rest } = buildDataset(current.table, mapping, options, '');
      void _l;
      add([rest]);
      setQueue((q) => q.slice(1));
    } catch (err: any) {
      setErrors((e) => [...e, `${current.table.fileName}: ${err?.message ?? 'could not be imported.'}`]);
      setQueue((q) => q.slice(1));
    }
  };

  // Keep labels unique as the user edits them (the worker would add a suffix otherwise).
  const duplicate = new Set(
    datasets.map((d) => d.label.trim()).filter((l, i, all) => l && all.indexOf(l) !== i)
  );
  const emptyLabel = datasets.some((d) => !d.label.trim());

  const rename = (id: string, label: string) =>
    onChange(datasets.map((d) => (d.id === id ? { ...d, label: label.slice(0, MAX_LABEL) } : d)));
  const remove = (id: string) => onChange(datasets.filter((d) => d.id !== id));

  const addPasted = () => {
    if (!pasted.trim()) return;
    setErrors([]);
    try {
      ingest([tableFromText(`Pasted data ${datasets.length + 1}.csv`, pasted)]);
      setPasted('');
    } catch (err: any) {
      setErrors([`Pasted data: ${err?.message ?? 'could not be read.'}`]);
    }
  };

  const loadExamples = () => {
    setErrors([]);
    ingest(EXAMPLES.map((e) => tableFromText(e.name, e.csv)));
  };

  return (
    <div className="space-y-4 rounded-lg bg-gray-700/50 p-4">
      <ColumnMappingModal
        isOpen={Boolean(current)}
        requiredColumns={REQUIRED_COLUMNS}
        uploadedHeaders={current?.table.headers ?? []}
        initialMapping={current?.mapping}
        initialPercent={current?.percent}
        fileName={current?.table.fileName}
        onConfirm={confirmMapping}
        onCancel={() => setQueue((q) => q.slice(1))}
      />

      <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
        <div className="space-y-2">
          <label
            htmlFor="ld50-files"
            className={`flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-gray-600 bg-gray-800 p-5 text-center transition-colors hover:bg-gray-700 ${disabled ? 'pointer-events-none opacity-50' : ''}`}
          >
            <DocumentArrowUpIcon className="mb-2 h-8 w-8 text-gray-400" />
            <span className="font-semibold text-blue-400">Add files</span>
            <span className="mt-1 text-xs text-gray-400">CSV, TSV or Excel · one curve per file · up to {MAX_FILES}</span>
            <input
              id="ld50-files"
              type="file"
              multiple
              className="hidden"
              accept=".csv,.tsv,.txt,.xls,.xlsx,.xlsm,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={handleFiles}
              disabled={disabled}
            />
          </label>
          <button
            type="button"
            onClick={loadExamples}
            disabled={disabled}
            className="text-xs text-blue-300 underline-offset-2 hover:underline disabled:opacity-50"
          >
            Or load an example (two compounds)
          </button>
        </div>
        <div className="flex flex-col">
          <label htmlFor="ld50-paste" className="text-sm text-gray-300">Or paste a table</label>
          <textarea
            id="ld50-paste"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder={'dose,dead,total\n0,0,20\n1,2,20\n2,6,20'}
            rows={4}
            className="mt-1 w-full flex-1 rounded-md border border-gray-600 bg-gray-900/70 p-2 font-mono text-sm text-white placeholder-gray-500 focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={addPasted}
            disabled={disabled || !pasted.trim()}
            className="mt-2 self-end rounded bg-gray-600 px-3 py-1 text-xs text-gray-100 hover:bg-gray-500 disabled:opacity-50"
          >
            Add pasted data
          </button>
        </div>
      </div>

      {errors.length > 0 && (
        <div className="space-y-1 text-sm text-red-400">
          {errors.map((e) => <p key={e}>{e}</p>)}
        </div>
      )}

      {datasets.length > 0 ? (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-gray-200">
              {datasets.length} curve{datasets.length === 1 ? '' : 's'}
              {datasets.length > 1 ? ' — will be compared statistically' : ''}
            </span>
            <button type="button" onClick={() => onChange([])} disabled={disabled}
              className="rounded bg-gray-600 px-2 py-1 text-xs text-gray-200 hover:bg-gray-500 disabled:opacity-50">
              Clear all
            </button>
          </div>
          <ul className="divide-y divide-gray-700 rounded-md border border-gray-700 bg-gray-900/40">
            {datasets.map((d, i) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <span className="w-5 text-right text-xs text-gray-500">{i + 1}.</span>
                <input
                  value={d.label}
                  maxLength={MAX_LABEL}
                  onChange={(e) => rename(d.id, e.target.value)}
                  disabled={disabled}
                  aria-label={`Label for ${d.fileName}`}
                  className={`w-56 rounded border bg-gray-800 px-2 py-1 text-sm text-white focus:ring-2 focus:ring-blue-500 ${
                    duplicate.has(d.label.trim()) || !d.label.trim() ? 'border-amber-500' : 'border-gray-600'
                  }`}
                />
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-gray-400" title={d.fileName}>{d.fileName}</span>
                <span className="text-xs text-gray-400">
                  {d.doseCount} doses · {d.individuals} individuals{d.hasControl ? ' · control' : ''}
                </span>
                <button type="button" onClick={() => remove(d.id)} disabled={disabled}
                  className="text-gray-400 hover:text-red-400 disabled:opacity-50" aria-label={`Remove ${d.fileName}`}>
                  <TrashIcon className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          {(duplicate.size > 0 || emptyLabel) && (
            <p className="mt-2 text-xs text-amber-300">Give every curve its own, non-empty label.</p>
          )}
          {datasets.length === 1 && (
            <p className="mt-2 text-xs text-gray-400">Add a second file to compare curves (for example two compounds, strains or batches).</p>
          )}
        </div>
      ) : (
        <p className="text-sm text-gray-400">
          No data yet. Each file needs one row per dose with the dose, the number affected and the group size.
        </p>
      )}
    </div>
  );
};

/** True when every dataset has its own non-empty label. */
export function labelsAreValid(datasets: Ld50Dataset[]): boolean {
  const labels = datasets.map((d) => d.label.trim());
  return labels.every(Boolean) && new Set(labels).size === labels.length;
}
