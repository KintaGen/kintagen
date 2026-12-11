import React, { useState } from 'react';
import { DocumentArrowUpIcon, QuestionMarkCircleIcon, DocumentDuplicateIcon } from '@heroicons/react/24/outline';

/** .mzML or gzip-compressed .mzML.gz */
const MZML_PATTERN = /\.mzml(\.gz)?$/i;

interface MzmlDataInputProps {
  onFilesSelected: (files: File[]) => void;
  selectedFileNames: string[];
}

export const MzmlDataInput: React.FC<MzmlDataInputProps> = ({ onFilesSelected, selectedFileNames }) => {
  const [isTooltipVisible, setIsTooltipVisible] = useState(false);
  const [rejected, setRejected] = useState<string[]>([]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files) return;
    const fileList = Array.from(event.target.files);
    const accepted = fileList.filter((f) => MZML_PATTERN.test(f.name));
    setRejected(fileList.filter((f) => !MZML_PATTERN.test(f.name)).map((f) => f.name));
    onFilesSelected(accepted);
    // Let the same file be picked again after a change.
    event.target.value = '';
  };

  return (
    <div className="bg-gray-700/50 p-4 rounded-lg flex flex-col justify-between">
      <div>
        <div className="relative flex items-center justify-center gap-x-2 mb-3">
          <h4 className="text-gray-200 font-semibold">2. Upload Data</h4>
          <div
            onMouseEnter={() => setIsTooltipVisible(true)}
            onMouseLeave={() => setIsTooltipVisible(false)}
            className="cursor-pointer"
          >
            <QuestionMarkCircleIcon className="h-5 w-5 text-gray-400 hover:text-gray-200" />
            {isTooltipVisible && (
              <div className="absolute bottom-full mb-2 w-72 p-3 bg-gray-900 text-sm text-gray-200 rounded-lg shadow-lg border border-gray-600 z-10">
                Most instruments save data in a vendor format.
                <br />
                <br />
                Convert it to .mzML with{' '}
                <a
                  href="https://proteowizard.sourceforge.io/download.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-400 font-semibold hover:underline"
                >
                  ProteoWizard msConvert
                </a>
                . Gzip-compressed .mzML.gz files are accepted too.
                <br />
                <br />
                <strong>Tip:</strong> select 2 to 10 files to align and compare them. Run each sample several times and give the replicates one group name to test whether samples differ.
              </div>
            )}
          </div>
        </div>

        <p className="text-sm text-gray-400 mb-4 text-center">
          One or more GC-MS runs (.mzML or .mzML.gz).
          <br />
          <span className="text-xs text-gray-500">2–10 files: all runs are compared; label replicates below for statistics.</span>
        </p>
      </div>

      <div className="flex flex-col items-center">
        <label
          htmlFor="mzml-upload"
          className="w-full max-w-xs cursor-pointer bg-gray-800 hover:bg-gray-700 border-2 border-dashed border-gray-600 rounded-md p-4 text-center transition-colors"
        >
          {selectedFileNames.length > 1 ? (
            <DocumentDuplicateIcon className="h-8 w-8 mx-auto text-blue-400 mb-2" />
          ) : (
            <DocumentArrowUpIcon className="h-8 w-8 mx-auto text-gray-500 mb-2" />
          )}

          <span className="text-blue-400 font-semibold">
            {selectedFileNames.length > 0 ? 'Change Selection' : 'Select .mzML Files'}
          </span>
          <input
            id="mzml-upload"
            type="file"
            className="hidden"
            accept=".mzml,.mzML,.gz"
            multiple
            onChange={handleFileChange}
          />
        </label>

        {rejected.length > 0 && (
          <p className="mt-2 text-xs text-amber-300 text-center max-w-xs">
            Skipped {rejected.join(', ')}: only .mzML and .mzML.gz files are accepted.
          </p>
        )}

        {selectedFileNames.length > 0 && (
          <div className="mt-3 text-center w-full max-w-xs">
            <p className="text-sm text-gray-300 font-medium mb-1">Selected ({selectedFileNames.length}):</p>
            <ol className="text-xs text-gray-400 space-y-1">
              {selectedFileNames.map((name, idx) => (
                <li key={`${name}-${idx}`} className="truncate" title={name}>
                  <span className="text-gray-500">{idx + 1}.</span> {name}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  );
};
