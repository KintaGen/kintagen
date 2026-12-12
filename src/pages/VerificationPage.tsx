import React, { useState, useCallback } from 'react';
import { Helmet } from 'react-helmet-async';
import { usePageTitle } from '../hooks/usePageTitle';
import { 
    ArrowUpTrayIcon, 
    DocumentTextIcon, 
    CheckCircleIcon, 
    XCircleIcon,
    ShieldCheckIcon,
    ArrowPathIcon
} from '@heroicons/react/24/outline';
import clsx from 'clsx';

import { generateDataHash } from '../utils/hash';
import { HashText } from '../components/ui/HashText';
import PageHeader from '../components/PageHeader';
import InfoPopover from '../components/InfoPopover';
import { type AnalysisMetadata, type AnalysisType, type VerificationStatus } from '../types';

interface VerificationResult {
  filename: string;
  expectedHash: string;
  calculatedHash: string;
  status: VerificationStatus;
}

// --- The Main Component, Corrected to Handle All Analysis Types ---
export default function VerificationPage() {
  usePageTitle('Data Verification - KintaGen');
  
  const [metadata, setMetadata] = useState<AnalysisMetadata | null>(null);
  const [analysisType, setAnalysisType] = useState<AnalysisType>('unknown');
  const [inputFile, setInputFile] = useState<File | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleReset = () => {
    setMetadata(null);
    setAnalysisType('unknown');
    setInputFile(null);
    setResult(null);
    setError(null);
    const metaInput = document.getElementById('metadata-input') as HTMLInputElement;
    if (metaInput) metaInput.value = '';
    const dataInput = document.getElementById('data-input') as HTMLInputElement;
    if (dataInput) dataInput.value = '';
  };

  const handleMetadataUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    handleReset(); 

    if (file.type !== 'application/json') {
      setError('Metadata must be a .json file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsedJson = JSON.parse(e.target?.result as string);
        if (typeof parsedJson.input_data_hash_sha256 !== 'string' || typeof parsedJson.analysis_agent !== 'string') {
          throw new Error("Metadata must contain 'input_data_hash_sha256' and 'analysis_agent' strings.");
        }
        setMetadata(parsedJson);
        
        // --- Automatically determine analysis type from metadata ---
        const agent = parsedJson.analysis_agent.toLowerCase();
        if (agent.includes('ld50')) setAnalysisType('ld50');
        else if (agent.includes('gc-ms')) setAnalysisType('gcms');
        else setAnalysisType('unknown');

      } catch (err: any) {
        setError(`Failed to parse metadata: ${err.message}`);
        setMetadata(null);
        setAnalysisType('unknown');
      }
    };
    reader.readAsText(file);
  };

  const handleInputFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
        setInputFile(file);
        setResult(null);
    }
  };

  const handleVerify = useCallback(async () => {
    if (!metadata || !inputFile) {
      setError('Select a metadata.json file and the input data file first.');
      return;
    }
    if (analysisType === 'unknown') {
      setError('This metadata.json is not from an LD50 or GC-MS analysis, so its input cannot be checked here.');
      return;
    }
    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
        let calculatedHash: string;
        
        // Case 1: LD50 uses a hash of the TEXT content.
        if (analysisType === 'ld50') {
            const fileText = await inputFile.text();
            calculatedHash = await generateDataHash(fileText);
        } 
        // Case 2: GC-MS uses a hash of the raw FILE BUFFER.
        else {
            const fileBuffer = await inputFile.arrayBuffer();
            calculatedHash = await generateDataHash(fileBuffer);
        }

        const expectedHash = metadata.input_data_hash_sha256;
        const isMatch = calculatedHash === expectedHash;

        setResult({
            filename: inputFile.name,
            expectedHash,
            calculatedHash,
            status: isMatch ? 'success' : 'failure',
        });
    } catch (e: any) {
        setError(`An error occurred during verification: ${e.message}`);
    } finally {
        setIsLoading(false);
    }
  }, [metadata, inputFile, analysisType]);
  
  const ResultDisplay = () => {
    if (!result) return null;
    const isSuccess = result.status === 'success';

    return (
        <div className={clsx("mt-6 bg-gray-800 shadow-md rounded-lg border border-gray-700 border-l-4 p-4 sm:p-6", {
            'border-green-500': isSuccess,
            'border-red-500': !isSuccess,
        })}>
            <div className="flex items-center gap-3 sm:gap-4">
                {isSuccess ?
                    <CheckCircleIcon className="h-10 w-10 sm:h-12 sm:w-12 shrink-0 text-green-500" /> :
                    <XCircleIcon className="h-10 w-10 sm:h-12 sm:w-12 shrink-0 text-red-500" />
                }
                <div className="min-w-0">
                    <h2 className={clsx("text-xl font-bold", {
                        'text-green-300': isSuccess,
                        'text-red-300': !isSuccess,
                    })}>
                        {isSuccess ? 'Verification Successful' : 'Verification Failed: Hash Mismatch'}
                    </h2>
                    <p className="text-gray-400 break-words">The provided file <strong className="break-all">{result.filename}</strong> {isSuccess ? 'matches' : 'does not match'} the expected hash.</p>
                </div>
            </div>
            <div className="mt-4 space-y-2 text-sm">
                <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-semibold text-gray-500">Expected Hash:</span>
                    <HashText value={result.expectedHash} head={10} tail={10} label="expected hash" textClassName="text-gray-300" />
                </div>
                <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-semibold text-gray-500">Calculated Hash:</span>
                    <HashText
                        value={result.calculatedHash}
                        head={10}
                        tail={10}
                        label="calculated hash"
                        textClassName={isSuccess ? 'text-green-400' : 'text-red-400'}
                    />
                </div>
            </div>
        </div>
    )
  }

  return (
    <>
      <Helmet>
        <title>Data Verification - KintaGen</title>
        <meta name="description" content="Verify the integrity of your analysis input data by comparing calculated hashes with recorded metadata. Ensure data authenticity and prevent tampering." />
        <meta name="keywords" content="data verification, hash verification, data integrity, scientific verification" />
        <meta property="og:title" content="Data Verification - KintaGen" />
        <meta property="og:description" content="Verify the integrity of your analysis input data by comparing calculated hashes with recorded metadata." />
      </Helmet>
      <div className="max-w-4xl mx-auto flex flex-col gap-6 md:p-4">
        <PageHeader
          className="mb-0"
          title="Verify Input Data"
          subtitle="Check that a data file is exactly the one a logged result was computed from. Everything runs in your browser; no file is uploaded."
          info={
            <InfoPopover title="How verification works" align="center">
              <p>Every logged LD50 or GC-MS result includes a metadata.json with the SHA-256 hash of its input file. The same hash appears in the project's on-chain log entry.</p>
              <p>This page re-computes the hash of the file you select and compares it. A match proves the file is byte-for-byte the one that was analysed.</p>
              <p>Get metadata.json by downloading a result artifact, or from the result bundle on IPFS linked in the project logbook.</p>
            </InfoPopover>
          }
          actions={
            <button
              onClick={handleReset}
              className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-200 font-semibold py-2 px-4 rounded-lg text-sm transition-colors"
            >
              <ArrowPathIcon className="h-4 w-4" />
              Start Over
            </button>
          }
        />
      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-gray-800 p-4 sm:p-6 rounded-lg shadow-md border border-gray-700 flex flex-col">
            <h3 className="text-xl font-semibold text-white mb-4">Step 1: Upload Metadata</h3>
            <p className="text-gray-400 text-sm mb-4">Select the `metadata.json` file from a downloaded artifact.</p>
            <div className="mt-auto">
                <label htmlFor="metadata-input" className="cursor-pointer inline-flex items-center gap-2 bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2 px-4 border border-gray-600 rounded-lg shadow-sm">
                    <DocumentTextIcon className="h-5 w-5" /> Select Metadata
                </label>
                <input id="metadata-input" type="file" accept=".json" onChange={handleMetadataUpload} className="hidden" />
                {metadata && (
                    <div className="text-green-400 font-semibold mt-3 flex flex-col gap-1 text-sm">
                        <p className="flex items-center gap-2"><CheckCircleIcon className="h-5 w-5" /> Metadata Loaded</p>
                        <p className="text-gray-500 font-normal ml-7">Type Detected: <span className="font-semibold uppercase text-blue-300">{analysisType}</span></p>
                    </div>
                )}
            </div>
        </div>
        
        <div className={clsx("bg-gray-800 p-4 sm:p-6 rounded-lg shadow-md border border-gray-700 flex flex-col transition-opacity", { 'opacity-50': !metadata })}>
            <h3 className="text-xl font-semibold text-white mb-4">Step 2: Upload Input Data</h3>
            <p className="text-gray-400 text-sm mb-4">Select the original data file (e.g., `.csv`, `.zip`, `.mzML`) that was analyzed.</p>
            <div className="mt-auto">
                <label htmlFor="data-input" className={clsx("cursor-pointer inline-flex items-center gap-2 bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2 px-4 border border-gray-600 rounded-lg shadow-sm", { 'cursor-not-allowed': !metadata })}>
                    <ArrowUpTrayIcon className="h-5 w-5" /> Select Input File
                </label>
                <input id="data-input" type="file" onChange={handleInputFileUpload} className="hidden" disabled={!metadata} />
                {inputFile && <p className="text-blue-300 font-semibold mt-3 flex items-center gap-2 text-sm min-w-0"><CheckCircleIcon className="h-5 w-5 shrink-0 text-blue-400" /> <span className="min-w-0 break-all">Selected: {inputFile.name}</span></p>}
            </div>
        </div>
      </div>

      <div className="flex justify-center">
        <button
          onClick={handleVerify}
          disabled={isLoading || !metadata || !inputFile}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-8 rounded-lg text-lg transition-colors duration-200 disabled:bg-blue-900 disabled:text-blue-300 disabled:cursor-not-allowed flex items-center gap-3"
        >
          <ShieldCheckIcon className="h-6 w-6" />
          {isLoading ? 'Verifying...' : 'Verify Input File'}
        </button>
      </div>

      {error && <div className="bg-red-900/40 border border-red-700 text-red-200 px-4 py-3 rounded-lg" role="alert">
        <strong className="font-bold">Error: </strong>
        <span>{error}</span>
      </div>}
      
      <ResultDisplay />
    </div>
    </>
  );
}