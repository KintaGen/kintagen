// Results view for GC-MS reports from the old R worker (logged on IPFS/Flow before the
// Python worker). Kept as it was: FID-style chromatogram, top-50 table, mass spectra grid.
import React, { useMemo } from 'react';
import BasePlot from 'react-plotly.js';
import type { Layout, Data } from 'plotly.js';
import { FidChromatogramPlot, type PlotRef as ChromatogramPlotRef } from './FidChromatogramPlot';
import { MassSpectraDisplay, type MassSpectraPlotRef } from './MassSpectraDisplay';
import { BpcPlotDisplay } from './BpcPlotDisplay';

type AnyObj = Record<string, any>;

const asArray = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Every peak of the report with its library match (for the download). */
export function legacyQuantWithIds(results: AnyObj | null | undefined): AnyObj[] {
  const quantReport = asArray(results?.quantitative_report).filter((p) => p && typeof p === 'object');
  const libraryMatches = asArray(results?.library_matches).filter((m) => m && typeof m === 'object');
  const matchMap = new Map(libraryMatches.map((item) => [item.peak_number, item]));
  return quantReport.map((peak) => {
    const match = matchMap.get(peak.peak_number);
    return {
      ...peak,
      match_name: match?.match_name || 'N/A',
      similarity_score: match?.similarity_score,
      formula: match?.formula || null,
    };
  });
}

interface LegacyGcmsResultsProps {
  results: AnyObj;
  chromatogramPlotRef: React.Ref<ChromatogramPlotRef>;
  msPlotRef: React.Ref<MassSpectraPlotRef>;
}

