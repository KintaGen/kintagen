// "Are the samples different?": group tests, similarity of all runs, and the peaks that differ.
// The verdict itself is shown in the banner at the top of the results (GcmsVerdictBanner).
import React, { useMemo, useState } from 'react';
import type { Annotations, Data, Layout } from 'plotly.js';
import { PlotlyChart } from './PlotlyChart';
import { FeatureStatistics } from './FeatureStatistics';
import type { GroupStatistics, GroupVerdictLevel, MultiComparison } from '../../../types/gcms';
import { SIMILARITY_SCALE, formatP, groupColor, groupSymbol, shortName } from './statsFormat';
import { Chip, Dot, Notes, Section, Segmented } from './ui';
import { useIsSmallScreen } from '../../../hooks/useMediaQuery';

interface MultiSampleStatisticsProps {
  multi: MultiComparison;
  stats: GroupStatistics | null;
  onShowPeak?: (sampleIdx: number, peakNumber: number) => void;
}

export const VERDICT_STYLE: Record<GroupVerdictLevel, { box: string; badge: string; label: string; icon: string }> = {
  different: {
    box: 'border-emerald-700/70 bg-emerald-950/40',
    badge: 'bg-emerald-600 text-white',
    label: 'Groups differ',
    icon: '≠',
  },
  some_differences: {
    box: 'border-amber-700/70 bg-amber-950/30',
    badge: 'bg-amber-600 text-white',
    label: 'Some peaks differ',
    icon: '≈',
  },
  no_evidence: {
    box: 'border-sky-800/70 bg-sky-950/30',
    badge: 'bg-sky-700 text-white',
    label: 'No evidence of a difference',
    icon: '=',
  },
  underpowered: {
    box: 'border-amber-700/70 bg-amber-950/30',
    badge: 'bg-amber-700 text-white',
    label: 'Too few replicates',
    icon: '!',
  },
  not_tested: {
    box: 'border-gray-600 bg-gray-800',
    badge: 'bg-gray-600 text-gray-100',
    label: 'Similarity only (not tested)',
    icon: 'i',
  },
};

/** Small charts: no toolbar over the title (drag still zooms, double-click resets). */
const NO_MODEBAR = { displayModeBar: false } as const;

