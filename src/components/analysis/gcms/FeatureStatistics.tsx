// Cross-sample feature table, volcano plot and per-feature strip plot.
import React, { useMemo, useState } from 'react';
import type { Data, Layout, Shape } from 'plotly.js';
import { PlotlyChart } from './PlotlyChart';
import type { FeatureTestResult, GcmsFeature, GroupStatistics, MultiComparison } from '../../../types/gcms';
import {
  DOWN_COLOR,
  NS_COLOR,
  UP_COLOR,
  csvCell,
  downloadText,
  featureLabel,
  formatFold,
  formatP,
  groupColor,
  groupSymbol,
  shortName,
} from './statsFormat';

interface FeatureStatisticsProps {
  multi: MultiComparison;
  /** Present when groups were tested; without it the table shows the areas per run. */
  stats: GroupStatistics | null;
  onShowPeak?: (sampleIdx: number, peakNumber: number) => void;
}

const NO_MODEBAR = { displayModeBar: false } as const;

/** "p = 0.012" or "p < 0.001". */
const pText = (name: string, v: number | null | undefined) => {
  const f = formatP(v);
  return f.startsWith('<') ? `${name} ${f}` : `${name} = ${f}`;
};

type Row = GcmsFeature & { test?: FeatureTestResult };
type Filter = 'all' | 'significant' | 'testable';

function ResultBadge({ test, twoGroups }: { test?: FeatureTestResult; twoGroups: boolean }) {
  if (!test) return null;
  if (!test.testable) {
    return (
      <span className="text-[11px] px-2 py-0.5 rounded bg-gray-800 text-gray-400 border border-gray-700" title={test.reason ?? ''}>
        not testable
      </span>
    );
  }
  if (test.significant) {
    const up = (test.log2_fold_change ?? 0) >= 0;
    const label = twoGroups ? (up ? '▲ higher' : '▼ lower') : '● differs';
    return (
      <span
        className={`text-[11px] px-2 py-0.5 rounded border font-semibold ${
          !twoGroups || up ? 'bg-orange-950/60 text-orange-200 border-orange-700' : 'bg-blue-950/60 text-blue-200 border-blue-700'
        }`}
        title="Significant after false discovery rate control (q < 0.05)"
      >
        {label} · q&lt;0.05
      </span>
    );
  }
  if ((test.p_value ?? 1) < 0.05) {
    return (
      <span
        className="text-[11px] px-2 py-0.5 rounded bg-gray-800 text-amber-200/90 border border-amber-800/70"
        title="p < 0.05 before correcting for testing many peaks; not significant after FDR"
      >
        p&lt;0.05 only
      </span>
    );
  }
  return <span className="text-[11px] px-2 py-0.5 rounded bg-gray-800 text-gray-400 border border-gray-700">n.s.</span>;
}

