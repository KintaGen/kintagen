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
import { fetchAndUnzipIpfsArtifact } from '../utils/ipfsHelpers';
import { SecureModeBanner } from '../components/SecureModeBanner';
import PageHeader from '../components/PageHeader';
import InfoPopover from '../components/InfoPopover';
import { generateDataHash } from '../utils/hash';

// --- Flow & Services ---
import { useFlowCurrentUser, useFlowConfig, TransactionDialog } from '@onflow/react-sdk';
import { getAddToLogTransaction } from '../flow/cadence';
import { type DisplayJob, DEMO_PROJECT_ID, type Job } from '../types';

// --- Components ---
import { AnalysisSetupPanel } from '../components/analysis/ld50/AnalysisSetupPanel';
import {
    AnalysisResultsDisplay,
    exportDoseResponsePlotBase64,
    readLd50Artifact,
    unwrapLd50Results,
    LD50_AGENT_NAME,
} from '../components/analysis/ld50/AnalysisResultsDisplay';
import { type Ld50Dataset } from '../components/analysis/ld50/DataInput';
import { isModernDoseResponse } from '../types/doseresponse';
import { AnalysisJobsList } from '../components/analysis/AnalysisJobsList';

/** A file name safe for the comma-joined job fields: no commas or path separators, .csv extension. */
function uploadName(dataset: Ld50Dataset, index: number): string {
    const base = dataset.fileName.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[,/\\]+/g, ' ').trim();
    return `${base || `curve_${index + 1}`}.csv`;
}

/** SHA-256 of the input: the CSV itself for one file, the hash of the per-file hashes for several. */
async function hashDatasets(datasets: Ld50Dataset[]): Promise<string> {
    if (datasets.length === 1) return generateDataHash(datasets[0].csv);
    let combined = '';
    for (const d of datasets) combined += await generateDataHash(d.csv);
    return generateDataHash(combined);
}

function jobLabelFor(datasets: Ld50Dataset[], hash: string): string {
    if (datasets.length === 1) return `LD50 analysis of ${datasets[0].label} (${hash.substring(0, 8)})`;
    const names = datasets.map(d => d.label).join(' vs ');
    const short = names.length > 70 ? `${names.slice(0, 67)}...` : names;
    return `LD50 comparison: ${short} (${hash.substring(0, 8)})`;
}

