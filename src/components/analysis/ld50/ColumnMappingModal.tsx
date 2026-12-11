// src/components/analysis/ld50/ColumnMappingModal.tsx

import React from 'react';

export interface MappingOptions {
  /** One group size for every dose, when the file has no group-size column. */
  fixedTotal?: number;
  /** The response column holds percentages (0-100) rather than counts. */
  percent?: boolean;
}

interface ColumnMappingModalProps {
  isOpen: boolean;
  requiredColumns: string[];
  uploadedHeaders: string[];
  onConfirm: (mapping: Record<string, string>, options?: MappingOptions) => void;
  onCancel: () => void;
  /** Columns guessed from the headers, pre-selected for the user to check. */
  initialMapping?: Record<string, string>;
  fileName?: string;
  initialPercent?: boolean;
}

const FIELD_HELP: Record<string, string> = {
  dose: 'Dose or concentration (0 = untreated control)',
  response: 'Number affected (e.g. dead), or a percentage',
  total: 'Group size (individuals per dose)',
};

const FIXED = '__fixed__';

export const ColumnMappingModal: React.FC<ColumnMappingModalProps> = ({
  isOpen,
  requiredColumns,
  uploadedHeaders,
  onConfirm,
  onCancel,
  initialMapping,
  fileName,
  initialPercent,
}) => {
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [fixedTotal, setFixedTotal] = React.useState('');
  const [percent, setPercent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // A new file: start from its guesses.
  React.useEffect(() => {
    if (!isOpen) return;
    setMapping(initialMapping ?? {});
    setFixedTotal('');
    setPercent(Boolean(initialPercent));
    setError(null);
  }, [isOpen, initialMapping, initialPercent, fileName]);

  const handleSubmit = () => {
    if (!requiredColumns.every((col) => mapping[col])) {
      setError('Please choose a column for every field.');
      return;
    }
    if (mapping.total === FIXED) {
      const n = Number(fixedTotal);
      if (!Number.isFinite(n) || n <= 0) {
        setError('Enter the group size used at every dose.');
        return;
      }
      const { total: _unused, ...rest } = mapping;
      void _unused;
      onConfirm(rest, { fixedTotal: n, percent });
      return;
    }
    onConfirm(mapping, { percent });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-70">
      <div className="w-full max-w-lg rounded-lg bg-gray-800 p-6 shadow-xl">
        <h3 className="mb-1 text-xl font-bold text-white">Map your columns</h3>
        {fileName && <p className="mb-2 truncate font-mono text-xs text-gray-400" title={fileName}>{fileName}</p>}
        <p className="mb-5 text-sm text-gray-400">
          Match the spreadsheet&apos;s columns to the fields the analysis needs. Guesses are pre-selected; check them.
        </p>

        <div className="space-y-4">
          {requiredColumns.map((reqCol) => (
            <div key={reqCol} className="grid grid-cols-2 items-center gap-4">
              <label htmlFor={`map-${reqCol}`} className="text-right">
                <span className="block font-semibold text-gray-200">{reqCol}</span>
                <span className="block text-xs text-gray-500">{FIELD_HELP[reqCol]}</span>
              </label>
              <div className="space-y-2">
                <select
                  id={`map-${reqCol}`}
                  value={mapping[reqCol] ?? ''}
                  onChange={(e) => setMapping((prev) => ({ ...prev, [reqCol]: e.target.value }))}
                  className="w-full rounded-md border border-gray-600 bg-gray-700 p-2 text-white focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select a column...</option>
                  {uploadedHeaders.map((header) => (
                    <option key={header} value={header}>{header}</option>
                  ))}
                  {reqCol === 'total' && <option value={FIXED}>Same size for every dose…</option>}
                </select>
                {reqCol === 'total' && mapping.total === FIXED && (
                  <input
                    type="number"
                    min={1}
                    value={fixedTotal}
                    onChange={(e) => setFixedTotal(e.target.value)}
                    placeholder="e.g. 20"
                    className="w-full rounded-md border border-gray-600 bg-gray-700 p-2 text-white"
                  />
                )}
                {reqCol === 'response' && (
                  <label className="flex items-center gap-2 text-xs text-gray-300">
                    <input type="checkbox" checked={percent} onChange={(e) => setPercent(e.target.checked)} />
                    Values are percentages (0–100)
                  </label>
                )}
              </div>
            </div>
          ))}
        </div>

        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

        <div className="mt-8 flex justify-end space-x-3">
          <button onClick={onCancel} className="rounded bg-gray-600 px-4 py-2 text-gray-200 hover:bg-gray-500">
            Skip this file
          </button>
          <button onClick={handleSubmit} className="rounded bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500">
            Confirm and import
          </button>
        </div>
      </div>
    </div>
  );
};
