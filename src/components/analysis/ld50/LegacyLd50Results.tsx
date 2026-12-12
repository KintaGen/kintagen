// Results logged by the old R worker (drc::drm, LL.2): one LD50 with a delta-method interval and a
// server-drawn PNG. Every field is optional: show what the artifact holds and nothing more.
import React from 'react';
import { num } from './doseResponseFigures';

/** A PNG as a data URL, whether it was stored with or without the prefix. */
export function pngDataUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  return value.startsWith('data:') ? value : `data:image/png;base64,${value}`;
}

function asNumber(value: unknown): number | null {
  const first = Array.isArray(value) ? value[0] : value;
  const n = typeof first === 'string' ? Number(first) : first;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/** model_coefficients as rows of [name, estimate, SE, t, p], whatever shape jsonlite gave it. */
function coefficientRows(value: unknown): (string | number | null)[][] {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) {
    return value
      .filter((row) => Array.isArray(row))
      .map((row, i) => [`coefficient ${i + 1}`, ...(row as unknown[]).map(asNumber)]);
  }
  return Object.entries(value as Record<string, unknown>).map(([name, row]) => [
    name,
    ...(Array.isArray(row) ? row.map(asNumber) : [asNumber(row)]),
  ]);
}

export const LegacyLd50Results: React.FC<{ results: Record<string, unknown> | null | undefined }> = ({ results }) => {
  const r = results ?? {};
  const ld50 = asNumber(r.ld50_estimate);
  const lower = asNumber(r.confidence_interval_lower);
  const upper = asNumber(r.confidence_interval_upper);
  const se = asNumber(r.standard_error);
  const plot = pngDataUrl(r.plot_b64);
  const coefficients = coefficientRows(r.model_coefficients);

  if (ld50 === null && !plot) {
    return (
      <div className="rounded-lg border border-gray-700 bg-gray-900 p-4 text-gray-400">
        This log entry has no LD50 result that can be shown.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      <div className="space-y-4 rounded-lg bg-gray-800 p-3 sm:p-5">
        <div className="border-b border-gray-700 pb-3">
          <h2 className="text-xl font-semibold text-white">Key metrics</h2>
          <p className="text-xs text-gray-400">Earlier analysis (R worker, two-parameter log-logistic model).</p>
        </div>
        <dl className="space-y-3 text-sm">
          <div className="flex items-baseline justify-between">
            <dt className="text-gray-400">LD50 estimate</dt>
            <dd className="font-mono text-lg text-white">{num(ld50)}</dd>
          </div>
          <div className="flex items-baseline justify-between">
            <dt className="text-gray-400">95% confidence interval</dt>
            <dd className="font-mono text-white">
              {lower !== null && upper !== null ? `${num(lower)} – ${num(upper)}` : 'not available'}
            </dd>
          </div>
          {se !== null && (
            <div className="flex items-baseline justify-between">
              <dt className="text-gray-400">Standard error</dt>
              <dd className="font-mono text-white">{num(se)}</dd>
            </div>
          )}
        </dl>
        {coefficients.length > 0 && (
          <details className="text-xs text-gray-400">
            <summary className="cursor-pointer text-gray-300">Model coefficients</summary>
            <table className="mt-2 w-full text-left">
              <tbody>
                {coefficients.map((row, i) => (
                  <tr key={i} className="border-b border-gray-700/60 last:border-0">
                    {row.map((cell, j) => (
                      <td key={j} className="py-1 pr-3 font-mono text-gray-300">
                        {typeof cell === 'number' ? num(cell) : cell ?? '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
        <p className="text-xs text-gray-500">
          LD10/LD90 and the statistical comparison of curves are available for analyses run since the Python worker.
        </p>
      </div>
      <div className="flex min-h-[320px] flex-col justify-center rounded-lg bg-gray-800 p-3 sm:p-5">
        <h2 className="mb-4 text-center text-xl font-semibold text-white">Dose-response plot</h2>
        {plot ? (
          <img src={plot} alt="LD50 dose-response curve" className="h-auto w-full rounded-lg bg-white p-1" />
        ) : (
          <p className="text-center text-sm text-gray-400">No plot was stored with this result.</p>
        )}
      </div>
    </div>
  );
};