const LD50AnalysisPage: React.FC = () => {
    usePageTitle('LD50 Dose-Response Analysis - KintaGen');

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
    const [datasets, setDatasets] = useState<Ld50Dataset[]>([]);

    // 3. Status Flags
    const [isAnalysisRunning, setIsAnalysisRunning] = useState(false);
    const [isLogging, setIsLogging] = useState(false);
    const [isFetchingLog, setIsFetchingLog] = useState(false);
    const [jobIdBeingLogged, setJobIdBeingLogged] = useState<string | null>(null);

    // 4. Custom Hooks (Refactored Logic)
    const { displayJobs, setJobs } = useAnalysisJobs('ld50', 'LD50 Analysis', selectedProjectId);

    const {
        executeTransaction, isTxPending, dialogTxId,
        isDialogOpen, setIsDialogOpen, txError, setTxError
    } = useTransactionLifecycle(() => {
        setIsLogging(false);
        setJobIdBeingLogged(null);
    });

    const { includeSecureData, setIncludeSecureData, processSecureLog, hasNostrIdentity } =
        useSecureLog(datasets.length > 0);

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
        if (datasets.length === 0) { setPageError('Add at least one dose-response file.'); return; }
        setPageError(null);
        setViewedJob(null);
        setIsAnalysisRunning(true);
        const inputDataHash = await hashDatasets(datasets);
        const jobLabel = jobLabelFor(datasets, inputDataHash);
        const tempId = `temp_job_${Date.now()}`;

        const newJob: Job = { id: tempId, kind: 'ld50', label: jobLabel, projectId: selectedProjectId || DEMO_PROJECT_ID, createdAt: Date.now(), state: 'waiting', inputDataHash: inputDataHash };
        setJobs(prev => [newJob, ...prev]);

        try {
            const names = datasets.map(uploadName);
            const blobs = await Promise.all(datasets.map((d, i) => {
                const file = new File([d.csv], names[i], { type: 'text/csv' });
                return upload(file.name, file, {
                    access: 'public',
                    handleUploadUrl: '/api/jobs/upload-token',
                    contentType: 'application/octet-stream',
                });
            }));
            const response = await fetch('/api/jobs/create', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    fileUrl: blobs.map(b => b.url).join(','),
                    originalFilename: names.join(','),
                    analysisType: 'drc',
                    inputDataHash,
                    // One label per file: the name of each curve in the results and the comparison.
                    groups: datasets.map(d => d.label.trim()),
                }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || 'Failed to create job on the server.');
            setJobs(prevJobs => prevJobs.map(j => j.id === tempId ? { ...j, id: result.jobId, state: 'processing' } : j));
        } catch (e: any) {
            setJobs(prevJobs => prevJobs.map(j => j.id === tempId ? { ...j, state: 'failed', failedReason: e.message } : j));
            setPageError(`Failed to start analysis: ${e.message}`);
        } finally {
            setIsAnalysisRunning(false);
        }
    };

    const handleViewAndLogResults = async (job: DisplayJob) => {
        setPageError(null); setTxError(null); setViewedJob(null);

        // CASE 1: View Logged Job (On-Chain)
        if (job.state === 'logged') {
            setIsFetchingLog(true); setJobIdBeingLogged(job.id);
            try {
                const zip = await fetchAndUnzipIpfsArtifact(job.logData!.ipfsHash);
                // New artifacts hold the full worker output (ld50_results.json); older ones a
                // metrics file and a PNG. Either is shown.
                const { results, metadata } = await readLd50Artifact(zip);
                if (!results) throw new Error("The artifact has no LD50 results.");
                const secureDataInfo = metadata?.secure_data || null;

                setViewedJob({
                    ...job,
                    metadata,
                    returnvalue: {
                        results,
                        status: 'success',
                        secureDataInfo
                    }
                });
            } catch (e: any) {
                setPageError(`Failed to load log: ${e.message}`);
            } finally {
                setIsFetchingLog(false); setJobIdBeingLogged(null);
            }
            return;
        }

        // CASE 2: Handle Completed Local Jobs
        if (job.state === 'completed') {

            // --- 2A: DEMO PROJECT (Fix: Restore this block) ---
            if (job.projectId === DEMO_PROJECT_ID) {
                setViewedJob(job);
                window.scrollTo({ top: 0, behavior: 'smooth' });
                return;
            }

            // --- 2B: REAL PROJECT -> Log to Chain ---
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

                    const inputHash = job.inputDataHash!;
                    const fullResults = unwrapLd50Results(job.returnvalue?.results);
                    if (!fullResults) throw new Error("This job has no results to log.");
                    const { plot_b64: storedPlot, ...rawMetrics } = fullResults;
                    // A server-drawn PNG (old R worker) or the curves drawn here.
                    let plotBase64: string | null = typeof storedPlot === 'string'
                        ? (storedPlot.split(',')[1] || storedPlot)
                        : null;
                    if (!plotBase64 && isModernDoseResponse(rawMetrics)) {
                        plotBase64 = await exportDoseResponsePlotBase64(rawMetrics);
                    }

                    // 1. Secure Data Process (Using Hook)
                    let secureDataMeta = null;
                    if (includeSecureData && datasets.length > 0) {
                        const currentHash = await hashDatasets(datasets);

                        if (currentHash === inputHash) {
                            // One file: the CSV itself; several: a ZIP of the CSVs, named by label.
                            let rawData: ArrayBuffer;
                            if (datasets.length === 1) {
                                rawData = new TextEncoder().encode(datasets[0].csv).buffer as ArrayBuffer;
                            } else {
                                const rawZip = new JSZip();
                                datasets.forEach((d, i) => rawZip.file(`${i + 1}_${d.label.replace(/[\\/:*?"<>|,]+/g, ' ').trim()}.csv`, d.csv));
                                rawData = await (await rawZip.generateAsync({ type: 'blob' })).arrayBuffer();
                            }
                            secureDataMeta = await processSecureLog(
                                rawData,
                                inputHash,
                                { name: project.name, nft_id: project.nft_id },
                                'ld50'
                            );
                            if (!secureDataMeta) { // Cancelled
                                setIsLogging(false); setJobIdBeingLogged(null); return;
                            }
                        }
                    }

                    // 2. Create IPFS Artifact: the complete worker output (every file, LD10/50/90,
                    // the curve comparison) plus a small metrics file older readers understand.
                    const isModern = isModernDoseResponse(rawMetrics);
                    const fullJsonString = JSON.stringify(rawMetrics, null, 2);
                    const metricsJsonString = isModern
                        ? JSON.stringify({
                            ld50_estimate: rawMetrics.ld50_estimate ?? null,
                            confidence_interval_lower: rawMetrics.confidence_interval_lower ?? null,
                            confidence_interval_upper: rawMetrics.confidence_interval_upper ?? null,
                            best_model: rawMetrics.best_model ?? null,
                            slope: rawMetrics.slope ?? null,
                            unit: rawMetrics.unit ?? null,
                            summary: rawMetrics.summary ?? null,
                            verdict: rawMetrics.comparison?.verdict?.text ?? null,
                        }, null, 2)
                        : fullJsonString;
                    const outputs = [
                        { filename: "ld50_metrics.json", hash_sha256: await generateDataHash(metricsJsonString) }
                    ];
                    if (isModern) {
                        outputs.push({ filename: "ld50_results.json", hash_sha256: await generateDataHash(fullJsonString) });
                    }
                    if (plotBase64) {
                        outputs.unshift({ filename: "ld50_plot.png", hash_sha256: await generateDataHash(plotBase64) });
                    }
                    const metadata = {
                        schema_version: "1.2.0",
                        analysis_agent: LD50_AGENT_NAME,
                        timestamp_utc: new Date().toISOString(),
                        input_data_hash_sha256: inputHash,
                        secure_data: secureDataMeta,
                        outputs
                    };

                    const zip = new JSZip();
                    zip.file("metadata.json", JSON.stringify(metadata, null, 2));
                    if (plotBase64) {
                        zip.file("ld50_plot.png", plotBase64, { base64: true });
                    }
                    zip.file("ld50_metrics.json", metricsJsonString);
                    if (isModern) zip.file("ld50_results.json", fullJsonString);

                    const zipFile = new File([await zip.generateAsync({ type: 'blob' })], `artifact.zip`);
                    const cid = await uploadFile(zipFile);
                    if (!cid) throw new Error("Upload failed.");

                    // 3. Mint Transaction (Using Hook)
                    let desc = `Analysis results for input hash: ${inputHash}`;
                    if (secureDataMeta) desc += ` | 🔒 Encrypted Data Linked`;

                    const cadence = getAddToLogTransaction({ KintaGenNFT: flowConfig.addresses["KintaGenNFT"], ...flowConfig.addresses });

                    executeTransaction({
                        cadence,
                        args: (arg, t) => [
                            arg(project.nft_id, t.UInt64),
                            arg("KintaGen LD50 Agent", t.String),
                            arg(job.label, t.String),
                            arg(desc, t.String),
                            arg(cid, t.String)
                        ],
                        limit: 9999
                    });

                } catch (e: any) {
                    setPageError(e.message);
                    setIsLogging(false);
                    setJobIdBeingLogged(null);
                }
            }
        }
    };

    const overallIsLogging = isLogging || isTxPending || isFetchingLog;

    return (
        <>
            <Helmet><title>LD50 Analysis - KintaGen</title></Helmet>
            <div className="max-w-6xl mx-auto p-4 md:p-8">
                <PageHeader
                    title="LD50 Dose-Response Analysis"
                    subtitle="Upload one or more dose-response files to estimate LD10, LD50 and LD90; with 2+ files the curves are compared statistically. Use Demo Mode to try it without a wallet, or pick one of your projects to log the result on-chain."
                    info={
                        <InfoPopover title="What happens when you run it" align="center">
                            <p>Your browser computes a SHA-256 hash of the data and uploads each file to cloud storage. The job is queued (QStash) and a Python worker fits probit and logit models to every file and, with 2+ files, tests whether the curves differ.</p>
                            <p>Results come back to this page. Nothing is recorded until you choose to log a result to a project: then the result files go to IPFS and an entry with the input hash and IPFS address is added to the project's Flow logbook.</p>
                        </InfoPopover>
                    }
                />

                <SecureModeBanner
                    visible={datasets.length > 0 && selectedProjectId !== DEMO_PROJECT_ID}
                    checked={includeSecureData}
                    onChange={setIncludeSecureData}
                    hasIdentity={hasNostrIdentity}
                    label="Secure Mode: encrypt the input data (the CSV, or a ZIP of the CSVs) with your Nostr key and keep it on IPFS, so only you can open it."
                />

                <AnalysisSetupPanel
                    projects={projects}
                    selectedProjectId={selectedProjectId}
                    onProjectChange={(id) => { setSelectedProjectId(id); setViewedJob(null); setPageError(null); }}
                    onRunAnalysis={handleRunAnalysis}
                    isLoadingProjects={isLoadingProjects}
                    projectsError={projectsError}
                    isWebRReady={true}
                    webRInitMessage={'Server Ready'}
                    isAnalysisRunning={isAnalysisRunning}
                    datasets={datasets}
                    onDatasetsChange={setDatasets}
                />

                {(pageError || txError) && (
                    <div className="bg-red-900/50 border border-red-700 text-red-200 p-4 rounded-lg my-4 flex items-start space-x-3">
                        <XCircleIcon className="h-6 w-6 mt-0.5" />
                        <p>{pageError || txError}</p>
                    </div>
                )}

                {viewedJob && (
                    <AnalysisResultsDisplay
                        job={viewedJob}
                        isLoading={isFetchingLog && jobIdBeingLogged === viewedJob.id}
                    />
                )}

                <AnalysisJobsList
                    jobs={displayJobs}
                    onViewAndLogResults={handleViewAndLogResults}
                    jobIdBeingLogged={jobIdBeingLogged}
                    isLoggingAnyJob={overallIsLogging}
                    onClearJobs={() => {
                        const id = selectedProjectId || DEMO_PROJECT_ID;
                        setJobs(prev => prev.filter(j => j.projectId !== id));
                    }}
                />
            </div>

            <TransactionDialog
                open={isDialogOpen}
                onOpenChange={(isOpen) => {
                    setIsDialogOpen(isOpen);
                    if (!isOpen) { setIsLogging(false); setJobIdBeingLogged(null); }
                }}
                txId={dialogTxId || undefined}
                onSuccess={refetchProjects}
                pendingTitle="Logging Analysis to the Chain"
                successTitle="Log Entry Confirmed!"
                successDescription="Your analysis results have been permanently recorded. If enabled, secure data was updated in your Nostr profile."
            />
        </>
    );
};

export default LD50AnalysisPage;
