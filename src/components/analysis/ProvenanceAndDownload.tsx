import React from 'react';
import { 
  FingerPrintIcon, 
  CheckCircleIcon, 
  ArrowDownTrayIcon 
} from '@heroicons/react/24/solid';
import { type DisplayJob, DEMO_PROJECT_ID } from '../../types';
import { ipfsUrl } from '../../utils/ipfsGateway';
import InfoPopover from '../InfoPopover';
import { HashText } from '../ui/HashText';

// --- Type Definitions ---
// Define a specific type for the metadata prop for clarity and safety.
interface Metadata {
  analysis_agent?: string;
  input_data_hash_sha256?: string;
}

// Props interface for the new component.
interface ProvenanceAndDownloadProps {
  job: DisplayJob;
  metadata: Metadata | null;
  onDownload: () => void; // The download logic stays in the parent, so we pass the handler down.
  showDownloadForNonDemo?: boolean;
}

export const ProvenanceAndDownload: React.FC<ProvenanceAndDownloadProps> = ({
  job,
  metadata,
  onDownload,
  showDownloadForNonDemo = false,
}) => {
    const logs = job.returnvalue?.log || [];
    const isDemoProject = job.projectId === DEMO_PROJECT_ID;
    const shouldShowDownload = isDemoProject || showDownloadForNonDemo;
    return (
    // This container manages the spacing between the sections.
    <div className="space-y-8">
      {/* Section 1: Verifiability & Provenance */}
      {metadata && (
        <div className="bg-gray-800 p-4 sm:p-6 rounded-lg shadow-lg">
          <h3 className="text-lg font-semibold mb-4 text-gray-200 flex items-center gap-2">
            <FingerPrintIcon className="h-6 w-6 text-cyan-400" /> Verifiability & Provenance
            <InfoPopover title="Why the input hash matters" align="right">
              <p>The SHA-256 hash is a fingerprint of the exact input file. Change one byte and the hash changes completely.</p>
              <p>It is stored in this result's metadata.json and in the project's on-chain log entry, so anyone with the original file can prove these results came from it (use the Verify page).</p>
            </InfoPopover>
          </h3>
          <div className="bg-gray-900/50 p-3 sm:p-4 rounded-lg text-sm space-y-2">
            <p className="break-words"><strong className="text-gray-400">Analysis Agent:</strong> <span className="font-mono">{metadata.analysis_agent || 'N/A'}</span></p>
            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2">
              <strong className="text-gray-400 flex-shrink-0">Input Dataset Hash (SHA-256):</strong>
              <HashText value={metadata.input_data_hash_sha256} label="input hash" textClassName="text-xs text-cyan-300" />
            </div>
          </div>
          <p className="text-xs text-gray-500 mt-3">
            To verify this result, a third party can re-calculate the SHA-256 hash of the original private dataset and confirm it matches the value above.
          </p>
        </div>
      )}

      {/* Section 2: On-Chain Log Information */}
      {job.state === 'logged' && job.logData && (
        <div className="bg-gray-800 p-4 sm:p-6 rounded-lg shadow-lg">
            <h3 className="text-lg font-semibold mb-4 text-gray-200 flex items-center gap-2">
              <CheckCircleIcon className="h-6 w-6 text-green-400" /> Analysis Logged On-Chain
              <InfoPopover title="What was recorded" align="right">
                <p>A permanent entry in this project's Flow logbook. It holds the agent, a description with the input hash, the time, and the IPFS address (CID) of the result bundle.</p>
                <p>The result files themselves live on IPFS. The CID is derived from their content, so the entry pins exactly these files.</p>
              </InfoPopover>
            </h3>
            <div className="bg-gray-900/50 p-3 sm:p-4 rounded-lg text-sm space-y-2">
              <p className="break-words"><strong className="text-gray-400">Agent Type:</strong> <span className="font-mono">{job.logData.agent}</span></p>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2">
                <strong className="text-gray-400 flex-shrink-0">Result CID (IPFS):</strong>
                <HashText
                  value={job.logData.ipfsHash}
                  href={job.logData.ipfsHash ? ipfsUrl(job.logData.ipfsHash) : undefined}
                  label="result CID"
                  textClassName="text-xs text-cyan-300"
                />
              </div>
              <p><strong className="text-gray-400">Timestamp:</strong> <span className="font-mono text-xs">{new Date(parseFloat(job.logData.timestamp) * 1000).toLocaleString()}</span></p>
            </div>
        </div>
      )}
      
      {/* Section 3: Download Button */}
      {shouldShowDownload && (
        <div className="bg-gray-800 p-4 sm:p-6 rounded-lg shadow-lg text-center">
          <h3 className="text-lg font-semibold mb-4">
            {isDemoProject ? 'Download Demo Results' : 'Download Analysis Artifact'}
          </h3>
          <p className="text-gray-400 mb-4 text-sm">
            {isDemoProject
              ? 'Download a verifiable artifact of this demo analysis, including the data hash, metrics, and plot.'
              : 'Download a verifiable artifact for this analysis run, including metadata and result files.'}
          </p>
          <button
            onClick={onDownload}
            className="flex items-center justify-center mx-auto bg-cyan-600 text-white font-bold py-2 px-6 rounded-lg hover:bg-cyan-500"
          >
            <ArrowDownTrayIcon className="h-5 w-5 mr-2"/>
            <span>Download Artifact (.zip)</span>
          </button>
        </div>
      )}
        {/*
                <div className="bg-gray-800 p-4 sm:p-6 rounded-lg shadow-lg">
            <h3 className="text-lg font-semibold mb-2 text-gray-300">Processing Log</h3>
            <div className="bg-gray-900/70 p-3 rounded-md max-h-96 overflow-y-auto font-mono text-xs text-gray-300">
            {logs?.map((line, index) => (
                <p key={index} className="whitespace-pre-wrap">{line}</p>
            ))}
            {logs?.length === 0 && <p>No log messages.</p>}
            </div>
        </div>
        */}
    </div>
  );
};
