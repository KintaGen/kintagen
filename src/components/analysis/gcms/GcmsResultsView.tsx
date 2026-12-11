// Ported from Invoka (GcmsResultsView.tsx). Takes results already passed through
// normalizeGcmsResults, so every field it reads exists.
import React, { useCallback, useMemo, useRef, useState } from "react";
import type { Data, Layout } from "plotly.js";
import { ChromatogramPlot } from "./ChromatogramPlot";
import { PeakDetail } from "./PeakDetail";
import { PlotlyChart, type PlotlyChartHandle } from "./PlotlyChart";
import { SampleComparisonStats } from "./SampleComparisonStats";
import { MultiSampleStatistics } from "./MultiSampleStatistics";
import { fx } from "./normalize";
import { formatPpm, matchScore, pubchemSearchUrl } from "../../../utils/identification";
import type {
  GcmsAnalysisResults,
  LibraryMatchEntry,
  MassCandidate,
  MassCandidateEntry,
  SampleAnalysis,
} from "../../../types/gcms";

interface GcmsResultsViewProps {
  results: GcmsAnalysisResults;
  /** Handle to the main chromatogram, for the PNG in the downloadable artifact. */
  chromatogramRef?: React.Ref<PlotlyChartHandle>;
}

type TableCandidate = MassCandidate & { assumption: string };

