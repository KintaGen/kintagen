// Ported from Invoka (PeakDetail.tsx).
import React, { useMemo } from "react";
import type { Annotations, Data, Layout } from "plotly.js";
import { PlotlyChart } from "./PlotlyChart";
import { formatPpm, matchScore } from "../../../utils/identification";
import type {
  LibraryMatchEntry,
  MassCandidateEntry,
  SampleAnalysis,
  SpectrumPoint,
} from "../../../types/gcms";
import { fx, maxOf, minOf } from "./normalize";

interface PeakDetailProps {
  sample: SampleAnalysis;
  peakNumber: number;
  /** Library match of this peak (first sample of an identify run only). */
  match?: LibraryMatchEntry;
  candidates: MassCandidateEntry[];
  /** Name of the sample, shown when the run has several. */
  sampleLabel?: string;
  onSelect: (peakNumber: number) => void;
}

/** Name, score, formula, PubChem link and structure of a library match. */
function MatchDetails({ match }: { match: LibraryMatchEntry }) {
  const pc = match.pubchem;
  const score = matchScore(match);
  const formula = pc?.formula ?? match.formula;
  return (
    <div className="bg-gray-900 border border-gray-700 rounded-lg p-3 text-xs text-gray-300 space-y-2 md:w-64 shrink-0">
      <div className="text-[10px] uppercase tracking-wide text-gray-500">
        Library match{match.library_source ? ` · ${match.library_source}` : ""}
      </div>
      <div className="text-sm font-semibold text-cyan-300 break-words">{match.match_name}</div>
      <dl className="grid grid-cols-[auto,1fr] gap-x-2 gap-y-0.5">
        {score != null && (
          <>
            <dt className="text-gray-500">Score</dt>
            <dd>{score} / 1000</dd>
          </>
        )}
        {match.reverse_score != null && (
          <>
            <dt className="text-gray-500">Reverse</dt>
            <dd>{Math.round(match.reverse_score)}</dd>
          </>
        )}
        {formula && (
          <>
            <dt className="text-gray-500">Formula</dt>
            <dd className="font-mono">{formula}</dd>
          </>
        )}
        {pc?.monoisotopic_mass != null && (
          <>
            <dt className="text-gray-500">Mono. mass</dt>
            <dd>{pc.monoisotopic_mass.toFixed(4)}</dd>
          </>
        )}
        {pc?.iupac_name && (
          <>
            <dt className="text-gray-500">IUPAC</dt>
            <dd className="break-words">{pc.iupac_name}</dd>
          </>
        )}
      </dl>
      {pc?.image_url && (
        <img
          src={pc.image_url}
          alt={`Structure of ${match.match_name}`}
          width={200}
          height={200}
          loading="lazy"
          className="bg-white rounded mx-auto"
        />
      )}
      {pc?.url && (
        <a
          href={pc.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-cyan-400 hover:text-cyan-300 underline decoration-dotted"
        >
          PubChem CID {pc.cid}
        </a>
      )}
      {match.library_url && (
        <a
          href={match.library_url}
          target="_blank"
          rel="noopener noreferrer"
          className="block text-gray-400 hover:text-cyan-300 underline decoration-dotted"
        >
          Library record{match.library_id ? ` ${match.library_id}` : ""}
        </a>
      )}
    </div>
  );
}

/** Exact-mass candidates of an unmatched peak, clearly labelled as such. */
function CandidateDetails({ entries }: { entries: MassCandidateEntry[] }) {
  if (!entries.some((e) => e.candidates.length > 0)) return null;
  return (
    <div className="bg-gray-900 border border-amber-800/60 rounded-lg p-3 text-xs text-gray-300 space-y-2">
      <div className="text-[11px] font-semibold text-amber-300">
        Candidates by exact mass (not identified)
      </div>
      {entries.map((e) => (
        <div key={e.assumption} className="space-y-0.5">
          <div className="text-gray-500">
            Base peak m/z {fx(e.ion_mz, 4)} as {e.assumption} → neutral mass {fx(e.neutral_mass, 4)}, ±{fx(e.ppm, 0)} ppm
          </div>
          {e.candidates.length === 0 ? (
            <div className="text-gray-600 pl-2">{e.error ?? "No PubChem compound in this window."}</div>
          ) : (
            <ul className="pl-2 space-y-0.5">
              {e.candidates.map((c) => (
                <li key={c.cid}>
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-gray-200 hover:text-cyan-300 underline decoration-dotted"
                  >
                    {c.name}
                  </a>
                  <span className="text-gray-500">
                    {" "}
                    {c.formula ?? ""} · {formatPpm(c.ppm_error)} ppm
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}

interface NormPoint {
  mz: number;
  intensity: number;
}

function normalizeSpectrum(spectrum: SpectrumPoint[]): NormPoint[] {
  if (!spectrum || spectrum.length === 0) return [];
  const maxIntensity = maxOf(spectrum.map((p) => p.intensity ?? p.relative_intensity ?? 0));
  if (maxIntensity === 0) {
    return spectrum.map((p) => ({ mz: p.mz, intensity: 0 }));
  }
  return spectrum.map((p) => ({
    mz: p.mz,
    intensity: ((p.intensity ?? p.relative_intensity ?? 0) / maxIntensity) * 100,
  }));
}

function createMzAnnotations(
  spectrum: NormPoint[],
  threshold = 8,
  mirrored = false
): Partial<Annotations>[] {
  return spectrum
    .filter((p) => p.intensity >= threshold)
    .slice(0, 25)
    .map((p) => ({
      x: p.mz,
      y: mirrored ? -p.intensity : p.intensity,
      text: p.mz.toFixed(1),
      showarrow: false,
      font: { family: "Arial, sans-serif", size: 9, color: "#334155" },
      xanchor: "center",
      yanchor: mirrored ? "top" : "bottom",
      yshift: mirrored ? -3 : 3,
    }));
}

function Figure({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="bg-gray-900 border border-gray-700 rounded-md px-3 py-1.5" title={title}>
      <div className="text-[10px] uppercase tracking-wide text-gray-500">{label}</div>
      <div className="text-sm text-gray-100 font-medium">{value}</div>
    </div>
  );
}

/**
 * One peak, the way data-analysis software shows it after a click: a zoom of the chromatogram
 * around the peak with its integration, its figures, and its mass spectrum (with the library
 * spectrum mirrored below it when there is a match).
 */
export const PeakDetail: React.FC<PeakDetailProps> = ({ sample, peakNumber, match, candidates, sampleLabel, onSelect }) => {
  const peaks = useMemo(
    () => [...sample.integrated_peaks_details].sort((a, b) => a.rt_apex_min - b.rt_apex_min),
    [sample]
  );
  const index = peaks.findIndex((p) => p.peak_number === peakNumber);
  const peak = index >= 0 ? peaks[index] : undefined;
  const quant = sample.quantitative_report.find((q) => q.peak_number === peakNumber);
  const spectrum = sample.top_spectra_data.find((s) => s.peak_number === peakNumber);

  const zoom = useMemo(() => {
    if (!peak) return null;
    const span = peak.rt_end_min - peak.rt_start_min;
    const pad = Math.max(span * 1.5, 0.15);
    const lo = peak.rt_start_min - pad;
    const hi = peak.rt_end_min + pad;
    const inWindow = <T extends { rt_min: number }>(pts: T[]) => pts.filter((p) => p.rt_min >= lo && p.rt_min <= hi);
    const trace = inWindow(sample.smoothed_chromatogram_data);
    const baseline = inWindow(sample.baseline_chromatogram_data ?? []);
    if (trace.length < 2) return null;

    const data: Data[] = [];
    // Integrated areas: this peak strong, its neighbours faint.
    for (const p of peaks) {
      if (p.rt_end_min < lo || p.rt_start_min > hi) continue;
      const inside = trace.filter((t) => t.rt_min >= p.rt_start_min && t.rt_min <= p.rt_end_min);
      if (inside.length < 2) continue;
      const b0 = p.baseline_start ?? 0;
      const b1 = p.baseline_end ?? 0;
      const w = p.rt_end_min - p.rt_start_min || 1;
      const own = p.peak_number === peakNumber;
      data.push(
        {
          x: inside.map((t) => t.rt_min),
          y: inside.map((t) => b0 + ((t.rt_min - p.rt_start_min) / w) * (b1 - b0)),
          type: "scatter", mode: "lines", line: { width: 0 }, hoverinfo: "skip", showlegend: false,
        },
        {
          x: inside.map((t) => t.rt_min),
          y: inside.map((t) => t.intensity),
          type: "scatter", mode: "lines", fill: "tonexty",
          fillcolor: own ? "rgba(234, 88, 12, 0.30)" : "rgba(37, 99, 235, 0.12)",
          line: { width: 0 }, hoverinfo: "skip", showlegend: false,
        },
      );
      if (p.baseline_start !== undefined) {
        data.push({
          x: [p.rt_start_min, p.rt_end_min],
          y: [b0, b1],
          type: "scatter", mode: "lines",
          line: { color: own ? "#dc2626" : "#fca5a5", width: own ? 1.5 : 1 },
          hoverinfo: "skip", showlegend: false,
        });
      }
    }
    if (baseline.length > 1) {
      data.push({
        x: baseline.map((t) => t.rt_min), y: baseline.map((t) => t.intensity),
        type: "scatter", mode: "lines", line: { color: "#9ca3af", width: 1, dash: "dot" }, hoverinfo: "skip", showlegend: false,
      });
    }
    data.push({
      x: trace.map((t) => t.rt_min), y: trace.map((t) => t.intensity),
      type: "scatter", mode: "lines+markers", line: { color: "#111827", width: 1.4 }, marker: { size: 3, color: "#111827" },
      hovertemplate: "%{x:.3f} min<br>%{y:.4s}<extra></extra>", showlegend: false,
    });
    const top = peak.apex_intensity ?? peak.peak_height;
    data.push({
      x: [peak.rt_apex_min], y: [top], type: "scatter", mode: "markers", marker: { size: 7, color: "#dc2626" },
      hovertemplate: "Apex %{x:.3f} min<extra></extra>", showlegend: false,
    });
    const ys = trace.map((t) => t.intensity);
    const yMin = Math.min(minOf(ys), minOf(baseline.map((b) => b.intensity), Infinity));
    const yMax = maxOf(ys);
    const layout: Partial<Layout> = {
      title: { text: "Chromatogram around the peak", x: 0.01, xanchor: "left", font: { size: 12 } },
      xaxis: { title: { text: "Time (min)" }, range: [lo, hi], showgrid: false, ticks: "outside", showline: true, linecolor: "#111827" },
      yaxis: {
        title: { text: "Abundance" }, range: [yMin - (yMax - yMin) * 0.05, yMax + (yMax - yMin) * 0.12],
        showgrid: false, ticks: "outside", showline: true, linecolor: "#111827", tickformat: "~s",
      },
      paper_bgcolor: "white", plot_bgcolor: "white", margin: { l: 55, r: 10, t: 35, b: 42 }, hovermode: "x",
    };
    return { data, layout };
  }, [peak, peaks, peakNumber, sample]);

  const spectrumPlot = useMemo(() => {
    if (!spectrum || spectrum.spectrum_data.length === 0) return null;
    const query = normalizeSpectrum(spectrum.spectrum_data);
    const library = match?.library_spectrum?.length ? normalizeSpectrum(match.library_spectrum) : [];
    const mirrored = library.length > 0;
    const data: Data[] = [
      {
        x: query.map((p) => p.mz), y: query.map((p) => p.intensity), type: "bar", width: 1, name: "This peak",
        marker: { color: "#2563eb" }, hovertemplate: "m/z %{x:.4f}<br>%{y:.1f}%<extra>This peak</extra>",
      },
    ];
    if (mirrored) {
      data.push({
        x: library.map((p) => p.mz), y: library.map((p) => -p.intensity), type: "bar", width: 1, name: "Library",
        marker: { color: "#b91c1c" }, customdata: library.map((p) => p.intensity),
        hovertemplate: "m/z %{x:.1f}<br>%{customdata:.1f}%<extra>Library</extra>",
      });
    }
    const all = [...query, ...library].map((p) => p.mz);
    const mzMin = minOf(all);
    const mzMax = maxOf(all);
    const pad = Math.max((mzMax - mzMin) * 0.05, 5);
    const annotations: Partial<Annotations>[] = [
      ...createMzAnnotations(query, 5),
      ...(mirrored ? createMzAnnotations(library, 5, true) : []),
    ];
    const layout: Partial<Layout> = {
      title: {
        text: mirrored ? "Spectrum (top) vs library (bottom)" : "Mass spectrum (background subtracted)",
        x: 0.01, xanchor: "left", font: { size: 12 },
      },
      xaxis: { title: { text: "m/z" }, range: [mzMin - pad, mzMax + pad], showgrid: false, ticks: "outside", showline: true, linecolor: "#111827" },
      yaxis: mirrored
        ? { title: { text: "Rel. intensity (%)" }, range: [-115, 115], tickvals: [-100, -50, 0, 50, 100], ticktext: ["100", "50", "0", "50", "100"], zeroline: true, zerolinecolor: "#111827", showgrid: false }
        : { title: { text: "Rel. intensity (%)" }, range: [0, 115], showgrid: false, ticks: "outside", showline: true, linecolor: "#111827" },
      annotations,
      bargap: 0,
      showlegend: false,
      paper_bgcolor: "white", plot_bgcolor: "white", margin: { l: 55, r: 10, t: 35, b: 42 }, hovermode: "closest",
    };
    return { data, layout };
  }, [spectrum, match]);

  if (!peak) {
    return <div className="bg-gray-900 border border-gray-700 rounded-lg p-4 text-sm text-gray-400">Click a peak in the chart or the table.</div>;
  }

  // A click in the zoom on a neighbouring peak switches to it.
  const pickAt = (x: number) => {
    const hit = peaks.find((p) => x >= p.rt_start_min && x <= p.rt_end_min);
    if (hit && hit.peak_number !== peakNumber) onSelect(hit.peak_number);
  };

  const prev = index > 0 ? peaks[index - 1] : undefined;
  const next = index < peaks.length - 1 ? peaks[index + 1] : undefined;
  const score = matchScore(match);
  const navButton = "px-3 py-1.5 text-xs rounded-md border border-gray-700 text-gray-200 hover:bg-gray-700 disabled:opacity-40 disabled:hover:bg-transparent";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-base font-semibold text-white">
            Peak {peak.peak_number} · {peak.rt_apex_min.toFixed(3)} min
            {match ? (
              <span className="ml-2 text-cyan-300">{match.match_name}</span>
            ) : (
              <span className="ml-2 text-gray-500 font-normal">not identified</span>
            )}
          </div>
          <div className="text-xs text-gray-500">
            {sampleLabel ? `${sampleLabel} · ` : ""}peak {index + 1} of {peaks.length} by retention time
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" className={navButton} disabled={!prev} onClick={() => prev && onSelect(prev.peak_number)}>
            ← Previous
          </button>
          <button type="button" className={navButton} disabled={!next} onClick={() => next && onSelect(next.peak_number)}>
            Next →
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {quant && <Figure label="Area %" value={`${fx(quant.area_percent)}%`} />}
        <Figure label="Area" value={peak.peak_area.toExponential(3)} />
        <Figure label="Height" value={peak.peak_height.toExponential(2)} title="Above the baseline" />
        {peak.peak_type && <Figure label="Type" value={peak.peak_type} title="B = on the baseline, V = valley shared with a neighbour" />}
        {peak.width_half_height_min != null && (
          <Figure label="Width" value={`${(peak.width_half_height_min * 60).toFixed(1)} s`} title="Width at half height" />
        )}
        {peak.signal_to_noise != null && <Figure label="S/N" value={peak.signal_to_noise.toFixed(0)} />}
        <Figure label="From – to" value={`${peak.rt_start_min.toFixed(2)} – ${peak.rt_end_min.toFixed(2)} min`} />
        {score != null && <Figure label="Library score" value={`${score} / 1000`} />}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-white rounded-lg p-2 shadow-sm border border-gray-600">
          {zoom ? (
            <PlotlyChart
              data={zoom.data}
              layout={zoom.layout}
              config={{ displaylogo: false, displayModeBar: "hover" }}
              className="w-full h-72"
              onPlotClick={pickAt}
              onPointClick={(point) => pickAt(point.x)}
            />
          ) : (
            <div className="h-72 flex items-center justify-center text-sm text-gray-500">No chromatogram data.</div>
          )}
        </div>
        <div className="bg-white rounded-lg p-2 shadow-sm border border-gray-600">
          {spectrumPlot ? (
            <PlotlyChart data={spectrumPlot.data} layout={spectrumPlot.layout} config={{ displaylogo: false, displayModeBar: "hover" }} className="w-full h-72" />
          ) : (
            <div className="h-72 flex items-center justify-center text-sm text-gray-500 px-6 text-center">
              No mass spectrum was kept for this peak (spectra are kept for the 50 tallest peaks).
            </div>
          )}
        </div>
      </div>

      {match && (
        <div className="flex flex-col gap-3 md:flex-row">
          <MatchDetails match={match} />
          {match.alternatives && match.alternatives.length > 0 && (
            <div className="min-w-0 bg-gray-900 border border-gray-700 rounded-lg p-3 text-xs text-gray-300 space-y-1 flex-1">
              <div className="text-[10px] uppercase tracking-wide text-gray-500">Other hits</div>
              {match.alternatives.map((a) => (
                <div key={`${a.match_name}-${a.match_score}`} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{a.match_name}</span>
                  <span className="text-gray-500 shrink-0">{a.match_score != null ? Math.round(a.match_score) : "—"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {!match && candidates.length > 0 && <CandidateDetails entries={candidates} />}
    </div>
  );
};