export const FeatureStatistics: React.FC<FeatureStatisticsProps> = ({ multi, stats, onShowPeak }) => {
  const tested = stats?.status === 'tested' && Boolean(stats.feature_tests?.enabled);
  const groupNames = useMemo(() => (stats?.status === 'tested' ? stats.groups.map((g) => g.name) : []), [stats]);
  const twoGroups = groupNames.length === 2;
  const sampleGroup = useMemo(
    () => multi.sample_names.map((_, i) => (multi.groups ? groupNames.indexOf(multi.groups[i]) : -1)),
    [multi, groupNames]
  );

  const rows = useMemo<Row[]>(() => {
    const byId = new Map((stats?.feature_results ?? []).map((r) => [r.feature_id, r]));
    return multi.features.map((f) => ({ ...f, test: byId.get(f.id) }));
  }, [multi.features, stats]);

  const [filter, setFilter] = useState<Filter>('all');
  const [sortBy, setSortBy] = useState<'q' | 'rt'>(tested ? 'q' : 'rt');
  const shown = useMemo(() => {
    let list = rows;
    if (filter === 'significant') list = list.filter((r) => r.test?.significant);
    if (filter === 'testable') list = list.filter((r) => r.test?.testable);
    const sorted = [...list];
    if (sortBy === 'q') {
      sorted.sort((a, b) => (a.test?.p_value ?? 2) - (b.test?.p_value ?? 2) || a.rt_min - b.rt_min);
    } else {
      sorted.sort((a, b) => a.rt_min - b.rt_min);
    }
    return sorted;
  }, [rows, filter, sortBy]);

  const defaultId = useMemo(() => {
    if (tested) {
      const best = [...rows].filter((r) => r.test?.p_value != null).sort((a, b) => (a.test!.p_value ?? 1) - (b.test!.p_value ?? 1))[0];
      if (best) return best.id;
    }
    return [...rows].sort((a, b) => Math.max(...b.areas) - Math.max(...a.areas))[0]?.id ?? null;
  }, [rows, tested]);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const selected = rows.find((r) => r.id === (pickedId ?? defaultId)) ?? null;

  // --- Volcano plot ---
  const volcano = useMemo(() => {
    if (!tested) return null;
    const pts = rows.filter((r) => r.test?.testable && r.test.neg_log10_p != null && r.test.log2_fold_change != null);
    const cats = twoGroups
      ? [
          { key: 'up', name: `Higher in ${shortName(groupNames[1], 18)} (q < 0.05)`, color: UP_COLOR, symbol: 'triangle-up' },
          { key: 'down', name: `Lower in ${shortName(groupNames[1], 18)} (q < 0.05)`, color: DOWN_COLOR, symbol: 'triangle-down' },
          { key: 'ns', name: 'Not significant', color: NS_COLOR, symbol: 'circle' },
        ]
      : [
          { key: 'up', name: 'Differs between groups (q < 0.05)', color: UP_COLOR, symbol: 'diamond' },
          { key: 'ns', name: 'Not significant', color: NS_COLOR, symbol: 'circle' },
        ];
    const catOf = (r: Row) => (!r.test!.significant ? 'ns' : !twoGroups || r.test!.log2_fold_change! >= 0 ? 'up' : 'down');
    const traces: Data[] = cats
      .map((c) => {
        const sub = pts.filter((r) => catOf(r) === c.key);
        return {
          x: sub.map((r) => r.test!.log2_fold_change as number),
          y: sub.map((r) => r.test!.neg_log10_p as number),
          customdata: sub.map((r) => r.id),
          text: sub.map(
            (r) =>
              `<b>${featureLabel(r)}</b><br>RT ${r.rt_min.toFixed(2)} min<br>Fold change ${formatFold(r.test!.log2_fold_change)}` +
              `<br>${pText('p', r.test!.p_value)} · ${pText('q', r.test!.q_value)}`
          ),
          type: 'scatter' as const,
          mode: 'markers' as const,
          name: c.name,
          marker: {
            color: c.color,
            symbol: c.symbol,
            size: c.key === 'ns' ? 8 : 11,
            opacity: c.key === 'ns' ? 0.7 : 0.95,
            line: { color: 'white', width: 1.5 },
          },
          hovertemplate: '%{text}<extra></extra>',
        };
      })
      .filter((t) => t.x.length > 0);
    if (selected?.test?.neg_log10_p != null && selected.test.log2_fold_change != null) {
      traces.push({
        x: [selected.test.log2_fold_change],
        y: [selected.test.neg_log10_p],
        type: 'scatter',
        mode: 'markers',
        name: 'Selected',
        showlegend: false,
        hoverinfo: 'skip',
        marker: { size: 20, color: 'rgba(0,0,0,0)', line: { color: '#111827', width: 2 } },
      });
    }
    // Direct labels for the strongest few significant peaks only.
    const labelled = pts
      .filter((r) => r.test!.significant)
      .sort((a, b) => (a.test!.p_value ?? 1) - (b.test!.p_value ?? 1))
      .slice(0, 5);
    const maxY = Math.max(1.5, ...pts.map((r) => r.test!.neg_log10_p as number));
    const maxX = Math.max(1, ...pts.map((r) => Math.abs(r.test!.log2_fold_change as number)));
    const shapes: Partial<Shape>[] = [
      {
        type: 'line',
        xref: 'paper',
        x0: 0,
        x1: 1,
        y0: -Math.log10(0.05),
        y1: -Math.log10(0.05),
        line: { color: '#9ca3af', width: 1, dash: 'dot' },
      },
    ];
    if (twoGroups) {
      shapes.push({ type: 'line', yref: 'paper', x0: 0, x1: 0, y0: 0, y1: 1, line: { color: '#d1d5db', width: 1 } });
    }
    const layout: Partial<Layout> = {
      title: {
        text: twoGroups
          ? `Volcano plot: ${shortName(groupNames[1], 18)} vs ${shortName(groupNames[0], 18)}`
          : 'Peaks: largest fold change between groups vs p-value',
        font: { size: 14 },
        x: 0.02,
        xanchor: 'left',
      },
      xaxis: {
        title: { text: twoGroups ? `log2 fold change (${shortName(groupNames[1], 14)} / ${shortName(groupNames[0], 14)})` : 'log2 fold change (highest / lowest group)' },
        range: twoGroups ? [-maxX * 1.15, maxX * 1.15] : [0, maxX * 1.15],
        zeroline: false,
        gridcolor: '#f1f5f9',
      },
      yaxis: { title: { text: '−log10 p' }, range: [0, maxY * 1.15], zeroline: false, gridcolor: '#f1f5f9' },
      shapes,
      annotations: [
        // Staggered heights so neighbouring labels do not overlap.
        ...labelled.map((r, i) => ({
          x: r.test!.log2_fold_change as number,
          y: r.test!.neg_log10_p as number,
          text: r.name ? shortName(r.name, 22) : `${r.rt_min.toFixed(2)} min`,
          showarrow: true,
          arrowhead: 0,
          arrowcolor: '#9ca3af',
          ax: 0,
          ay: [-22, -40, -58, -22, -40][i],
          xanchor: ((r.test!.log2_fold_change as number) < 0 ? 'left' : 'right') as 'left' | 'right',
          font: { size: 10, color: '#374151' },
          bgcolor: 'rgba(255,255,255,0.85)',
        })),
        {
          xref: 'paper' as const,
          x: 1,
          y: -Math.log10(0.05),
          text: 'p = 0.05 (uncorrected)',
          showarrow: false,
          xanchor: 'right' as const,
          yanchor: 'bottom' as const,
          font: { size: 10, color: '#6b7280' },
        },
      ],
      paper_bgcolor: 'white',
      plot_bgcolor: 'white',
      legend: { orientation: 'h', x: 0, y: -0.2, yanchor: 'top' },
      margin: { l: 55, r: 20, t: 50, b: 95 },
      hovermode: 'closest',
    };
    return { traces, layout, count: pts.length };
  }, [tested, rows, twoGroups, groupNames, selected]);

  // --- Strip plot of the selected feature (bars per run when there are no groups) ---
  const strip = useMemo(() => {
    if (!selected) return null;
    const n = multi.sample_names.length;
    const maxY = Math.max(0.01, ...selected.areas);
    const title = { text: `${featureLabel(selected, 34)}: area % per run`, font: { size: 13 }, x: 0.02, xanchor: 'left' as const };
    const useGroups = groupNames.length > 0 && sampleGroup.every((g) => g >= 0);
    if (!useGroups) {
      const traces: Data[] = [
        {
          x: multi.sample_names.map((s, i) => `${i + 1}. ${shortName(s, 14)}`),
          y: selected.areas,
          text: multi.sample_names.map((s, i) => `<b>${s}</b><br>${selected.detected[i] ? `area ${selected.areas[i].toFixed(2)} %` : 'not detected (0)'}`),
          type: 'bar',
          textposition: 'none',
          marker: { color: '#257de0' },
          hovertemplate: '%{text}<extra></extra>',
        },
      ];
      const layout: Partial<Layout> = {
        title,
        xaxis: { tickangle: n > 4 ? -30 : 0, automargin: true },
        yaxis: { title: { text: 'Area %' }, range: [0, maxY * 1.18], gridcolor: '#f1f5f9', zeroline: false },
        paper_bgcolor: 'white',
        plot_bgcolor: 'white',
        margin: { l: 55, r: 15, t: 45, b: 60 },
        showlegend: false,
        bargap: 0.35,
      };
      return { traces, layout };
    }
    const members = groupNames.map((_, k) => Array.from({ length: n }, (_, i) => i).filter((i) => sampleGroup[i] === k));
    const traces: Data[] = [];
    const shapes: Partial<Shape>[] = [];
    members.forEach((idx, k) => {
      const spread = Math.min(0.3, 0.08 * idx.length);
      const xs = idx.map((_, j) => k + (idx.length > 1 ? -spread / 2 + (spread * j) / (idx.length - 1) : 0));
      traces.push({
        x: xs,
        y: idx.map((i) => selected.areas[i]),
        text: idx.map(
          (i) => `<b>${multi.sample_names[i]}</b><br>${selected.detected[i] ? `area ${selected.areas[i].toFixed(2)} %` : 'not detected (0)'}`
        ),
        type: 'scatter',
        mode: 'markers',
        name: groupNames[k],
        showlegend: false,
        marker: {
          size: 11,
          color: idx.map((i) => (selected.detected[i] ? groupColor(k) : 'white')),
          symbol: groupSymbol(k),
          line: { color: groupColor(k), width: 2 },
        },
        hovertemplate: '%{text}<extra></extra>',
      });
      const mean = idx.reduce((acc, i) => acc + selected.areas[i], 0) / Math.max(1, idx.length);
      shapes.push({ type: 'line', x0: k - 0.3, x1: k + 0.3, y0: mean, y1: mean, line: { color: '#111827', width: 2 } });
    });
    const layout: Partial<Layout> = {
      title,
      xaxis: {
        tickvals: groupNames.map((_, k) => k),
        ticktext: groupNames.map((c, k) => `${shortName(c, 16)} (n=${members[k].length})`),
        range: [-0.6, groupNames.length - 0.4],
        zeroline: false,
        showgrid: false,
      },
      yaxis: { title: { text: 'Area %' }, range: [0, maxY * 1.18], gridcolor: '#f1f5f9', zeroline: false },
      shapes,
      paper_bgcolor: 'white',
      plot_bgcolor: 'white',
      margin: { l: 55, r: 15, t: 45, b: 50 },
      showlegend: false,
      hovermode: 'closest',
    };
    return { traces, layout };
  }, [selected, multi.sample_names, groupNames, sampleGroup]);

  const handleCsv = () => {
    const names = multi.sample_names;
    const headers = [
      'feature_id',
      'rt_min',
      'name',
      'base_peak_mz',
      'detected_in_runs',
      ...names.map((s, i) => `area_pct_${s}${multi.groups ? ` [${multi.groups[i]}]` : ''}`),
      ...(tested
        ? [...groupNames.map((g) => `mean_area_pct_${g}`), 'log2_fold_change', 'fold_change', 'fold_change_between', 'p_value', 'q_value_bh', 'significant_fdr_5pct', 'note']
        : []),
    ];
    const lines = [...rows]
      .sort((a, b) => a.rt_min - b.rt_min)
      .map((r) =>
        [
          csvCell(r.id),
          r.rt_min,
          csvCell(r.name ?? ''),
          r.base_peak_mz ?? '',
          r.n_detected,
          ...r.areas,
          ...(tested
            ? [
                ...groupNames.map((_, k) => r.test?.group_means[k] ?? ''),
                r.test?.log2_fold_change ?? '',
                r.test?.log2_fold_change != null ? Number((2 ** r.test.log2_fold_change).toFixed(4)) : '',
                csvCell(r.test ? `${r.test.fold_change_between[1]} / ${r.test.fold_change_between[0]}` : ''),
                r.test?.p_value ?? '',
                r.test?.q_value ?? '',
                r.test ? (r.test.significant ? 'yes' : 'no') : '',
                csvCell(r.test?.reason ?? ''),
              ]
            : []),
        ].join(',')
      );
    const header = headers.map((h) => csvCell(h)).join(',');
    downloadText([header, ...lines].join('\n'), 'gcms_feature_table.csv');
  };

  const firstPeak = selected ? selected.peak_numbers.findIndex((p) => p != null) : -1;
  const ft = stats?.feature_tests;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h4 className="text-base font-semibold text-gray-200">
            Peaks across all runs <span className="text-sm font-normal text-gray-400">({rows.length} aligned features)</span>
          </h4>
          <p className="text-xs text-gray-400 mt-1 max-w-3xl">
            Peaks of every run are aligned by retention time (±{multi.feature_alignment.rt_tolerance_min} min after the
            alignment shift) and mass spectrum. Areas are {multi.feature_alignment.area_measure}; a run without the peak
            counts as 0.
            {tested && ft
              ? ` Each peak is tested with a ${ft.test} on log2 area % (${ft.n_tested} tested, ${ft.n_not_testable} not testable); q is the Benjamini-Hochberg adjusted p (false discovery rate).`
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={handleCsv}
          disabled={rows.length === 0}
          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-white transition-colors"
        >
          Download feature table (CSV)
        </button>
      </div>

      <div className={`grid grid-cols-1 gap-4 ${volcano ? 'lg:grid-cols-2' : 'lg:max-w-3xl'}`}>
        {volcano && (
          <div className="bg-white rounded-lg p-3 shadow-sm">
            {volcano.count > 0 ? (
              <PlotlyChart
                data={volcano.traces}
                layout={volcano.layout}
                className="w-full h-[26rem]"
                config={NO_MODEBAR}
                onPointClick={(pt) => {
                  if (typeof pt.customdata === 'string') setPickedId(pt.customdata);
                }}
              />
            ) : (
              <div className="h-[26rem] flex items-center justify-center text-gray-500 text-sm">No testable peaks.</div>
            )}
          </div>
        )}
        {strip && selected && (
          <div className="bg-white rounded-lg p-3 shadow-sm flex flex-col">
            <PlotlyChart data={strip.traces} layout={strip.layout} config={NO_MODEBAR} className="w-full h-[21rem]" />
            <div className="mt-auto pt-2 px-1 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600 border-t border-gray-100">
              <span>
                RT {selected.rt_min.toFixed(2)} min
                {selected.base_peak_mz != null ? ` · base peak m/z ${selected.base_peak_mz}` : ''} · seen in {selected.n_detected}/
                {multi.sample_names.length} runs
                {selected.test?.p_value != null
                  ? ` · ${formatFold(selected.test.log2_fold_change)} · ${pText('p', selected.test.p_value)}, ${pText('q', selected.test.q_value)}`
                  : selected.test?.reason
                    ? ` · ${selected.test.reason}`
                    : ''}
              </span>
              {onShowPeak && firstPeak >= 0 && (
                <button
                  type="button"
                  onClick={() => onShowPeak(firstPeak, selected.peak_numbers[firstPeak] as number)}
                  className="px-2 py-1 rounded bg-gray-800 text-white hover:bg-gray-700"
                >
                  Show peak &amp; spectrum
                </button>
              )}
            </div>
            {groupNames.length > 0 && (
              <p className="px-1 pt-1 text-[11px] text-gray-500">Hollow markers: the run has no peak here (area 0). Black bar: group mean.</p>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {tested && (
          <div className="flex gap-1 bg-gray-900 border border-gray-700 rounded-lg p-1">
            {(
              [
                ['all', `All (${rows.length})`],
                ['significant', `Significant (${ft?.n_significant ?? 0})`],
                ['testable', `Tested (${ft?.n_tested ?? 0})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1 rounded-md font-medium ${filter === key ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {tested && (
          <div className="flex gap-1 bg-gray-900 border border-gray-700 rounded-lg p-1">
            {(
              [
                ['q', 'By p-value'],
                ['rt', 'By retention time'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSortBy(key)}
                className={`px-3 py-1 rounded-md font-medium ${sortBy === key ? 'bg-gray-600 text-white' : 'text-gray-300 hover:bg-gray-700'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <span className="text-gray-500">Click a row to plot it.</span>
      </div>

      <div className="overflow-x-auto bg-gray-900 rounded-lg border border-gray-700 max-h-[28rem]">
        <table className="min-w-full text-sm text-left text-gray-300">
          <thead className="text-xs text-gray-400 uppercase bg-gray-800 sticky top-0 z-10">
            <tr>
              <th className="px-3 py-2">Peak</th>
              <th className="px-3 py-2 whitespace-nowrap">RT (min)</th>
              <th className="px-3 py-2 whitespace-nowrap" title="Runs in which the peak was found">Seen in</th>
              {tested
                ? groupNames.map((g, k) => (
                    <th key={g} className="px-3 py-2 whitespace-nowrap" title={`Mean area % in ${g}`}>
                      <span className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle" style={{ backgroundColor: groupColor(k) }} />
                      {shortName(g, 14)}
                    </th>
                  ))
                : multi.sample_names.map((s, i) => (
                    <th key={`${s}-${i}`} className="px-3 py-2 whitespace-nowrap normal-case" title={s}>
                      {shortName(s, 14)}
                    </th>
                  ))}
              {tested && (
                <>
                  <th className="px-3 py-2 whitespace-nowrap" title={ft?.fold_change}>
                    Fold change
                  </th>
                  <th className="px-3 py-2">p</th>
                  <th className="px-3 py-2 whitespace-nowrap" title="Benjamini-Hochberg adjusted p (false discovery rate)">
                    q (FDR)
                  </th>
                  <th className="px-3 py-2">Result</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const isSel = selected?.id === r.id;
              return (
                <tr
                  key={r.id}
                  onClick={() => setPickedId(r.id)}
                  className={`border-b border-gray-800 cursor-pointer transition-colors ${
                    isSel ? 'bg-orange-900/30 hover:bg-orange-900/40' : 'hover:bg-gray-800/70'
                  }`}
                >
                  <td className="px-3 py-2">
                    <div className="font-medium text-white">{r.name ? shortName(r.name, 34) : <span className="text-gray-400 italic">Unknown</span>}</div>
                    <div className="text-[11px] text-gray-500">
                      {r.id}
                      {r.base_peak_mz != null ? ` · m/z ${r.base_peak_mz}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2">{r.rt_min.toFixed(3)}</td>
                  <td className="px-3 py-2">
                    {r.n_detected}/{multi.sample_names.length}
                  </td>
                  {tested
                    ? groupNames.map((g, k) => (
                        <td key={g} className="px-3 py-2">
                          {r.test?.group_means[k] != null ? `${r.test.group_means[k]!.toFixed(2)}%` : '—'}
                        </td>
                      ))
                    : r.areas.map((a, i) => (
                        <td key={i} className={`px-3 py-2 ${r.detected[i] ? '' : 'text-gray-600'}`}>
                          {r.detected[i] ? `${a.toFixed(2)}%` : '—'}
                        </td>
                      ))}
                  {tested && (
                    <>
                      <td className="px-3 py-2 whitespace-nowrap" title={r.test?.log2_fold_change != null ? `log2 = ${r.test.log2_fold_change}` : undefined}>
                        {formatFold(r.test?.log2_fold_change)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{formatP(r.test?.p_value)}</td>
                      <td className={`px-3 py-2 whitespace-nowrap ${r.test?.significant ? 'text-white font-semibold' : ''}`}>{formatP(r.test?.q_value)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <ResultBadge test={r.test} twoGroups={twoGroups} />
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={20} className="px-3 py-4 text-gray-500">
                  No peaks in this view.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
