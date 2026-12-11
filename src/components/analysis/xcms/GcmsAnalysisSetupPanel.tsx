import React from 'react';
import { MzmlDataInput } from './MzmlDataInput';
import { GcmsGroupAssignment, MAX_GCMS_FILES, groupsToSend } from './GcmsGroupAssignment';
import { DEMO_PROJECT_ID } from '../../../types';
import { type ProjectWithStringId } from '../../../types';

type Project = Pick<ProjectWithStringId, 'id' | 'name'>;

interface GcmsAnalysisSetupPanelProps {
  projects: Project[];
  selectedProjectId: string;
  onProjectChange: (id: string) => void;
  onRunAnalysis: () => void;
  isLoadingProjects: boolean;
  projectsError: Error | null;
  isAnalysisRunning: boolean;
  onFilesSelected: (files: File[]) => void;
  selectedFileNames: string[];
  /** Noise threshold, % of the largest TIC signal (text, as typed). */
  noiseThreshold?: string;
  onNoiseThresholdChange?: (value: string) => void;
  /** Library identification + PubChem lookups. */
  identify?: boolean;
  onIdentifyChange?: (value: boolean) => void;
  /** Group label per selected file (same label = replicates); empty strings = no groups. */
  fileGroups?: string[];
  onFileGroupsChange?: (groups: string[]) => void;
}

const NOISE_MIN = 0.1;
const NOISE_MAX = 50;

export const GcmsAnalysisSetupPanel: React.FC<GcmsAnalysisSetupPanelProps> = ({
  projects,
  selectedProjectId,
  onProjectChange,
  onRunAnalysis,
  isLoadingProjects,
  projectsError,
  isAnalysisRunning,
  onFilesSelected,
  selectedFileNames,
  noiseThreshold = '2.5',
  onNoiseThresholdChange,
  identify = true,
  onIdentifyChange,
  fileGroups = [],
  onFileGroupsChange,
}) => {
  const fileCount = selectedFileNames.length;
  const noise = Number.parseFloat(noiseThreshold);
  const noiseValid = Number.isFinite(noise) && noise >= NOISE_MIN && noise <= NOISE_MAX;
  const tooManyFiles = fileCount > MAX_GCMS_FILES;
  const anyGroup = fileGroups.slice(0, fileCount).some((g) => g.trim());
  const groupsValid = !anyGroup || groupsToSend(fileGroups, fileCount) !== null;
  const canRunAnalysis = fileCount > 0 && noiseValid && !tooManyFiles && groupsValid;

  return (
    <div className="space-y-6 mb-8">
      {/* What the analysis does */}
      <div className="bg-gray-800 border border-gray-700 rounded-lg p-4 text-sm text-gray-300">
        <h4 className="text-gray-200 font-semibold mb-2">What this analysis does</h4>
        <ul className="list-disc list-inside space-y-1 text-gray-400">
          <li>
            Finds the peaks in the total ion chromatogram (TIC), fits a baseline and integrates each peak (area, area %,
            width, S/N).
          </li>
          <li>
            Identifies peaks by matching their EI mass spectra against a local library, and links the names to PubChem.
            Matches are putative: confirm them with a standard.
          </li>
          <li>
            With 2 or more files (up to {MAX_GCMS_FILES}): aligns retention times, compares every pair of runs (similarity,
            clustering, PCA) and builds one peak table across all runs.
          </li>
          <li>
            With replicate runs labelled by group: tests whether the groups differ (PERMANOVA) and which peaks differ
            (t-test or ANOVA with false discovery rate control).
          </li>
        </ul>
        <p className="text-xs text-gray-500 mt-2">
          Input: .mzML or .mzML.gz. Runs on the KintaGen Python analysis worker.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Panel 1: Project Selection */}
        <div className="bg-gray-700/50 p-4 rounded-lg">
          <h4 className="text-gray-200 font-semibold mb-3">1. Select Project</h4>
          <select
            value={selectedProjectId}
            onChange={(e) => onProjectChange(e.target.value)}
            className="w-full p-2 bg-gray-900/70 border border-gray-600 rounded-md text-white focus:ring-2 focus:ring-blue-500"
          >
            <option value={DEMO_PROJECT_ID}>Demo Project (Logging Disabled)</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {isLoadingProjects && <p className="text-sm text-gray-400 mt-2">Loading projects...</p>}
          {projectsError && <p className="text-sm text-red-400 mt-2">Error loading projects.</p>}
        </div>

        {/* Panel 2: Data Input (Multiple Files) */}
        <MzmlDataInput onFilesSelected={onFilesSelected} selectedFileNames={selectedFileNames} />

        {tooManyFiles && (
          <div className="md:col-span-2 bg-red-900/40 border border-red-700 text-red-200 rounded-lg p-3 text-sm">
            {fileCount} files selected: a comparison takes at most {MAX_GCMS_FILES} runs. Select fewer files.
          </div>
        )}

        {/* Groups for statistics (2+ files) */}
        {fileCount >= 2 && !tooManyFiles && onFileGroupsChange && (
          <GcmsGroupAssignment fileNames={selectedFileNames} groups={fileGroups} onChange={onFileGroupsChange} />
        )}

        {/* Panel 3: Settings */}
        <div className="md:col-span-2 bg-gray-700/50 p-4 rounded-lg">
          <h4 className="text-gray-200 font-semibold mb-3">3. Settings</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
            <div>
              <label htmlFor="gcms-noise-threshold" className="block text-gray-300 mb-1">
                Noise threshold (% of max TIC)
              </label>
              <input
                id="gcms-noise-threshold"
                type="number"
                step="0.1"
                min={NOISE_MIN}
                max={NOISE_MAX}
                value={noiseThreshold}
                disabled={!onNoiseThresholdChange}
                onChange={(e) => onNoiseThresholdChange?.(e.target.value)}
                className="w-full max-w-[10rem] p-2 bg-gray-900/70 border border-gray-600 rounded-md text-white focus:ring-2 focus:ring-blue-500"
              />
              <p className={`text-xs mt-1 ${noiseValid ? 'text-gray-500' : 'text-amber-300'}`}>
                {noiseValid
                  ? 'Peaks below this share of the largest signal are ignored. Default 2.5.'
                  : `Enter a value from ${NOISE_MIN} to ${NOISE_MAX}.`}
              </p>
            </div>
            <div>
              <label className="flex items-center gap-2 text-gray-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={identify}
                  disabled={!onIdentifyChange}
                  onChange={(e) => onIdentifyChange?.(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-600 bg-gray-900 text-blue-600"
                />
                Identify compounds (library match + PubChem)
              </label>
              <p className="text-xs text-gray-500 mt-1">
                Names the first file's peaks and the peaks of the cross-run table. Turn off for a faster run with peaks only.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Action Button */}
      <div className="text-center">
        <button
          onClick={onRunAnalysis}
          disabled={!canRunAnalysis || isAnalysisRunning}
          className="bg-blue-600 hover:bg-blue-500 disabled:bg-gray-500 disabled:cursor-not-allowed text-white font-bold py-3 px-8 rounded-lg transition-colors text-lg"
        >
          {isAnalysisRunning
            ? 'Processing...'
            : fileCount > 1
              ? `Run GC-MS Comparison (${fileCount} Files)`
              : `Run GC-MS Analysis (${fileCount} File${fileCount !== 1 ? 's' : ''})`}
        </button>
      </div>
    </div>
  );
};
