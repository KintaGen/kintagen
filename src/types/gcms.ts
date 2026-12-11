// GC-MS result types, ported from Invoka (invoka/web/src/types/gcms.ts).
// The Python worker (kintagen-r-api) returns this shape for new jobs.

export interface ChromatogramPoint {
  rt_min: number;
  intensity: number;
}

export interface MultiChromatogramEntry {
  filename: string;
  data: ChromatogramPoint[];
}

export interface RetentionDeviationPoint {
  rt_min: number;
  deviation_seconds: number;
}

export interface RetentionDeviationEntry {
  filename: string;
  data: RetentionDeviationPoint[];
}

export interface QuantReportEntry {
  peak_number: number;
  rt_minutes: number;
  peak_area: number;
  area_percent: number;
  peak_height?: number;
  /** B = starts/ends on the baseline, V = in a valley shared with a neighbour (e.g. "BB", "BV"). */
  peak_type?: string;
  /** Width at half height, in minutes. */
  width_minutes?: number;
  signal_to_noise?: number | null;
}

export interface IntegratedPeakDetail {
  peak_number: number;
  rt_apex: number;
  rt_start: number;
  rt_end: number;
  peak_height: number;
  peak_area: number;
  rt_apex_min: number;
  rt_start_min: number;
  rt_end_min: number;
  peak_type?: string;
  width_half_height_min?: number;
  signal_to_noise?: number | null;
  baseline_start?: number;
  baseline_end?: number;
  /** The plotted signal at the apex (baseline + height). */
  apex_intensity?: number;
}

export interface SpectrumPoint {
  mz: number;
  intensity?: number;
  relative_intensity?: number;
}

export interface TopSpectrumEntry {
  peak_number: number;
  rt_minutes?: number;
  aligned_rt_minutes?: number;
  peak_height?: number;
  area_percent?: number;
  spectrum_data: SpectrumPoint[];
}

/** PubChem record of a library match (looked up by InChIKey, else by name). */
export interface PubChemRecord {
  cid: number;
  title?: string | null;
  iupac_name?: string | null;
  formula?: string | null;
  monoisotopic_mass?: number | null;
  smiles?: string | null;
  url: string;
  image_url?: string | null;
}

export interface LibraryAlternative {
  match_name: string;
  match_score?: number | null;
  inchikey?: string | null;
  formula?: string | null;
  reverse_score?: number | null;
  library_id?: string | null;
}

export interface LibraryMatchEntry {
  peak_number: number;
  match_name: string;
  similarity_score: number | null;
  /** 0–1000, as NIST-style search software reports it. */
  match_score?: number | null;
  reverse_score?: number | null;
  inchikey?: string | null;
  formula?: string | null;
  exact_mass?: number | null;
  library_id?: string | null;
  library_source?: string | null;
  library_spectrum?: SpectrumPoint[];
  alternatives?: LibraryAlternative[];
  pubchem?: PubChemRecord | null;
  /** Optional extras from the local library. */
  matched_ions?: number | null;
  library_collection?: string | null;
  library_license?: string | null;
  library_url?: string | null;
}

/** A PubChem compound with the right exact mass. A candidate, not an identification. */
export interface MassCandidate {
  cid: number;
  name: string;
  formula?: string | null;
  monoisotopic_mass?: number | null;
  ppm_error: number;
  url: string;
}

export interface MassCandidateEntry {
  peak_number: number;
  rt_minutes?: number;
  ion_mz: number;
  /** Ion the base peak is assumed to be: "M+•", "[M+H]+", "M-•" or "[M-H]-". */
  assumption: string;
  neutral_mass: number;
  ppm: number;
  candidates: MassCandidate[];
  error?: string;
}

export interface MassSearchInfo {
  high_resolution: boolean;
  rule?: string;
  polarity?: string;
  polarity_source?: string;
  assumptions?: string[];
  ppm?: number;
  note?: string;
}

