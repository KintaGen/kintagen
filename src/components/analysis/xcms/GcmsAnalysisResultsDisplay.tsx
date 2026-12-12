import React, { useMemo, useRef } from 'react';
import JSZip from 'jszip';
import { type PlotRef as ChromatogramPlotRef } from './FidChromatogramPlot';
import { type MassSpectraPlotRef } from './MassSpectraDisplay';
import { LegacyGcmsResults, legacyQuantWithIds } from './LegacyGcmsResults';
import { GcmsResultsView } from '../gcms/GcmsResultsView';
import { type PlotlyChartHandle } from '../gcms/PlotlyChart';
import { isModernGcmsResults, normalizeGcmsResults } from '../gcms/normalize';
import { matchScore } from '../../../utils/identification';
import { generateDataHash } from '../../../utils/hash';
import { ProvenanceAndDownload } from '../ProvenanceAndDownload';
import SecureDataDisplay from '../SecureDataDisplay';

import { type DisplayJob } from '../../../types';
import { ipfsUrl } from '../../../utils/ipfsGateway';

type ResultsDisplayJob = Pick<DisplayJob, 'projectId' | 'state' | 'returnvalue' | 'logData' | 'inputDataHash' | 'metadata'>;

interface GcmsAnalysisResultsDisplayProps {
  job: ResultsDisplayJob;
  showDataPanels?: boolean;
}

const GCMS_AGENT_NAME = 'KintaGen GC-MS Agent v2.0 (Python worker)';

export const GcmsAnalysisResultsDisplay: React.FC<GcmsAnalysisResultsDisplayProps> = ({
  job,
  showDataPanels = true,
}) => {
  const { returnvalue, logData, inputDataHash } = job;
  const rawResults = returnvalue?.results;
  const secureDataInfo = returnvalue?.secureDataInfo || job.metadata?.secure_data || null;

  // New reports (Python worker, Invoka shape) get the full view; old R reports keep the old one.
  const isModern = useMemo(() => isModernGcmsResults(rawResults), [rawResults]);
  const results = useMemo(() => (isModern ? normalizeGcmsResults(rawResults) : null), [isModern, rawResults]);
  const hasAnyResults = Boolean(
    rawResults && typeof rawResults === 'object' && !Array.isArray(rawResults) && Object.keys(rawResults).length > 0
  );

  const chromatogramRef = useRef<PlotlyChartHandle>(null);
  const legacyChromatogramRef = useRef<ChromatogramPlotRef>(null);
  const msPlotRef = useRef<MassSpectraPlotRef>(null);

  const localMetadata = inputDataHash
    ? {
        input_data_hash_sha256: inputDataHash,
        analysis_agent: isModern ? GCMS_AGENT_NAME : 'KintaGen GC-MS Feature Finder v2.0',
      }
    : null;
  const metadata = job.metadata || localMetadata;

  // Every peak of the first sample with its identification (the table shows the same).
  const quantWithIds = useMemo(() => {
    if (!results) return legacyQuantWithIds(rawResults);
    const matches = new Map((results.library_matches ?? []).map((m) => [m.peak_number, m]));
    return (results.samples?.[0]?.quantitative_report ?? []).map((peak) => {
      const m = matches.get(peak.peak_number);
      return {
        ...peak,
        match_name: m?.match_name ?? null,
        match_score: matchScore(m),
        similarity_score: m?.similarity_score ?? null,
        formula: m?.pubchem?.formula ?? m?.formula ?? null,
        inchikey: m?.inchikey ?? null,
        pubchem_cid: m?.pubchem?.cid ?? null,
      };
    });
  }, [results, rawResults]);

  // --- Download (zip with hashes, as before) ---
  const handleDownload = async () => {
    if (job.state === 'logged' && logData?.resultCID) {
      window.open(`${ipfsUrl(logData.resultCID)}?download=true`, '_blank');
      return;
    }
    if (job.state !== 'completed' || !hasAnyResults || !localMetadata) return;

    try {
      const zip = new JSZip();
      const outputs: { filename: string; hash_sha256: string }[] = [];

      const addJsonToZip = async (filename: string, data: unknown) => {
        if (data == null || (Array.isArray(data) && data.length === 0)) return;
        const jsonString = JSON.stringify(data, null, 2);
        outputs.push({ filename, hash_sha256: await generateDataHash(jsonString) });
        zip.file(filename, jsonString);
      };
      const addPng = async (filename: string, dataUrl: string | null | undefined) => {
        if (!dataUrl) return;
        const base64 = dataUrl.split(',')[1];
        if (!base64) return;
        outputs.push({ filename, hash_sha256: await generateDataHash(base64) });
        zip.file(filename, base64, { base64: true });
      };

      await addJsonToZip('quantitative_report_with_ids.json', quantWithIds);

      if (isModern) {
        // The complete worker output: samples, baselines, matches, comparison.
        await addJsonToZip('gcms_results.json', rawResults);
        await addPng('chromatogram_plot.png', await chromatogramRef.current?.toImage());
      } else {
        await addJsonToZip('top_spectra_data.json', rawResults?.top_spectra_data);
        await addJsonToZip('alignment_data.json', rawResults?.retention_time_deviation);
        await addJsonToZip('chromatograms_aligned.json', rawResults?.chromatograms_after_alignment);
        await addPng('chromatogram_plot.png', await legacyChromatogramRef.current?.exportPlotImage());
        if (msPlotRef.current && Array.isArray(rawResults?.top_spectra_data) && rawResults.top_spectra_data.length > 0) {
          const imageList = await msPlotRef.current.exportAllSpectraAsImages();
          const spectraFolder = zip.folder('mass_spectra_plots');
          for (const image of imageList) {
            outputs.push({
              filename: `mass_spectra_plots/${image.filename}`,
              hash_sha256: await generateDataHash(image.base64),
            });
            spectraFolder?.file(image.filename, image.base64, { base64: true });
          }
        }
      }

      if (outputs.length === 0) throw new Error('No output data available.');

      const fullMetadata = {
        ...localMetadata,
        timestamp_utc: new Date().toISOString(),
        outputs,
      };
      zip.file('metadata.json', JSON.stringify(fullMetadata, null, 2));

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(zipBlob);
      link.download = 'KintaGen_GCMS_Result.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(link.href);
    } catch (error) {
      console.error('ZIP Error:', error);
      alert('Failed to generate download. Check console.');
    }
  };

  return (
    <div className="my-8 space-y-8">
      {!hasAnyResults ? (
        <div className="rounded-lg border border-gray-700 bg-gray-800 p-4 text-gray-400">
          No result data is available for this job.
        </div>
      ) : results ? (
        <GcmsResultsView results={results} chromatogramRef={chromatogramRef} />
      ) : (
        <div className="min-w-0 rounded-lg border border-gray-700 bg-gray-800 p-3 sm:p-6">
          <h2 className="mb-4 text-xl sm:text-2xl font-bold text-white">GC-MS Analysis Results</h2>
          <LegacyGcmsResults
            results={rawResults}
            chromatogramPlotRef={legacyChromatogramRef}
            msPlotRef={msPlotRef}
          />
        </div>
      )}

      {showDataPanels && (
        <>
          {secureDataInfo && <SecureDataDisplay secureDataInfo={secureDataInfo} />}

          <ProvenanceAndDownload
            job={job as DisplayJob}
            metadata={metadata}
            onDownload={handleDownload}
            showDownloadForNonDemo
          />
        </>
      )}
    </div>
  );
};
