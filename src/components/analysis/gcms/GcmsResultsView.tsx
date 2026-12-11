// GC-MS results, laid out like the LD50 results: a verdict banner, then the runs, whether the
// samples differ, the chromatograms, the peaks and Invoka's two-run comparison. Ported from
// Invoka (GcmsResultsView.tsx). Takes results already passed through normalizeGcmsResults.
import React, { useCallback, useMemo, useRef, useState } from "react";
import type { Data, Layout } from "plotly.js";
import { ChromatogramPlot } from "./ChromatogramPlot";
import { PeakDetail } from "./PeakDetail";
import { PlotlyChart, type PlotlyChartHandle } from "./PlotlyChart";
import { SampleComparisonStats } from "./SampleComparisonStats";
import { MultiSampleStatistics, VERDICT_STYLE } from "./MultiSampleStatistics";
import { fx } from "./normalize";
import { csvCell as cell, downloadText, formatFold, formatP, groupColor, runLabel } from "./statsFormat";
import { Dot, ExportButton, Notes, Section } from "./ui";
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

// --------------------------------------------------------------------------- run names

/** The same results with every run named by its label (no .mzML / .mzML.gz extension). */
function withRunLabels(results: GcmsAnalysisResults): GcmsAnalysisResults {
  const named = <T extends { filename: string }>(list: T[] | undefined) =>
    list?.map((e) => ({ ...e, filename: runLabel(e.filename) }));
  const multi = results.multi_comparison;
  const stats = results.group_statistics;
  return {
    ...results,
    samples: named(results.samples),
    chromatograms_before_alignment: named(results.chromatograms_before_alignment),
    chromatograms_after_alignment: named(results.chromatograms_after_alignment) ?? [],
    retention_time_deviation: named(results.retention_time_deviation) ?? [],
    comparison: results.comparison
      ? {
          ...results.comparison,
          sample1_name: runLabel(results.comparison.sample1_name),
          sample2_name: runLabel(results.comparison.sample2_name),
        }
      : results.comparison,
    multi_comparison: multi
      ? {
          ...multi,
          sample_names: multi.sample_names.map(runLabel),
          similarity_summary: multi.sample_names.reduce(
            (text, name) => text.split(name).join(runLabel(name)),
            multi.similarity_summary
          ),
          pca: { ...multi.pca, scores: multi.pca.scores.map((s) => ({ ...s, sample_name: runLabel(s.sample_name) })) },
        }
      : multi,
    group_statistics: stats
      ? { ...stats, groups: stats.groups.map((g) => ({ ...g, samples: g.samples.map(runLabel) })) }
      : stats,
  };
}

// --------------------------------------------------------------------------- verdict

interface TopPeak {
  name: string;
  text: string;
}

/** The significant peaks, strongest first, in words. */
function topPeaks(results: GcmsAnalysisResults, limit = 5): TopPeak[] {
  const stats = results.group_statistics;
  const multi = results.multi_comparison;
  if (!stats || stats.status !== "tested" || !multi) return [];
  const names = stats.groups.map((g) => g.name);
  const byId = new Map(multi.features.map((f) => [f.id, f]));
  return stats.feature_results
    .filter((r) => r.significant)
    .sort((a, b) => (a.q_value ?? 1) - (b.q_value ?? 1))
    .slice(0, limit)
    .map((r) => {
      const f = byId.get(r.feature_id);
      const name = f?.name ?? `Peak at ${f?.rt_min.toFixed(2) ?? "?"} min`;
      const lfc = r.log2_fold_change ?? 0;
      const fc = formatFold(Math.abs(lfc));
      const q = `q ${formatP(r.q_value).startsWith("<") ? formatP(r.q_value) : `= ${formatP(r.q_value)}`}`;
      const [low, high] = r.fold_change_between;
      const text =
        names.length === 2
          ? `${fc} ${lfc >= 0 ? "higher" : "lower"} in ${names[1]} than ${names[0]} (${q})`
          : `${fc} higher in ${high} than ${low} (${q})`;
      return { name, text };
    });
}