export interface SampleAnalysis {
  filename: string;
  shift_seconds: number;
  total_scans: number;
  rt_range_min: [number, number];
  tic_max: number;
  total_peak_area: number;
  raw_chromatogram_data: ChromatogramPoint[];
  smoothed_chromatogram_data: ChromatogramPoint[];
  aligned_chromatogram_data: ChromatogramPoint[];
  baseline_chromatogram_data?: ChromatogramPoint[];
  scan_selection?: {
    used_group: string;
    used_scans: number;
    file_scans: number;
    groups: { group: string; scans: number; signal_percent: number; targeted: boolean; used: boolean }[];
  };
  processing?: {
    smoothing_half_window: number;
    scan_interval_seconds: number | null;
    baseline_window_seconds: number;
    noise_sigma: number | null;
    min_signal_to_noise: number;
    noise_threshold_percent: number;
    height_threshold: number;
  };
  quantitative_report: QuantReportEntry[];
  integrated_peaks_details: IntegratedPeakDetail[];
  top_spectra_data: TopSpectrumEntry[];
}

export interface TicScatterPoint {
  rt_min: number;
  sample1_intensity: number;
  sample2_intensity: number;
}

export interface MatchedPeakRow {
  pair_id: string;
  sample1_peak: number;
  sample2_peak: number;
  rt_min: number;
  rt_diff_min: number;
  area1_percent: number;
  area2_percent: number;
  log2_fold_change: number;
  spectral_cosine: number | null;
}

export interface UnmatchedPeakRow {
  peak_number: number;
  rt_min: number;
  area_percent: number;
}

export interface BlandAltmanPoint {
  label: string;
  rt_min: number;
  mean_area_pct: number;
  diff_area_pct: number;
}

export interface SpectralPcaScore {
  sample_index: number;
  sample_name: string;
  peak_number: number;
  rt_min: number;
  area_percent: number;
  pair_id: string | null;
  pc1: number;
  pc2: number;
}

export interface SpectralPcaLoading {
  mz: number;
  pc1: number;
  pc2: number;
  magnitude: number;
}

export interface WholeSamplePcaScore {
  sample_index: number;
  sample_name: string;
  pc1: number;
  pc2: number;
}

export interface WholeSampleRtLoading {
  rt_min: number;
  pc1_loading: number;
}

export interface SampleComparison {
  sample1_name: string;
  sample2_name: string;
  verdict: {
    level: "high" | "moderate" | "low";
    label: string;
    summary: string;
  };
  tic_metrics: {
    pearson_r: number;
    r_squared: number;
    spearman_rho: number;
    cosine_similarity: number;
    bray_curtis_dissimilarity: number;
    regression: {
      slope: number;
      intercept: number;
    };
    scatter_points: TicScatterPoint[];
  };
  tis_comparison: {
    cosine_similarity: number;
    sample1_tis: { mz: number; relative_intensity: number }[];
    sample2_tis: { mz: number; relative_intensity: number }[];
  };
  peak_matching: {
    rt_tolerance_min: number;
    matched_count: number;
    sample1_total_peaks: number;
    sample2_total_peaks: number;
    jaccard_overlap: number;
    mean_spectral_cosine: number | null;
    peak_area_r_squared: number;
    matched_peaks: MatchedPeakRow[];
    unmatched_sample1: UnmatchedPeakRow[];
    unmatched_sample2: UnmatchedPeakRow[];
    bland_altman: {
      mean_bias: number;
      sd_diff: number;
      upper_loa: number;
      lower_loa: number;
      points: BlandAltmanPoint[];
    };
  };
  spectral_pca: {
    explained_variance_ratio: [number, number];
    scores: SpectralPcaScore[];
    loadings: SpectralPcaLoading[];
  };
  whole_sample_pca: {
    explained_variance_ratio: [number, number];
    scores: WholeSamplePcaScore[];
    rt_loadings: WholeSampleRtLoading[];
  };
}

