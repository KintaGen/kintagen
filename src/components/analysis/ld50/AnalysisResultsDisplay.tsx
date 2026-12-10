import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/solid';
import JSZip from 'jszip';
import BasePlot from 'react-plotly.js';
import Plotly, { type Data, type Layout } from 'plotly.js';
import { type DisplayJob } from '../../../types';
import { generateDataHash } from '../../../utils/hash';
import { ProvenanceAndDownload } from '../ProvenanceAndDownload';
import SecureDataDisplay from '../SecureDataDisplay';
import { ipfsUrl } from '../../../utils/ipfsGateway';

type ResultsDisplayJob = Pick<
  DisplayJob,
  'projectId' | 'state' | 'returnvalue' | 'logData' | 'inputDataHash' | 'metadata'
>;

interface AnalysisResultsDisplayProps {
  job: ResultsDisplayJob;
  isLoading?: boolean;
  showDataPanels?: boolean;
}

function formatNum(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
  if (value !== 0 && (Math.abs(value) < 1e-3 || Math.abs(value) >= 1e6)) {
    return value.toExponential(2);
  }
  return String(Number(value.toPrecision(digits)));
}

export async function exportDoseResponsePlotBase64(sample: any): Promise<string | null> {
  if (!sample?.curve?.dose?.length) return null;
  const bestModelName = sample.best_model || 'probit';
  const treated = (sample.observed || []).filter((o: any) => !o.control);
  const estimate = sample.estimate;

  const traces: Data[] = [
    {
      x: sample.curve.dose,
      y: sample.curve.proportion.map((p: number) => p * 100),
      type: 'scatter',
      mode: 'lines',
      name: `${bestModelName} fit`,
      line: { color: '#2563eb', width: 2.5 },
    },
    {
      x: treated.map((o: any) => o.dose),
      y: treated.map((o: any) => o.proportion * 100),
      type: 'scatter',
      mode: 'markers',
      name: 'Observed',
      marker: { color: '#111827', size: 9, line: { color: '#2563eb', width: 2 } },
    },
  ];

  if (estimate?.dose) {
    traces.push({
      x: [estimate.dose],
      y: [50],
      type: 'scatter',
      mode: 'markers',
      name: 'LD50 / LC50',
      marker: { color: '#dc2626', size: 11, symbol: 'diamond' },
    });
  }

  const layout: Partial<Layout> = {
    title: { text: `Dose-Response Curve (${bestModelName})` },
    xaxis: {
      title: { text: sample.unit ? `Dose (${sample.unit}, log scale)` : 'Dose (log scale)' },
      type: 'log',
      showgrid: true,
      gridcolor: '#e5e7eb',
    },
    yaxis: {
      title: { text: 'Responding (%)' },
      range: [-4, 104],
      showgrid: true,
      gridcolor: '#e5e7eb',
    },
    paper_bgcolor: 'white',
    plot_bgcolor: 'white',
    margin: { l: 60, r: 20, t: 50, b: 55 },
    showlegend: true,
  };

  const hiddenDiv = document.createElement('div');
  hiddenDiv.style.position = 'absolute';
  hiddenDiv.style.left = '-9999px';
  document.body.appendChild(hiddenDiv);
  try {
    await Plotly.newPlot(hiddenDiv, traces, layout);
    const dataUrl = await Plotly.toImage(hiddenDiv, {
      format: 'png',
      width: 900,
      height: 550,
      scale: 1,
    });
    return dataUrl.split(',')[1] || null;
  } catch (err) {
    console.error('Failed to render dose-response plot image:', err);
    return null;
  } finally {
    Plotly.purge(hiddenDiv);
    document.body.removeChild(hiddenDiv);
  }
}

