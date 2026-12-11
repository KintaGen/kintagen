// "Are the samples different?": verdict, similarity of all runs, and group statistics.
import React, { useMemo, useState } from 'react';
import type { Annotations, Data, Layout } from 'plotly.js';
import { PlotlyChart } from './PlotlyChart';
import { FeatureStatistics } from './FeatureStatistics';
import type { GroupStatistics, GroupVerdictLevel, MultiComparison } from '../../../types/gcms';
import { SIMILARITY_SCALE, formatP, groupColor, groupSymbol, shortName } from './statsFormat';

interface MultiSampleStatisticsProps {
  multi: MultiComparison;
  stats: GroupStatistics | null;
  onShowPeak?: (sampleIdx: number, peakNumber: number) => void;
}

const VERDICT_STYLE: Record<GroupVerdictLevel, { box: string; badge: string; label: string; icon: string }> = {
  different: {
    box: 'bg-indigo-950/50 border-indigo-600',
    badge: 'bg-indigo-600 text-white',
    label: 'Groups differ',
    icon: '≠',
  },
  some_differences: {
    box: 'bg-amber-950/40 border-amber-700',
    badge: 'bg-amber-600 text-white',
    label: 'Some peaks differ',
    icon: '≈',
  },
  no_evidence: {
    box: 'bg-gray-900 border-gray-600',
    badge: 'bg-gray-600 text-white',
    label: 'No evidence of a difference',
    icon: '=',
  },
  underpowered: {
    box: 'bg-amber-950/40 border-amber-700',
    badge: 'bg-amber-700 text-white',
    label: 'Too few replicates',
    icon: '!',
  },
  not_tested: {
    box: 'bg-gray-900 border-gray-600',
    badge: 'bg-gray-700 text-gray-100',
    label: 'Similarity only (not tested)',
    icon: 'i',
  },
};

/** Small charts: no toolbar over the title (drag still zooms, double-click resets). */
const NO_MODEBAR = { displayModeBar: false } as const;

function Tile({ label, value, sub, title }: { label: string; value: string; sub?: string; title?: string }) {
  return (
    <div className="bg-gray-900 border border-gray-700 rounded-lg p-3" title={title}>
      <div className="text-[11px] text-gray-400">{label}</div>
      <div className="text-lg font-bold text-white">{value}</div>
      {sub && <div className="text-[11px] text-gray-500">{sub}</div>}
    </div>
  );
}