/** First candidate of each ion assumption, then the second of each, and so on. */
function interleaveCandidates(entries: MassCandidateEntry[]): TableCandidate[] {
  const out: TableCandidate[] = [];
  const longest = Math.max(0, ...entries.map((e) => e.candidates.length));
  for (let i = 0; i < longest; i++) {
    for (const e of entries) {
      const c = e.candidates[i];
      if (c) out.push({ ...c, assumption: e.assumption });
    }
  }
  return out;
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function MatchCell({ match }: { match: LibraryMatchEntry }) {
  const name = match.match_name;
  const alternatives = match.alternatives ?? [];
  return (
    <div className="space-y-1">
      {match.pubchem?.url ? (
        <a
          href={match.pubchem.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-400 hover:text-cyan-300 underline decoration-dotted"
          title={`PubChem CID ${match.pubchem.cid}${match.pubchem.iupac_name ? ` · ${match.pubchem.iupac_name}` : ""}`}
        >
          {name}
        </a>
      ) : (
        <span className="text-cyan-400">{name}</span>
      )}
      {alternatives.length > 0 && (
        <details className="text-xs text-gray-400">
          <summary className="cursor-pointer select-none hover:text-gray-200">
            Other hits ({alternatives.length})
          </summary>
          <ul className="mt-1 space-y-0.5 pl-2">
            {alternatives.map((alt, i) => (
              <li key={`${alt.match_name}-${i}`}>
                <a
                  href={pubchemSearchUrl(alt.inchikey || alt.match_name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-cyan-300"
                >
                  {alt.match_name}
                </a>
                {alt.formula ? <span className="text-gray-500"> · {alt.formula}</span> : null}
                {alt.match_score != null ? <span className="text-gray-500"> · {Math.round(alt.match_score)}</span> : null}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function CandidatesCell({ candidates }: { candidates: TableCandidate[] }) {
  if (candidates.length === 0) return <span className="text-gray-600">—</span>;
  return (
    <div className="text-xs space-y-0.5">
      <div className="text-[10px] uppercase tracking-wide text-amber-400/90">Candidates, not identified</div>
      <ul className="space-y-0.5">
        {candidates.slice(0, 3).map((c) => (
          <li key={`${c.cid}-${c.assumption}`}>
            <a
              href={c.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-200 hover:text-cyan-300 underline decoration-dotted"
            >
              {c.name.length > 60 ? `${c.name.slice(0, 57)}…` : c.name}
            </a>
            <span className="text-gray-500">
              {" "}
              {c.formula ?? ""} · {c.assumption} · {formatPpm(c.ppm_error)} ppm
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const GcmsResultsView: React.FC<GcmsResultsViewProps> = ({
  results,
  chromatogramRef,
}) => {
  const libraryMatches = results.library_matches || [];
  const alignmentData = results.retention_time_deviation || [];
  const chromBefore = results.chromatograms_before_alignment || [];
  const chromAfter = results.chromatograms_after_alignment || [];

  const samples = useMemo<SampleAnalysis[]>(() => results.samples ?? [], [results]);

  const [tableSampleIdx, setTableSampleIdx] = useState<number>(0);
  const activeTableSample = samples[tableSampleIdx] ?? samples[0];
  const massEntries = results.mass_candidates || [];
  const hasMatches = libraryMatches.length > 0;
  // Exact-mass candidates exist only for the first sample of an identify run.
  const hasCandidates = tableSampleIdx === 0 && massEntries.some((e) => e.candidates.length > 0);
  const showIdColumns = hasMatches || hasCandidates;

  const candidatesByPeak = useMemo(() => {
    const byPeak = new Map<number, MassCandidateEntry[]>();
    for (const entry of massEntries) {
      byPeak.set(entry.peak_number, [...(byPeak.get(entry.peak_number) ?? []), entry]);
    }
    return new Map([...byPeak].map(([peak, entries]) => [peak, interleaveCandidates(entries)]));
  }, [massEntries]);

  const fullQuantReport = useMemo(() => {
    const matchMap = new Map(libraryMatches.map((m) => [m.peak_number, m]));
    return (activeTableSample?.quantitative_report || []).map((peak) => {
      const match = tableSampleIdx === 0 ? matchMap.get(peak.peak_number) : undefined;
      return {
        ...peak,
        match,
        match_name: match?.match_name ?? "N/A",
        similarity_score: match?.similarity_score ?? null,
        score: matchScore(match),
        formula: match?.pubchem?.formula ?? match?.formula ?? null,
        candidates: match || tableSampleIdx !== 0 ? [] : candidatesByPeak.get(peak.peak_number) ?? [],
      };
    });
  }, [activeTableSample, tableSampleIdx, libraryMatches, candidatesByPeak]);

  // Peak table in retention-time order, as GC-MS software lists it.
  const top50Display = useMemo(
    () => [...fullQuantReport].sort((a, b) => a.rt_minutes - b.rt_minutes),
    [fullQuantReport]
  );
  const peakNames = useMemo(
    () => new Map(libraryMatches.filter((m) => m.match_name && m.match_name !== "Unknown").map((m) => [m.peak_number, m.match_name])),
    [libraryMatches]
  );
  const hasPeakShape = fullQuantReport.some((p) => p.peak_type !== undefined);

  // The peak shown in the detail panel: picked in the chart or the table; at first the largest.
  const [picked, setPicked] = useState<{ sampleIdx: number; peakNumber: number } | null>(null);
  const selected = useMemo(() => {
    if (picked) return picked;
    const largest = [...(samples[0]?.quantitative_report ?? [])].sort((a, b) => b.area_percent - a.area_percent)[0];
    return largest ? { sampleIdx: 0, peakNumber: largest.peak_number } : null;
  }, [picked, samples]);
  const detailRef = useRef<HTMLElement>(null);
  const selectPeak = useCallback((sampleIdx: number, peakNumber: number, reveal = false) => {
    setPicked({ sampleIdx, peakNumber });
    if (reveal) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);
  const selectedSample = selected ? samples[selected.sampleIdx] : undefined;
  const matchByPeak = useMemo(() => new Map(libraryMatches.map((m) => [m.peak_number, m])), [libraryMatches]);
  const primary = samples[0];
  const skipped = (primary?.scan_selection?.groups ?? []).filter((g) => !g.used);

  const alignmentPlotData = useMemo<Data[]>(() => {
    if (alignmentData.length <= 1) return [];
    return alignmentData.map((fileObj) => ({
      x: fileObj.data.map((d) => d.rt_min),
      y: fileObj.data.map((d) => d.deviation_seconds),
      type: "scatter",
      mode: "lines",
      name: fileObj.filename,
      line: { width: 2 },
    }));
  }, [alignmentData]);

  const alignmentLayout = useMemo<Partial<Layout>>(
    () => ({
      title: { text: "Retention Time Deviation (Cross-Correlation Shift)" },
      xaxis: {
        title: { text: "Retention Time (min)" },
        showgrid: true,
        gridcolor: "#f3f4f6",
      },
      yaxis: {
        title: { text: "Shift Applied (seconds)" },
        showgrid: true,
        gridcolor: "#f3f4f6",
      },
      paper_bgcolor: "white",
      plot_bgcolor: "white",
      margin: { l: 55, r: 20, t: 45, b: 45 },
      showlegend: true,
      legend: { orientation: "h", y: -0.25 },
    }),
    []
  );

  const handleDownloadJson = () => {
    const response = { status: "success", error: null, results };
    const blob = new Blob([JSON.stringify(response, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "gcms_analysis_result.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCsv = () => {
    const headers = [
      "peak_number", "rt_minutes", "peak_type", "width_minutes", "peak_height", "peak_area", "area_percent", "signal_to_noise",
      ...(showIdColumns
        ? ["match_name", "formula", "match_score", "similarity_score", "pubchem_cid", "exact_mass_candidates_not_identified"]
        : []),
    ];
    const rows = top50Display.map((r) => [
      r.peak_number, r.rt_minutes, r.peak_type ?? "", r.width_minutes ?? "", r.peak_height ?? "", r.peak_area, r.area_percent, r.signal_to_noise ?? "",
      ...(showIdColumns
        ? [
            csvCell(r.match ? r.match_name : ""),
            csvCell(r.formula ?? ""),
            r.score ?? "",
            r.similarity_score ?? "",
            r.match?.pubchem?.cid ?? "",
            csvCell(
              r.candidates
                .map((c) => `${c.name} (${c.formula ?? "?"}; ${c.assumption}; ${formatPpm(c.ppm_error)} ppm; CID ${c.cid})`)
                .join(" | ")
            ),
          ]
        : []),
    ]);
    const csv = [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeTableSample?.filename ?? "gcms"}_peaks.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Are the samples different? (2+ runs: all-pairs similarity, group tests, feature table) */}
      {results.multi_comparison && (
        <div className="bg-gray-900/40 border border-gray-700 rounded-xl p-4 md:p-5">
          <MultiSampleStatistics
            multi={results.multi_comparison}
            stats={results.group_statistics ?? null}
            onShowPeak={(sampleIdx, peakNumber) => selectPeak(sampleIdx, peakNumber, true)}
          />
        </div>
      )}

      {/* Sample Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {samples.map((s, idx) => (
          <div
            key={`${s.filename}-${idx}`}
            className="bg-gray-900 border border-gray-700 rounded-xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white truncate">
                Sample {idx + 1}: {s.filename}
              </h3>
              {samples.length > 1 && (
                <span className="text-xs px-2 py-0.5 rounded bg-gray-800 text-gray-300" title="Retention-time shift applied to align this sample">
                  Shift: {s.shift_seconds >= 0 ? "+" : ""}
                  {fx(s.shift_seconds, 1)}s
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
              <div>
                <div className="text-gray-500">Scans</div>
                <div className="font-semibold text-gray-200">
                  {s.total_scans.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-gray-500">RT Range</div>
                <div className="font-semibold text-gray-200">
                  {fx(s.rt_range_min[0])}–{fx(s.rt_range_min[1])} min
                </div>
              </div>
              <div>
                <div className="text-gray-500">Peaks</div>
                <div className="font-semibold text-blue-400">
                  {s.quantitative_report.length}
                </div>
              </div>
              <div>
                <div className="text-gray-500">Max TIC</div>
                <div className="font-semibold text-gray-200">
                  {Math.round(s.tic_max).toLocaleString()}
                </div>
              </div>
            </div>
            {s.processing && (
              <div className="text-[11px] text-gray-500 pt-1">
                Noise threshold {fx(s.processing.noise_threshold_percent, 1)}% of max TIC
                {s.processing.min_signal_to_noise ? ` · S/N ≥ ${s.processing.min_signal_to_noise}` : ""}
                {s.processing.scan_interval_seconds != null ? ` · scan every ${fx(s.processing.scan_interval_seconds, 2)} s` : ""}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Download Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-900/70 border border-gray-700 rounded-xl px-4 py-3">
        <span className="text-xs text-gray-400">
          Export quantitative peak table or full GC-MS JSON output
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={fullQuantReport.length === 0}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-white transition-colors"
          >
            Download CSV
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
          >
            Download JSON
          </button>
        </div>
      </div>

      {results.warnings && results.warnings.length > 0 && (
        <div className="bg-amber-950/60 border border-amber-700 text-amber-200 rounded-lg p-4 text-sm">
          <p className="font-semibold mb-1">Warnings</p>
          <ul className="list-disc list-inside space-y-1">
            {results.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Statistical Comparison & PCA (when 2+ samples) */}
      {results.comparison && (
        <div className="space-y-2">
          {samples.length > 2 && (
            <p className="text-xs text-gray-400">
              Detailed two-run view of the first two files. The section at the top covers all {samples.length} runs.
            </p>
          )}
          <SampleComparisonStats comparison={results.comparison} />
        </div>
      )}

      {/* Chromatograms */}
      <section className="space-y-3">
        <h3 className="text-lg font-semibold text-gray-200">
          Chromatogram Plots
        </h3>
        {primary?.scan_selection && skipped.length > 0 && (
          <p className="text-xs text-gray-400">
            Chromatogram of <span className="text-gray-200">{primary.scan_selection.used_group}</span> (
            {primary.scan_selection.used_scans.toLocaleString()} of {primary.scan_selection.file_scans.toLocaleString()} scans,{" "}
            {primary.scan_selection.groups.find((g) => g.used)?.signal_percent ?? "—"}% of the signal). Left out:{" "}
            {skipped.map((g) => `${g.group}${g.targeted ? " (targeted)" : ""}`).join(", ")}. GC-MS software plots one scan
            function at a time; mixing them gives a saw-tooth trace.
          </p>
        )}
        <ChromatogramPlot
          plotRef={chromatogramRef}
          samples={samples}
          chromatogramsBeforeAlignment={chromBefore}
          chromatogramsAfterAlignment={chromAfter}
          peakNames={peakNames}
          selectedPeak={selected}
          onSelectPeak={(sampleIdx, peakNumber) => selectPeak(sampleIdx, peakNumber, true)}
        />
      </section>

      {/* The selected peak: zoom, figures, mass spectrum and identification */}
      {selected && selectedSample && (
        <section ref={detailRef} className="space-y-3 scroll-mt-4">
          <h3 className="text-lg font-semibold text-gray-200">Selected peak</h3>
          <PeakDetail
            sample={selectedSample}
            peakNumber={selected.peakNumber}
            match={selected.sampleIdx === 0 ? matchByPeak.get(selected.peakNumber) : undefined}
            candidates={selected.sampleIdx === 0 ? massEntries.filter((e) => e.peak_number === selected.peakNumber) : []}
            sampleLabel={samples.length > 1 ? `Sample ${selected.sampleIdx + 1}: ${selectedSample.filename}` : undefined}
            onSelect={(peakNumber) => selectPeak(selected.sampleIdx, peakNumber)}
          />
        </section>
      )}

      {/* Alignment Deviation */}
      {alignmentPlotData.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-lg font-semibold text-gray-200">
            File Alignment (Retention Time Deviation)
          </h3>
          <div className="bg-white rounded-lg p-3 shadow-sm border border-gray-600">
            <PlotlyChart
              data={alignmentPlotData}
              layout={alignmentLayout}
              className="w-full h-72"
            />
          </div>
        </section>
      )}

      {/* Quantitative Report */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-gray-200">
            Peak table
            <span className="text-sm font-normal text-gray-400 ml-2">
              ({fullQuantReport.length} peaks, by retention time · click a row to see the peak)
            </span>
          </h3>
          {samples.length > 1 && (
            <select
              value={tableSampleIdx}
              onChange={(e) => setTableSampleIdx(Number(e.target.value))}
              className="px-3 py-1.5 text-xs bg-gray-900 border border-gray-700 rounded-lg text-white"
            >
              {samples.map((s, idx) => (
                <option key={`tbl-${s.filename}-${idx}`} value={idx}>
                  Sample {idx + 1}: {s.filename}
                </option>
              ))}
            </select>
          )}
        </div>

        {results.spectral_library?.available ? (
          <p className="text-xs text-gray-400">
            Library matches come from a local EI library
            {results.spectral_library.source ? ` (${results.spectral_library.source}` : " ("}
            {results.spectral_library.records ? `, ${results.spectral_library.records.toLocaleString()} spectra)` : ")"}.
            {" "}Score is a NIST-style match factor (0–1000); names link to PubChem. A match is a putative
            identification: confirm with a standard.
            {!hasMatches && " No peak reached the minimum score."}
          </p>
        ) : (
          !hasMatches && (
            <p className="text-xs text-gray-500">No library identification in this report.</p>
          )
        )}
        {hasCandidates && results.mass_search && (
          <p className="text-xs text-gray-400">
            <span className="text-amber-300">Candidates (by exact mass)</span> are PubChem compounds whose mass is
            within ±{results.mass_search.ppm ?? 5} ppm of a peak&apos;s base-peak ion, read as{" "}
            {(results.mass_search.assumptions ?? []).join(" or ")} ({results.mass_search.polarity} ions
            {results.mass_search.polarity_source === "file" ? ", from the file" : ", assumed"}). They are listed only for
            high-resolution runs and peaks without a library match. The same mass fits many structures, and the base peak
            may be a fragment: confirm with a standard before naming a compound.
          </p>
        )}
        {top50Display.length > 0 ? (
          <div className="overflow-x-auto bg-gray-900 rounded-lg border border-gray-700 max-h-96">
            <table className="min-w-full text-sm text-left text-gray-300">
              <thead className="text-xs text-gray-400 uppercase bg-gray-800 sticky top-0">
                <tr>
                  <th className="px-4 py-3">Peak</th>
                  <th className="px-4 py-3">RT (min)</th>
                  {hasPeakShape && <th className="px-4 py-3" title="B = on the baseline, V = valley shared with a neighbour">Type</th>}
                  {hasPeakShape && <th className="px-4 py-3" title="Width at half height">Width (min)</th>}
                  {hasPeakShape && <th className="px-4 py-3">Height</th>}
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3">Area %</th>
                  {hasPeakShape && <th className="px-4 py-3">S/N</th>}
                  {showIdColumns && (
                    <>
                      <th className="px-5 py-3" title="Best spectral library match; the name links to PubChem">
                        Library match
                      </th>
                      <th className="px-4 py-3">Formula</th>
                      <th className="px-4 py-3" title="Library match score, 0–1000">Score</th>
                    </>
                  )}
                  {hasCandidates && (
                    <th
                      className="px-5 py-3"
                      title="PubChem compounds with the exact mass of the base-peak ion, if it is the molecular ion. Not identifications."
                    >
                      Candidates (by exact mass)
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {top50Display.map((peak) => {
                  const isSelected = selected?.sampleIdx === tableSampleIdx && selected.peakNumber === peak.peak_number;
                  return (
                  <tr
                    key={peak.peak_number}
                    onClick={() => selectPeak(tableSampleIdx, peak.peak_number, true)}
                    title="Show this peak"
                    className={`border-b border-gray-800 cursor-pointer transition-colors ${
                      isSelected ? "bg-orange-900/30 hover:bg-orange-900/40" : "hover:bg-gray-800/70"
                    }`}
                  >
                    <td className="px-4 py-3 font-medium text-white">
                      {peak.peak_number}
                    </td>
                    <td className="px-4 py-3">{peak.rt_minutes.toFixed(3)}</td>
                    {hasPeakShape && <td className="px-4 py-3 font-mono text-xs">{peak.peak_type ?? "—"}</td>}
                    {hasPeakShape && <td className="px-4 py-3">{peak.width_minutes != null ? peak.width_minutes.toFixed(3) : "—"}</td>}
                    {hasPeakShape && <td className="px-4 py-3">{peak.peak_height != null ? peak.peak_height.toExponential(2) : "—"}</td>}
                    <td className="px-4 py-3">{peak.peak_area.toExponential(3)}</td>
                    <td className="px-4 py-3">{peak.area_percent.toFixed(2)}%</td>
                    {hasPeakShape && <td className="px-4 py-3">{peak.signal_to_noise != null ? peak.signal_to_noise.toFixed(0) : "—"}</td>}
                    {showIdColumns && (
                      <>
                        <td className="px-5 py-3 font-medium align-top">
                          {peak.match ? (
                            <MatchCell match={peak.match} />
                          ) : (
                            <span className="text-gray-500 italic">Unknown</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs align-top">{peak.formula ?? "—"}</td>
                        <td
                          className="px-4 py-3 align-top"
                          title={
                            peak.similarity_score != null ? `Similarity ${peak.similarity_score.toFixed(3)}` : undefined
                          }
                        >
                          {peak.score ?? "-"}
                        </td>
                      </>
                    )}
                    {hasCandidates && (
                      <td className="px-5 py-3 align-top min-w-[16rem]">
                        <CandidatesCell candidates={peak.candidates} />
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="bg-gray-900 border border-gray-700 p-4 rounded-lg text-gray-400">
            No peaks detected above the noise threshold.
          </div>
        )}
      </section>

    </div>
  );
};
