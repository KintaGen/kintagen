import React, { useState, useEffect } from 'react';
import { Helmet } from 'react-helmet-async';
import { usePageTitle } from '../hooks/usePageTitle';
import { XCircleIcon } from '@heroicons/react/24/solid';
import JSZip from 'jszip';
import { upload } from '@vercel/blob/client';

// --- Custom Hooks & Utils ---
import { useNostr } from '../contexts/NostrContext';
import { useOwnedNftProjects } from '../flow/kintagen-nft';
import { useLighthouse } from '../hooks/useLighthouse';
import { useSecureLog } from '../hooks/useSecureLog';
import { useAnalysisJobs } from '../hooks/useAnalysisJobs';
import { useTransactionLifecycle } from '../hooks/useTransactionLifecycle';
import { fetchAndUnzipIpfsArtifact, readZipJson } from '../utils/ipfsHelpers';
import { SecureModeBanner } from '../components/SecureModeBanner';
import PageHeader from '../components/PageHeader';
import InfoPopover from '../components/InfoPopover';
import { generateDataHash } from '../utils/hash';

// --- Flow & Services ---
import { useFlowCurrentUser, useFlowConfig, TransactionDialog } from '@onflow/react-sdk';
import { getAddToLogTransaction } from '../flow/cadence';
import { type DisplayJob, DEMO_PROJECT_ID, type Job } from '../types';

// --- Components ---
import { GcmsAnalysisSetupPanel, noiseIsValid, NOISE_MAX, NOISE_MIN } from '../components/analysis/xcms/GcmsAnalysisSetupPanel';
import { GcmsAnalysisResultsDisplay } from '../components/analysis/xcms/GcmsAnalysisResultsDisplay';
import {
  MAX_GCMS_FILES,
  groupsAreValid,
  groupsToSend,
  labelsAreValid,
  uploadName,
  type GcmsRun,
} from '../components/analysis/xcms/gcmsRuns';
import { AnalysisJobsList } from '../components/analysis/AnalysisJobsList';

/** SHA-256 of the input: the hash of the per-file hashes, in run order (as before). */
async function hashRuns(runs: GcmsRun[]): Promise<string> {
  let combined = '';
  for (const run of runs) combined += await generateDataHash(await run.file.arrayBuffer() as any);
  return generateDataHash(combined);
}

function jobLabelFor(runs: GcmsRun[], groups: string[] | null): string {
  if (runs.length === 1) return `GC-MS analysis of ${runs[0].label}`;
  const groupCount = groups ? new Set(groups).size : 0;
  return `GC-MS comparison (${runs.length} runs${groupCount > 1 ? `, ${groupCount} groups` : ''})`;
}