export interface GcmsAnalysisResults {
  samples?: SampleAnalysis[];
  quantitative_report: QuantReportEntry[];
  integrated_peaks_details: IntegratedPeakDetail[];
  top_spectra_data: TopSpectrumEntry[];
  raw_chromatogram_data: ChromatogramPoint[];
  smoothed_chromatogram_data: ChromatogramPoint[];
  baseline_chromatogram_data?: ChromatogramPoint[];
  chromatograms_before_alignment?: MultiChromatogramEntry[];
  chromatograms_after_alignment: MultiChromatogramEntry[];
  retention_time_deviation: RetentionDeviationEntry[];
  library_matches: LibraryMatchEntry[];
  mass_candidates?: MassCandidateEntry[];
  mass_search?: MassSearchInfo | null;
  comparison?: SampleComparison | null;
  /** All-runs similarity, clustering and cross-sample feature table (2+ runs). */
  multi_comparison?: MultiComparison | null;
  /** Group tests (PERMANOVA, per-feature tests) when runs carry group labels. */
  group_statistics?: GroupStatistics | null;
  spectral_library?: SpectralLibraryInfo | null;
  warnings?: string[];
}

/** One peak aligned across all runs. Arrays are in run order. */
export interface GcmsFeature {
  id: string;
  rt_min: number;
  rt_spread_min: number;
  areas: number[];
  detected: boolean[];
  n_detected: number;
  peak_numbers: (number | null)[];
  base_peak_mz: number | null;
  spectral_consistency: number | null;
  name: string | null;
  match_score: number | null;
  name_source: string | null;
}

export interface PairwiseMetric {
  key: string;
  label: string;
  description: string;
  /** n x n, null where not available. */
  matrix: (number | null)[][];
}

export interface MultiComparison {
  sample_names: string[];
  groups: string[] | null;
  n_samples: number;
  note: string | null;
  feature_alignment: {
    rt_tolerance_min: number;
    min_spectral_cosine: number;
    area_measure: string;
    log_offset: number;
  };
  features: GcmsFeature[];
  pairwise: PairwiseMetric[];
  clustering: {
    method?: string;
    distance?: string;
    order: number[];
    dendrogram: { icoord: number[][]; dcoord: number[][] } | null;
  };
  pca: {
    method: string;
    explained_variance_ratio: [number, number];
    scores: { sample_index: number; sample_name: string; group: string | null; pc1: number; pc2: number }[];
  };
  similarity_summary: string;
}

export type GroupVerdictLevel = "different" | "some_differences" | "no_evidence" | "underpowered" | "not_tested";

export interface FeatureTestResult {
  feature_id: string;
  group_means: (number | null)[];
  group_sds: (number | null)[];
  group_detected: number[];
  log2_fold_change: number | null;
  fold_change_between: [string, string];
  statistic: number | null;
  p_value: number | null;
  q_value: number | null;
  neg_log10_p: number | null;
  testable: boolean;
  reason: string | null;
  significant: boolean;
}

export interface GroupInfo {
  name: string;
  n: number;
  sample_indices: number[];
  samples: string[];
  mean_within_distance: number | null;
}

export interface GroupStatistics {
  status: "tested" | "not_tested";
  groups: GroupInfo[];
  design: {
    group_sizes: number[];
    distinct_partitions: number;
    min_possible_p: number | null;
    can_reach_alpha: boolean;
    explanation: string;
  } | null;
  permanova: {
    pseudo_f: number | null;
    pseudo_f_infinite: boolean;
    r_squared: number | null;
    p_value: number | null;
    permutations: number;
    exact: boolean;
    distinct_partitions: number;
    min_possible_p: number | null;
    note: string | null;
    distance: string;
  } | null;
  feature_tests: {
    test: string;
    transform: string;
    offset: number;
    fold_change: string;
    fdr_method: string;
    alpha: number;
    n_features: number;
    n_tested: number;
    n_not_testable: number;
    n_significant: number;
    enabled: boolean;
  } | null;
  feature_results: FeatureTestResult[];
  verdict: {
    level: GroupVerdictLevel;
    headline: string;
    details: string[];
    caveats: string[];
  };
}

/** Provenance of the local EI library used for identification. */
export interface SpectralLibraryInfo {
  available?: boolean;
  source?: string | null;
  source_url?: string | null;
  downloaded?: string | null;
  records?: number | null;
  license?: string | null;
  attribution?: string | null;
  scoring?: string | null;
  error?: string | null;
}

export interface GcmsApiResponse {
  status: "success" | "error";
  error: string | null;
  results: GcmsAnalysisResults;
}
