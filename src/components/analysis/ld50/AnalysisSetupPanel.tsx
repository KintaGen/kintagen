import React from 'react';
import { BeakerIcon, ChartBarIcon, ClipboardDocumentListIcon, ArrowPathIcon } from '@heroicons/react/24/solid';
import { DataInput, labelsAreValid, type Ld50Dataset } from './DataInput';
import { type ProjectWithStringId } from '../../../types';

// Use ProjectWithStringId for Flow/on-chain contexts
type Project = ProjectWithStringId;

interface AnalysisSetupPanelProps {
  projects: Project[];
  selectedProjectId: string;
  onProjectChange: (id: string) => void;
  onRunAnalysis: () => void;
  isLoadingProjects: boolean;
  projectsError: Error | null;
  isWebRReady: boolean;
  webRInitMessage: string;
  isAnalysisRunning: boolean;
  datasets: Ld50Dataset[];
  onDatasetsChange: (datasets: Ld50Dataset[]) => void;
}

export const AnalysisSetupPanel: React.FC<AnalysisSetupPanelProps> = ({
  projects,
  selectedProjectId,
  onProjectChange,
  onRunAnalysis,
  isLoadingProjects,
  projectsError,
  isWebRReady,
  webRInitMessage,
  isAnalysisRunning,
  datasets,
  onDatasetsChange,
}) => {
  const isDemoMode = !selectedProjectId;
  const canRun = isWebRReady && !isAnalysisRunning && datasets.length > 0 && labelsAreValid(datasets);

  return (
    <div className="mb-8 space-y-6 rounded-lg bg-gray-800 p-6 shadow-lg">
      <div>
        <label htmlFor="project-select" className="mb-2 flex items-center text-sm font-medium text-gray-300">
          <BeakerIcon className="mr-2 inline h-5 w-5" />
          Project
        </label>
        <select
          id="project-select"
          value={selectedProjectId}
          onChange={(e) => onProjectChange(e.target.value)}
          className="w-full rounded-md border border-gray-600 bg-gray-700 px-3 py-2.5 text-white focus:ring-2 focus:ring-blue-500"
          disabled={isLoadingProjects || isAnalysisRunning}
        >
          <option value="">-- Run in Demo Mode --</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name} (NFT #{p.nft_id})</option>)}
        </select>
        {isLoadingProjects && <p className="mt-1 text-xs text-gray-400">Loading projects...</p>}
        {projectsError && <p className="mt-1 text-xs text-red-400">Error: {projectsError.message}</p>}
        {isDemoMode && (
          <div className="mt-3 rounded-lg border border-blue-700 bg-blue-900/50 p-3 text-sm text-blue-200">
            <p><strong>You are in Demo Mode.</strong> Analysis results will be temporary and cannot be logged to the blockchain.</p>
          </div>
        )}
      </div>

      <div>
        <label className="mb-2 flex items-center text-sm font-medium text-gray-300">
          <ClipboardDocumentListIcon className="mr-2 inline h-5 w-5" />
          Dose-response data
        </label>
        <div className="mb-3 grid gap-3 text-xs text-gray-300 md:grid-cols-2">
          <div className="rounded-md border border-gray-700 bg-gray-900/40 p-3">
            <p className="mb-1 font-semibold text-gray-200">What you get for each file</p>
            <p>
              <strong>LD10, LD50 and LD90</strong>: the doses expected to affect 10%, 50% and 90% of a group, each with
              a 95% confidence interval, plus the slope and how well the curve fits. (LC for concentrations.)
            </p>
          </div>
          <div className="rounded-md border border-gray-700 bg-gray-900/40 p-3">
            <p className="mb-1 font-semibold text-gray-200">With 2 or more files</p>
            <p>
              The curves are compared statistically: are they the same, are the slopes parallel, and how many times
              more potent is each one than the others, with p-values corrected for multiple comparisons. Give each
              file a short label so the comparison reads well.
            </p>
          </div>
        </div>
        <DataInput datasets={datasets} onChange={onDatasetsChange} disabled={isAnalysisRunning} />
      </div>

      <div className="flex flex-col items-center justify-end gap-4 border-t border-gray-700/50 pt-4 sm:flex-row">
        <span className={`rounded px-2 py-1 font-mono text-sm ${isWebRReady ? 'bg-green-800/50 text-green-300' : 'bg-yellow-800/50 text-yellow-300'}`}>
          {webRInitMessage}
        </span>
        <button
          onClick={onRunAnalysis}
          disabled={!canRun}
          className="flex w-full items-center justify-center rounded-lg bg-blue-600 px-6 py-2 font-bold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-gray-600 sm:w-auto"
        >
          {isAnalysisRunning ? (
            <>
              <ArrowPathIcon className="mr-2 h-5 w-5 animate-spin" />
              Running...
            </>
          ) : (
            <>
              <ChartBarIcon className="mr-2 h-5 w-5" />
              {datasets.length > 1 ? `Analyse and compare ${datasets.length} curves` : 'Run Analysis'}
            </>
          )}
        </button>
      </div>
    </div>
  );
};