export const MultiSampleStatistics: React.FC<MultiSampleStatisticsProps> = ({ multi, stats, onShowPeak }) => {
  const n = multi.sample_names.length;
  const tested = stats?.status === 'tested';
  const level: GroupVerdictLevel = stats?.verdict.level ?? 'not_tested';
  const style = VERDICT_STYLE[level];
  const groupNames = useMemo(() => {
    if (stats?.groups.length) return stats.groups.map((g) => g.name);
    const out: string[] = [];
    for (const g of multi.groups ?? []) if (!out.includes(g)) out.push(g);
    return out;
  }, [stats, multi.groups]);
  const groupOf = (i: number) => (multi.groups ? groupNames.indexOf(multi.groups[i]) : -1);

  // --- Similarity heatmap (clustering order) with the dendrogram above it ---
  const metrics = multi.pairwise;
  const [metricKey, setMetricKey] = useState<string>(metrics[0]?.key ?? '');
  const metric = metrics.find((m) => m.key === metricKey) ?? metrics[0];
  const order = multi.clustering.order;
  // Rows: "● 3. name" (the dot in the group colour); columns: run numbers, to leave room for the cells.
  const rowLabel = (i: number) => {
    const k = groupOf(i);
    const dot = k >= 0 ? `<span style="color:${groupColor(k)}">●</span> ` : '';
    return `${dot}${i + 1}. ${shortName(multi.sample_names[i], 18)}`;
  };
  const HEAT_MARGIN = { l: 165, r: 20 };

  const heat = useMemo(() => {
    if (!metric) return null;
    const labels = order.map(rowLabel);
    const cols = order.map((i) => `#${i + 1}`); // not numeric: Plotly would read '5' as a position
    const z = order.map((i) => order.map((j) => metric.matrix[i]?.[j] ?? null));
    const values = z.flat().filter((v): v is number => v != null);
    // Colour range from the lowest value shown (rounded down to 0.05), so close runs still differ
    // in colour; every cell also carries its number.
    const zmin = values.length ? Math.min(0.95, Math.floor((Math.min(...values) - 0.01) * 20) / 20) : 0;
    const annotations: Partial<Annotations>[] =
      n <= 10
        ? z.flatMap((row, r) =>
            row.map((v, c) => ({
              x: cols[c],
              y: labels[r],
              text: v == null ? '—' : v.toFixed(2),
              showarrow: false,
              font: { size: 10, color: v != null && (v - zmin) / (1 - zmin || 1) > 0.55 ? 'white' : '#1f2937' },
            }))
          )
        : [];
    const data: Data[] = [
      {
        type: 'heatmap',
        x: cols,
        y: labels,
        customdata: order.map(() => order.map((j) => multi.sample_names[j])) as unknown as number[][],
        z: z as number[][],
        zmin,
        zmax: 1,
        colorscale: SIMILARITY_SCALE.map(([p, c]) => [p, c]) as [number, string][],
        xgap: 2,
        ygap: 2,
        hovertemplate: '%{y}<br>vs %{x}. %{customdata}<br>' + metric.label + ': %{z:.3f}<extra></extra>',
        showscale: false,
      },
    ];
    const layout: Partial<Layout> = {
      xaxis: { type: 'category', title: { text: 'Run #', font: { size: 11 } }, automargin: false, tickfont: { size: 10 } },
      yaxis: { type: 'category', autorange: 'reversed', automargin: false, tickfont: { size: 10 } },
      annotations,
      paper_bgcolor: 'white',
      plot_bgcolor: 'white',
      margin: { ...HEAT_MARGIN, t: 10, b: 45 },
    };
    return { data, layout };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metric, order, n, multi]);

  const dendro = useMemo(() => {
    const d = multi.clustering.dendrogram;
    if (!d || n < 3) return null;
    const xs: (number | null)[] = [];
    const ys: (number | null)[] = [];
    d.icoord.forEach((row, k) => {
      row.forEach((x, j) => {
        xs.push((x - 5) / 10);
        ys.push(d.dcoord[k][j]);
      });
      xs.push(null);
      ys.push(null);
    });
    const maxH = Math.max(0.01, ...d.dcoord.flat());
    const data: Data[] = [
      { x: xs, y: ys, type: 'scatter', mode: 'lines', line: { color: '#475569', width: 2 }, hoverinfo: 'skip', showlegend: false },
    ];
    const layout: Partial<Layout> = {
      title: { text: `Clustering of the runs (${multi.clustering.method ?? 'average linkage'}, Bray-Curtis)`, font: { size: 12 }, x: 0, xanchor: 'left' },
      xaxis: { range: [-0.5, n - 0.5], showticklabels: false, showgrid: false, zeroline: false, fixedrange: true },
      yaxis: { title: { text: 'Distance', font: { size: 10 } }, range: [0, maxH * 1.08], gridcolor: '#f1f5f9', zeroline: false, tickfont: { size: 9 }, fixedrange: true },
      paper_bgcolor: 'white',
      plot_bgcolor: 'white',
      margin: { ...HEAT_MARGIN, t: 30, b: 4 },
    };
    return { data, layout };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multi.clustering, n]);

  // --- PCA of the runs, by group ---
  const pca = useMemo(() => {
    const scores = multi.pca.scores.filter((s) => Number.isFinite(s.pc1) && Number.isFinite(s.pc2));
    if (scores.length < 2) return null;
    const withGroups = groupNames.length > 0;
    const traces: Data[] = withGroups
      ? groupNames.map((g, k) => {
          const sub = scores.filter((s) => groupOf(s.sample_index) === k);
          return {
            x: sub.map((s) => s.pc1),
            y: sub.map((s) => s.pc2),
            text: sub.map((s) => s.sample_name),
            type: 'scatter',
            mode: 'markers',
            name: `${shortName(g, 20)} (n=${sub.length})`,
            marker: { size: 12, color: groupColor(k), symbol: groupSymbol(k), line: { color: 'white', width: 1.5 } },
            hovertemplate: `<b>%{text}</b><br>${g}<br>PC1 %{x:.2f} · PC2 %{y:.2f}<extra></extra>`,
          } as Data;
        })
      : [
          {
            x: scores.map((s) => s.pc1),
            y: scores.map((s) => s.pc2),
            text: scores.map((s) => shortName(s.sample_name, 16)),
            type: 'scatter',
            mode: 'text+markers',
            textposition: 'top center',
            textfont: { size: 9, color: '#4b5563' },
            cliponaxis: false,
            name: 'Runs',
            marker: { size: 12, color: '#257de0', line: { color: 'white', width: 1.5 } },
            hovertemplate: '<b>%{text}</b><br>PC1 %{x:.2f} · PC2 %{y:.2f}<extra></extra>',
          },
        ];
    const [v1, v2] = multi.pca.explained_variance_ratio;
    const pct = (v: number) => (Number.isFinite(v) ? `${(v * 100).toFixed(0)}%` : '—');
    const layout: Partial<Layout> = {
      title: { text: withGroups ? 'PCA of the runs, coloured by group' : 'PCA of the runs', font: { size: 13 }, x: 0.02, xanchor: 'left' },
      xaxis: { title: { text: `PC1 (${pct(v1)})` }, zeroline: true, zerolinecolor: '#e5e7eb', gridcolor: '#f8fafc' },
      yaxis: { title: { text: `PC2 (${pct(v2)})` }, zeroline: true, zerolinecolor: '#e5e7eb', gridcolor: '#f8fafc' },
      paper_bgcolor: 'white',
      plot_bgcolor: 'white',
      showlegend: withGroups,
      legend: { orientation: 'h', x: 0, y: -0.18, yanchor: 'top' },
      margin: { l: 55, r: 20, t: 45, b: withGroups ? 90 : 50 },
      hovermode: 'closest',
    };
    return { traces, layout };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [multi.pca, groupNames, n]);

  const perm = stats?.permanova;
  const design = stats?.design;
  const ft = stats?.feature_tests;
  const split = design ? design.group_sizes.join(' vs ') : null;

  return (
    <section className="space-y-6">
      {/* 1. The answer */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-xl font-semibold text-white">Are the samples different?</h3>
          <span className="text-xs text-gray-400">
            {n} runs{groupNames.length > 0 ? ` · ${groupNames.length} group${groupNames.length > 1 ? 's' : ''}` : ' · no groups'}
          </span>
        </div>

        <div className={`border rounded-xl p-4 space-y-3 ${style.box}`}>
          <div className="flex items-start gap-3">
            <span
              className={`shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${style.badge}`}
            >
              <span aria-hidden className="font-mono">{style.icon}</span>
              {style.label}
            </span>
          </div>
          <p className="text-gray-100 text-[15px] leading-relaxed">{stats?.verdict.headline || multi.similarity_summary}</p>
          {!tested && <p className="text-sm text-gray-300">{multi.similarity_summary}</p>}
          {stats && stats.verdict.details.length > 0 && !tested && (
            <p className="text-sm text-gray-400">{stats.verdict.details.join(' ')}</p>
          )}
        </div>

        {tested && perm && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <Tile
              label="PERMANOVA p"
              value={formatP(perm.p_value)}
              sub={perm.exact ? `exact, ${perm.permutations} regroupings` : `${perm.permutations} permutations`}
              title="Probability of a group difference at least this large if the group labels were random"
            />
            <Tile
              label="R² (share explained)"
              value={perm.r_squared != null ? `${(perm.r_squared * 100).toFixed(0)}%` : '—'}
              sub="of the variation between runs"
            />
            <Tile
              label="Pseudo-F"
              value={perm.pseudo_f_infinite ? '∞' : perm.pseudo_f != null ? perm.pseudo_f.toFixed(2) : '—'}
              sub="between / within groups"
            />
            <Tile
              label="Peaks that differ"
              value={ft?.enabled ? `${ft.n_significant} / ${ft.n_tested}` : '—'}
              sub={ft?.enabled ? 'at FDR 5% (q < 0.05)' : 'needs 2+ runs per group'}
            />
            <Tile
              label="Design"
              value={split ?? '—'}
              sub={`runs per group (${groupNames.length} groups)`}
            />
            <Tile
              label="Smallest possible p"
              value={formatP(design?.min_possible_p)}
              sub={design?.can_reach_alpha ? 'can reach p < 0.05' : 'cannot reach p < 0.05'}
              title={design?.explanation}
            />
          </div>
        )}

        {tested && design && !design.can_reach_alpha && (
          <div className="bg-amber-950/40 border border-amber-700/70 text-amber-100 rounded-lg p-3 text-sm">
            <span className="font-semibold">Why no p below {formatP(design.min_possible_p)}? </span>
            {design.explanation}
          </div>
        )}

        {tested && stats && (
          <details className="bg-gray-900/70 border border-gray-700 rounded-lg p-3 text-sm text-gray-300">
            <summary className="cursor-pointer select-none text-gray-200 font-medium">How this was tested, and what to keep in mind</summary>
            <ul className="list-disc list-inside space-y-1 mt-2 text-gray-400">
              {stats.verdict.details.map((d, i) => (
                <li key={`d${i}`}>{d}</li>
              ))}
            </ul>
            {stats.verdict.caveats.length > 0 && (
              <ul className="list-disc list-inside space-y-1 mt-2 text-amber-200/80">
                {stats.verdict.caveats.map((c, i) => (
                  <li key={`c${i}`}>{c}</li>
                ))}
              </ul>
            )}
          </details>
        )}

        {multi.note && <p className="text-xs text-amber-300">{multi.note}</p>}
      </div>

      {/* 2. Groups */}
      {stats && stats.groups.length > 0 && (
        <div className="overflow-x-auto bg-gray-900 rounded-lg border border-gray-700">
          <table className="min-w-full text-sm text-left text-gray-300">
            <thead className="text-xs text-gray-400 uppercase bg-gray-800">
              <tr>
                <th className="px-3 py-2">Group</th>
                <th className="px-3 py-2">Runs</th>
                <th className="px-3 py-2" title="Mean Bray-Curtis distance between the replicates of the group (0 = identical)">
                  Replicate spread
                </th>
                <th className="px-3 py-2">Files</th>
              </tr>
            </thead>
            <tbody>
              {stats.groups.map((g, k) => (
                <tr key={g.name} className="border-b border-gray-800">
                  <td className="px-3 py-2 font-medium text-white whitespace-nowrap">
                    <span className="inline-block w-2.5 h-2.5 rounded-full mr-2 align-middle" style={{ backgroundColor: groupColor(k) }} />
                    {g.name}
                  </td>
                  <td className="px-3 py-2">{g.n}</td>
                  <td className="px-3 py-2">{g.mean_within_distance != null ? g.mean_within_distance.toFixed(3) : '— (1 run)'}</td>
                  <td className="px-3 py-2 text-xs text-gray-400">{g.samples.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. Similarity of all runs */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-base font-semibold text-gray-200">Similarity of all runs</h4>
          {metrics.length > 1 && (
            <div className="flex flex-wrap gap-1 bg-gray-900 border border-gray-700 rounded-lg p-1">
              {metrics.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMetricKey(m.key)}
                  title={m.description}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    metric?.key === m.key ? 'bg-blue-600 text-white' : 'text-gray-300 hover:bg-gray-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>
        {metric && (
          <p className="text-xs text-gray-400">
            {metric.description} 1 = identical. Runs are ordered by the clustering; darker = more alike (colour scaled to the
            values shown).
          </p>
        )}
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
          <div className="xl:col-span-3 bg-white rounded-lg p-3 shadow-sm">
            {dendro && <PlotlyChart data={dendro.data} layout={dendro.layout} config={NO_MODEBAR} className="w-full h-32" />}
            {heat && (
              <PlotlyChart
                data={heat.data}
                layout={heat.layout}
                config={NO_MODEBAR}
                className={`w-full ${n > 6 ? 'h-[30rem]' : n > 4 ? 'h-[24rem]' : 'h-[18rem]'}`}
              />
            )}
          </div>
          <div className="xl:col-span-2 bg-white rounded-lg p-3 shadow-sm">
            {pca ? (
              <PlotlyChart data={pca.traces} layout={pca.layout} config={NO_MODEBAR} className="w-full h-[28rem]" />
            ) : (
              <div className="h-80 flex items-center justify-center text-gray-500 text-sm">Not enough runs for PCA.</div>
            )}
            <p className="text-[11px] text-gray-500 px-2">{multi.pca.method}.</p>
          </div>
        </div>
      </div>

      {/* 4. Peaks: volcano, strip plot, table */}
      <FeatureStatistics multi={multi} stats={tested ? stats : null} onShowPeak={onShowPeak} />
    </section>
  );
};
