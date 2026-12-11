// Bundled example runs (public/examples/gcms), written by kintagen-r-api
// scripts/make_gcms_examples.py: a leaf-volatile extract, 4 control vs 4 treated replicates,
// with methyl salicylate and indole higher and hexanal lower in the treated group.
import { type GcmsRun } from './gcmsRuns';

export const GCMS_EXAMPLE_DIR = '/examples/gcms';

export const GCMS_EXAMPLE_FILES: { file: string; label: string; group: string }[] = [
  { file: 'control_1.mzML.gz', label: 'Control 1', group: 'Control' },
  { file: 'control_2.mzML.gz', label: 'Control 2', group: 'Control' },
  { file: 'control_3.mzML.gz', label: 'Control 3', group: 'Control' },
  { file: 'control_4.mzML.gz', label: 'Control 4', group: 'Control' },
  { file: 'treated_1.mzML.gz', label: 'Treated 1', group: 'Treated' },
  { file: 'treated_2.mzML.gz', label: 'Treated 2', group: 'Treated' },
  { file: 'treated_3.mzML.gz', label: 'Treated 3', group: 'Treated' },
  { file: 'treated_4.mzML.gz', label: 'Treated 4', group: 'Treated' },
];

/** Gzip in the browser (CompressionStream), or null where it is not available. */
async function gzipBlob(blob: Blob): Promise<Blob | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    return await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  } catch {
    return null;
  }
}

/** The example runs as files, with labels and groups filled in. */
export async function loadGcmsExamples(): Promise<GcmsRun[]> {
  return Promise.all(
    GCMS_EXAMPLE_FILES.map(async (ex, i) => {
      const response = await fetch(`${GCMS_EXAMPLE_DIR}/${ex.file}`);
      if (!response.ok) throw new Error(`${ex.file} could not be loaded (HTTP ${response.status}).`);
      let blob = await response.blob();
      // A server that sends .gz files with Content-Encoding: gzip (the Vite dev server does)
      // hands over the plain mzML: compress it again for a small upload, or name it .mzML.
      const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
      let gz = head[0] === 0x1f && head[1] === 0x8b;
      if (!gz) {
        const packed = await gzipBlob(blob);
        if (packed) {
          blob = packed;
          gz = true;
        }
      }
      const name = gz ? ex.file : ex.file.replace(/\.gz$/i, '');
      return {
        id: `example-${i}-${Date.now()}`,
        file: new File([blob], name, { type: 'application/octet-stream' }),
        label: ex.label,
        group: ex.group,
      };
    })
  );
}