export const AnalysisResultsDisplay: React.FC<AnalysisResultsDisplayProps> = ({
  job,
  isLoading,
  showDataPanels = true,
}) => {
  const { logData } = job;
  const [plotUrl, setPlotUrl] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<any | null>(null);
  const [metadata, setMetadata] = useState<any | null>(null);
  const [secureDataInfo, setSecureDataInfo] = useState<any | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isFetchingFromIPFS, setIsFetchingFromIPFS] = useState(false);
  const [selectedModel, setSelectedModel] = useState<'probit' | 'logit'>('probit');
  const plotRef = useRef<BasePlot>(null);

  useEffect(() => {
    setPlotUrl(null);
    setMetrics(null);
    setMetadata(null);
    setSecureDataInfo(null);
    setFetchError(null);
    setIsFetchingFromIPFS(false);

    if (job.state === 'completed' && job.returnvalue?.status === 'success') {
      const res = job.returnvalue.results;
      setPlotUrl(res?.plot_b64 || null);
      setMetrics(res);
      const best = res?.samples?.[0]?.best_model;
      if (best === 'probit' || best === 'logit') setSelectedModel(best);
      setMetadata({
        input_data_hash_sha256: job.inputDataHash,
        analysis_agent: 'KintaGen LD50 Agent v2.0 (Python)',
      });
      return;
    }

    if (job.state === 'logged' && job.logData?.ipfsHash) {
      if (job.returnvalue?.results) {
        const res = job.returnvalue.results;
        setMetrics(res);
        setPlotUrl(res?.plot_b64 || null);
        const best = res?.samples?.[0]?.best_model;
        if (best === 'probit' || best === 'logit') setSelectedModel(best);
        const knownMetadata = job.metadata || {
          input_data_hash_sha256: job.inputDataHash,
          analysis_agent: 'KintaGen LD50 Agent v2.0',
        };
        setMetadata(knownMetadata);
        setSecureDataInfo(job.returnvalue?.secureDataInfo || knownMetadata?.secure_data || null);
        return;
      }

      const fetchAndParseZip = async () => {
        setIsFetchingFromIPFS(true);
        setFetchError(null);
        try {
          const response = await fetch(
            `${ipfsUrl(job.logData.ipfsHash)}`
          );
          if (!response.ok) throw new Error(`Failed to fetch from IPFS (status: ${response.status})`);

          const zipBlob = await response.blob();
          const zip = await JSZip.loadAsync(zipBlob);

          const metricsFile = zip.file('ld50_metrics.json');
          if (metricsFile) {
            const parsedMetrics = JSON.parse(await metricsFile.async('string'));
            setMetrics(parsedMetrics);
            const best = parsedMetrics?.samples?.[0]?.best_model;
            if (best === 'probit' || best === 'logit') setSelectedModel(best);
          } else {
            throw new Error("'ld50_metrics.json' not found in the ZIP archive.");
          }

          const plotFile = zip.file('ld50_plot.png');
          if (plotFile) {
            const plotBase64 = await plotFile.async('base64');
            setPlotUrl(`data:image/png;base64,${plotBase64}`);
          }

          const metadataFile = zip.file('metadata.json');
          if (metadataFile) {
            const parsedMetadata = JSON.parse(await metadataFile.async('string'));
            setMetadata(parsedMetadata);
            setSecureDataInfo(parsedMetadata?.secure_data || null);
          } else {
            setMetadata({
              input_data_hash_sha256: job.inputDataHash,
              analysis_agent: 'KintaGen LD50 Agent v2.0',
            });
          }
        } catch (error: any) {
          console.error('Error fetching/parsing IPFS data:', error);
          setFetchError(error.message);
        } finally {
          setIsFetchingFromIPFS(false);
        }
      };
      fetchAndParseZip();
    }
  }, [job]);

  const primarySample = metrics?.samples?.[0] || null;
  const activeModel = primarySample?.models?.[selectedModel] || primarySample?.models?.[primarySample?.best_model];

  const interactivePlot = useMemo(() => {
    if (!primarySample?.curve?.dose?.length || !activeModel || activeModel.error) {
      return null;
    }
    const treated = (primarySample.observed || []).filter((o: any) => !o.control);
    const estimate = (activeModel.effective_doses || []).find(
      (ed: any) => Math.abs(ed.level - 0.5) < 1e-9
    ) || primarySample.estimate;

    const data: Data[] = [
      {
        x: primarySample.curve.dose,
        y: primarySample.curve.proportion.map((p: number) => p * 100),
        type: 'scatter',
        mode: 'lines',
        name: `${activeModel.link} fit`,
        line: { color: '#2563eb', width: 2.5 },
        hovertemplate: '%{x:.4g} → %{y:.1f}%<extra></extra>',
      },
      {
        x: treated.map((o: any) => o.dose),
        y: treated.map((o: any) => o.proportion * 100),
        type: 'scatter',
        mode: 'markers',
        name: 'Observed',
        marker: { color: '#111827', size: 9, line: { color: '#2563eb', width: 2 } },
        error_y: {
          type: 'data',
          array: treated.map((o: any) => 100 * Math.sqrt((o.proportion * (1 - o.proportion)) / o.total)),
          color: '#6b7280',
          thickness: 1,
          width: 4,
        },
        hovertemplate: '%{x:.4g} → %{y:.1f}%<extra></extra>',
      },
    ];

    const shapes: NonNullable<Partial<Layout>['shapes']> = [];
    if (estimate?.dose) {
      shapes.push(
        {
          type: 'line',
          x0: estimate.dose,
          x1: estimate.dose,
          y0: 0,
          y1: 50,
          xref: 'x',
          yref: 'y',
          line: { color: '#dc2626', width: 1.5, dash: 'dash' },
        },
        {
          type: 'line',
          x0: primarySample.curve.dose[0],
          x1: estimate.dose,
          y0: 50,
          y1: 50,
          xref: 'x',
          yref: 'y',
          line: { color: '#dc2626', width: 1.5, dash: 'dash' },
        }
      );
      if (estimate.lower && estimate.upper) {
        shapes.push({
          type: 'rect',
          x0: estimate.lower,
          x1: estimate.upper,
          y0: 0,
          y1: 100,
          xref: 'x',
          yref: 'y',
          fillcolor: 'rgba(220,38,38,0.08)',
          line: { width: 0 },
          layer: 'below',
        });
      }
      data.push({
        x: [estimate.dose],
        y: [50],
        type: 'scatter',
        mode: 'markers',
        name: 'LD50 / LC50',
        marker: { color: '#dc2626', size: 12, symbol: 'diamond' },
        hovertemplate: 'LD50: %{x:.4g}<extra></extra>',
      });
    }

    const layout: Partial<Layout> = {
      title: { text: `Dose-Response Curve (${activeModel.link})` },
      shapes,
      xaxis: {
        title: { text: primarySample.unit ? `Dose (${primarySample.unit}, log scale)` : 'Dose (log scale)' },
        type: 'log',
        showgrid: true,
        gridcolor: '#eef1f4',
        zeroline: false,
      },
      yaxis: {
        title: { text: 'Responding (%)' },
        range: [-4, 104],
        showgrid: true,
        gridcolor: '#eef1f4',
        tickvals: [0, 25, 50, 75, 100],
      },
      showlegend: true,
      legend: { orientation: 'h', y: -0.22 },
      paper_bgcolor: 'white',
      plot_bgcolor: 'white',
      margin: { l: 60, r: 20, t: 45, b: 65 },
      hovermode: 'closest',
    };

    return { data, layout, estimate };
  }, [primarySample, activeModel]);

  const handleDownload = async () => {
    if (job.state === 'logged' && logData?.ipfsHash) {
      window.open(
        `${ipfsUrl(logData.ipfsHash)}?download=true`,
        '_blank'
      );
      return;
    }

    if (job.state === 'completed' && metrics && metadata) {
      try {
        const zip = new JSZip();
        const metricsJsonString = JSON.stringify(metrics, null, 2);
        const outputs = [
          { filename: 'ld50_metrics.json', hash_sha256: await generateDataHash(metricsJsonString) },
        ];
        zip.file('ld50_metrics.json', metricsJsonString);

        let plotBase64 = plotUrl ? plotUrl.split(',')[1] : null;
        const plotEl = (plotRef.current as any)?.el;
        if (!plotBase64 && plotEl) {
          const img = await Plotly.toImage(plotEl, {
            format: 'png',
            width: 900,
            height: 550,
            scale: 1,
          });
          plotBase64 = img.split(',')[1] || null;
        }
        if (plotBase64) {
          zip.file('ld50_plot.png', plotBase64, { base64: true });
          outputs.push({ filename: 'ld50_plot.png', hash_sha256: await generateDataHash(plotBase64) });
        }

        const downloadMetadata = {
          schema_version: '1.1.0',
          analysis_agent: metadata.analysis_agent || 'KintaGen LD50 Agent v2.0 (Python)',
          timestamp_utc: new Date().toISOString(),
          input_data_hash_sha256: metadata.input_data_hash_sha256 || job.inputDataHash || 'N/A',
          outputs,
        };
        zip.file('metadata.json', JSON.stringify(downloadMetadata, null, 2));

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
    }
  };

  if (isLoading || isFetchingFromIPFS) {
    return (
      <div className="bg-gray-800 p-8 rounded-lg shadow-lg text-center my-8">
        <ArrowPathIcon className="h-8 w-8 mx-auto animate-spin text-blue-400 mb-4" />
        <p className="text-lg text-gray-300">
          {isLoading ? 'Logging results to the blockchain...' : 'Fetching results from IPFS...'}
        </p>
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="bg-red-900/50 border border-red-700 text-red-200 p-4 rounded-lg my-8 flex items-start space-x-3">
        <ExclamationTriangleIcon className="h-6 w-6 flex-shrink-0 mt-0.5" />
        <div>
          <h3 className="font-bold">Could not load results from IPFS</h3>
          <p className="text-sm">{fetchError}</p>
        </div>
      </div>
    );
  }

  if (!metrics || (!plotUrl && !primarySample)) {
    return null;
  }

  const estimate = interactivePlot?.estimate || primarySample?.estimate;
  const ld50Value = estimate?.dose ?? metrics.ld50_estimate;
  const ciLower = estimate?.lower ?? metrics.confidence_interval_lower;
  const ciUpper = estimate?.upper ?? metrics.confidence_interval_upper;

  return (
    <div className="space-y-8 my-8">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="bg-gray-800 p-6 rounded-lg shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-gray-700 pb-3">
            <h2 className="text-xl font-semibold">Key Metrics</h2>
            {primarySample?.models && (
              <div className="flex gap-1 bg-gray-900 rounded-md p-1 text-xs">
                {(['probit', 'logit'] as const).map((link) => (
                  <button
                    key={link}
                    type="button"
                    disabled={!!primarySample.models?.[link]?.error}
                    onClick={() => setSelectedModel(link)}
                    className={`px-2.5 py-1 rounded capitalize ${
                      selectedModel === link
                        ? 'bg-blue-600 text-white font-semibold'
                        : 'text-gray-300 hover:bg-gray-800'
                    }`}
                  >
                    {link}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex justify-between items-baseline">
              <span className="text-gray-400">LD50 / LC50 Estimate:</span>
              <span className="font-mono text-lg text-white">
                {formatNum(ld50Value)}
                {primarySample?.unit ? ` ${primarySample.unit}` : ''}
              </span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-gray-400">95% Confidence Interval:</span>
              <span className="font-mono text-white">
                {ciLower != null && ciUpper != null
                  ? `${formatNum(ciLower)} – ${formatNum(ciUpper)}`
                  : 'Unbounded'}
              </span>
            </div>
            {metrics.standard_error != null && (
              <div className="flex justify-between items-baseline">
                <span className="text-gray-400">Standard Error:</span>
                <span className="font-mono text-white">{formatNum(metrics.standard_error)}</span>
              </div>
            )}
            {activeModel && (
              <>
                <div className="flex justify-between items-baseline">
                  <span className="text-gray-400">Slope (± SE):</span>
                  <span className="font-mono text-white">
                    {formatNum(activeModel.slope)} ± {formatNum(activeModel.slope_se)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline">
                  <span className="text-gray-400">Goodness-of-fit p:</span>
                  <span className="font-mono text-white">
                    {activeModel.goodness_of_fit_p != null
                      ? activeModel.goodness_of_fit_p.toFixed(4)
                      : 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between items-baseline">
                  <span className="text-gray-400">Abbott Control Correction:</span>
                  <span className="text-white">
                    {primarySample?.control?.abbott_applied ? 'Applied' : 'Not needed'}
                  </span>
                </div>
              </>
            )}
          </div>

          {primarySample?.warnings?.length > 0 && (
            <div className="bg-amber-950/50 border border-amber-700/60 rounded-md p-3 text-xs text-amber-200 space-y-1">
              {primarySample.warnings.map((w: string, i: number) => (
                <p key={i}>• {w}</p>
              ))}
            </div>
          )}
        </div>

        <div className="bg-gray-800 p-6 rounded-lg shadow-lg flex flex-col justify-center min-h-[340px]">
          <h2 className="text-xl font-semibold mb-4 text-center">Dose-Response Plot</h2>
          {interactivePlot ? (
            <div className="bg-white rounded-lg p-2">
              <BasePlot
                ref={plotRef}
                data={interactivePlot.data}
                layout={interactivePlot.layout}
                config={{ responsive: true, displaylogo: false }}
                style={{ width: '100%', height: 340 }}
              />
            </div>
          ) : plotUrl ? (
            <img src={plotUrl} alt="LD50 Dose-Response Curve" className="w-full h-auto rounded-lg bg-white p-1" />
          ) : null}
        </div>
      </div>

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