export const MultiSampleStatistics: React.FC<MultiSampleStatisticsProps> = ({ multi, stats, onShowPeak }) => {
  const n = multi.sample_names.length;
  const tested = stats?.status === 'tested';
  const groupNames = useMemo(() => {
    if (stats?.groups.length) return stats.groups.map((g) => g.name);
    const out: string[] = [];
    for (const g of multi.groups ?? []) if (!out.includes(g)) out.push(g);
    return out;
  }, [stats, multi.groups]);
  const groupOf = (i: number) => (multi.groups ? groupNames.indexOf(multi.groups[i]) : -1);
  // Phones: rows are labelled by run number only (a key under the chart gives the names).
  const small = useIsSmallScreen();

  // --- Similarity heatmap (clustering order) with the dendrogram above it ---
  const metrics = multi.pairwise;
  const [metricKey, setMetricKey] = useState<string>(metrics[0]?.key ?? '');
  const metric = metrics.find((m) => m.key === metricKey) ?? metrics[0];
  const order = multi.clustering.order;
  // Rows: "● 3. name" (the dot in the group colour); columns: run numbers, to leave room for the cells.
  const rowLabel = (i: number) => {
    const k = groupOf(i);
    const dot = k >= 0 ? `<span style="color:${groupColor(k)}">●</span> ` : '';
    return small ? `${dot}#${i + 1}` : `${dot}${i + 1}. ${shortName(multi.sample_names[i], 18)}`;
  };
  const HEAT_MARGIN = small ? { l: 44, r: 8 } : { l: 165, r: 20 };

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
              font: { size: small && n > 6 ? 8 : 10, color: v != null && (v - zmin) / (1 - zmin || 1) > 0.55 ? 'white' : '#1f2937' },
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
  }, [metric, order, n, multi, small]);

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
  }, [multi.clustering, n, small]);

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
    <>
      {/* 1. Group tests */}
      {tested && stats && (
        <Section
          title="Are the groups different?"
          caption={
            <>
              PERMANOVA on the runs&apos; peak profiles (Bray-Curtis distances between area % of the aligned peaks): could the
              difference between the groups come from a random split of the runs?
            </>
          }
        >
          {perm && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <Chip
                label="PERMANOVA p"
                value={formatP(perm.p_value)}
                sub={perm.exact ? `exact, ${perm.permutations} regroupings` : `${perm.permutations} permutations`}
                tone={perm.p_value != null && perm.p_value < 0.05 ? 'good' : 'plain'}
                title="Probability of a group difference at least this large if the group labels were random"
              />
              <Chip
                label="Explained (R²)"
                value={perm.r_squared != null ? `${(perm.r_squared * 100).toFixed(0)}%` : '—'}
                sub="of the variation between runs"
              />
              <Chip
                label="Pseudo-F"
                value={perm.pseudo_f_infinite ? '∞' : perm.pseudo_f != null ? perm.pseudo_f.toFixed(2) : '—'}
                sub="between / within groups"
              />
              <Chip
                label="Peaks that differ"
                value={ft?.enabled ? `${ft.n_significant} of ${ft.n_tested}` : '—'}
                sub={ft?.enabled ? 'at FDR 5% (q < 0.05)' : 'needs 2+ runs per group'}
                tone={ft?.enabled && ft.n_significant > 0 ? 'good' : 'plain'}
              />
              <Chip label="Design" value={split ?? '—'} sub={`runs per group (${groupNames.length} groups)`} />
              <Chip
                label="Smallest possible p"
                value={formatP(design?.min_possible_p)}
                sub={design?.can_reach_alpha ? 'can reach p < 0.05' : 'cannot reach p < 0.05'}
                tone={design?.can_reach_alpha ? 'plain' : 'warn'}
                title={design?.explanation}
              />
            </div>
          )}

          {design && !design.can_reach_alpha && (
            <Notes items={[`Why no p below ${formatP(design.min_possible_p)}? ${design.explanation}`]} />
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-gray-400">
                <tr className="border-b border-gray-700">
                  <th className="py-2 pr-4 font-medium">Group</th>
                  <th className="py-2 pr-4 font-medium">Runs</th>
                  <th className="py-2 pr-4 font-medium" title="Mean Bray-Curtis distance between the replicates of the group (0 = identical)">
                    Replicate spread
                  </th>
                  <th className="py-2 font-medium">Members</th>
                </tr>
              </thead>
              <tbody>
                {stats.groups.map((g, k) => (
                  <tr key={g.name} className="border-b border-gray-700/60 last:border-0">
                    <td className="whitespace-nowrap py-2 pr-4 font-medium text-gray-100">
                      <Dot color={groupColor(k)} />
                      {g.name}
                    </td>
                    <td className="py-2 pr-4 text-gray-200">{g.n}</td>
                    <td className="py-2 pr-4 text-gray-200">{g.mean_within_distance != null ? g.mean_within_distance.toFixed(3) : '— (1 run)'}</td>
                    <td className="py-2 text-xs text-gray-400">{g.samples.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <details className="rounded-lg bg-gray-900/40 p-3 text-sm">
            <summary className="cursor-pointer select-none text-gray-300">How this was tested, and what to keep in mind</summary>
            <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-gray-400">
              {stats.verdict.details.map((d, i) => (
                <li key={`d${i}`}>{d}</li>
              ))}
            </ul>
            {stats.verdict.caveats.length > 0 && (
              <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-amber-200/80">
                {stats.verdict.caveats.map((c, i) => (
                  <li key={`c${i}`}>{c}</li>
                ))}
              </ul>
            )}
          </details>
        </Section>
      )}

      {/* 2. Similarity of all runs */}
      <Section
        title="How similar are the runs?"
        caption={
          <>
            {/* Untested runs: the banner already gives the most and least alike pair. */}
            {tested ? `${multi.similarity_summary} ` : ''}
            {metric ? `${metric.description} 1 = identical; runs are ordered by the clustering, darker = more alike.` : ''}
          </>
        }
        actions={
          metrics.length > 1 ? (
            <Segmented
              options={metrics.map((m) => ({ value: m.key, label: m.label, title: m.description }))}
              value={metric?.key ?? ''}
              onChange={setMetricKey}
            />
          ) : undefined
        }
      >
        {multi.note && <Notes items={[multi.note]} />}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
          <div className="rounded-lg bg-white p-2 xl:col-span-3">
            {dendro && <PlotlyChart data={dendro.data} layout={dendro.layout} config={NO_MODEBAR} className="h-32 w-full" />}
            {heat && (
              <PlotlyChart
                data={heat.data}
                layout={heat.layout}
                config={NO_MODEBAR}
                className={`w-full ${n > 6 ? 'h-[26rem]' : n > 4 ? 'h-[22rem]' : 'h-[18rem]'}`}
              />
            )}
            {small && heat && (
              <p className="px-1 pt-1 text-[11px] leading-snug text-gray-600">
                {order.map((i) => `#${i + 1} ${shortName(multi.sample_names[i], 16)}`).join(' · ')}
              </p>
            )}
          </div>
          <div className="flex flex-col rounded-lg bg-white p-2 xl:col-span-2">
            {pca ? (
              <PlotlyChart data={pca.traces} layout={pca.layout} config={NO_MODEBAR} className="h-[26rem] w-full" />
            ) : (
              <div className="flex h-80 items-center justify-center text-sm text-gray-500">Not enough runs for PCA.</div>
            )}
            <p className="mt-auto px-2 pt-1 text-[11px] text-gray-500">{multi.pca.method}.</p>
          </div>
        </div>
      </Section>

      {/* 3. Peaks: volcano, strip plot, table */}
      <FeatureStatistics multi={multi} stats={tested ? stats : null} onShowPeak={onShowPeak} />
    </>
  );
};
