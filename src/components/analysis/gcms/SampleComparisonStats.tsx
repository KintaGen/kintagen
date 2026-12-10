// Ported from Invoka (SampleComparisonStats.tsx). Missing numbers show as "—".
import React, { useMemo, useState } from "react";
import type { Data, Layout } from "plotly.js";
import { PlotlyChart } from "./PlotlyChart";
import type { SampleComparison } from "../../../types/gcms";
import { fx, maxOf } from "./normalize";

interface SampleComparisonStatsProps {
  comparison: SampleComparison;
}

type StatTab = "pca" | "correlation" | "bland_altman" | "peaks" | "tis";

const SAMPLE_COLORS = [
  "#2563eb",
  "#ea580c",
  "#16a34a",
  "#9333ea",
  "#dc2626",
];

const SAMPLE_SYMBOLS = ["circle", "diamond", "square", "triangle-up", "cross"];

export const SampleComparisonStats: React.FC<SampleComparisonStatsProps> = ({
  comparison,
}) => {
  const [activeTab, setActiveTab] = useState<StatTab>("pca");
  const {
    sample1_name,
    sample2_name,
    verdict,
    tic_metrics,
    tis_comparison,
    peak_matching,
    spectral_pca,
    whole_sample_pca,
  } = comparison;

  // --- 1. Spectral PCA Score Plot + Pairing Lines ---
  const { pcaScoreData, pcaScoreLayout, pcaLoadingsData, pcaLoadingsLayout } =
    useMemo(() => {
      const scores = spectral_pca.scores || [];
      const var1 = fx(spectral_pca.explained_variance_ratio[0] * 100, 1);
      const var2 = fx(spectral_pca.explained_variance_ratio[1] * 100, 1);

      // Pair lines between Sample 1 and Sample 2 peaks that matched in RT
      const pairMap = new Map<string, typeof scores>();
      for (const sc of scores) {
        if (!sc.pair_id) continue;
        const arr = pairMap.get(sc.pair_id) || [];
        arr.push(sc);
        pairMap.set(sc.pair_id, arr);
      }

      const pairLineX: (number | null)[] = [];
      const pairLineY: (number | null)[] = [];
      pairMap.forEach((arr) => {
        if (arr.length === 2) {
          pairLineX.push(arr[0].pc1, arr[1].pc1, null);
          pairLineY.push(arr[0].pc2, arr[1].pc2, null);
        }
      });

      const traces: Data[] = [];
      if (pairLineX.length > 0) {
        traces.push({
          x: pairLineX,
          y: pairLineY,
          type: "scatter",
          mode: "lines",
          name: "RT-Matched Pairs",
          line: { color: "#94a3b8", width: 1, dash: "dot" },
          hoverinfo: "skip",
        });
      }

      const bySample = new Map<number, typeof scores>();
      for (const sc of scores) {
        const arr = bySample.get(sc.sample_index) || [];
        arr.push(sc);
        bySample.set(sc.sample_index, arr);
      }

      bySample.forEach((pts, sIdx) => {
        traces.push({
          x: pts.map((p) => p.pc1),
          y: pts.map((p) => p.pc2),
          text: pts.map(
            (p) =>
              `<b>${p.sample_name}</b><br>Peak #${p.peak_number} (RT ${fx(p.rt_min, 3)} min)<br>Area: ${fx(p.area_percent, 2)}%${
                p.pair_id ? `<br>Pair: ${p.pair_id}` : ""
              }`
          ),
          type: "scatter",
          mode: "markers",
          name: pts[0]?.sample_name || `Sample ${sIdx + 1}`,
          marker: {
            color: SAMPLE_COLORS[sIdx % SAMPLE_COLORS.length],
            symbol: SAMPLE_SYMBOLS[sIdx % SAMPLE_SYMBOLS.length],
            size: 10,
            opacity: 0.88,
            line: { color: "white", width: 1 },
          },
          hovertemplate: "%{text}<br>PC1: %{x:.3f}, PC2: %{y:.3f}<extra></extra>",
        });
      });

      const sLayout: Partial<Layout> = {
        title: {
          text: "Peak Mass-Spectral PCA (PC1 vs PC2)",
          font: { size: 14 },
        },
        xaxis: {
          title: { text: `PC1 (${var1}% variance)` },
          zeroline: true,
          zerolinecolor: "#cbd5e1",
          showgrid: true,
          gridcolor: "#f1f5f9",
        },
        yaxis: {
          title: { text: `PC2 (${var2}% variance)` },
          zeroline: true,
          zerolinecolor: "#cbd5e1",
          showgrid: true,
          gridcolor: "#f1f5f9",
        },
        paper_bgcolor: "white",
        plot_bgcolor: "white",
        legend: { orientation: "h", x: 0, y: -0.22, yanchor: "top" },
        margin: { l: 55, r: 20, t: 60, b: 95 },
        hovermode: "closest",
      };

      const loadings = spectral_pca.loadings || [];
      const lData: Data[] = [
        {
          x: loadings.map((l) => `m/z ${l.mz}`),
          y: loadings.map((l) => l.pc1),
          type: "bar",
          name: "PC1 Loading",
          marker: { color: "#2563eb" },
        },
        {
          x: loadings.map((l) => `m/z ${l.mz}`),
          y: loadings.map((l) => l.pc2),
          type: "bar",
          name: "PC2 Loading",
          marker: { color: "#ea580c" },
        },
      ];

      const lLayout: Partial<Layout> = {
        title: {
          text: "Top m/z Fragment Loadings Driving Spectral Variance",
          font: { size: 14 },
        },
        barmode: "group",
        xaxis: { title: { text: "Nominal m/z" }, tickangle: -35 },
        yaxis: {
          title: { text: "PCA Loading Weight" },
          zeroline: true,
          zerolinecolor: "#64748b",
          showgrid: true,
          gridcolor: "#f1f5f9",
        },
        paper_bgcolor: "white",
        plot_bgcolor: "white",
        legend: { orientation: "h", x: 0, y: -0.22, yanchor: "top" },
        margin: { l: 55, r: 20, t: 60, b: 115 },
      };

      return {
        pcaScoreData: traces,
        pcaScoreLayout: sLayout,
        pcaLoadingsData: lData,
        pcaLoadingsLayout: lLayout,
      };
    }, [spectral_pca]);

  // --- 1b. Whole-Sample PCA & RT Loadings ---
  const { wholePcaData, wholePcaLayout, rtLoadingsData, rtLoadingsLayout } =
    useMemo(() => {
      const scores = whole_sample_pca.scores || [];
      const rtLoads = whole_sample_pca.rt_loadings || [];
      const v1 = fx(whole_sample_pca.explained_variance_ratio[0] * 100, 1);
      const v2 = fx(whole_sample_pca.explained_variance_ratio[1] * 100, 1);

      const wData: Data[] = scores.map((s) => ({
        x: [s.pc1],
        y: [s.pc2],
        type: "scatter",
        mode: "text+markers",
        name: s.sample_name,
        text: [s.sample_name],
        textposition: "top center",
        marker: {
          size: 13,
          color: SAMPLE_COLORS[s.sample_index % SAMPLE_COLORS.length],
          symbol: SAMPLE_SYMBOLS[s.sample_index % SAMPLE_SYMBOLS.length],
        },
        hovertemplate: `<b>${s.sample_name}</b><br>PC1: %{x:.4f}<br>PC2: %{y:.4f}<extra></extra>`,
      }));

      const wLayout: Partial<Layout> = {
        title: {
          text:
            scores.length <= 2
              ? "Whole-Run Sample PCA (1D Separation on PC1)"
              : "Whole-Run Sample PCA (PC1 vs PC2)",
          font: { size: 14 },
        },
        xaxis: {
          title: { text: `PC1 (${v1}% variance)` },
          zeroline: true,
          zerolinecolor: "#94a3b8",
        },
        yaxis: {
          title: { text: `PC2 (${v2}% variance)` },
          zeroline: true,
          zerolinecolor: "#94a3b8",
        },
        paper_bgcolor: "white",
        plot_bgcolor: "white",
        showlegend: false,
        margin: { l: 55, r: 20, t: 55, b: 45 },
      };

      const rData: Data[] = [
        {
          x: rtLoads.map((r) => r.rt_min),
          y: rtLoads.map((r) => r.pc1_loading),
          type: "bar",
          name: "PC1 RT Loading",
          marker: {
            color: rtLoads.map((r) =>
              r.pc1_loading >= 0 ? "#2563eb" : "#ea580c"
            ),
          },
          hovertemplate: "RT: %{x:.2f} min<br>PC1 Loading: %{y:.4f}<extra></extra>",
        },
      ];

      const rLayout: Partial<Layout> = {
        title: {
          text: "Chromatographic Regions Driving Difference (Whole-Run PC1 Loadings)",
          font: { size: 14 },
        },
        xaxis: { title: { text: "Retention Time (min)" }, showgrid: true, gridcolor: "#f1f5f9" },
        yaxis: {
          title: { text: "PC1 Loading" },
          zeroline: true,
          zerolinecolor: "#64748b",
          showgrid: true,
          gridcolor: "#f1f5f9",
        },
        paper_bgcolor: "white",
        plot_bgcolor: "white",
        showlegend: false,
        margin: { l: 55, r: 20, t: 55, b: 45 },
      };

      return {
        wholePcaData: wData,
        wholePcaLayout: wLayout,
        rtLoadingsData: rData,
        rtLoadingsLayout: rLayout,
      };
    }, [whole_sample_pca]);

  // --- 2. TIC Correlation Scatter Plot ---
  const { corrData, corrLayout } = useMemo(() => {
    const pts = tic_metrics.scatter_points || [];
    const maxVal = Math.max(
      maxOf(pts.map((p) => Math.max(p.sample1_intensity, p.sample2_intensity))),
      1
    );
    const { slope, intercept } = tic_metrics.regression;

    const traces: Data[] = [
      {
        x: [0, maxVal],
        y: [0, maxVal],
        type: "scatter",
        mode: "lines",
        name: "Identity (y = x)",
        line: { color: "#94a3b8", width: 1.5, dash: "dash" },
      },
      {
        x: Number.isFinite(slope) && Number.isFinite(intercept) ? [0, maxVal] : [],
        y: Number.isFinite(slope) && Number.isFinite(intercept) ? [intercept, slope * maxVal + intercept] : [],
        type: "scatter",
        mode: "lines",
        name: `Linear Fit (R² = ${fx(tic_metrics.r_squared, 3)})`,
        line: { color: "#dc2626", width: 2 },
      },
      {
        x: pts.map((p) => p.sample1_intensity),
        y: pts.map((p) => p.sample2_intensity),
        text: pts.map((p) => `RT: ${fx(p.rt_min, 2)} min`),
        type: "scatter",
        mode: "markers",
        name: "Aligned RT Points",
        marker: {
          size: 6,
          color: pts.map((p) => p.rt_min),
          colorscale: "Viridis",
          showscale: true,
          colorbar: { title: { text: "RT (min)" }, thickness: 12 },
          opacity: 0.8,
        },
        hovertemplate: "%{text}<br>S1: %{x:.0f}<br>S2: %{y:.0f}<extra></extra>",
      },
    ];

    const layout: Partial<Layout> = {
      title: {
        text: `TIC Intensity Correlation (Pearson r = ${fx(tic_metrics.pearson_r, 4)}, Spearman ρ = ${fx(tic_metrics.spearman_rho, 4)})`,
        font: { size: 14 },
      },
      xaxis: { title: { text: `${sample1_name} Intensity` }, showgrid: true, gridcolor: "#f1f5f9" },
      yaxis: { title: { text: `${sample2_name} Intensity` }, showgrid: true, gridcolor: "#f1f5f9" },
      paper_bgcolor: "white",
      plot_bgcolor: "white",
      legend: { orientation: "h", x: 0, y: -0.22, yanchor: "top" },
      margin: { l: 65, r: 30, t: 60, b: 100 },
    };

    return { corrData: traces, corrLayout: layout };
  }, [tic_metrics, sample1_name, sample2_name]);

  // --- 3. Bland-Altman Plot ---
  const { baData, baLayout } = useMemo(() => {
    const ba = peak_matching.bland_altman;
    const pts = ba.points || [];
    const maxX = Math.max(maxOf(pts.map((p) => p.mean_area_pct)), 1);

    const traces: Data[] = [
      {
        x: [0, maxX],
        y: [ba.mean_bias, ba.mean_bias],
        type: "scatter",
        mode: "lines",
        name: `Mean Bias (${fx(ba.mean_bias, 2)}%)`,
        line: { color: "#2563eb", width: 2 },
      },
      {
        x: [0, maxX],
        y: [ba.upper_loa, ba.upper_loa],
        type: "scatter",
        mode: "lines",
        name: `+1.96 SD (${fx(ba.upper_loa, 2)}%)`,
        line: { color: "#dc2626", width: 1.5, dash: "dash" },
      },
      {
        x: [0, maxX],
        y: [ba.lower_loa, ba.lower_loa],
        type: "scatter",
        mode: "lines",
        name: `−1.96 SD (${fx(ba.lower_loa, 2)}%)`,
        line: { color: "#dc2626", width: 1.5, dash: "dash" },
      },
      {
        x: pts.map((p) => p.mean_area_pct),
        y: pts.map((p) => p.diff_area_pct),
        text: pts.map((p) => `${p.label} (RT ${fx(p.rt_min, 2)} min)`),
        type: "scatter",
        mode: "markers",
        name: "Matched Peaks",
        marker: { color: "#0f172a", size: 8, opacity: 0.85 },
        hovertemplate:
          "<b>%{text}</b><br>Mean Area: %{x:.2f}%<br>Diff (S2 - S1): %{y:+.2f}%<extra></extra>",
      },
    ];

    const layout: Partial<Layout> = {
      title: {
        text: "Bland-Altman Agreement Plot (Matched Peak Area %)",
        font: { size: 14 },
      },
      xaxis: { title: { text: "Mean Peak Area (%)" }, showgrid: true, gridcolor: "#f1f5f9" },
      yaxis: {
        title: { text: "Difference: Sample 2 − Sample 1 (%)" },
        zeroline: true,
        zerolinecolor: "#94a3b8",
        showgrid: true,
        gridcolor: "#f1f5f9",
      },
      paper_bgcolor: "white",
      plot_bgcolor: "white",
      legend: { orientation: "h", x: 0, y: -0.22, yanchor: "top" },
      margin: { l: 60, r: 20, t: 65, b: 100 },
    };

    return { baData: traces, baLayout: layout };
  }, [peak_matching]);

  // --- 4. Matched Peaks Spectral Cosine & Fold-Change Plot ---
  const { peakMatchData, peakMatchLayout } = useMemo(() => {
    const rows = peak_matching.matched_peaks || [];
    const traces: Data[] = [
      {
        x: rows.map((r) => `RT ${fx(r.rt_min, 2)} (${r.pair_id})`),
        y: rows.map((r) => r.log2_fold_change),
        type: "bar",
        name: "Log2 Fold Change (S2 / S1)",
        marker: {
          color: rows.map((r) =>
            r.log2_fold_change >= 0 ? "#ea580c" : "#2563eb"
          ),
        },
      },
      {
        x: rows.map((r) => `RT ${fx(r.rt_min, 2)} (${r.pair_id})`),
        y: rows.map((r) => r.spectral_cosine ?? 0),
        type: "scatter",
        mode: "lines+markers",
        yaxis: "y2",
        name: "Spectral Cosine (0–1)",
        line: { color: "#16a34a", width: 2 },
        marker: { size: 7, color: "#16a34a" },
      },
    ];

    const layout: Partial<Layout> = {
      title: {
        text: "Matched Peaks: Area Log2 Fold-Change & Spectral Cosine Similarity",
        font: { size: 14 },
      },
      xaxis: { tickangle: -35 },
      yaxis: {
        title: { text: "Log2 Fold Change (S2 / S1)" },
        zeroline: true,
        zerolinecolor: "#64748b",
        showgrid: true,
        gridcolor: "#f1f5f9",
      },
      yaxis2: {
        title: { text: "Spectral Cosine" },
        overlaying: "y",
        side: "right",
        range: [0, 1.08],
      },
      paper_bgcolor: "white",
      plot_bgcolor: "white",
      legend: { orientation: "h", x: 0, y: -0.22, yanchor: "top" },
      margin: { l: 55, r: 55, t: 60, b: 135 },
    };

    return { peakMatchData: traces, peakMatchLayout: layout };
  }, [peak_matching]);

  // --- 5. Total Ion Spectrum (TIS) Mirror Plot ---
  const { tisData, tisLayout } = useMemo(() => {
    const s1 = tis_comparison.sample1_tis || [];
    const s2 = tis_comparison.sample2_tis || [];
    const traces: Data[] = [
      {
        x: s1.map((p) => p.mz),
        y: s1.map((p) => p.relative_intensity),
        type: "bar",
        width: 0.9,
        name: sample1_name,
        marker: { color: "#2563eb" },
        hovertemplate: `<b>${sample1_name}</b><br>m/z: %{x}<br>Rel. Int: %{y:.1f}%<extra></extra>`,
      },
      {
        x: s2.map((p) => p.mz),
        y: s2.map((p) => -p.relative_intensity),
        customdata: s2.map((p) => p.relative_intensity),
        type: "bar",
        width: 0.9,
        name: sample2_name,
        marker: { color: "#ea580c" },
        hovertemplate: `<b>${sample2_name}</b><br>m/z: %{x}<br>Rel. Int: %{customdata:.1f}%<extra></extra>`,
      },
    ];

    const layout: Partial<Layout> = {
      title: {
        text: `Whole-Run Total Ion Spectrum Fingerprint (TIS Cosine = ${fx(tis_comparison.cosine_similarity, 4)})`,
        font: { size: 14 },
      },
      barmode: "overlay",
      xaxis: { title: { text: "Nominal m/z (1-Da bins)" }, showgrid: true, gridcolor: "#f1f5f9" },
      yaxis: {
        title: { text: "Relative Intensity (%)" },
        range: [-112, 112],
        tickvals: [-100, -50, 0, 50, 100],
        ticktext: ["100%", "50%", "0%", "50%", "100%"],
        zeroline: true,
        zerolinecolor: "#334155",
        zerolinewidth: 1.5,
      },
      paper_bgcolor: "white",
      plot_bgcolor: "white",
      legend: { orientation: "h", x: 0, y: -0.22, yanchor: "top" },
      margin: { l: 60, r: 20, t: 60, b: 95 },
    };

    return { tisData: traces, tisLayout: layout };
  }, [tis_comparison, sample1_name, sample2_name]);

  const verdictStyle =
    verdict.level === "high"
      ? "bg-emerald-950/50 border-emerald-700 text-emerald-200"
      : verdict.level === "moderate"
      ? "bg-amber-950/50 border-amber-700 text-amber-200"
      : "bg-red-950/50 border-red-800 text-red-200";

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-gray-200">
          Statistical Similarity &amp; Multivariate Comparison
        </h3>
        <span className="text-xs text-gray-400">
          Comparing {sample1_name} vs {sample2_name}
        </span>
      </div>

      {/* Verdict Banner */}
      <div className={`border rounded-xl p-4 ${verdictStyle}`}>
        <div className="font-semibold text-sm">{verdict.label}</div>
        <p className="text-xs opacity-90 mt-1">{verdict.summary}</p>
      </div>

      {/* Statistical Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
          <div className="text-[11px] text-gray-400">TIC Pearson r</div>
          <div className="text-lg font-bold text-white">
            {fx(tic_metrics.pearson_r, 3)}
          </div>
          <div className="text-[11px] text-gray-500">
            R² = {fx(tic_metrics.r_squared, 3)}
          </div>
        </div>

        <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
          <div className="text-[11px] text-gray-400">TIC Spearman ρ</div>
          <div className="text-lg font-bold text-white">
            {fx(tic_metrics.spearman_rho, 3)}
          </div>
          <div className="text-[11px] text-gray-500">Rank correlation</div>
        </div>

        <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
          <div className="text-[11px] text-gray-400">TIC Cosine / BC</div>
          <div className="text-lg font-bold text-cyan-400">
            {fx(tic_metrics.cosine_similarity, 3)}
          </div>
          <div className="text-[11px] text-gray-500">
            Bray-Curtis: {fx(tic_metrics.bray_curtis_dissimilarity, 3)}
          </div>
        </div>

        <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
          <div className="text-[11px] text-gray-400">Whole-Run TIS Cosine</div>
          <div className="text-lg font-bold text-cyan-400">
            {fx(tis_comparison.cosine_similarity, 3)}
          </div>
          <div className="text-[11px] text-gray-500">1-Da ion fingerprint</div>
        </div>

        <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
          <div className="text-[11px] text-gray-400">Peak Overlap (Jaccard)</div>
          <div className="text-lg font-bold text-white">
            {fx(peak_matching.jaccard_overlap * 100, 1)}%
          </div>
          <div className="text-[11px] text-gray-500">
            {peak_matching.matched_count} matched (±{peak_matching.rt_tolerance_min}m)
          </div>
        </div>

        <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
          <div className="text-[11px] text-gray-400">Mean Peak Cosine</div>
          <div className="text-lg font-bold text-emerald-400">
            {peak_matching.mean_spectral_cosine !== null
              ? fx(peak_matching.mean_spectral_cosine, 3)
              : "N/A"}
          </div>
          <div className="text-[11px] text-gray-500">
            Area R² = {fx(peak_matching.peak_area_r_squared, 3)}
          </div>
        </div>
      </div>

      {/* Tab Selector */}
      <div className="flex flex-wrap gap-1.5 bg-gray-900 border border-gray-700 rounded-lg p-1 w-fit">
        {(
          [
            ["pca", "PCA & Loadings"],
            ["correlation", "TIC Correlation"],
            ["bland_altman", "Bland-Altman"],
            ["peaks", "Matched Peaks & Fold Change"],
            ["tis", "Total Ion Spectrum (TIS)"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeTab === key
                ? "bg-blue-600 text-white"
                : "text-gray-300 hover:bg-gray-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "pca" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-lg p-3 shadow-sm">
              {pcaScoreData.length > 0 ? (
                <PlotlyChart
                  data={pcaScoreData}
                  layout={pcaScoreLayout}
                  className="w-full h-96"
                />
              ) : (
                <div className="h-96 flex items-center justify-center text-gray-500 text-sm">
                  Not enough peak spectra to compute Spectral PCA.
                </div>
              )}
            </div>

            <div className="bg-white rounded-lg p-3 shadow-sm">
              {spectral_pca.loadings.length > 0 ? (
                <PlotlyChart
                  data={pcaLoadingsData}
                  layout={pcaLoadingsLayout}
                  className="w-full h-96"
                />
              ) : (
                <div className="h-96 flex items-center justify-center text-gray-500 text-sm">
                  No m/z loadings available.
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-lg p-3 shadow-sm">
              <PlotlyChart
                data={wholePcaData}
                layout={wholePcaLayout}
                className="w-full h-80"
              />
            </div>
            <div className="bg-white rounded-lg p-3 shadow-sm">
              <PlotlyChart
                data={rtLoadingsData}
                layout={rtLoadingsLayout}
                className="w-full h-80"
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === "correlation" && (
        <div className="bg-white rounded-lg p-3 shadow-sm">
          <PlotlyChart
            data={corrData}
            layout={corrLayout}
            className="w-full h-[420px]"
          />
        </div>
      )}

      {activeTab === "bland_altman" && (
        <div className="bg-white rounded-lg p-3 shadow-sm">
          {peak_matching.bland_altman.points.length > 0 ? (
            <PlotlyChart
              data={baData}
              layout={baLayout}
              className="w-full h-[420px]"
            />
          ) : (
            <div className="h-72 flex items-center justify-center text-gray-500 text-sm">
              No RT-matched peaks found within ±{peak_matching.rt_tolerance_min} min to build Bland-Altman plot.
            </div>
          )}
        </div>
      )}

      {activeTab === "peaks" && (
        <div className="space-y-4">
          {peak_matching.matched_peaks.length > 0 ? (
            <>
              <div className="bg-white rounded-lg p-3 shadow-sm">
                <PlotlyChart
                  data={peakMatchData}
                  layout={peakMatchLayout}
                  className="w-full h-96"
                />
              </div>

              <div className="overflow-x-auto bg-gray-900 rounded-lg border border-gray-700 max-h-80">
                <table className="min-w-full text-xs text-left text-gray-300">
                  <thead className="text-[11px] text-gray-400 uppercase bg-gray-800 sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5">Pair</th>
                      <th className="px-4 py-2.5">RT (min)</th>
                      <th className="px-4 py-2.5">ΔRT (min)</th>
                      <th className="px-4 py-2.5">S1 Area %</th>
                      <th className="px-4 py-2.5">S2 Area %</th>
                      <th className="px-4 py-2.5">Log2 FC</th>
                      <th className="px-4 py-2.5">Spectral Cosine</th>
                    </tr>
                  </thead>
                  <tbody>
                    {peak_matching.matched_peaks.map((row) => (
                      <tr
                        key={row.pair_id}
                        className="border-b border-gray-800 hover:bg-gray-800/70"
                      >
                        <td className="px-4 py-2 font-medium text-white">
                          {row.pair_id}
                        </td>
                        <td className="px-4 py-2">{fx(row.rt_min, 3)}</td>
                        <td className="px-4 py-2">
                          {row.rt_diff_min >= 0 ? "+" : ""}
                          {fx(row.rt_diff_min, 3)}
                        </td>
                        <td className="px-4 py-2">{fx(row.area1_percent, 2)}%</td>
                        <td className="px-4 py-2">{fx(row.area2_percent, 2)}%</td>
                        <td className="px-4 py-2 font-mono">
                          {row.log2_fold_change >= 0 ? "+" : ""}
                          {fx(row.log2_fold_change, 2)}
                        </td>
                        <td className="px-4 py-2 font-semibold text-emerald-400">
                          {row.spectral_cosine !== null
                            ? fx(row.spectral_cosine, 3)
                            : "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="bg-gray-900 border border-gray-700 rounded-lg p-6 text-center text-gray-400 text-sm">
              No peaks matched within ±{peak_matching.rt_tolerance_min} min.
            </div>
          )}

          {(peak_matching.unmatched_sample1.length > 0 ||
            peak_matching.unmatched_sample2.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
                <div className="font-semibold text-blue-300 mb-2">
                  Unique to {sample1_name} ({peak_matching.unmatched_sample1.length})
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 text-gray-300">
                  {peak_matching.unmatched_sample1.map((u) => (
                    <div key={u.peak_number}>
                      Peak #{u.peak_number} — RT {fx(u.rt_min, 3)} min ({fx(u.area_percent, 2)}%)
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-gray-900 border border-gray-700 rounded-lg p-3">
                <div className="font-semibold text-orange-300 mb-2">
                  Unique to {sample2_name} ({peak_matching.unmatched_sample2.length})
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 text-gray-300">
                  {peak_matching.unmatched_sample2.map((u) => (
                    <div key={u.peak_number}>
                      Peak #{u.peak_number} — RT {fx(u.rt_min, 3)} min ({fx(u.area_percent, 2)}%)
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "tis" && (
        <div className="bg-white rounded-lg p-3 shadow-sm">
          {tis_comparison.sample1_tis.length > 0 ? (
            <PlotlyChart
              data={tisData}
              layout={tisLayout}
              className="w-full h-[420px]"
            />
          ) : (
            <div className="h-72 flex items-center justify-center text-gray-500 text-sm">
              Total Ion Spectrum data not available.
            </div>
          )}
        </div>
      )}
    </section>
  );
};