const GCMSAnalysisPage: React.FC = () => {
  usePageTitle('GC-MS Feature Analysis - KintaGen');

  // 1. Data Contexts
  const { projects, isLoading: isLoadingProjects, error: projectsError, refetchProjects } = useOwnedNftProjects();
  const { uploadFile, error: uploadError } = useLighthouse();
  const { user } = useFlowCurrentUser();
  const flowConfig = useFlowConfig();
  const { connectWithFlow } = useNostr();

  // 2. Local State
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [pageError, setPageError] = useState<string | null>(null);
  const [viewedJob, setViewedJob] = useState<DisplayJob | null>(null);

  // The runs: file, label (sample name in the results) and group (same group = replicates).
  const [runs, setRuns] = useState<GcmsRun[]>([]);
  // Worker settings (noise threshold in % of max TIC; library identification on/off)
  const [noiseThreshold, setNoiseThreshold] = useState<string>('2.5');
  const [identify, setIdentify] = useState<boolean>(true);

  // 3. Status Flags
  const [isAnalysisRunning, setIsAnalysisRunning] = useState(false);
  const [isLogging, setIsLogging] = useState(false);
  const [isFetchingLog, setIsFetchingLog] = useState(false);
  const [jobIdBeingLogged, setJobIdBeingLogged] = useState<string | null>(null);

  // 4. Custom Hooks

  // A. Job Polling & Display List
  const { displayJobs, setJobs } = useAnalysisJobs('gcms', 'GC-MS analysis', selectedProjectId);

  // B. Transaction Lifecycle
  const {
    executeTransaction, isTxPending, dialogTxId,
    isDialogOpen, setIsDialogOpen, txError, setTxError
  } = useTransactionLifecycle(() => {
    setIsLogging(false);
    setJobIdBeingLogged(null);
  });

  // C. Secure Log Logic
  const { includeSecureData, setIncludeSecureData, processSecureLog, hasNostrIdentity } =
    useSecureLog(runs.length > 0);

  // --- Auto Logging Effects ---
  const [autoLogJobId, setAutoLogJobId] = useState<string | null>(null);

  useEffect(() => {
    if (autoLogJobId && hasNostrIdentity && !jobIdBeingLogged && !isLogging) {
      const jobToLog = displayJobs.find(j => j.id === autoLogJobId);
      if (jobToLog) {
        handleViewAndLogResults(jobToLog);
      }
      setAutoLogJobId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLogJobId, hasNostrIdentity, displayJobs, jobIdBeingLogged, isLogging]);

  // --- Handlers ---

  const handleRunAnalysis = async () => {
    if (runs.length === 0) { setPageError("Add at least one mzML file to analyse."); return; }
    if (runs.length > MAX_GCMS_FILES) { setPageError(`Analyse at most ${MAX_GCMS_FILES} runs at once.`); return; }
    if (!labelsAreValid(runs)) { setPageError("Give every run its own, non-empty label."); return; }
    if (!groupsAreValid(runs)) { setPageError("Give every run a group, or none of them."); return; }
    if (!noiseIsValid(noiseThreshold)) {
      setPageError(`The noise threshold must be between ${NOISE_MIN} and ${NOISE_MAX} (% of the largest signal).`);
      return;
    }
    const noisePercent = Number.parseFloat(noiseThreshold);
    const groups = runs.length > 1 ? groupsToSend(runs.map((r) => r.group), runs.length) : null;

    setPageError(null);
    setViewedJob(null);
    setIsAnalysisRunning(true);
    const tempId = `temp_job_${Date.now()}`;

    try {
      const inputDataHash = await hashRuns(runs);
      const jobLabel = jobLabelFor(runs, groups);

      const newJob: Job = { id: tempId, kind: 'gcms', label: jobLabel, projectId: selectedProjectId || DEMO_PROJECT_ID, createdAt: Date.now(), state: 'waiting', inputDataHash: inputDataHash };
      setJobs(prev => [newJob, ...prev]);

      // Each run is uploaded under its label, which the worker uses as the sample name.
      // (.mzML.gz would otherwise get a gzip content type the upload token does not allow.)
      const names = await Promise.all(runs.map(uploadName));
      const uploadResults = await Promise.all(runs.map((run, i) =>
        upload(names[i], run.file, {
          access: 'public',
          handleUploadUrl: '/api/jobs/upload-token',
          contentType: 'application/octet-stream',
        })
      ));

      const response = await fetch('/api/jobs/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileUrl: uploadResults.map(r => r.url).join(','),
          originalFilename: names.join(','),
          analysisType: 'xcms',
          inputDataHash: inputDataHash,
          noiseThresholdPercent: noisePercent,
          identify,
          ...(groups ? { groups } : {}),
        })
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Failed to create job on the server.');
      setJobs(prevJobs => prevJobs.map(j => j.id === tempId ? { ...j, id: result.jobId, state: 'processing' } : j));

    } catch (e: any) {
      setJobs(prevJobs => prevJobs.map(j => (j.id === tempId ? { ...j, state: 'failed', failedReason: e.message } : j)));
      setPageError(`Analysis failed: ${e.message}`);
    } finally {
      setIsAnalysisRunning(false);
    }
  };

  const handleViewAndLogResults = async (job: DisplayJob) => {
    setPageError(null); setTxError(null); setViewedJob(null);

    // CASE 1: View Logged Job
    if (job.state === 'logged') {
      setIsFetchingLog(true); setJobIdBeingLogged(job.id);
      try {
        const zip = await fetchAndUnzipIpfsArtifact(job.logData!.ipfsHash);

        // Metadata
        const metadata = await readZipJson(zip, "metadata.json");
        const secureDataInfo = metadata?.secure_data || null;

        // Results
        const [
          quantitative_report, top_spectra_data, raw_chromatogram_data,
          smoothed_chromatogram_data, integrated_peaks_details, library_matches,
          fullResults
        ] = await Promise.all([
          readZipJson(zip, "quantitative_report.json"),
          readZipJson(zip, "top_spectra_data.json"),
          readZipJson(zip, "raw_chromatogram.json"),
          readZipJson(zip, "smoothed_chromatogram.json"),
          readZipJson(zip, "integrated_peaks.json"),
          readZipJson(zip, "library_matches.json"),
          // Full worker output (logged since the Python worker); older artifacts lack it.
          readZipJson(zip, "gcms_results.json").catch(() => undefined)
        ]);

        const reducedResults = {
          quantitative_report, top_spectra_data, raw_chromatogram_data,
          smoothed_chromatogram_data, integrated_peaks_details, library_matches
        };
        const results = fullResults && typeof fullResults === 'object' && !Array.isArray(fullResults)
          ? { ...reducedResults, ...fullResults }
          : reducedResults;

        setViewedJob({
          ...job,
          metadata,
          returnvalue: {
            results,
            status: 'success',
            secureDataInfo
          }
        });
      } catch (error: any) {
        setPageError(`Failed to load on-chain data: ${error.message}`);
      } finally {
        setIsFetchingLog(false); setJobIdBeingLogged(null);
      }
      return;
    }

    // CASE 2: Log Completed Job
    if (job.state === 'completed') {

      // 2A. Demo Project
      if (job.projectId === DEMO_PROJECT_ID) {
        setViewedJob(job);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      // 2B. Real Project
      if (job.projectId !== DEMO_PROJECT_ID && user?.addr) {
        if (!hasNostrIdentity) {
          setAutoLogJobId(job.id);
          connectWithFlow().catch(console.error);
          return;
        }
        setIsLogging(true); setJobIdBeingLogged(job.id);
        try {
          const project = projects.find(p => p.id === job.projectId);
          if (!project) throw new Error("Project not found.");

          const results = job.returnvalue.results;
          const inputHash = job.inputDataHash!;

          // 1. Secure Data Process
          let secureDataMeta = null;
          if (includeSecureData && runs.length > 0) {
            // Re-calculate composite hash to verify files haven't changed
            const currentHash = await hashRuns(runs);

            if (currentHash === inputHash) {
              // For GC-MS, we might have multiple files. 
              // Zip them into a single archive before encryption.
              const rawDataZip = new JSZip();
              const names = await Promise.all(runs.map(uploadName));
              runs.forEach((r, i) => rawDataZip.file(names[i], r.file));
              const zipBlob = await rawDataZip.generateAsync({ type: 'blob' });
              const zipBuffer = await zipBlob.arrayBuffer();

              secureDataMeta = await processSecureLog(
                zipBuffer,
                inputHash,
                { name: project.name, nft_id: project.nft_id },
                'gcms'
              );

              if (!secureDataMeta) { // Cancelled
                setIsLogging(false); setJobIdBeingLogged(null); return;
              }
            } else {
              console.warn("Hash mismatch. Files changed since analysis run?");
            }
          }

          // 2. IPFS Artifact
          const outputs = [];
          const addAndHash = async (filename: string, content: any) => {
            if (content) {
              const contentString = JSON.stringify(content);
              const hash = await generateDataHash(contentString);
              outputs.push({ filename, hash_sha256: hash });
            }
          };

          await addAndHash("quantitative_report.json", results.quantitative_report);
          await addAndHash("top_spectra_data.json", results.top_spectra_data);
          await addAndHash("raw_chromatogram.json", results.raw_chromatogram_data);
          await addAndHash("smoothed_chromatogram.json", results.smoothed_chromatogram_data);
          await addAndHash("integrated_peaks.json", results.integrated_peaks_details);
          await addAndHash("library_matches.json", results.library_matches);
          // The complete worker output (samples, baselines, matches, comparison) for the full view.
          await addAndHash("gcms_results.json", results);

          const metadata = {
            schema_version: "1.1.0",
            analysis_agent: "KintaGen GC-MS Agent v2.0 (Python worker)",
            timestamp_utc: new Date().toISOString(),
            input_data_hash_sha256: inputHash,
            secure_data: secureDataMeta,
            outputs: outputs
          };

          const zip = new JSZip();
          const addJsonToZip = (name: string, data: any) => data && zip.file(name, JSON.stringify(data, null, 2));

          zip.file("metadata.json", JSON.stringify(metadata, null, 2));
          addJsonToZip("quantitative_report.json", results.quantitative_report);
          addJsonToZip("top_spectra_data.json", results.top_spectra_data);
          addJsonToZip("raw_chromatogram.json", results.raw_chromatogram_data);
          addJsonToZip("smoothed_chromatogram.json", results.smoothed_chromatogram_data);
          addJsonToZip("integrated_peaks.json", results.integrated_peaks_details);
          addJsonToZip("library_matches.json", results.library_matches);
          addJsonToZip("gcms_results.json", results);

          const zipFile = new File([await zip.generateAsync({ type: 'blob' })], `artifact.zip`);
          const cid = await uploadFile(zipFile);
          if (!cid) throw new Error(uploadError || "Failed to get CID from IPFS upload.");

          // 3. Transaction
          let desc = `Analysis results for input hash: ${inputHash}`;
          if (secureDataMeta) desc += ` | 🔒 Encrypted Data Linked`;

          const cadence = getAddToLogTransaction({ KintaGenNFT: flowConfig.addresses["KintaGenNFT"], ...flowConfig.addresses });

          executeTransaction({
            cadence,
            args: (arg, t) => [
              arg(project.nft_id, t.UInt64),
              arg("KintaGen GC-MS Agent", t.String),
              arg(job.label, t.String),
              arg(desc, t.String),
              arg(cid, t.String)
            ],
            limit: 9999
          });

        } catch (error: any) {
          setPageError(`Failed to log results: ${error.message}`);
          setIsLogging(false);
          setJobIdBeingLogged(null);
        }
      }
    }
  };

  const overallIsLogging = isLogging || isTxPending || isFetchingLog;

  return (
    <>
      <Helmet>
        <title>GC-MS Feature Analysis - KintaGen</title>
        <meta name="description" content="GC-MS peak detection, integration, library identification and sample comparison from mzML files." />
      </Helmet>
      <div className="max-w-6xl mx-auto p-4 md:p-8">
        <PageHeader
          title="GC-MS Analysis"
          subtitle="Upload one or more GC-MS runs to find, integrate and identify peaks; with 2+ runs the samples are compared, and with replicate groups tested statistically. Use Demo Mode to try it without a wallet, or pick one of your projects to log the result on-chain."
          info={
            <InfoPopover title="What happens when you run it" align="center">
              <p>Your browser computes a SHA-256 hash of the files and uploads each run to cloud storage. The job is queued (QStash) and a Python worker detects and integrates the peaks, matches their spectra against a local EI library and, with 2+ runs, aligns and compares them.</p>
              <p>Results come back to this page. Nothing is recorded until you choose to log a result to a project: then the result files go to IPFS and an entry with the input hash and IPFS address is added to the project's Flow logbook.</p>
            </InfoPopover>
          }
        />

        {/* Secure Banner */}
        <SecureModeBanner
          visible={runs.length > 0 && Boolean(selectedProjectId) && selectedProjectId !== DEMO_PROJECT_ID}
          checked={includeSecureData}
          onChange={setIncludeSecureData}
          hasIdentity={hasNostrIdentity}
          label="Secure Mode: encrypt the input runs (a ZIP of the mzML files) with your Nostr key and keep them on IPFS, so only you can open them."
        />

        <GcmsAnalysisSetupPanel
          projects={projects}
          selectedProjectId={selectedProjectId}
          onProjectChange={(id) => { setSelectedProjectId(id); setViewedJob(null); setPageError(null); }}
          onRunAnalysis={handleRunAnalysis}
          isLoadingProjects={isLoadingProjects}
          projectsError={projectsError}
          isAnalysisRunning={isAnalysisRunning}
          runs={runs}
          onRunsChange={setRuns}
          noiseThreshold={noiseThreshold}
          onNoiseThresholdChange={setNoiseThreshold}
          identify={identify}
          onIdentifyChange={setIdentify}
        />

        {(pageError || txError) && (
          <div className="bg-red-900/50 border border-red-700 text-red-200 p-4 rounded-lg my-4 flex items-start space-x-3">
            <XCircleIcon className="h-6 w-6 mt-0.5" />
            <p>{pageError || txError}</p>
          </div>
        )}

        {viewedJob && <GcmsAnalysisResultsDisplay job={viewedJob} />}

        <AnalysisJobsList
          jobs={displayJobs}
          onClearJobs={() => {
            const idToClear = selectedProjectId || DEMO_PROJECT_ID;
            setJobs(prev => prev.filter(j => j.projectId !== idToClear));
          }}
          onViewAndLogResults={handleViewAndLogResults}
          jobIdBeingLogged={jobIdBeingLogged}
          isLoggingAnyJob={overallIsLogging}
        />
      </div>

      <TransactionDialog
        open={isDialogOpen}
        onOpenChange={(isOpen) => {
          setIsDialogOpen(isOpen);
          if (!isOpen) { setIsLogging(false); setJobIdBeingLogged(null); }
        }}
        txId={dialogTxId || undefined}
        onSuccess={async () => {
          await refetchProjects();
          const justLoggedJob = displayJobs.find(j => j.id === jobIdBeingLogged);
          if (justLoggedJob) {
            setViewedJob({ ...justLoggedJob, state: 'logged', returnvalue: justLoggedJob.returnvalue });
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          setIsLogging(false);
          setJobIdBeingLogged(null);
        }}
        pendingTitle="Logging Analysis to the Chain"
        successTitle="Log Entry Confirmed!"
        successDescription="Your GC-MS analysis results have been permanently recorded."
      />
    </>
  );
};

export default GCMSAnalysisPage;
