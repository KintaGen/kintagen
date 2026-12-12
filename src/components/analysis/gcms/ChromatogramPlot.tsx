// Ported from Invoka (ChromatogramPlot.tsx).
import React, { useEffect, useMemo, useState } from "react";
import type { Annotations, Config, Data, Layout } from "plotly.js";
import { PlotlyChart, type ChartClick, type PlotlyChartHandle } from "./PlotlyChart";
import { maxOf, minOf } from "./normalize";
import { useIsSmallScreen, useIsTouch } from "../../../hooks/useMediaQuery";
import type {
  ChromatogramPoint,
  MultiChromatogramEntry,
  SampleAnalysis,
} from "../../../types/gcms";

interface ChromatogramPlotProps {
  samples: SampleAnalysis[];
  chromatogramsBeforeAlignment: MultiChromatogramEntry[];
  chromatogramsAfterAlignment: MultiChromatogramEntry[];
  /** Library names by peak number, for the first sample. */
  peakNames?: Map<number, string>;
  /** Names by peak number for every sample (overrides peakNames when given). */
  peakNamesBySample?: Map<number, string>[];
  /** The peak shown in the detail panel. */
  selectedPeak?: { sampleIdx: number; peakNumber: number } | null;
  /** A click on (or next to) a peak. */
  onSelectPeak?: (sampleIdx: number, peakNumber: number) => void;
  /** Handle to the chart, for the PNG in the downloadable artifact. */
  plotRef?: React.Ref<PlotlyChartHandle>;
}

/** The peak whose integration contains rtMin, else the nearest apex within 0.1 min. */
function peakAt(sample: SampleAnalysis | undefined, rtMin: number): number | null {
  if (!sample) return null;
  let best: { n: number; d: number } | null = null;
  for (const p of sample.integrated_peaks_details) {
    const d = Math.abs(p.rt_apex_min - rtMin);
    const inside = rtMin >= p.rt_start_min && rtMin <= p.rt_end_min;
    if ((inside || d <= 0.1) && (!best || d < best.d)) best = { n: p.peak_number, d };
  }
  return best?.n ?? null;
}

type MultiViewMode = "stacked" | "aligned" | "unaligned" | "difference" | "peaks";

const CHART_CONFIG: Partial<Config> = {
  modeBarButtonsToRemove: ["select2d", "lasso2d", "toggleSpikelines"],
  displaylogo: false,
  displayModeBar: "hover",
};

const TRACE_COLORS = [
  "#2563eb",
  "#ea580c",
  "#16a34a",
  "#dc2626",
  "#9333ea",
  "#0891b2",
];

function interpolateIntensity(points: ChromatogramPoint[], rtMin: number): number {
  if (points.length === 0) return 0;
  if (rtMin <= points[0].rt_min) return points[0].intensity;
  const last = points[points.length - 1];
  if (rtMin >= last.rt_min) return last.intensity;

  let lo = 0;
  let hi = points.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].rt_min <= rtMin) lo = mid;
    else hi = mid;
  }
  const p0 = points[lo];
  const p1 = points[hi];
  const span = p1.rt_min - p0.rt_min;
  if (span <= 0) return p0.intensity;
  const t = (rtMin - p0.rt_min) / span;
  return p0.intensity + t * (p1.intensity - p0.intensity);
}

