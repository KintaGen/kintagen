import React from 'react';
import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  BeakerIcon,
  ChartBarIcon,
  ClipboardDocumentListIcon,
} from '@heroicons/react/24/solid';
import { GcmsRunsInput } from './GcmsRunsInput';
import { MAX_GCMS_FILES, groupsAreValid, labelsAreValid, type GcmsRun } from './gcmsRuns';
import { DEMO_PROJECT_ID, type ProjectWithStringId } from '../../../types';

type Project = Pick<ProjectWithStringId, 'id' | 'name'> & { nft_id?: ProjectWithStringId['nft_id'] };

interface GcmsAnalysisSetupPanelProps {
  projects: Project[];
  selectedProjectId: string;
  onProjectChange: (id: string) => void;
  onRunAnalysis: () => void;
  isLoadingProjects: boolean;
  projectsError: Error | null;
  isAnalysisRunning: boolean;
  runs: GcmsRun[];
  onRunsChange: (runs: GcmsRun[]) => void;
  /** Noise threshold, % of the largest TIC signal (text, as typed). */
  noiseThreshold: string;
  onNoiseThresholdChange: (value: string) => void;
  /** Library identification + PubChem lookups. */
  identify: boolean;
  onIdentifyChange: (value: boolean) => void;
}

export const NOISE_MIN = 0.1;
export const NOISE_MAX = 50;

export function noiseIsValid(text: string): boolean {
  const v = Number.parseFloat(text);
  return Number.isFinite(v) && v >= NOISE_MIN && v <= NOISE_MAX;
}

export const GcmsAnalysisSetupPanel: React.FC<GcmsAnalysisSetupPanelProps> = ({
  projects,
  selectedProjectId,
  onProjectChange,
  onRunAnalysis,
  isLoadingProjects,
  projectsError,
  isAnalysisRunning,
  runs,
  onRunsChange,
  noiseThreshold,
  onNoiseThresholdChange,
  identify,
  onIdentifyChange,
}) => {
  const isDemoMode = !selectedProjectId || selectedProjectId === DEMO_PROJECT_ID;
  const noiseValid = noiseIsValid(noiseThreshold);
  const n = runs.length;
  const canRun =
    !isAnalysisRunning && n > 0 && n <= MAX_GCMS_FILES && noiseValid && labelsAreValid(runs) && groupsAreValid(runs);

  return (
    <div className="mb-8 space-y-6 rounded-lg bg-gray-800 p-6 shadow-lg">
      <div>
        <label htmlFor="gcms-project-select" className="mb-2 flex items-center text-sm font-medium text-gray-300">
          <BeakerIcon className="mr-2 inline h-5 w-5" />
          Project
        </label>
        <select
          id="gcms-project-select"
          value={isDemoMode ? '' : selectedProjectId}
          onChange={(e) => onProjectChange(e.target.value)}
          className="w-full rounded-md border border-gray-600 bg-gray-700 px-3 py-2.5 text-white focus:ring-2 focus:ring-blue-500"
          disabled={isLoadingProjects || isAnalysisRunning}
        >
          <option value="">-- Run in Demo Mode --</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}{p.nft_id !== undefined ? ` (NFT #${p.nft_id})` : ''}
            </option>
          ))}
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
          GC-MS runs
        </label>
        <div className="mb-3 grid gap-3 text-xs text-gray-300 md:grid-cols-3">
          <div className="rounded-md border border-gray-700 bg-gray-900/40 p-3">
            <p className="mb-1 font-semibold text-gray-200">What you get for each run</p>
            <p>
              The <strong>peaks</strong> of the total ion chromatogram, baseline-corrected and integrated (area, area %,
              signal-to-noise), each <strong>identified</strong> by matching its EI mass spectrum against a local library
              and linked to PubChem. A match is putative: confirm it with a standard.
            </p>
          </div>
          <div className="rounded-md border border-gray-700 bg-gray-900/40 p-3">
            <p className="mb-1 font-semibold text-gray-200">With 2 or more runs</p>
            <p>
              Retention times are aligned and every pair of runs is compared (similarity, clustering, PCA). One peak
              table lines up the same compound across all runs, so you can see what changes from run to run.
            </p>
          </div>
          <div className="rounded-md border border-gray-700 bg-gray-900/40 p-3">
            <p className="mb-1 font-semibold text-gray-200">When the result is statistically tested</p>
            <p>
              Give replicate runs of a sample the same <strong>group</strong>. Then a PERMANOVA tests whether the groups
              differ and each peak is tested (t-test or ANOVA, FDR-corrected). Two groups need <strong>4 runs each</strong>{' '}
              to reach p &lt; 0.05; 3 vs 3 can never go below p = 0.10.
            </p>
          </div>
        </div>
        <GcmsRunsInput runs={runs} onChange={onRunsChange} disabled={isAnalysisRunning} />
      </div>

      <details className="group rounded-lg border border-gray-700 bg-gray-900/30 px-4 py-3 text-sm">
        <summary className="flex cursor-pointer select-none items-center gap-2 text-gray-300">
          <AdjustmentsHorizontalIcon className="h-4 w-4" />
          <span className="font-medium">Settings</span>
          <span className={`text-xs ${noiseValid ? 'text-gray-500' : 'text-amber-300'}`}>
            · noise threshold {noiseThreshold || '—'}% · {identify ? 'identify compounds' : 'peaks only'}
          </span>
        </summary>
        <div className="mt-3 grid gap-6 sm:grid-cols-2">
          <div>
            <label htmlFor="gcms-noise-threshold" className="mb-1 block text-gray-300">
              Noise threshold (% of the largest signal)
            </label>
            <input
              id="gcms-noise-threshold"
              type="number"
              step="0.1"
              min={NOISE_MIN}
              max={NOISE_MAX}
              value={noiseThreshold}
              disabled={isAnalysisRunning}
              onChange={(e) => onNoiseThresholdChange(e.target.value)}
              className={`w-32 rounded-md border bg-gray-800 px-2 py-1.5 text-white focus:ring-2 focus:ring-blue-500 ${
                noiseValid ? 'border-gray-600' : 'border-amber-500'
              }`}
            />
            <p className={`mt-1 text-xs ${noiseValid ? 'text-gray-500' : 'text-amber-300'}`}>
              {noiseValid
                ? 'Peaks smaller than this share of the largest peak are ignored. Default 2.5; lower it to find trace compounds.'
                : `Enter a value from ${NOISE_MIN} to ${NOISE_MAX}.`}
            </p>
          </div>
          <div>
            <label className="flex cursor-pointer select-none items-center gap-2 text-gray-300">
              <input
                type="checkbox"
                checked={identify}
                disabled={isAnalysisRunning}
                onChange={(e) => onIdentifyChange(e.target.checked)}
                className="h-4 w-4 rounded border-gray-600 bg-gray-900 text-blue-600"
              />
              Identify compounds (library match + PubChem)
            </label>
            <p className="mt-1 text-xs text-gray-500">
              Turn off for a faster run that only finds and integrates peaks.
            </p>
          </div>
        </div>
      </details>

      <div className="flex flex-col items-center justify-end gap-4 border-t border-gray-700/50 pt-4 sm:flex-row">
        <span className="rounded bg-green-800/50 px-2 py-1 font-mono text-sm text-green-300">Server Ready</span>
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
              {n > 1 ? `Analyse and compare ${n} runs` : 'Run Analysis'}
            </>
          )}
        </button>
      </div>
    </div>
  );
};