export const LegacyGcmsResults: React.FC<LegacyGcmsResultsProps> = ({ results, chromatogramPlotRef, msPlotRef }) => {
  const fullQuantReportData = useMemo(() => legacyQuantWithIds(results), [results]);

  // Top 50 peaks by area, for the table and the plot labels.
  const displayData = useMemo(
    () =>
      [...fullQuantReportData]
        .sort((a, b) => (isNum(b.area_percent) ? b.area_percent : 0) - (isNum(a.area_percent) ? a.area_percent : 0))
        .slice(0, 50),
    [fullQuantReportData]
  );

  const smoothedData = asArray(results.smoothed_chromatogram_data).length
    ? asArray(results.smoothed_chromatogram_data)
    : asArray(results.raw_chromatogram_data);
  const integratedPeaksData = asArray(results.integrated_peaks_details).filter(
    (p) => p && isNum(p.rt_apex_min) && isNum(p.rt_start_min) && isNum(p.rt_end_min)
  );
  const multiFileChromatograms = asArray(results.chromatograms_after_alignment).filter(
    (f) => f && Array.isArray(f.data)
  );
  const topSpectraData = asArray(results.top_spectra_data).filter((s) => s && Array.isArray(s.spectrum_data));
  const topPeakNumbers = displayData.map((p) => p.peak_number);
  const libraryMatchesData = asArray(results.library_matches).filter((m) => m && typeof m === 'object');
  const alignmentData = asArray(results.retention_time_deviation).filter((f) => f && Array.isArray(f.data));

  // Very old profiling reports carried a base-peak chromatogram.
  const bpcData = asArray(results.bpc_data ?? results.bpc_plot_data).filter(
    (p) => p && isNum(p.rt_sec) && isNum(p.relative_tic)
  );
  const topFeatures = asArray(results.top_features).filter((f) => f && isNum(f.retention_time_sec));

  const alignmentPlotData: Data[] = useMemo(
    () =>
      alignmentData.map((fileObj: AnyObj) => ({
        x: fileObj.data.map((d: AnyObj) => d.rt_min),
        y: fileObj.data.map((d: AnyObj) => d.deviation_seconds),
        type: 'scatter',
        mode: 'lines',
        name: fileObj.filename,
        line: { width: 2 },
        opacity: 0.8,
      })),
    [alignmentData]
  );

  const alignmentLayout: Partial<Layout> = {
    title: { text: 'Retention Time Deviation (Alignment)' },
    xaxis: { title: { text: 'Retention Time (min)' }, showgrid: true, gridcolor: '#f3f4f6' },
    yaxis: { title: { text: 'Deviation (seconds)' }, showgrid: true, gridcolor: '#f3f4f6' },
    paper_bgcolor: 'white',
    plot_bgcolor: 'white',
    height: 350,
    margin: { l: 50, r: 20, t: 40, b: 40 },
    showlegend: true,
    legend: { orientation: 'h', y: -0.2 },
  };

  const hasChromatogram = smoothedData.length > 0 || multiFileChromatograms.length > 0;

  return (
    <>
      <p className="text-xs text-gray-400 mb-6">
        This report was produced by the earlier R worker. It is shown in its original format.
      </p>

      {alignmentData.length > 1 && (
        <div className="mb-8 bg-white rounded-lg p-4 shadow-sm border border-gray-600">
          <h3 className="text-lg font-semibold mb-2 text-gray-800">File Alignment (Deviation)</h3>
          <BasePlot
            data={alignmentPlotData}
            layout={alignmentLayout}
            config={{ responsive: true, displaylogo: false }}
            style={{ width: '100%' }}
          />
        </div>
      )}

      {hasChromatogram && (
        <div className="mb-8">
          <h3 className="text-lg font-semibold mb-2 text-gray-300">
            {multiFileChromatograms.length > 1 ? 'Aligned Chromatograms (Overlay)' : 'Chromatogram Analysis'}
          </h3>
          <FidChromatogramPlot
            ref={chromatogramPlotRef}
            smoothedChromatogramData={smoothedData}
            integratedPeaks={integratedPeaksData}
            quantReportData={displayData as { peak_number: number; rt_minutes: number }[]}
            topPeakNumbers={topPeakNumbers}
            multiFileChromatograms={multiFileChromatograms.length > 1 ? multiFileChromatograms : undefined}
          />
        </div>
      )}

      {bpcData.length > 0 && (
        <div className="mb-8">
          <h3 className="text-lg font-semibold mb-2 text-gray-300">Base Peak Chromatogram</h3>
          <BpcPlotDisplay bpcData={bpcData} topFeatures={topFeatures} />
        </div>
      )}

      <div className="mb-8">
        <h3 className="text-lg font-semibold mb-2 text-gray-300">
          Top 50 Peaks (by Area)
          <span className="text-sm font-normal text-gray-400 ml-2">
            (Download the full report for all {fullQuantReportData.length} peaks)
          </span>
        </h3>

        {displayData.length > 0 ? (
          <div className="overflow-x-auto bg-gray-900 rounded-lg border border-gray-700 max-h-96 custom-scrollbar">
            <table className="min-w-full text-sm text-left text-gray-300">
              <thead className="text-xs text-gray-400 uppercase bg-gray-700 sticky top-0 z-10">
                <tr>
                  <th className="px-6 py-3">Peak #</th>
                  <th className="px-6 py-3">RT (min)</th>
                  <th className="px-6 py-3">Area %</th>
                  <th className="px-6 py-3">Putative ID</th>
                  <th className="px-6 py-3">Formula</th>
                  <th className="px-6 py-3">Score</th>
                </tr>
              </thead>
              <tbody>
                {displayData.map((peak, i) => (
                  <tr key={`${peak.peak_number}-${i}`} className="border-b border-gray-700 hover:bg-gray-600 transition-colors">
                    <td className="px-6 py-4 font-medium text-white">{peak.peak_number ?? '-'}</td>
                    <td className="px-6 py-4">{isNum(peak.rt_minutes) ? peak.rt_minutes.toFixed(3) : '-'}</td>
                    <td className="px-6 py-4">{isNum(peak.area_percent) ? `${peak.area_percent.toFixed(2)}%` : '-'}</td>
                    <td className="px-6 py-4 font-semibold text-cyan-400">
                      {peak.match_name && peak.match_name !== 'N/A' ? (
                        String(peak.match_name)
                      ) : (
                        <span className="text-gray-500 italic">Unknown</span>
                      )}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-gray-300">{peak.formula || '-'}</td>
                    <td className="px-6 py-4">{isNum(peak.similarity_score) ? peak.similarity_score.toFixed(2) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="bg-gray-700 p-4 rounded-md text-gray-300">No peaks detected.</div>
        )}
      </div>

      {topSpectraData.length > 0 && (
        <div>
          <h3 className="text-lg font-semibold mb-2 text-gray-300">Top 50 Mass Spectra</h3>
          <MassSpectraDisplay ref={msPlotRef} spectraData={topSpectraData} libraryMatches={libraryMatchesData} />
        </div>
      )}
    </>
  );
};