export const ChromatogramPlot: React.FC<ChromatogramPlotProps> = ({
  samples,
  chromatogramsBeforeAlignment,
  chromatogramsAfterAlignment,
  peakNames,
  peakNamesBySample,
  selectedPeak,
  onSelectPeak,
  plotRef,
}) => {
  const isMultiFile = samples.length > 1;
  const [multiMode, setMultiMode] = useState<MultiViewMode>("stacked");
  const [selectedSampleIdx, setSelectedSampleIdx] = useState<number>(0);
  const [showRawOverlay, setShowRawOverlay] = useState<boolean>(false);

  const activeSample = samples[selectedSampleIdx] ?? samples[0];
  // Phones: fewer peak labels, so they do not cover each other; touch: no drag-to-zoom.
  const small = useIsSmallScreen();
  const touch = useIsTouch();

  const { plotData, layout } = useMemo(() => {
    // --- Stacked: one trace per sample, offset vertically (like a multi-detector report) ---
    if (isMultiFile && multiMode === "stacked") {
      const step = maxOf(samples.map((s) => maxOf(s.aligned_chromatogram_data.map((p) => p.intensity)))) * 0.75 || 1;
      const traces: Data[] = samples.map((sample, idx) => {
        const offset = (samples.length - 1 - idx) * step;
        return {
          x: sample.aligned_chromatogram_data.map((p) => p.rt_min),
          y: sample.aligned_chromatogram_data.map((p) => p.intensity + offset),
          type: "scatter",
          mode: "lines",
          name: sample.filename,
          line: { color: TRACE_COLORS[idx % TRACE_COLORS.length], width: 1.2 },
          customdata: sample.aligned_chromatogram_data.map((p) => p.intensity),
          hovertemplate: `<b>${sample.filename}</b><br>%{x:.3f} min · %{customdata:.4s}<extra></extra>`,
        };
      });
      const plotLayout: Partial<Layout> = {
        title: { text: "Stacked chromatograms (aligned)", x: 0.01, xanchor: "left", font: { size: 13 } },
        xaxis: { title: { text: "Time (min)" }, showgrid: false, ticks: "outside", showline: true, linecolor: "#111827" },
        yaxis: { showticklabels: false, showgrid: false, zeroline: false },
        showlegend: true,
        legend: { orientation: "h", x: 0, y: -0.2, yanchor: "top" },
        paper_bgcolor: "white",
        plot_bgcolor: "white",
        margin: { l: 20, r: 15, t: 45, b: 80 },
        hovermode: "closest",
        dragmode: "zoom",
      };
      return { plotData: traces, layout: plotLayout };
    }

    // --- Multi-file comparison views ---
    if (isMultiFile && (multiMode === "aligned" || multiMode === "unaligned")) {
      const fromSamples = samples.map((s) => ({ filename: s.filename, data: s.aligned_chromatogram_data }));
      const series =
        multiMode === "unaligned" && chromatogramsBeforeAlignment.length > 0
          ? chromatogramsBeforeAlignment
          : chromatogramsAfterAlignment.length > 0
            ? chromatogramsAfterAlignment
            : fromSamples;

      let globalMax = 0;
      const traces: Data[] = series.map((file, idx) => {
        const fileMax = maxOf(file.data.map((p) => p.intensity));
        if (fileMax > globalMax) globalMax = fileMax;
        return {
          x: file.data.map((p) => p.rt_min),
          y: file.data.map((p) => p.intensity),
          type: "scatter",
          mode: "lines",
          name: file.filename,
          line: {
            color: TRACE_COLORS[idx % TRACE_COLORS.length],
            width: 2,
          },
          opacity: 0.85,
          hovertemplate: `<b>${file.filename}</b><br>RT: %{x:.3f} min<br>Int: %{y:.0f}<extra></extra>`,
        };
      });

      const plotLayout: Partial<Layout> = {
        title: {
          text:
            multiMode === "unaligned"
              ? "Chromatogram Overlay (Before Alignment)"
              : "Chromatogram Overlay (After Alignment)",
        },
        xaxis: {
          title: { text: "Retention Time (minutes)" },
          showgrid: true,
          gridcolor: "#e5e7eb",
          zeroline: false,
        },
        yaxis: {
          title: { text: "Intensity" },
          range: [0, globalMax > 0 ? globalMax * 1.12 : 1],
          showgrid: true,
          gridcolor: "#e5e7eb",
        },
        showlegend: true,
        legend: { orientation: "h", x: 0, y: -0.2, yanchor: "top" },
        paper_bgcolor: "white",
        plot_bgcolor: "white",
        margin: { l: 65, r: 20, t: 45, b: 85 },
        hovermode: "x unified",
        dragmode: "zoom",
      };

      return { plotData: traces, layout: plotLayout };
    }

    if (isMultiFile && multiMode === "difference") {
      const s1 = samples[0];
      const s2 = samples[1] ?? samples[0];
      const s1Points = s1.aligned_chromatogram_data;
      const s2Points = s2.aligned_chromatogram_data;

      const diffY = s1Points.map(
        (p) => interpolateIntensity(s2Points, p.rt_min) - p.intensity
      );
      const maxAbs = Math.max(maxOf(diffY.map((v) => Math.abs(v))), 1);

      const traces: Data[] = [
        {
          x: s1Points.map((p) => p.rt_min),
          y: diffY,
          type: "scatter",
          mode: "lines",
          name: `${s2.filename} - ${s1.filename}`,
          fill: "tozeroy",
          fillcolor: "rgba(147, 51, 234, 0.16)",
          line: { color: "#7e22ce", width: 1.8 },
          hovertemplate:
            "RT: %{x:.3f} min<br>Diff (S2 - S1): %{y:+.0f}<extra></extra>",
        },
      ];

      const plotLayout: Partial<Layout> = {
        title: {
          text: `Difference Chromatogram (${s2.filename} − ${s1.filename})`,
        },
        xaxis: {
          title: { text: "Retention Time (minutes)" },
          showgrid: true,
          gridcolor: "#e5e7eb",
        },
        yaxis: {
          title: { text: "Intensity Difference" },
          range: [-maxAbs * 1.12, maxAbs * 1.12],
          showgrid: true,
          gridcolor: "#e5e7eb",
          zeroline: true,
          zerolinecolor: "#6b7280",
          zerolinewidth: 1.5,
        },
        showlegend: true,
        legend: { orientation: "h", x: 0, y: -0.2, yanchor: "top" },
        paper_bgcolor: "white",
        plot_bgcolor: "white",
        margin: { l: 65, r: 20, t: 45, b: 85 },
        hovermode: "closest",
        dragmode: "zoom",
      };

      return { plotData: traces, layout: plotLayout };
    }

    // --- Single-sample view, drawn like GC-MS data-analysis software ---
    if (!activeSample || activeSample.smoothed_chromatogram_data.length === 0) {
      return { plotData: [] as Data[], layout: {} as Partial<Layout> };
    }

    const trace = activeSample.smoothed_chromatogram_data;
    const raw = activeSample.raw_chromatogram_data;
    const baseline = activeSample.baseline_chromatogram_data ?? [];
    const peaks = activeSample.integrated_peaks_details;
    const areaPct = new Map(activeSample.quantitative_report.map((q) => [q.peak_number, q.area_percent]));
    const names = peakNamesBySample ? peakNamesBySample[selectedSampleIdx] : selectedSampleIdx === 0 ? peakNames : undefined;
    const traceMax = Math.max(maxOf(trace.map((p) => p.intensity)), showRawOverlay ? maxOf(raw.map((p) => p.intensity)) : 0, 0);
    const traceMin = minOf(trace.map((p) => p.intensity));
    const hasBaseline = baseline.length > 0;
    const shownIdx = isMultiFile ? selectedSampleIdx : 0;
    const chosen = selectedPeak && selectedPeak.sampleIdx === shownIdx ? selectedPeak.peakNumber : null;

    const traces: Data[] = [];

    // Integrated area of each peak, between its integration baseline and the signal.
    for (const peak of peaks) {
      const inside = trace.filter((p) => p.rt_min >= peak.rt_start_min && p.rt_min <= peak.rt_end_min);
      if (inside.length < 2) continue;
      const b0 = peak.baseline_start ?? 0;
      const b1 = peak.baseline_end ?? 0;
      const span = peak.rt_end_min - peak.rt_start_min || 1;
      const base = inside.map((p) => b0 + ((p.rt_min - peak.rt_start_min) / span) * (b1 - b0));
      traces.push(
        { x: inside.map((p) => p.rt_min), y: base, type: "scatter", mode: "lines", line: { width: 0 }, hoverinfo: "skip", showlegend: false },
        {
          x: inside.map((p) => p.rt_min),
          y: inside.map((p) => p.intensity),
          type: "scatter",
          mode: "lines",
          fill: "tonexty",
          fillcolor: peak.peak_number === chosen ? "rgba(234, 88, 12, 0.40)" : "rgba(37, 99, 235, 0.16)",
          line: { width: 0 },
          hoverinfo: "skip",
          showlegend: false,
        },
      );
    }

    if (showRawOverlay && raw.length > 0) {
      traces.push({
        x: raw.map((p) => p.rt_min),
        y: raw.map((p) => p.intensity),
        type: "scatter",
        mode: "lines",
        name: "Raw TIC",
        line: { color: "#9ca3af", width: 1 },
        hovertemplate: "Raw · %{x:.3f} min<br>%{y:.4s}<extra></extra>",
      });
    }

    if (hasBaseline) {
      traces.push({
        x: baseline.map((p) => p.rt_min),
        y: baseline.map((p) => p.intensity),
        type: "scatter",
        mode: "lines",
        name: "Baseline",
        line: { color: "#9ca3af", width: 1, dash: "dot" },
        hoverinfo: "skip",
      });
    }

    traces.push({
      x: trace.map((p) => p.rt_min),
      y: trace.map((p) => p.intensity),
      type: "scatter",
      mode: "lines",
      name: "TIC",
      line: { color: "#111827", width: 1.2 },
      hovertemplate: "%{x:.3f} min<br>%{y:.4s}<extra></extra>",
    });

    // Integration baseline of each peak (red), with ticks where the integration starts and ends.
    if (hasBaseline && peaks.some((p) => p.baseline_start !== undefined)) {
      const xs: (number | null)[] = [];
      const ys: (number | null)[] = [];
      const tick = (traceMax - traceMin) * 0.025;
      for (const p of peaks) {
        const b0 = p.baseline_start ?? 0;
        const b1 = p.baseline_end ?? 0;
        xs.push(p.rt_start_min, p.rt_start_min, p.rt_end_min, p.rt_end_min, null);
        ys.push(b0 + tick, b0, b1, b1 + tick, null);
      }
      traces.push({ x: xs, y: ys, type: "scatter", mode: "lines", name: "Integration", line: { color: "#dc2626", width: 1 }, hoverinfo: "skip" });
    }

    // Apex markers carry the hover details.
    traces.push({
      x: peaks.map((p) => p.rt_apex_min),
      y: peaks.map((p) => p.apex_intensity ?? p.peak_height),
      type: "scatter",
      mode: "markers",
      name: "Peaks",
      marker: {
        size: peaks.map((p) => (p.peak_number === chosen ? 10 : 6)),
        color: peaks.map((p) => (p.peak_number === chosen ? "#ea580c" : "#dc2626")),
        line: { color: "white", width: 1 },
      },
      customdata: peaks.map((p) => [
        p.peak_number,
        names?.get(p.peak_number) ?? "—",
        areaPct.get(p.peak_number) ?? 0,
        p.peak_type ?? "",
        p.signal_to_noise != null ? p.signal_to_noise.toFixed(0) : "—",
      ]),
      hovertemplate:
        "<b>Peak %{customdata[0]}</b> · %{x:.3f} min<br>%{customdata[1]}<br>Area %{customdata[2]:.2f}% · %{customdata[3]} · S/N %{customdata[4]}<extra></extra>",
      showlegend: false,
    });

    // Vertical labels at the apex: the library name when there is a match, else the RT.
    const labelled = [...peaks]
      .sort((a, b) => (areaPct.get(b.peak_number) ?? 0) - (areaPct.get(a.peak_number) ?? 0))
      .slice(0, small ? 8 : 25);
    const maxLabel = small ? 18 : 28;
    const shorten = (t: string) => (t.length > maxLabel ? `${t.slice(0, maxLabel - 1)}…` : t);
    const annotations: Partial<Annotations>[] = labelled.map((p) => ({
      x: p.rt_apex_min,
      y: p.apex_intensity ?? p.peak_height,
      text: shorten(names?.get(p.peak_number) ?? p.rt_apex_min.toFixed(2)),
      textangle: "-90",
      showarrow: false,
      xanchor: "center",
      yanchor: "bottom",
      yshift: 4,
      font: {
        family: "Arial, sans-serif",
        size: 10,
        color: p.peak_number === chosen ? "#c2410c" : "#111827",
      },
    }));
    const labelRoom = names && names.size > 0 ? 1.45 : 1.18;

    const plotLayout: Partial<Layout> = {
      title: { text: `TIC: ${activeSample.filename}`, x: 0.01, xanchor: "left", font: { size: 13 } },
      xaxis: { title: { text: "Time (min)" }, showgrid: false, zeroline: false, ticks: "outside", showline: true, linecolor: "#111827", mirror: false },
      yaxis: {
        title: { text: "Abundance" },
        range: [Math.max(0, traceMin - (traceMax - traceMin) * 0.04), traceMax > 0 ? traceMax * labelRoom : 1],
        showgrid: false,
        ticks: "outside",
        showline: true,
        linecolor: "#111827",
        tickformat: "~s",
        exponentformat: "SI",
      },
      annotations,
      showlegend: true,
      legend: { orientation: "h", y: 1.08, x: 1, xanchor: "right", font: { size: 10 } },
      paper_bgcolor: "white",
      plot_bgcolor: "white",
      margin: { l: 60, r: 15, t: 40, b: 45 },
      hovermode: "x",
      dragmode: "zoom",
      // Keep the user's zoom when the selection changes.
      uirevision: activeSample.filename,
    };

    return { plotData: traces, layout: plotLayout };
  }, [
    isMultiFile,
    multiMode,
    chromatogramsBeforeAlignment,
    chromatogramsAfterAlignment,
    samples,
    activeSample,
    showRawOverlay,
    selectedSampleIdx,
    peakNames,
    peakNamesBySample,
    selectedPeak,
    small,
  ]);

  // A click anywhere on a peak selects it; stacked and overlay views tell the sample by trace.
  const singleView = !isMultiFile || multiMode === "peaks";
  // Single-sample view: any click in the plot (on the peak, its shading or its label) picks it.
  const handlePlotClick = (x: number) => {
    if (!onSelectPeak || !singleView) return;
    const idx = isMultiFile ? selectedSampleIdx : 0;
    const n = peakAt(samples[idx], x);
    if (n != null) onSelectPeak(idx, n);
  };
  const handleClick = (point: ChartClick) => {
    if (!onSelectPeak || multiMode === "difference") return;
    // Single view: hover follows the time axis, so Plotly reports the trace point under the click.
    if (singleView) return handlePlotClick(point.x);
    const idx = point.curveNumber;
    const sample = samples[idx];
    if (!sample) return;
    // Overlays are drawn on aligned time (unaligned view: raw time).
    const rt = multiMode === "unaligned" ? point.x : point.x - (sample.shift_seconds ?? 0) / 60;
    const n = peakAt(sample, rt);
    if (n != null) onSelectPeak(idx, n);
  };

  // Show the sample of a peak picked elsewhere (e.g. in the table).
  useEffect(() => {
    if (selectedPeak && isMultiFile && multiMode === "peaks" && selectedPeak.sampleIdx !== selectedSampleIdx) {
      setSelectedSampleIdx(selectedPeak.sampleIdx);
    }
  }, [selectedPeak, isMultiFile, multiMode, selectedSampleIdx]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {isMultiFile ? (
          <div className="flex flex-wrap gap-1.5 bg-gray-900 border border-gray-700 rounded-lg p-1">
            {(
              [
                ["stacked", "Stacked"],
                ["aligned", "Aligned Overlay"],
                ["unaligned", "Before Alignment"],
                ["difference", "Difference (S2 − S1)"],
                ["peaks", "Sample Peaks"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setMultiMode(mode)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  multiMode === mode
                    ? "bg-blue-600 text-white"
                    : "text-gray-300 hover:bg-gray-700"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : (
          <div className="text-xs text-gray-400">
            Total ion chromatogram with the fitted baseline and each peak&apos;s integration. Labels show the library match, or the retention time.
          </div>
        )}

        {(!isMultiFile || multiMode === "peaks") && (
          <div className="flex flex-wrap items-center gap-3">
            {isMultiFile && (
              <select
                value={selectedSampleIdx}
                onChange={(e) => setSelectedSampleIdx(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs bg-gray-900 border border-gray-700 rounded-lg text-white"
              >
                {samples.map((s, idx) => (
                  <option key={`${s.filename}-${idx}`} value={idx}>
                    {idx + 1}. {s.filename}
                  </option>
                ))}
              </select>
            )}
            <label className="flex items-center gap-2 text-xs text-gray-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showRawOverlay}
                onChange={(e) => setShowRawOverlay(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-gray-600 bg-gray-900 text-blue-600"
              />
              Show raw TIC
            </label>
          </div>
        )}
      </div>

      {plotData.length > 0 ? (
        <div className="bg-white border border-gray-600 rounded-lg p-2 sm:p-4 shadow-sm">
          <PlotlyChart
            ref={plotRef}
            data={plotData}
            layout={layout}
            config={CHART_CONFIG}
            className={`w-full ${isMultiFile && multiMode !== "peaks" ? "h-[28rem]" : "h-96"}`}
            onPointClick={handleClick}
            onPlotClick={handlePlotClick}
          />
          <p className="text-xs text-gray-500 mt-2 text-center">
            {touch
              ? "Tap a peak to see it below."
              : "Click a peak to see it below. Drag to zoom, double-click to reset."}
          </p>
        </div>
      ) : (
        <div className="h-80 rounded-lg bg-gray-900 border border-gray-700 flex items-center justify-center text-gray-400">
          Chromatogram data not available.
        </div>
      )}
    </div>
  );
};
