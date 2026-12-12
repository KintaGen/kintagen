// Dose-response results: ported from Invoka's DoseResponseView and extended with LD10/LD50/LD90
// per file and the statistical comparison of 2+ curves (kintagen-r-api app/doseresponse_stats.py).
import React, { useMemo, useState } from 'react';
import { PlotlyChart, type PlotlyChartHandle } from '../gcms/PlotlyChart';
import type {
  CurveComparison,
  CurveTest,
  DoseResponseResults,
  DoseResponseSample,
  PairwiseRatio,
} from '../../../types/doseresponse';
import {
  LEVELS,
  effectName,
  effectPrefix,
  fmtP,
  forestFigure,
  num,
  overlayFigure,
  sampleEffectiveDoses,
  sampleFigure,
  sampleTotals,
  seriesColor,
  withUnit,
} from './doseResponseFigures';

const CHART_CONFIG = { displaylogo: false, responsive: true } as const;

function csvCell(value: string | number | boolean | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// --------------------------------------------------------------------------- small pieces

function Chip({ label, value, sub, tone = 'plain' }: {
  label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'plain' | 'warn' | 'good';
}) {
  const colour = tone === 'warn' ? 'text-amber-300' : tone === 'good' ? 'text-emerald-300' : 'text-gray-100';
  return (
    <div className="rounded-lg border border-gray-700 bg-gray-900/60 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-gray-400">{label}</div>
      <div className={`text-sm font-semibold ${colour}`}>{value}</div>
      {sub && <div className="text-xs text-gray-400">{sub}</div>}
    </div>
  );
}

function Badge({ on, yes = 'differs', no = 'n.s.' }: { on: boolean; yes?: string; no?: string }) {
  return on ? (
    <span className="inline-block whitespace-nowrap rounded-full border border-emerald-600/60 bg-emerald-900/40 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
      {yes}
    </span>
  ) : (
    <span className="inline-block whitespace-nowrap rounded-full border border-gray-600 bg-gray-800 px-2 py-0.5 text-[11px] text-gray-300">
      {no}
    </span>
  );
}

function Segmented<T extends string | number>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label?: string;
}) {
  return (
    <div className="flex items-center gap-2 text-xs">
      {label && <span className="text-gray-400">{label}</span>}
      <div className="flex gap-1 rounded-md bg-gray-900 p-1">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            onClick={() => onChange(o.value)}
            className={`rounded px-2.5 py-1 ${
              o.value === value ? 'bg-blue-600 font-semibold text-white' : 'text-gray-300 hover:bg-gray-800'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SeriesDot({ index }: { index: number }) {
  return (
    <span
      className="mr-2 inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full align-middle"
      style={{ backgroundColor: seriesColor(index) }}
      aria-hidden
    />
  );
}

function testStatistic(test: CurveTest): string {
  if (test.statistic === null || test.statistic === undefined) return '—';
  return test.method === 'F'
    ? `F(${test.df}, ${test.df2}) = ${num(test.statistic, 3)}`
    : `χ²(${test.df}) = ${num(test.statistic, 3)}`;
}

function testReading(key: string, test: CurveTest, parallelRejected: boolean): string {
  if (key === 'parallelism') {
    return test.significant
      ? 'The slopes differ: how much more potent one curve is depends on the response level.'
      : 'Consistent with parallel slopes (a shift along the dose axis).';
  }
  if (key === 'equality') {
    return test.significant ? 'The curves differ.' : 'No evidence the curves differ (not proof they are identical).';
  }
  const base = test.significant
    ? 'With a common slope, the curves sit at different doses.'
    : 'With a common slope, no evidence of a shift along the dose axis.';
  return parallelRejected ? `${base} Only meaningful when the slopes are parallel, which they are not here.` : base;
}

/** 'Mutant 2.9× more potent' from ED_a / ED_b. */
function potencyReading(row: { a: string; b: string; ratio: number | null; significant: boolean }): string {
  if (row.ratio === null || row.ratio === undefined) return '—';
  if (!row.significant) return 'no clear difference';
  return row.ratio >= 1
    ? `${row.b} ${num(row.ratio, 3)}× more potent`
    : `${row.a} ${num(1 / row.ratio, 3)}× more potent`;
}

function ciText(lower: number | null | undefined, upper: number | null | undefined, digits = 3): string {
  return lower && upper ? `${num(lower, digits)} – ${num(upper, digits)}` : 'not bounded';
}

// --------------------------------------------------------------------------- comparison

function VerdictBanner({ comparison }: { comparison: CurveComparison }) {
  const verdict = comparison.verdict;
  if (!verdict) return null;
  const tone = verdict.different
    ? 'border-emerald-700/70 bg-emerald-950/40'
    : 'border-sky-800/70 bg-sky-950/30';
  return (
    <section className={`rounded-lg border p-3 sm:p-5 ${tone}`}>
      <div className="text-[11px] uppercase tracking-wide text-gray-400">
        Statistical comparison of {comparison.k ?? comparison.samples.length} curves
      </div>
      <h3 className="mt-1 text-lg font-semibold text-white">{verdict.headline}</h3>
      <ul className="mt-2 space-y-1 text-sm text-gray-200">
        {verdict.details.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

function TestsTable({ comparison }: { comparison: CurveComparison }) {
  const tests = comparison.tests;
  if (!tests) return null;
  const parallelRejected = Boolean(tests.parallelism?.significant);
  const rows = (['equality', 'parallelism', 'equal_position'] as const)
    .map((key) => [key, tests[key]] as const)
    .filter((entry): entry is readonly [typeof entry[0], CurveTest] => Boolean(entry[1]));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-gray-400">
          <tr className="border-b border-gray-700">
            <th className="py-2 pr-4 font-medium">Test</th>
            <th className="py-2 pr-4 font-medium">Statistic</th>
            <th className="py-2 pr-4 font-medium">p</th>
            <th className="py-2 pr-4 font-medium">Result</th>
            <th className="py-2 font-medium">Reading</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, test]) => (
            <tr key={key} className="border-b border-gray-700/60 align-top last:border-0">
              <td className="py-2 pr-4">
                <div className="font-medium text-gray-100">{test.name}</div>
                <div className="text-xs text-gray-400">{test.description}</div>
              </td>
              <td className="whitespace-nowrap py-2 pr-4 font-mono text-gray-200">{testStatistic(test)}</td>
              <td className="whitespace-nowrap py-2 pr-4 font-mono text-gray-200">{fmtP(test.p_value)}</td>
              <td className="py-2 pr-4">
                <Badge on={test.significant} yes={key === 'parallelism' ? 'not parallel' : 'differs'} />
              </td>
              <td className="py-2 text-gray-300">{testReading(key, test, parallelRejected)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PairwiseTable({ rows, unit, labels }: { rows: PairwiseRatio[]; unit: string | null; labels: string[] }) {
  if (!rows.length) return <p className="text-sm text-gray-400">No pairwise ratios at this level.</p>;
  const index = (label: string) => labels.indexOf(label);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-gray-400">
          <tr className="border-b border-gray-700">
            <th className="py-2 pr-4 font-medium">Pair (A vs B)</th>
            <th className="py-2 pr-4 font-medium">{rows[0].name} A</th>
            <th className="py-2 pr-4 font-medium">{rows[0].name} B</th>
            <th className="py-2 pr-4 font-medium">Ratio A / B (95% CI)</th>
            <th className="py-2 pr-4 font-medium">p</th>
            <th className="py-2 pr-4 font-medium">p (Holm)</th>
            <th className="py-2 font-medium">Reading</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.a}|${row.b}|${row.level}`} className="border-b border-gray-700/60 last:border-0">
              <td className="py-2 pr-4 text-gray-100">
                <div className="flex items-center"><SeriesDot index={index(row.a)} />{row.a}</div>
                <div className="flex items-center"><SeriesDot index={index(row.b)} />{row.b}</div>
              </td>
              <td className="whitespace-nowrap py-2 pr-4 text-gray-200">{withUnit(row.dose_a, unit)}</td>
              <td className="whitespace-nowrap py-2 pr-4 text-gray-200">{withUnit(row.dose_b, unit)}</td>
              <td className="whitespace-nowrap py-2 pr-4 font-mono text-gray-100">
                {row.ratio === null ? '—' : `${num(row.ratio, 3)} (${ciText(row.lower, row.upper)})`}
              </td>
              <td className="whitespace-nowrap py-2 pr-4 font-mono text-gray-300">{fmtP(row.p_value)}</td>
              <td className="whitespace-nowrap py-2 pr-4 font-mono text-gray-100">{fmtP(row.p_adjusted)}</td>
              <td className="py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge on={row.significant} />
                  <span className="text-gray-300">{row.note ?? potencyReading(row)}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** k x k grid of ED_row / ED_column at one level; bold green where the Holm-adjusted p < 0.05. */
function RatioMatrix({ rows, labels }: { rows: PairwiseRatio[]; labels: string[] }) {
  const lookup = (a: string, b: string) => {
    const direct = rows.find((r) => r.a === a && r.b === b);
    if (direct) return { ratio: direct.ratio, lower: direct.lower, upper: direct.upper, sig: direct.significant };
    const inverse = rows.find((r) => r.a === b && r.b === a);
    if (!inverse || inverse.ratio === null) return null;
    return {
      ratio: 1 / inverse.ratio,
      lower: inverse.upper ? 1 / inverse.upper : null,
      upper: inverse.lower ? 1 / inverse.lower : null,
      sig: inverse.significant,
    };
  };
  return (
    <div className="overflow-x-auto">
      <table className="text-sm">
        <thead>
          <tr>
            <th className="p-2 text-left text-xs font-medium text-gray-400">row ÷ column</th>
            {labels.map((l, j) => (
              <th key={l} className="p-2 text-left text-xs font-medium text-gray-300">
                <span className="flex items-center"><SeriesDot index={j} />{l}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((a, i) => (
            <tr key={a} className="border-t border-gray-700/60">
              <th className="p-2 text-left text-xs font-medium text-gray-300">
                <span className="flex items-center"><SeriesDot index={i} />{a}</span>
              </th>
              {labels.map((b) => {
                if (a === b) return <td key={b} className="p-2 text-center text-gray-600">—</td>;
                const cell = lookup(a, b);
                return (
                  <td key={b} className={`p-2 ${cell?.sig ? 'bg-emerald-950/40' : ''}`}>
                    <div className={`font-mono ${cell?.sig ? 'font-semibold text-emerald-200' : 'text-gray-200'}`}>
                      {cell?.ratio != null ? `${num(cell.ratio, 3)}×` : '—'}
                    </div>
                    <div className="text-[11px] text-gray-400">{cell ? ciText(cell.lower, cell.upper) : ''}</div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ComparisonSection({ results, chartRef }: {
  results: DoseResponseResults; chartRef?: React.Ref<PlotlyChartHandle>;
}) {
  const { samples } = results;
  const comparison = results.comparison as CurveComparison;
  const prefix = comparison.effect_prefix ?? results.statistics?.effect_prefix ?? effectPrefix(samples[0]?.unit);
  const unit = samples.find((s) => s.unit)?.unit ?? null;
  const labels = comparison.labels ?? samples.map((s) => s.label);
  const [level, setLevel] = useState<number>(0.5);
  const [showLevels, setShowLevels] = useState(true);
  const levelOptions = LEVELS.map((l) => ({ value: l as number, label: effectName(prefix, l) }));

  const overlay = useMemo(() => overlayFigure(samples, { showLevels, prefix }), [samples, showLevels, prefix]);
  const forest = useMemo(() => forestFigure(samples, level, prefix), [samples, level, prefix]);
  const pairRows = useMemo(
    () => (comparison.pairwise ?? []).filter((r) => Math.abs(r.level - level) < 1e-9),
    [comparison.pairwise, level]
  );
  const hasStats = comparison.available !== false && Boolean(comparison.tests);
  const potency = comparison.relative_potency;

  return (
    <div className="space-y-6">
      {hasStats && <VerdictBanner comparison={comparison} />}
      {comparison.available === false && (
        <div className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-4 text-sm text-amber-200">
          {(comparison.notes ?? ['The curves could not be compared statistically.']).map((n) => <p key={n}>{n}</p>)}
        </div>
      )}

      <section className="space-y-3 rounded-lg bg-gray-800 p-3 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white">All curves</h3>
            <p className="text-xs text-gray-400">
              Fitted curves (best model per file) with the observed groups; diamonds mark {prefix}10, {prefix}50 and {prefix}90.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-gray-300">
            <input type="checkbox" checked={showLevels} onChange={(e) => setShowLevels(e.target.checked)} />
            Show {prefix}10 / {prefix}50 / {prefix}90
          </label>
        </div>
        <div className="rounded-lg bg-white p-2">
          <PlotlyChart ref={chartRef} data={overlay.data} layout={overlay.layout} config={CHART_CONFIG} className="h-[420px] w-full" />
        </div>
      </section>

      <section className="space-y-3 rounded-lg bg-gray-800 p-3 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-white">{effectName(prefix, level)} by file, with 95% CI</h3>
            <p className="text-xs text-gray-400">Lower dose = more potent. Overlapping intervals are not a test; see the table below.</p>
          </div>
          <Segmented label="Effect level" options={levelOptions} value={level} onChange={setLevel} />
        </div>
        <div className="rounded-lg bg-white p-2">
          <div style={{ height: forest.height }}>
            <PlotlyChart data={forest.data} layout={forest.layout} config={CHART_CONFIG} className="h-full w-full" />
          </div>
        </div>
      </section>

      {hasStats && (
        <section className="space-y-5 rounded-lg bg-gray-800 p-3 sm:p-5">
          <div>
            <h3 className="font-semibold text-white">Are the curves different?</h3>
            <p className="mt-1 text-xs text-gray-400">
              {comparison.link_choice?.reason}{' '}
              Likelihood-ratio tests between nested binomial models (Finney&apos;s probit analysis).
            </p>
          </div>
          <TestsTable comparison={comparison} />
          {(comparison.notes ?? []).length > 0 && (
            <div className="space-y-1 rounded-md border border-amber-800/60 bg-amber-950/30 p-3 text-xs text-amber-200">
              {comparison.notes!.map((n) => <p key={n}>{n}</p>)}
            </div>
          )}

          <div className="space-y-3 border-t border-gray-700 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="font-semibold text-white">Pairwise ratios at {effectName(prefix, level)}</h4>
                <p className="text-xs text-gray-400">
                  Ratio = {effectName(prefix, level)} of A ÷ {effectName(prefix, level)} of B ({comparison.link} fit for every file).
                  Above 1: B reaches the effect at a lower dose, so B is more potent. z test on the log ratio;
                  Holm-adjusted across {pairRows.length} pair{pairRows.length === 1 ? '' : 's'}.
                </p>
              </div>
              <Segmented label="Effect level" options={levelOptions} value={level} onChange={setLevel} />
            </div>
            <PairwiseTable rows={pairRows} unit={unit} labels={labels} />
            {labels.length > 2 && (
              <div className="space-y-2">
                <div className="text-xs uppercase tracking-wide text-gray-400">Ratio matrix ({effectName(prefix, level)} row ÷ {effectName(prefix, level)} column)</div>
                <RatioMatrix rows={pairRows} labels={labels} />
              </div>
            )}
          </div>

          {potency && (
            <div className="space-y-3 border-t border-gray-700 pt-5">
              <div>
                <h4 className="font-semibold text-white">Relative potency (common-slope model)</h4>
                <p className="text-xs text-gray-400">{potency.reason}</p>
              </div>
              {potency.available ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase tracking-wide text-gray-400">
                      <tr className="border-b border-gray-700">
                        <th className="py-2 pr-4 font-medium">Pair (A vs B)</th>
                        <th className="py-2 pr-4 font-medium">Potency of B relative to A (95% CI, Fieller)</th>
                        <th className="py-2 pr-4 font-medium">p</th>
                        <th className="py-2 pr-4 font-medium">p (Holm)</th>
                        <th className="py-2 font-medium">Reading</th>
                      </tr>
                    </thead>
                    <tbody>
                      {potency.pairs.map((row) => (
                        <tr key={`${row.a}|${row.b}`} className="border-b border-gray-700/60 last:border-0">
                          <td className="py-2 pr-4 text-gray-100">{row.a} vs {row.b}</td>
                          <td className="whitespace-nowrap py-2 pr-4 font-mono text-gray-100">
                            {row.ratio === null ? '—' : `${num(row.ratio, 3)} (${ciText(row.lower, row.upper)})`}
                          </td>
                          <td className="py-2 pr-4 font-mono text-gray-300">{fmtP(row.p_value)}</td>
                          <td className="py-2 pr-4 font-mono text-gray-100">{fmtP(row.p_adjusted)}</td>
                          <td className="py-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge on={row.significant} />
                              <span className="text-gray-300">{potencyReading(row)}</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-xs text-gray-400">
                    Common slope {num(potency.common_slope, 3)}. The ratio is the same at {prefix}10, {prefix}50 and {prefix}90.
                  </p>
                </div>
              ) : null}
            </div>
          )}
        </section>
      )}

      {!hasStats && comparison.samples?.length > 1 && (
        <section className="rounded-lg bg-gray-800 p-3 sm:p-5">
          <h3 className="mb-2 font-semibold text-white">Potency vs {comparison.reference}</h3>
          <ul className="space-y-1 text-sm text-gray-200">
            {comparison.samples.map((s) => (
              <li key={s.label}>
                {s.label}: {withUnit(s.estimate?.dose, s.unit)}
                {s.ratio_to_reference && ` — ratio ${num(s.ratio_to_reference.ratio, 3)} (${ciText(s.ratio_to_reference.lower, s.ratio_to_reference.upper)})`}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-gray-400">This result was produced before the statistical comparison was available.</p>
        </section>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- per file

function SamplePanel({ sample, index, prefix, chartRef }: {
  sample: DoseResponseSample; index: number; prefix: string; chartRef?: React.Ref<PlotlyChartHandle>;
}) {
  const [link, setLink] = useState(sample.best_model);
  const model = sample.models?.[link] ?? sample.models?.[sample.best_model];
  const usable = Object.values(sample.models ?? {}).filter((m) => m && !m.error);
  const eds = sampleEffectiveDoses(sample, link === sample.best_model ? undefined : link);
  const unbounded = eds.some((ed) => ed.dose && !(ed.lower && ed.upper));
  const totals = sampleTotals(sample);
  const figure = useMemo(
    () => sampleFigure(sample, link, prefix, seriesColor(index)),
    [sample, link, prefix, index]
  );
  if (!model || model.error) {
    return (
      <section className="rounded-lg bg-gray-800 p-3 sm:p-5 text-sm text-gray-300">
        <h3 className="font-semibold text-white">{sample.label}</h3>
        <p className="mt-2">No model could be fitted to this file.</p>
      </section>
    );
  }
  const fitP = model.goodness_of_fit_p;
  const treated = (sample.observed ?? []).filter((o) => !o.control);

  return (
    <section className="space-y-4 rounded-lg bg-gray-800 p-3 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="flex items-center font-semibold text-white"><SeriesDot index={index} />{sample.label}</h3>
        <span className="text-xs text-gray-400">
          {sample.filename && sample.filename !== sample.label ? `${sample.filename} · ` : ''}
          {totals.doses} dose level{totals.doses === 1 ? '' : 's'} · {num(totals.individuals, 6)} individuals
          {sample.control?.present ? ' · control included' : ''}
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {eds.map((ed) => (
          <Chip
            key={ed.level}
            label={effectName(prefix, ed.level)}
            value={withUnit(ed.dose, sample.unit)}
            sub={ed.dose ? `95% CI ${ciText(ed.lower, ed.upper, 4)}` : ed.note ?? 'not estimable'}
            tone={Math.abs(ed.level - 0.5) < 1e-9 ? 'good' : 'plain'}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Chip
          label="Model"
          value={`${link.charAt(0).toUpperCase()}${link.slice(1)}${link === sample.best_model ? ' (best fit)' : ''}`}
        />
        <Chip label="Slope ± SE" value={`${num(model.slope, 3)} ± ${num(model.slope_se, 2)}`} sub="per log10 dose unit" />
        <Chip
          label="Goodness of fit"
          value={fitP === null || fitP === undefined ? 'no spare df' : `p = ${fmtP(fitP)}`}
          sub={`Pearson χ² ${num(model.chi_square, 3)} on ${model.df} df`}
          tone={model.heterogeneity_applied ? 'warn' : 'plain'}
        />
        <Chip
          label="Heterogeneity"
          value={model.heterogeneity_applied ? `${num(model.heterogeneity, 3)} (CIs widened)` : 'none detected'}
          tone={model.heterogeneity_applied ? 'warn' : 'plain'}
        />
      </div>

      <div className="rounded-lg bg-white p-2">
        <PlotlyChart ref={chartRef} data={figure.data} layout={figure.layout} config={CHART_CONFIG} className="h-[360px] w-full" />
      </div>

      {usable.length > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Model"
            options={usable.map((m) => ({ value: m.link, label: m.link === sample.best_model ? `${m.link} (best)` : m.link }))}
            value={link}
            onChange={setLink}
          />
          <span className="text-xs text-gray-400">
            {usable.map((m) => `${m.link}: deviance ${num(m.deviance, 3)}`).join(' · ')}
          </span>
        </div>
      )}

      <details className="rounded-lg bg-gray-900/40 p-3 text-sm">
        <summary className="cursor-pointer text-gray-300">Data and fitted values</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-gray-400">
              <tr className="border-b border-gray-700">
                <th className="py-2 pr-4 font-medium">Dose{sample.unit ? ` (${sample.unit})` : ''}</th>
                <th className="py-2 pr-4 font-medium">Affected</th>
                <th className="py-2 pr-4 font-medium">Group</th>
                <th className="py-2 pr-4 font-medium">Observed</th>
                <th className="py-2 font-medium">Fitted</th>
              </tr>
            </thead>
            <tbody>
              {(sample.observed ?? []).map((o, i) => {
                const treatedIndex = treated.indexOf(o);
                const fitted = o.control ? null : model.fitted?.[treatedIndex];
                return (
                  <tr key={`${o.dose}-${i}`} className="border-b border-gray-700/60 last:border-0">
                    <td className="py-1.5 pr-4 text-gray-200">
                      {num(o.dose)}
                      {o.control && <span className="ml-2 text-xs text-gray-500">control</span>}
                    </td>
                    <td className="py-1.5 pr-4 text-gray-200">{num(o.affected, 3)}</td>
                    <td className="py-1.5 pr-4 text-gray-200">{num(o.total, 3)}</td>
                    <td className="py-1.5 pr-4 text-gray-200">{(o.proportion * 100).toFixed(1)}%</td>
                    <td className="py-1.5 text-gray-400">
                      {fitted === null || fitted === undefined ? '—' : `${(fitted * 100).toFixed(1)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ul className="mt-3 space-y-1 text-xs text-gray-400">
          {Object.entries(sample.mapping ?? {}).map(([field, column]) => (
            <li key={field}>
              <span className="text-gray-500">{field}</span> ← <span className="font-mono text-gray-200">{column}</span>
            </li>
          ))}
          {sample.control?.abbott_applied && (
            <li>
              Control response {(sample.control.proportion * 100).toFixed(1)}%, removed from the treated groups with
              Abbott&apos;s correction.
            </li>
          )}
        </ul>
      </details>

      {((sample.warnings ?? []).length > 0 || (sample.notes ?? []).length > 0 || unbounded) && (
        <div className="space-y-1 rounded-lg border border-amber-800/60 bg-amber-950/30 p-3 text-sm text-amber-200">
          {(sample.warnings ?? []).map((w) => <p key={w}>{w}</p>)}
          {unbounded && (
            <p>
              The slope is not precise enough for a bounded 95% interval at every level. The estimates stand, but
              treat them as indicative until more dose levels are run.
            </p>
          )}
          {model.heterogeneity_applied && (
            <p>
              The groups scatter more than binomial sampling explains (heterogeneity {num(model.heterogeneity, 3)}),
              so the intervals were widened accordingly.
            </p>
          )}
          {(sample.notes ?? []).map((n) => <p key={n} className="text-gray-400">{n}</p>)}
        </div>
      )}
    </section>
  );
}

// --------------------------------------------------------------------------- exports

export function doseResponseCsv(results: DoseResponseResults): string {
  const { samples } = results;
  const prefix = results.statistics?.effect_prefix ?? effectPrefix(samples[0]?.unit);
  const lines: string[] = [];
  lines.push('# Effective doses (best model per file)');
  lines.push(['sample', 'file', 'model', 'effect', 'estimate', 'ci_lower', 'ci_upper', 'unit', 'slope', 'slope_se',
    'chi_square', 'df', 'fit_p', 'heterogeneity'].join(','));
  for (const s of samples) {
    const m = s.models?.[s.best_model];
    for (const ed of sampleEffectiveDoses(s)) {
      lines.push([csvCell(s.label), csvCell(s.filename), s.best_model, effectName(prefix, ed.level), ed.dose ?? '',
        ed.lower ?? '', ed.upper ?? '', csvCell(s.unit), m?.slope ?? '', m?.slope_se ?? '', m?.chi_square ?? '',
        m?.df ?? '', m?.goodness_of_fit_p ?? '', m?.heterogeneity ?? ''].join(','));
    }
  }
  const c = results.comparison;
  if (c?.tests) {
    lines.push('', `# Curve comparison (${c.link} link)`);
    lines.push(['test', 'method', 'statistic', 'df', 'df2', 'p_value', 'significant'].join(','));
    for (const t of Object.values(c.tests)) {
      if (!t) continue;
      lines.push([csvCell(t.name), t.method, t.statistic ?? '', t.df, t.df2 ?? '', t.p_value, t.significant].join(','));
    }
    lines.push('', '# Pairwise ratios (A / B)');
    lines.push(['effect', 'a', 'b', 'dose_a', 'dose_b', 'ratio', 'ci_lower', 'ci_upper', 'z', 'p_value', 'p_holm',
      'significant'].join(','));
    for (const r of c.pairwise ?? []) {
      lines.push([r.name, csvCell(r.a), csvCell(r.b), r.dose_a ?? '', r.dose_b ?? '', r.ratio ?? '', r.lower ?? '',
        r.upper ?? '', r.z ?? '', r.p_value ?? '', r.p_adjusted ?? '', r.significant].join(','));
    }
    if (c.relative_potency?.available) {
      lines.push('', '# Relative potency, common-slope model (A / B)');
      lines.push(['a', 'b', 'ratio', 'ci_lower', 'ci_upper', 'p_value', 'p_holm', 'significant'].join(','));
      for (const r of c.relative_potency.pairs) {
        lines.push([csvCell(r.a), csvCell(r.b), r.ratio ?? '', r.lower ?? '', r.upper ?? '', r.p_value ?? '',
          r.p_adjusted ?? '', r.significant].join(','));
      }
    }
    if (c.verdict) lines.push('', `# Verdict: ${c.verdict.text.replace(/\n/g, ' ')}`);
  }
  lines.push('', '# Observed data');
  lines.push(['sample', 'dose', 'unit', 'affected', 'total', 'proportion', 'control'].join(','));
  for (const s of samples) {
    for (const o of s.observed ?? []) {
      lines.push([csvCell(s.label), o.dose, csvCell(s.unit), o.affected, o.total, o.proportion.toFixed(6),
        o.control ? 'yes' : 'no'].join(','));
    }
  }
  return lines.join('\n');
}

// --------------------------------------------------------------------------- main view

export function DoseResponseView({ results, chartRef }: {
  results: DoseResponseResults;
  /** The chart exported as PNG: the overlay with 2+ files, otherwise the single curve. */
  chartRef?: React.Ref<PlotlyChartHandle>;
}) {
  const { samples, summary } = results;
  const prefix = results.statistics?.effect_prefix ?? effectPrefix(samples[0]?.unit);
  const multi = samples.length > 1 && Boolean(results.comparison);

  return (
    <div className="space-y-6">
      <section className="rounded-lg bg-gray-800 p-3 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="text-xl font-semibold text-white">Dose-response result</h2>
            <p className="mt-1 text-sm text-gray-300">{summary}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => download('dose-response.csv', doseResponseCsv(results), 'text/csv')}
              className="rounded-md border border-gray-600 px-3 py-1.5 text-sm text-gray-200 hover:border-gray-400"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => download('ld50_results.json', JSON.stringify(results, null, 2), 'application/json')}
              className="rounded-md border border-gray-600 px-3 py-1.5 text-sm text-gray-200 hover:border-gray-400"
            >
              Export JSON
            </button>
          </div>
        </div>
        <p className="mt-3 text-xs text-gray-400">
          {prefix}10, {prefix}50 and {prefix}90 are the doses expected to affect 10%, 50% and 90% of the group. They
          come from a binomial model on log10(dose) (probit and logit; the better fit is shown) with Fieller 95%
          intervals. The untreated control is never part of the regression; a control response is removed with
          Abbott&apos;s correction.
        </p>
      </section>

      {multi && <ComparisonSection results={results} chartRef={chartRef} />}

      <div className="space-y-6">
        {samples.map((sample, i) => (
          <SamplePanel
            key={`${sample.label}-${sample.filename ?? ''}-${i}`}
            sample={sample}
            index={i}
            prefix={prefix}
            chartRef={!multi && i === 0 ? chartRef : undefined}
          />
        ))}
      </div>
    </div>
  );
}
