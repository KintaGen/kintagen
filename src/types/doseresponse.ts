/**
 * Result shape of the dose-response worker (kintagen-r-api: app/doseresponse.py, ported from
 * Invoka, plus app/doseresponse_stats.py). Every field added by the statistics module is
 * optional: results logged before it existed still render.
 */

export interface EffectiveDose {
  level: number;
  dose: number | null;
  lower?: number | null;
  upper?: number | null;
  note?: string;
  /** 'LD10', 'LD50', 'LC90'... (statistics module). */
  name?: string;
}

export interface DoseResponseModel {
  link: 'probit' | 'logit';
  intercept: number;
  slope: number;
  slope_se: number;
  deviance: number;
  chi_square: number;
  df: number;
  goodness_of_fit_p: number | null;
  heterogeneity: number;
  heterogeneity_applied: boolean;
  effective_doses: EffectiveDose[];
  fitted: number[];
  error?: string;
}

export interface DoseObservation {
  dose: number;
  affected: number;
  total: number;
  proportion: number;
  control: boolean;
}

export interface FitSummary {
  model: string;
  intercept?: number | null;
  slope: number | null;
  slope_se: number | null;
  deviance?: number | null;
  chi_square: number | null;
  df: number | null;
  chi_square_per_df?: number | null;
  goodness_of_fit_p: number | null;
  heterogeneity: number | null;
  heterogeneity_applied: boolean | null;
  aic?: number | null;
}

export interface DoseResponseSample {
  label: string;
  filename?: string;
  unit: string | null;
  mapping: Record<string, string>;
  notes: string[];
  observed: DoseObservation[];
  control: { present: boolean; proportion: number; abbott_applied: boolean };
  models: Record<string, DoseResponseModel>;
  best_model: string;
  estimate: EffectiveDose | null;
  curve: { dose: number[]; proportion: number[] };
  warnings: string[];
  /** LD10 / LD50 / LD90 of the best model (statistics module). */
  effective_doses?: EffectiveDose[];
  fit?: FitSummary;
}

export interface PotencyRatio {
  ratio: number;
  lower: number | null;
  upper: number | null;
}

export interface CurveTest {
  name: string;
  description: string;
  method: 'F' | 'chi-square';
  statistic: number | null;
  df: number;
  df2: number | null;
  deviance_change: number | null;
  p_value: number;
  significant: boolean;
}

export interface PairwiseRatio {
  a: string;
  b: string;
  level: number;
  name: string;
  dose_a: number | null;
  dose_b: number | null;
  /** ED_a / ED_b: above 1 means b reaches the effect at a lower dose (b is more potent). */
  ratio: number | null;
  lower: number | null;
  upper: number | null;
  z: number | null;
  p_value: number | null;
  p_adjusted: number | null;
  significant: boolean;
  note?: string;
}

export interface RelativePotencyPair {
  a: string;
  b: string;
  ratio: number | null;
  lower: number | null;
  upper: number | null;
  p_value: number | null;
  p_adjusted: number | null;
  significant: boolean;
}

export interface CurveComparison {
  reference: string;
  samples: {
    label: string;
    estimate: EffectiveDose | null;
    unit: string | null;
    ratio_to_reference: PotencyRatio | null;
  }[];
  // Statistics module (absent in older results).
  available?: boolean;
  link?: string;
  link_choice?: { link: string; aic: Record<string, number | null>; reason: string };
  effect_prefix?: string;
  k?: number;
  labels?: string[];
  alpha?: number;
  heterogeneity?: {
    factor: number | null;
    chi_square: number | null;
    df: number;
    p_value: number | null;
    applied: boolean;
  };
  tests?: {
    parallelism: CurveTest;
    equality: CurveTest;
    equal_position?: CurveTest;
  };
  pairwise?: PairwiseRatio[];
  relative_potency?: {
    available: boolean;
    reason: string;
    common_slope: number | null;
    pairs: RelativePotencyPair[];
  };
  common_link_estimates?: {
    label: string;
    intercept: number | null;
    slope: number | null;
    effective_doses: EffectiveDose[];
  }[];
  verdict?: { different: boolean; headline: string; details: string[]; text: string };
  notes?: string[];
}

export interface DoseResponseResults {
  samples: DoseResponseSample[];
  comparison: CurveComparison | null;
  summary: string;
  statistics?: {
    levels: number[];
    effect_prefix: string;
    method: string;
    comparison_available?: boolean;
  };
  // Convenience fields for the first file, added by the worker.
  ld50_estimate?: number | null;
  confidence_interval_lower?: number | null;
  confidence_interval_upper?: number | null;
  best_model?: string;
  slope?: number | null;
  unit?: string | null;
}

/** True for results of the Python worker (samples with a fitted curve), false for old R reports. */
export function isModernDoseResponse(value: unknown): value is DoseResponseResults {
  if (!value || typeof value !== 'object') return false;
  const samples = (value as { samples?: unknown }).samples;
  if (!Array.isArray(samples) || samples.length === 0) return false;
  return samples.every((s) => {
    const sample = s as Partial<DoseResponseSample> | null;
    return Boolean(
      sample &&
        Array.isArray(sample.observed) &&
        sample.models &&
        typeof sample.models === 'object' &&
        sample.curve &&
        Array.isArray(sample.curve.dose)
    );
  });
}