function VerdictBanner({ results }: { results: GcmsAnalysisResults }) {
  const samples = results.samples ?? [];
  const multi = results.multi_comparison;
  const stats = results.group_statistics;

  if (samples.length > 1 && multi) {
    const level = stats?.verdict.level ?? "not_tested";
    const style = VERDICT_STYLE[level];
    const groups = stats?.groups.length ?? 0;
    const headline = (stats?.verdict.headline || multi.similarity_summary).replace(/;\s*top:.*$/, ".");
    const top = topPeaks(results);
    const tested = stats?.status === "tested";
    return (
      <section className={`rounded-lg border p-5 ${style.box}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}>
            <span aria-hidden className="font-mono">{style.icon}</span>
            {style.label}
          </span>
          <span className="text-[11px] uppercase tracking-wide text-gray-400">
            Comparison of {samples.length} runs{groups > 0 ? ` in ${groups} group${groups > 1 ? "s" : ""}` : ""}
          </span>
        </div>
        <h3 className="mt-2 text-lg font-semibold text-white">{headline}</h3>
        {top.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm text-gray-200">
            {top.map((t) => (
              <li key={t.name}>
                <span className="font-medium text-white">{t.name}</span>: {t.text}
              </li>
            ))}
          </ul>
        )}
        {!tested && (
          <div className="mt-2 space-y-1 text-sm text-gray-300">
            {stats?.verdict.headline && <p>{multi.similarity_summary}</p>}
            {(stats?.verdict.details ?? []).map((d) => <p key={d} className="text-gray-400">{d}</p>)}
          </div>
        )}
      </section>
    );
  }

  const primary = samples[0];
  if (!primary) return null;
  const peaks = primary.quantitative_report ?? [];
  const matches = results.library_matches ?? [];
  const named = new Map(matches.map((m) => [m.peak_number, m.match_name]));
  const largest = [...peaks].sort((a, b) => b.area_percent - a.area_percent).slice(0, 3);
  return (
    <section className="rounded-lg border border-sky-800/70 bg-sky-950/30 p-5">
      <div className="text-[11px] uppercase tracking-wide text-gray-400">Analysis of one run · {primary.filename}</div>
      <h3 className="mt-1 text-lg font-semibold text-white">
        {peaks.length} peak{peaks.length === 1 ? "" : "s"} detected
        {results.spectral_library?.available || matches.length ? `, ${matches.length} identified by library match` : ""}
      </h3>
      {largest.length > 0 && (
        <p className="mt-2 text-sm text-gray-200">
          Largest:{" "}
          {largest
            .map((p) => `${named.get(p.peak_number) ?? `peak at ${p.rt_minutes.toFixed(2)} min`} (${p.area_percent.toFixed(1)}%)`)
            .join(", ")}
          .
        </p>
      )}
      <p className="mt-1 text-xs text-gray-400">
        Add replicate runs of two or more samples, each with a group, to test whether the samples differ.
      </p>
    </section>
  );
}

// --------------------------------------------------------------------------- export

function gcmsCsv(results: GcmsAnalysisResults, identFor: (sampleIdx: number, peak: number) => LibraryMatchEntry | undefined): string {
  const samples = results.samples ?? [];
  const groups = results.multi_comparison?.groups ?? null;
  const lines: string[] = ["# Peaks of every run"];
  lines.push(
    ["run", "group", "peak_number", "rt_min", "peak_type", "width_min", "height", "area", "area_percent", "signal_to_noise",
      "match_name", "formula", "match_score"].join(",")
  );
  samples.forEach((s, i) => {
    for (const p of [...s.quantitative_report].sort((a, b) => a.rt_minutes - b.rt_minutes)) {
      const m = identFor(i, p.peak_number);
      lines.push(
        [cell(s.filename), cell(groups?.[i] ?? ""), p.peak_number, p.rt_minutes, cell(p.peak_type ?? ""), p.width_minutes ?? "",
          p.peak_height ?? "", p.peak_area, p.area_percent, p.signal_to_noise ?? "", cell(m?.match_name ?? ""),
          cell(m?.pubchem?.formula ?? m?.formula ?? ""), matchScore(m) ?? ""].join(",")
      );
    }
  });
  const stats = results.group_statistics;
  if (stats?.status === "tested" && stats.permanova) {
    const perm = stats.permanova;
    lines.push("", "# Group test (PERMANOVA, Bray-Curtis on peak area %)");
    lines.push(["pseudo_f", "r_squared", "p_value", "permutations", "exact", "min_possible_p"].join(","));
    lines.push([perm.pseudo_f ?? "", perm.r_squared ?? "", perm.p_value ?? "", perm.permutations, perm.exact, perm.min_possible_p ?? ""].join(","));
  }
  const verdict = stats?.verdict.headline || results.multi_comparison?.similarity_summary;
  if (verdict) lines.push("", `# Verdict: ${verdict.replace(/\n/g, " ")}`);
  if (results.multi_comparison) lines.push("# The per-peak tests across runs are in the feature table export.");
  return lines.join("\n");
}

// --------------------------------------------------------------------------- main view

export const GcmsResultsView: React.FC<GcmsResultsViewProps> = ({ results: raw, chromatogramRef }) => {
  const results = useMemo(() => withRunLabels(raw), [raw]);
  const libraryMatches = useMemo(() => results.library_matches || [], [results]);
  const alignmentData = results.retention_time_deviation || [];
  const chromBefore = results.chromatograms_before_alignment || [];
  const chromAfter = results.chromatograms_after_alignment || [];
  const samples = useMemo<SampleAnalysis[]>(() => results.samples ?? [], [results]);
  const multi = results.multi_comparison ?? null;
  const groupOfRun = multi?.groups ?? null;
  const groupList = useMemo(() => {
    const out: string[] = [];
    for (const g of groupOfRun ?? []) if (!out.includes(g)) out.push(g);
    return out;
  }, [groupOfRun]);

  // Identification of any run's peak: the first run's library match, else the match of the
  // first run's peak in the same cross-run feature, else the feature's own name.
  const matchByPeak = useMemo(() => new Map(libraryMatches.map((m) => [m.peak_number, m])), [libraryMatches]);
  const identFor = useCallback(
    (sampleIdx: number, peakNumber: number): LibraryMatchEntry | undefined => {
      if (sampleIdx === 0) return matchByPeak.get(peakNumber);
      const feature = multi?.features.find((f) => f.peak_numbers[sampleIdx] === peakNumber);
      if (!feature) return undefined;
      const first = feature.peak_numbers[0];
      const fromFirst = first != null ? matchByPeak.get(first) : undefined;
      if (fromFirst) return { ...fromFirst, peak_number: peakNumber };
      if (!feature.name) return undefined;
      return { peak_number: peakNumber, match_name: feature.name, similarity_score: null, match_score: feature.match_score };
    },
    [matchByPeak, multi]
  );
  const peakNamesBySample = useMemo(
    () =>
      samples.map((s, i) => {
        const names = new Map<number, string>();
        for (const p of s.quantitative_report) {
          const m = identFor(i, p.peak_number);
          if (m?.match_name && m.match_name !== "Unknown") names.set(p.peak_number, m.match_name);
        }
        return names;
      }),
    [samples, identFor]
  );

  const [tableSampleIdx, setTableSampleIdx] = useState<number>(0);
  const activeTableSample = samples[tableSampleIdx] ?? samples[0];
  const massEntries = useMemo(() => results.mass_candidates || [], [results]);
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
    return (activeTableSample?.quantitative_report || []).map((peak) => {
      const match = identFor(tableSampleIdx, peak.peak_number);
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
  }, [activeTableSample, tableSampleIdx, identFor, candidatesByPeak]);

  // Peak table in retention-time order, as GC-MS software lists it.
  const peakRows = useMemo(() => [...fullQuantReport].sort((a, b) => a.rt_minutes - b.rt_minutes), [fullQuantReport]);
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
    if (reveal) detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);
  const selectedSample = selected ? samples[selected.sampleIdx] : undefined;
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
      xaxis: { title: { text: "Retention time (min)" }, showgrid: true, gridcolor: "#f3f4f6" },
      yaxis: { title: { text: "Shift applied (s)" }, showgrid: true, gridcolor: "#f3f4f6" },
      paper_bgcolor: "white",
      plot_bgcolor: "white",
      margin: { l: 55, r: 20, t: 15, b: 45 },
      showlegend: true,
      legend: { orientation: "h", y: -0.3 },
    }),
    []
  );

  const handleDownloadJson = () => {
    downloadText(JSON.stringify({ status: "success", error: null, results: raw }, null, 2), "gcms_results.json", "application/json");
  };

  const handlePeakCsv = () => {
    const headers = [
      "peak_number", "rt_minutes", "peak_type", "width_minutes", "peak_height", "peak_area", "area_percent", "signal_to_noise",
      ...(showIdColumns
        ? ["match_name", "formula", "match_score", "similarity_score", "pubchem_cid", "exact_mass_candidates_not_identified"]
        : []),
    ];
    const rows = peakRows.map((r) => [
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
    downloadText(csv, `${activeTableSample?.filename ?? "gcms"}_peaks.csv`);
  };

  const n = samples.length;
  const identifiedFeatures = multi?.features.filter((f) => f.name).length ?? 0;
  const summary =
    n > 1
      ? `${n} runs aligned and compared${groupList.length ? ` in ${groupList.length} groups (${groupList.join(", ")})` : ""}: ` +
        `${multi?.features.length ?? 0} peaks lined up across the runs, ${identifiedFeatures} of them identified by library match.`
      : `One run: ${primary?.quantitative_report.length ?? 0} peaks detected, ${libraryMatches.length} identified by library match.`;
  const runColor = (i: number) => {
    const k = groupOfRun ? groupList.indexOf(groupOfRun[i]) : -1;
    return k >= 0 ? groupColor(k) : "#6b7280";
  };

  return (
    <div className="space-y-6">
      {/* Header: what this is, and the exports */}
      <section className="rounded-lg bg-gray-800 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-3xl">
            <h2 className="text-xl font-semibold text-white">GC-MS result</h2>
            <p className="mt-1 text-sm text-gray-300">{summary}</p>
          </div>
          <div className="flex gap-2">
            <ExportButton onClick={() => downloadText(gcmsCsv(results, identFor), "gcms_results.csv")}>Export CSV</ExportButton>
            <ExportButton onClick={handleDownloadJson}>Export JSON</ExportButton>
          </div>
        </div>
        <p className="mt-3 text-xs text-gray-400">
          Peaks are found in the total ion chromatogram (TIC) above the noise threshold, integrated above a fitted baseline
          and reported as area % of each run. Their background-subtracted EI spectra are matched against a local library
          (NIST-style score, 0–1000): a match is a putative identification, confirm it with a standard.
          {n > 1 ? " Runs are aligned to the first by cross-correlation before they are compared." : ""}
        </p>
      </section>

      <VerdictBanner results={results} />

      {results.warnings && results.warnings.length > 0 && <Notes items={results.warnings} />}

      {/* The runs */}
      <Section
        title={n > 1 ? `Runs (${n})` : "Run"}
        caption={
          n > 1
            ? "Each run as analysed. RT shift is the retention-time correction applied to line it up with the first run."
            : undefined
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-gray-400">
              <tr className="border-b border-gray-700">
                <th className="py-2 pr-4 font-medium">Run</th>
                {groupOfRun && <th className="py-2 pr-4 font-medium">Group</th>}
                <th className="py-2 pr-4 font-medium">Peaks</th>
                <th className="py-2 pr-4 font-medium">Identified</th>
                <th className="py-2 pr-4 font-medium">RT range</th>
                <th className="py-2 pr-4 font-medium">Scans</th>
                <th className="py-2 pr-4 font-medium">Max TIC</th>
                {n > 1 && <th className="py-2 font-medium">RT shift</th>}
              </tr>
            </thead>
            <tbody>
              {samples.map((s, i) => (
                <tr key={`${s.filename}-${i}`} className="border-b border-gray-700/60 last:border-0">
                  <td className="py-2 pr-4 text-gray-100">
                    <span className="flex items-center">
                      <Dot color={runColor(i)} />
                      <span className="mr-2 text-xs text-gray-500">{i + 1}.</span>
                      <span className="truncate" title={s.filename}>{s.filename}</span>
                    </span>
                  </td>
                  {groupOfRun && <td className="py-2 pr-4 text-gray-300">{groupOfRun[i] ?? "—"}</td>}
                  <td className="py-2 pr-4 font-semibold text-gray-100">{s.quantitative_report.length}</td>
                  <td className="py-2 pr-4 text-gray-300">{peakNamesBySample[i]?.size ?? 0}</td>
                  <td className="whitespace-nowrap py-2 pr-4 text-gray-300">
                    {fx(s.rt_range_min[0])}–{fx(s.rt_range_min[1])} min
                  </td>
                  <td className="py-2 pr-4 text-gray-300">{s.total_scans.toLocaleString()}</td>
                  <td className="py-2 pr-4 text-gray-300">{Math.round(s.tic_max).toLocaleString()}</td>
                  {n > 1 && (
                    <td className="whitespace-nowrap py-2 font-mono text-xs text-gray-300">
                      {s.shift_seconds >= 0 ? "+" : ""}
                      {fx(s.shift_seconds, 1)} s
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {primary?.processing && (
          <p className="text-xs text-gray-500">
            Noise threshold {fx(primary.processing.noise_threshold_percent, 1)}% of the largest signal
            {primary.processing.min_signal_to_noise ? ` · S/N ≥ ${primary.processing.min_signal_to_noise}` : ""}
            {primary.processing.scan_interval_seconds != null ? ` · a scan every ${fx(primary.processing.scan_interval_seconds, 2)} s` : ""}
            {n > 1 ? " (first run)." : "."}
          </p>
        )}
      </Section>

      {/* Are the samples different? */}
      {multi && (
        <MultiSampleStatistics
          multi={multi}
          stats={results.group_statistics ?? null}
          onShowPeak={(sampleIdx, peakNumber) => selectPeak(sampleIdx, peakNumber, true)}
        />
      )}

      {/* Chromatograms */}
      <Section
        title="Chromatograms"
        caption={
          primary?.scan_selection && skipped.length > 0 ? (
            <>
              Chromatogram of <span className="text-gray-200">{primary.scan_selection.used_group}</span> (
              {primary.scan_selection.used_scans.toLocaleString()} of {primary.scan_selection.file_scans.toLocaleString()} scans,{" "}
              {primary.scan_selection.groups.find((g) => g.used)?.signal_percent ?? "—"}% of the signal). Left out:{" "}
              {skipped.map((g) => `${g.group}${g.targeted ? " (targeted)" : ""}`).join(", ")}. GC-MS software plots one scan
              function at a time; mixing them gives a saw-tooth trace.
            </>
          ) : n > 1 ? (
            "Every run's total ion chromatogram. Pick a view; in “Sample Peaks”, click a peak to open it below."
          ) : (
            "Total ion chromatogram with the fitted baseline and each peak's integration. Click a peak to open it below."
          )
        }
      >
        <ChromatogramPlot
          plotRef={chromatogramRef}
          samples={samples}
          chromatogramsBeforeAlignment={chromBefore}
          chromatogramsAfterAlignment={chromAfter}
          peakNamesBySample={peakNamesBySample}
          selectedPeak={selected}
          onSelectPeak={(sampleIdx, peakNumber) => selectPeak(sampleIdx, peakNumber, true)}
        />
        {alignmentPlotData.length > 0 && (
          <details className="rounded-lg bg-gray-900/40 p-3 text-sm">
            <summary className="cursor-pointer select-none text-gray-300">Retention-time alignment</summary>
            <p className="mt-2 text-xs text-gray-400">
              Shift applied to each run (cross-correlation of the TIC with the first run).
            </p>
            <div className="mt-2 rounded-lg bg-white p-2">
              <PlotlyChart data={alignmentPlotData} layout={alignmentLayout} className="h-64 w-full" />
            </div>
          </details>
        )}
      </Section>

      {/* Peak table */}
      <Section
        title={`Peaks${n > 1 ? ` of ${activeTableSample?.filename ?? ""}` : ""}`}
        caption={
          <>
            {fullQuantReport.length} peaks by retention time; click a row to see the peak, its spectrum and its
            identification below.{" "}
            {results.spectral_library?.available ? (
              <>
                Library: {results.spectral_library.source ?? "local EI library"}
                {results.spectral_library.records ? ` (${results.spectral_library.records.toLocaleString()} spectra)` : ""}.
                {" "}Names link to PubChem.{!hasMatches && " No peak reached the minimum score."}
                {n > 1 && tableSampleIdx > 0 ? " Other runs take the name of the same peak in the first run." : ""}
              </>
            ) : (
              !hasMatches && "No library identification in this report."
            )}
          </>
        }
        actions={
          <>
            {n > 1 && (
              <select
                value={tableSampleIdx}
                onChange={(e) => setTableSampleIdx(Number(e.target.value))}
                aria-label="Run shown in the peak table"
                className="rounded-md border border-gray-600 bg-gray-900 px-2 py-1.5 text-sm text-white"
              >
                {samples.map((s, idx) => (
                  <option key={`tbl-${s.filename}-${idx}`} value={idx}>
                    {idx + 1}. {s.filename}
                  </option>
                ))}
              </select>
            )}
            <ExportButton onClick={handlePeakCsv} disabled={fullQuantReport.length === 0}>
              Export CSV
            </ExportButton>
          </>
        }
      >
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
        {peakRows.length > 0 ? (
          <div className="max-h-96 overflow-auto rounded-lg border border-gray-700 bg-gray-900">
            <table className="min-w-full text-left text-sm text-gray-300">
              <thead className="sticky top-0 bg-gray-800 text-xs uppercase text-gray-400">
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
                      <th className="px-5 py-3" title="Best spectral library match; the name links to PubChem">Library match</th>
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
                {peakRows.map((peak) => {
                  const isSelected = selected?.sampleIdx === tableSampleIdx && selected.peakNumber === peak.peak_number;
                  return (
                    <tr
                      key={peak.peak_number}
                      onClick={() => selectPeak(tableSampleIdx, peak.peak_number, true)}
                      title="Show this peak"
                      className={`cursor-pointer border-b border-gray-800 transition-colors ${
                        isSelected ? "bg-orange-900/30 hover:bg-orange-900/40" : "hover:bg-gray-800/70"
                      }`}
                    >
                      <td className="px-4 py-2.5 font-medium text-white">{peak.peak_number}</td>
                      <td className="px-4 py-2.5">{peak.rt_minutes.toFixed(3)}</td>
                      {hasPeakShape && <td className="px-4 py-2.5 font-mono text-xs">{peak.peak_type ?? "—"}</td>}
                      {hasPeakShape && <td className="px-4 py-2.5">{peak.width_minutes != null ? peak.width_minutes.toFixed(3) : "—"}</td>}
                      {hasPeakShape && <td className="px-4 py-2.5">{peak.peak_height != null ? peak.peak_height.toExponential(2) : "—"}</td>}
                      <td className="px-4 py-2.5">{peak.peak_area.toExponential(3)}</td>
                      <td className="px-4 py-2.5">{peak.area_percent.toFixed(2)}%</td>
                      {hasPeakShape && <td className="px-4 py-2.5">{peak.signal_to_noise != null ? peak.signal_to_noise.toFixed(0) : "—"}</td>}
                      {showIdColumns && (
                        <>
                          <td className="px-5 py-2.5 align-top font-medium">
                            {peak.match ? <MatchCell match={peak.match} /> : <span className="italic text-gray-500">Unknown</span>}
                          </td>
                          <td className="px-4 py-2.5 align-top font-mono text-xs">{peak.formula ?? "—"}</td>
                          <td
                            className="px-4 py-2.5 align-top"
                            title={peak.similarity_score != null ? `Similarity ${peak.similarity_score.toFixed(3)}` : undefined}
                          >
                            {peak.score ?? "-"}
                          </td>
                        </>
                      )}
                      {hasCandidates && (
                        <td className="min-w-[16rem] px-5 py-2.5 align-top">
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
          <div className="rounded-lg border border-gray-700 bg-gray-900 p-4 text-gray-400">
            No peaks detected above the noise threshold.
          </div>
        )}
      </Section>

      {/* The selected peak: zoom, figures, mass spectrum and identification */}
      {selected && selectedSample && (
        <Section
          sectionRef={detailRef}
          title="Selected peak"
          caption="The peak and its integration, its mass spectrum next to the library spectrum, and the identification."
        >
          <PeakDetail
            sample={selectedSample}
            peakNumber={selected.peakNumber}
            match={identFor(selected.sampleIdx, selected.peakNumber)}
            candidates={selected.sampleIdx === 0 ? massEntries.filter((e) => e.peak_number === selected.peakNumber) : []}
            sampleLabel={n > 1 ? `${selected.sampleIdx + 1}. ${selectedSample.filename}` : undefined}
            onSelect={(peakNumber) => selectPeak(selected.sampleIdx, peakNumber)}
          />
        </Section>
      )}

      {/* Invoka's detailed comparison of the first two runs */}
      {results.comparison && (
        <details className="group rounded-lg bg-gray-800 p-5">
          <summary className="cursor-pointer select-none list-none">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-3xl">
                <h3 className="font-semibold text-white">
                  Two-run comparison: {results.comparison.sample1_name} vs {results.comparison.sample2_name}
                </h3>
                <p className="mt-1 text-xs text-gray-400">
                  {n > 2
                    ? `TIC correlation, spectral overlap and matched peaks of the first two runs only. The sections above cover all ${n} runs.`
                    : "TIC correlation, Total Ion Spectrum overlap, matched peaks and their spectra, PCA of the two runs."}
                </p>
              </div>
              <span className="rounded-md border border-gray-600 px-3 py-1.5 text-sm text-gray-200 group-open:hidden">Show</span>
              <span className="hidden rounded-md border border-gray-600 px-3 py-1.5 text-sm text-gray-200 group-open:inline">Hide</span>
            </div>
          </summary>
          <div className="mt-5">
            <SampleComparisonStats comparison={results.comparison} />
          </div>
        </details>
      )}
    </div>
  );
};
