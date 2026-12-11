import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowPathIcon, ExclamationTriangleIcon } from '@heroicons/react/24/solid';
import JSZip from 'jszip';
import Plotly from 'plotly.js';
import { type DisplayJob } from '../../../types';
import { isModernDoseResponse, type DoseResponseResults, type DoseResponseSample } from '../../../types/doseresponse';
import { generateDataHash } from '../../../utils/hash';
import { ProvenanceAndDownload } from '../ProvenanceAndDownload';
import SecureDataDisplay from '../SecureDataDisplay';
import { ipfsUrl } from '../../../utils/ipfsGateway';
import { type PlotlyChartHandle } from '../gcms/PlotlyChart';
import { DoseResponseView } from './DoseResponseView';
import { LegacyLd50Results, pngDataUrl } from './LegacyLd50Results';
import { overlayFigure } from './doseResponseFigures';

type ResultsDisplayJob = Pick<
  DisplayJob,
  'projectId' | 'state' | 'returnvalue' | 'logData' | 'inputDataHash' | 'metadata'
>;

interface AnalysisResultsDisplayProps {
  job: ResultsDisplayJob;
  isLoading?: boolean;
  showDataPanels?: boolean;
}

export const LD50_AGENT_NAME = 'KintaGen LD50 Agent v2.1 (Python worker)';

/** The results object, whether it arrived as `results` or wrapped once more in `{ results }`. */
export function unwrapLd50Results(value: unknown): Record<string, any> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, any>;
  if (!Array.isArray(v.samples) && v.results && typeof v.results === 'object' && !Array.isArray(v.results)) {
    return { ...v.results, ...(v.plot_b64 && !v.results.plot_b64 ? { plot_b64: v.plot_b64 } : {}) };
  }
  return v;
}

/**
 * PNG (base64, no prefix) of every fitted curve, drawn off-screen: used when a result is logged
 * without the view on screen. Accepts the whole results object or a single sample (older callers).
 */
export async function exportDoseResponsePlotBase64(
  input: DoseResponseResults | DoseResponseSample | null | undefined
): Promise<string | null> {
  if (!input) return null;
  const samples: DoseResponseSample[] = Array.isArray((input as DoseResponseResults).samples)
    ? (input as DoseResponseResults).samples
    : [input as DoseResponseSample];
  if (!samples.length || !samples.every((s) => s?.curve?.dose?.length)) return null;
  const { data, layout } = overlayFigure(samples, {
    prefix: (input as DoseResponseResults).statistics?.effect_prefix,
  });

  const hiddenDiv = document.createElement('div');
  hiddenDiv.style.position = 'absolute';
  hiddenDiv.style.left = '-9999px';
  hiddenDiv.style.width = '1000px';
  hiddenDiv.style.height = '600px';
  document.body.appendChild(hiddenDiv);
  try {
    await Plotly.newPlot(hiddenDiv, data, {
      ...layout,
      font: { family: 'Inter, Arial, sans-serif', color: '#1f2937', size: 12 },
    });
    const dataUrl = await Plotly.toImage(hiddenDiv, { format: 'png', width: 1000, height: 600, scale: 1 });
    return dataUrl.split(',')[1] || null;
  } catch (err) {
    console.error('Failed to render dose-response plot image:', err);
    return null;
  } finally {
    Plotly.purge(hiddenDiv);
    document.body.removeChild(hiddenDiv);
  }
}

/** Results files of a logged LD50 artifact: the full worker output, or the older metrics + PNG. */
export async function readLd50Artifact(zip: JSZip): Promise<{ results: Record<string, any> | null; metadata: any }> {
  const readJson = async (name: string) => {
    const file = zip.file(name);
    if (!file) return undefined;
    try {
      return JSON.parse(await file.async('string'));
    } catch {
      return undefined;
    }
  };
  const [full, metrics, metadata] = await Promise.all([
    readJson('ld50_results.json'),
    readJson('ld50_metrics.json'),
    readJson('metadata.json'),
  ]);
  const plotFile = zip.file('ld50_plot.png');
  const plot = plotFile ? `data:image/png;base64,${await plotFile.async('base64')}` : null;
  const base = unwrapLd50Results(full) ?? unwrapLd50Results(metrics);
  if (!base && !plot) return { results: null, metadata };
  return { results: { ...(base ?? {}), ...(plot && !base?.plot_b64 ? { plot_b64: plot } : {}) }, metadata };
}

export const AnalysisResultsDisplay: React.FC<AnalysisResultsDisplayProps> = ({
  job,
  isLoading,
  showDataPanels = true,
}) => {
  const { logData } = job;
  const [fetched, setFetched] = useState<{ results: Record<string, any> | null; metadata: any } | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isFetchingFromIPFS, setIsFetchingFromIPFS] = useState(false);
  const chartRef = useRef<PlotlyChartHandle>(null);

  const given = useMemo(() => unwrapLd50Results(job.returnvalue?.results), [job.returnvalue]);

  // A logged job opened without its results: read them from the IPFS artifact.
  useEffect(() => {
    setFetched(null);
    setFetchError(null);
    if (job.state !== 'logged' || given || !job.logData?.ipfsHash) return;
    let active = true;
    (async () => {
      setIsFetchingFromIPFS(true);
      try {
        const response = await fetch(ipfsUrl(job.logData.ipfsHash));
        if (!response.ok) throw new Error(`Failed to fetch from IPFS (status: ${response.status})`);
        const zip = await JSZip.loadAsync(await response.blob());
        const artifact = await readLd50Artifact(zip);
        if (!artifact.results) throw new Error('No LD50 results were found in the artifact.');
        if (active) setFetched(artifact);
      } catch (error: any) {
        console.error('Error fetching/parsing IPFS data:', error);
        if (active) setFetchError(error?.message ?? String(error));
      } finally {
        if (active) setIsFetchingFromIPFS(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [job, given]);

  const results = given ?? fetched?.results ?? null;
  const isModern = useMemo(() => isModernDoseResponse(results), [results]);
  const metadata = job.metadata || fetched?.metadata || (job.inputDataHash
    ? { input_data_hash_sha256: job.inputDataHash, analysis_agent: isModern ? LD50_AGENT_NAME : 'KintaGen LD50 Agent' }
    : null);
  const secureDataInfo = job.returnvalue?.secureDataInfo || metadata?.secure_data || null;

  const handleDownload = async () => {
    if (job.state === 'logged' && logData?.ipfsHash) {
      window.open(`${ipfsUrl(logData.ipfsHash)}?download=true`, '_blank');
      return;
    }
    if (!results) return;
    try {
      const zip = new JSZip();
      const outputs: { filename: string; hash_sha256: string }[] = [];
      const { plot_b64: storedPlot, ...withoutPlot } = results;
      const json = JSON.stringify(withoutPlot, null, 2);
      if (isModern) {
        zip.file('ld50_results.json', json);
        outputs.push({ filename: 'ld50_results.json', hash_sha256: await generateDataHash(json) });
      } else {
        zip.file('ld50_metrics.json', json);
        outputs.push({ filename: 'ld50_metrics.json', hash_sha256: await generateDataHash(json) });
      }
      let plotBase64 = pngDataUrl(storedPlot)?.split(',')[1] ?? null;
      if (!plotBase64 && isModern) {
        plotBase64 = (await chartRef.current?.toImage({ width: 1000, height: 600 }))?.split(',')[1] ?? null;
      }
      if (plotBase64) {
        zip.file('ld50_plot.png', plotBase64, { base64: true });
        outputs.push({ filename: 'ld50_plot.png', hash_sha256: await generateDataHash(plotBase64) });
      }
      zip.file('metadata.json', JSON.stringify({
        schema_version: '1.2.0',
        analysis_agent: metadata?.analysis_agent || LD50_AGENT_NAME,
        timestamp_utc: new Date().toISOString(),
        input_data_hash_sha256: metadata?.input_data_hash_sha256 || job.inputDataHash || 'N/A',
        outputs,
      }, null, 2));
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(zipBlob);
      link.download = `KintaGen_LD50_Artifact_${new Date().toISOString().split('T')[0]}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(link.href);
    } catch (error) {
      console.error('Failed to create or download ZIP file:', error);
    }
  };

  if (isLoading || isFetchingFromIPFS) {
    return (
      <div className="my-8 rounded-lg bg-gray-800 p-8 text-center shadow-lg">
        <ArrowPathIcon className="mx-auto mb-4 h-8 w-8 animate-spin text-blue-400" />
        <p className="text-lg text-gray-300">
          {isLoading ? 'Logging results to the blockchain...' : 'Fetching results from IPFS...'}
        </p>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="my-8 flex items-start space-x-3 rounded-lg border border-red-700 bg-red-900/50 p-4 text-red-200">
        <ExclamationTriangleIcon className="mt-0.5 h-6 w-6 flex-shrink-0" />
        <div>
          <h3 className="font-bold">Could not load results from IPFS</h3>
          <p className="text-sm">{fetchError}</p>
        </div>
      </div>
    );
  }

  if (!results) return null;

  return (
    <div className="my-8 space-y-8">
      {isModern ? (
        <DoseResponseView results={results as DoseResponseResults} chartRef={chartRef} />
      ) : (
        <LegacyLd50Results results={results} />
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
