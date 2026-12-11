// Shape detection and normalization of GC-MS results.
//
// New jobs come from the Python worker (same modules as Invoka) and carry `samples`,
// baselines, peak shapes, library matches with 0–1000 scores, etc. Results logged earlier
// (old R worker, or the reduced IPFS artifact) may miss any of these fields. Everything
// here is defensive: nothing is assumed to exist.
import type {
  ChromatogramPoint,
  FeatureTestResult,
  GcmsAnalysisResults,
  GcmsFeature,
  GroupStatistics,
  GroupVerdictLevel,
  MultiComparison,
  IntegratedPeakDetail,
  LibraryMatchEntry,
  MassCandidateEntry,
  MultiChromatogramEntry,
  QuantReportEntry,
  RetentionDeviationEntry,
  SampleAnalysis,
  SampleComparison,
  SpectrumPoint,
  TopSpectrumEntry,
} from '../../../types/gcms';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** A finite number, or the fallback. */
const num = (v: unknown, fallback = 0): number => {
  if (isNum(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return fallback;
};
const optNum = (v: unknown): number | null => (isNum(v) ? v : null);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : v == null ? fallback : String(v));
const optStr = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

/** Largest value without spreading (safe for long arrays). */
export function maxOf(values: number[], fallback = 0): number {
  let m = -Infinity;
  for (const v of values) if (Number.isFinite(v) && v > m) m = v;
  return m === -Infinity ? fallback : m;
}

export function minOf(values: number[], fallback = 0): number {
  let m = Infinity;
  for (const v of values) if (Number.isFinite(v) && v < m) m = v;
  return m === Infinity ? fallback : m;
}

/** Fixed-point text, or a dash when the value is missing. */
export function fx(v: unknown, digits = 2, dash = '—'): string {
  return isNum(v) ? v.toFixed(digits) : dash;
}

function points(v: unknown): ChromatogramPoint[] {
  const out: ChromatogramPoint[] = [];
  for (const p of arr(v)) {
    if (!isObj(p)) continue;
    const rt = num(p.rt_min, NaN);
    const it = num(p.intensity, NaN);
    if (Number.isFinite(rt) && Number.isFinite(it)) out.push({ rt_min: rt, intensity: it });
  }
  return out;
}

function multiChrom(v: unknown): MultiChromatogramEntry[] {
  return arr(v)
    .filter(isObj)
    .map((e, i) => ({ filename: str(e.filename, `Sample ${i + 1}`), data: points(e.data) }))
    .filter((e) => e.data.length > 0);
}

function deviations(v: unknown): RetentionDeviationEntry[] {
  return arr(v)
    .filter(isObj)
    .map((e, i) => ({
      filename: str(e.filename, `Sample ${i + 1}`),
      data: arr(e.data)
        .filter(isObj)
        .map((d) => ({ rt_min: num(d.rt_min, NaN), deviation_seconds: num(d.deviation_seconds, NaN) }))
        .filter((d) => Number.isFinite(d.rt_min) && Number.isFinite(d.deviation_seconds)),
    }))
    .filter((e) => e.data.length > 0);
}

function quantReport(v: unknown): QuantReportEntry[] {
  const out: QuantReportEntry[] = [];
  for (const q of arr(v)) {
    if (!isObj(q) || !isNum(q.peak_number)) continue;
    const rt = num(q.rt_minutes, NaN);
    if (!Number.isFinite(rt)) continue;
    out.push({
      peak_number: q.peak_number,
      rt_minutes: rt,
      peak_area: num(q.peak_area),
      area_percent: num(q.area_percent),
      peak_height: isNum(q.peak_height) ? q.peak_height : undefined,
      peak_type: typeof q.peak_type === 'string' ? q.peak_type : undefined,
      width_minutes: isNum(q.width_minutes) ? q.width_minutes : undefined,
      signal_to_noise: optNum(q.signal_to_noise),
    });
  }
  return out;
}

function integratedPeaks(v: unknown): IntegratedPeakDetail[] {
  const out: IntegratedPeakDetail[] = [];
  for (const p of arr(v)) {
    if (!isObj(p) || !isNum(p.peak_number)) continue;
    // Minutes, or seconds converted (old reports may only have the seconds fields).
    const apexMin = num(p.rt_apex_min, num(p.rt_apex, NaN) / 60);
    const startMin = num(p.rt_start_min, num(p.rt_start, NaN) / 60);
    const endMin = num(p.rt_end_min, num(p.rt_end, NaN) / 60);
    if (![apexMin, startMin, endMin].every(Number.isFinite)) continue;
    out.push({
      peak_number: p.peak_number,
      rt_apex: num(p.rt_apex, apexMin * 60),
      rt_start: num(p.rt_start, startMin * 60),
      rt_end: num(p.rt_end, endMin * 60),
      peak_height: num(p.peak_height),
      peak_area: num(p.peak_area),
      rt_apex_min: apexMin,
      rt_start_min: startMin,
      rt_end_min: endMin,
      peak_type: typeof p.peak_type === 'string' ? p.peak_type : undefined,
      width_half_height_min: isNum(p.width_half_height_min) ? p.width_half_height_min : undefined,
      signal_to_noise: optNum(p.signal_to_noise),
      baseline_start: isNum(p.baseline_start) ? p.baseline_start : undefined,
      baseline_end: isNum(p.baseline_end) ? p.baseline_end : undefined,
      apex_intensity: isNum(p.apex_intensity) ? p.apex_intensity : undefined,
    });
  }
  return out;
}

function spectrum(v: unknown): SpectrumPoint[] {
  const out: SpectrumPoint[] = [];
  for (const p of arr(v)) {
    if (!isObj(p) || !isNum(p.mz)) continue;
    out.push({
      mz: p.mz,
      intensity: isNum(p.intensity) ? p.intensity : undefined,
      relative_intensity: isNum(p.relative_intensity) ? p.relative_intensity : undefined,
    });
  }
  return out;
}

function topSpectra(v: unknown): TopSpectrumEntry[] {
  return arr(v)
    .filter(isObj)
    .filter((s) => isNum(s.peak_number))
    .map((s) => ({
      peak_number: s.peak_number as number,
      rt_minutes: isNum(s.rt_minutes) ? s.rt_minutes : undefined,
      aligned_rt_minutes: isNum(s.aligned_rt_minutes) ? s.aligned_rt_minutes : undefined,
      peak_height: isNum(s.peak_height) ? s.peak_height : undefined,
      area_percent: isNum(s.area_percent) ? s.area_percent : undefined,
      spectrum_data: spectrum(s.spectrum_data),
    }));
}

function libraryMatches(v: unknown): LibraryMatchEntry[] {
  const out: LibraryMatchEntry[] = [];
  for (const m of arr(v)) {
    if (!isObj(m) || !isNum(m.peak_number)) continue;
    const name = optStr(m.match_name);
    if (!name) continue;
    const pc = isObj(m.pubchem) && isNum(m.pubchem.cid) ? m.pubchem : null;
    out.push({
      peak_number: m.peak_number,
      match_name: name,
      similarity_score: optNum(m.similarity_score),
      match_score: optNum(m.match_score),
      reverse_score: optNum(m.reverse_score),
      inchikey: optStr(m.inchikey),
      formula: optStr(m.formula),
      exact_mass: optNum(m.exact_mass),
      library_id: optStr(m.library_id),
      library_source: optStr(m.library_source),
      library_spectrum: spectrum(m.library_spectrum),
      alternatives: arr(m.alternatives)
        .filter(isObj)
        .filter((a) => optStr(a.match_name))
        .map((a) => ({
          match_name: str(a.match_name),
          match_score: optNum(a.match_score),
          inchikey: optStr(a.inchikey),
          formula: optStr(a.formula),
          reverse_score: optNum(a.reverse_score),
          library_id: optStr(a.library_id),
        })),
      pubchem: pc
        ? {
            cid: pc.cid as number,
            title: optStr(pc.title),
            iupac_name: optStr(pc.iupac_name),
            formula: optStr(pc.formula),
            monoisotopic_mass: optNum(pc.monoisotopic_mass),
            smiles: optStr(pc.smiles),
            url: str(pc.url, `https://pubchem.ncbi.nlm.nih.gov/compound/${pc.cid}`),
            image_url: optStr(pc.image_url),
          }
        : null,
      matched_ions: optNum(m.matched_ions),
      library_collection: optStr(m.library_collection),
      library_license: optStr(m.library_license),
      library_url: optStr(m.library_url),
    });
  }
  return out;
}

function massCandidates(v: unknown): MassCandidateEntry[] {
  return arr(v)
    .filter(isObj)
    .filter((e) => isNum(e.peak_number))
    .map((e) => ({
      peak_number: e.peak_number as number,
      rt_minutes: isNum(e.rt_minutes) ? e.rt_minutes : undefined,
      ion_mz: num(e.ion_mz, NaN),
      assumption: str(e.assumption, '?'),
      neutral_mass: num(e.neutral_mass, NaN),
      ppm: num(e.ppm, NaN),
      error: typeof e.error === 'string' ? e.error : undefined,
      candidates: arr(e.candidates)
        .filter(isObj)
        .filter((c) => isNum(c.cid))
        .map((c) => ({
          cid: c.cid as number,
          name: str(c.name, `CID ${c.cid}`),
          formula: optStr(c.formula),
          monoisotopic_mass: optNum(c.monoisotopic_mass),
          ppm_error: num(c.ppm_error, NaN),
          url: str(c.url, `https://pubchem.ncbi.nlm.nih.gov/compound/${c.cid}`),
        })),
    }));
}

function sample(raw: Obj, idx: number, fallbackChrom?: MultiChromatogramEntry): SampleAnalysis {
  const smoothed = points(raw.smoothed_chromatogram_data);
  const rawChrom = points(raw.raw_chromatogram_data);
  const aligned = points(raw.aligned_chromatogram_data);
  const quant = quantReport(raw.quantitative_report);
  const trace = smoothed.length > 0 ? smoothed : rawChrom;
  const rtRange = arr(raw.rt_range_min);
  const range: [number, number] =
    rtRange.length === 2 && isNum(rtRange[0]) && isNum(rtRange[1])
      ? [rtRange[0], rtRange[1]]
      : trace.length > 0
        ? [trace[0].rt_min, trace[trace.length - 1].rt_min]
        : [0, 0];
  const scan = isObj(raw.scan_selection) ? raw.scan_selection : null;
  const proc = isObj(raw.processing) ? raw.processing : null;
  return {
    filename: str(raw.filename, fallbackChrom?.filename ?? `Sample ${idx + 1}`),
    shift_seconds: num(raw.shift_seconds),
    total_scans: num(raw.total_scans, trace.length),
    rt_range_min: range,
    tic_max: num(raw.tic_max, maxOf(trace.map((p) => p.intensity))),
    total_peak_area: num(raw.total_peak_area, quant.reduce((acc, p) => acc + p.peak_area, 0)),
    raw_chromatogram_data: rawChrom,
    smoothed_chromatogram_data: trace,
    aligned_chromatogram_data: aligned.length > 0 ? aligned : fallbackChrom?.data ?? trace,
    baseline_chromatogram_data: points(raw.baseline_chromatogram_data),
    scan_selection:
      scan && typeof scan.used_group === 'string'
        ? {
            used_group: scan.used_group,
            used_scans: num(scan.used_scans),
            file_scans: num(scan.file_scans),
            groups: arr(scan.groups)
              .filter(isObj)
              .map((g) => ({
                group: str(g.group),
                scans: num(g.scans),
                signal_percent: num(g.signal_percent),
                targeted: Boolean(g.targeted),
                used: Boolean(g.used),
              })),
          }
        : undefined,
    processing: proc
      ? {
          smoothing_half_window: num(proc.smoothing_half_window),
          scan_interval_seconds: optNum(proc.scan_interval_seconds),
          baseline_window_seconds: num(proc.baseline_window_seconds),
          noise_sigma: optNum(proc.noise_sigma),
          min_signal_to_noise: num(proc.min_signal_to_noise),
          noise_threshold_percent: num(proc.noise_threshold_percent, NaN),
          height_threshold: num(proc.height_threshold),
        }
      : undefined,
    quantitative_report: quant,
    integrated_peaks_details: integratedPeaks(raw.integrated_peaks_details),
    top_spectra_data: topSpectra(raw.top_spectra_data),
  };
}

/** Fills every field the comparison view reads; missing numbers become NaN (shown as "—"). */
function comparison(v: unknown): SampleComparison | null {
  if (!isObj(v)) return null;
  const verdict = isObj(v.verdict) ? v.verdict : {};
  const tic = isObj(v.tic_metrics) ? v.tic_metrics : {};
  const reg = isObj(tic.regression) ? tic.regression : {};
  const tis = isObj(v.tis_comparison) ? v.tis_comparison : {};
  const pm = isObj(v.peak_matching) ? v.peak_matching : {};
  const ba = isObj(pm.bland_altman) ? pm.bland_altman : {};
  const sp = isObj(v.spectral_pca) ? v.spectral_pca : {};
  const wp = isObj(v.whole_sample_pca) ? v.whole_sample_pca : {};
  const evr = (x: unknown): [number, number] => {
    const a = arr(x);
    return [num(a[0], NaN), num(a[1], NaN)];
  };
  const tisPts = (x: unknown) =>
    arr(x)
      .filter(isObj)
      .map((p) => ({ mz: num(p.mz, NaN), relative_intensity: num(p.relative_intensity) }))
      .filter((p) => Number.isFinite(p.mz));
  const unmatched = (x: unknown) =>
    arr(x)
      .filter(isObj)
      .map((u) => ({ peak_number: num(u.peak_number), rt_min: num(u.rt_min, NaN), area_percent: num(u.area_percent, NaN) }));
  const level = verdict.level === 'high' || verdict.level === 'moderate' || verdict.level === 'low' ? verdict.level : 'low';
  const NaN_ = Number.NaN;
  return {
    sample1_name: str(v.sample1_name, 'Sample 1'),
    sample2_name: str(v.sample2_name, 'Sample 2'),
    verdict: {
      level,
      label: str(verdict.label, 'Sample comparison'),
      summary: str(verdict.summary),
    },
    tic_metrics: {
      pearson_r: num(tic.pearson_r, NaN_),
      r_squared: num(tic.r_squared, NaN_),
      spearman_rho: num(tic.spearman_rho, NaN_),
      cosine_similarity: num(tic.cosine_similarity, NaN_),
      bray_curtis_dissimilarity: num(tic.bray_curtis_dissimilarity, NaN_),
      regression: { slope: num(reg.slope, NaN_), intercept: num(reg.intercept, NaN_) },
      scatter_points: arr(tic.scatter_points)
        .filter(isObj)
        .map((p) => ({
          rt_min: num(p.rt_min, NaN_),
          sample1_intensity: num(p.sample1_intensity, NaN_),
          sample2_intensity: num(p.sample2_intensity, NaN_),
        })),
    },
    tis_comparison: {
      cosine_similarity: num(tis.cosine_similarity, NaN_),
      sample1_tis: tisPts(tis.sample1_tis),
      sample2_tis: tisPts(tis.sample2_tis),
    },
    peak_matching: {
      rt_tolerance_min: num(pm.rt_tolerance_min, NaN_),
      matched_count: num(pm.matched_count),
      sample1_total_peaks: num(pm.sample1_total_peaks),
      sample2_total_peaks: num(pm.sample2_total_peaks),
      jaccard_overlap: num(pm.jaccard_overlap, NaN_),
      mean_spectral_cosine: optNum(pm.mean_spectral_cosine),
      peak_area_r_squared: num(pm.peak_area_r_squared, NaN_),
      matched_peaks: arr(pm.matched_peaks)
        .filter(isObj)
        .map((r, i) => ({
          pair_id: str(r.pair_id, `P${i + 1}`),
          sample1_peak: num(r.sample1_peak),
          sample2_peak: num(r.sample2_peak),
          rt_min: num(r.rt_min, NaN_),
          rt_diff_min: num(r.rt_diff_min, NaN_),
          area1_percent: num(r.area1_percent, NaN_),
          area2_percent: num(r.area2_percent, NaN_),
          log2_fold_change: num(r.log2_fold_change, NaN_),
          spectral_cosine: optNum(r.spectral_cosine),
        })),
      unmatched_sample1: unmatched(pm.unmatched_sample1),
      unmatched_sample2: unmatched(pm.unmatched_sample2),
      bland_altman: {
        mean_bias: num(ba.mean_bias, NaN_),
        sd_diff: num(ba.sd_diff, NaN_),
        upper_loa: num(ba.upper_loa, NaN_),
        lower_loa: num(ba.lower_loa, NaN_),
        points: arr(ba.points)
          .filter(isObj)
          .map((p) => ({
            label: str(p.label),
            rt_min: num(p.rt_min, NaN_),
            mean_area_pct: num(p.mean_area_pct, NaN_),
            diff_area_pct: num(p.diff_area_pct, NaN_),
          })),
      },
    },
    spectral_pca: {
      explained_variance_ratio: evr(sp.explained_variance_ratio),
      scores: arr(sp.scores)
        .filter(isObj)
        .map((s) => ({
          sample_index: num(s.sample_index),
          sample_name: str(s.sample_name),
          peak_number: num(s.peak_number),
          rt_min: num(s.rt_min, NaN_),
          area_percent: num(s.area_percent, NaN_),
          pair_id: optStr(s.pair_id),
          pc1: num(s.pc1, NaN_),
          pc2: num(s.pc2, NaN_),
        })),
      loadings: arr(sp.loadings)
        .filter(isObj)
        .map((l) => ({ mz: num(l.mz), pc1: num(l.pc1, NaN_), pc2: num(l.pc2, NaN_), magnitude: num(l.magnitude, NaN_) })),
    },
    whole_sample_pca: {
      explained_variance_ratio: evr(wp.explained_variance_ratio),
      scores: arr(wp.scores)
        .filter(isObj)
        .map((s) => ({ sample_index: num(s.sample_index), sample_name: str(s.sample_name), pc1: num(s.pc1, NaN_), pc2: num(s.pc2, NaN_) })),
      rt_loadings: arr(wp.rt_loadings)
        .filter(isObj)
        .map((r) => ({ rt_min: num(r.rt_min, NaN_), pc1_loading: num(r.pc1_loading, NaN_) })),
    },
  };
}

const optBool = (v: unknown): boolean => v === true;
const numMatrix = (v: unknown, n: number): (number | null)[][] =>
  Array.from({ length: n }, (_, i) => {
    const row = arr(arr(v)[i]);
    return Array.from({ length: n }, (_, j) => optNum(row[j]));
  });

/** All-runs similarity and the cross-sample feature table; null when absent or malformed. */
function multiComparison(v: unknown): MultiComparison | null {
  if (!isObj(v)) return null;
  const names = arr(v.sample_names).map((x, i) => str(x, `Sample ${i + 1}`));
  const n = names.length;
  if (n < 2) return null;
  const groupsRaw = arr(v.groups);
  const groups = groupsRaw.length === n ? groupsRaw.map((g) => str(g)) : null;
  const fa = isObj(v.feature_alignment) ? v.feature_alignment : {};
  const cl = isObj(v.clustering) ? v.clustering : {};
  const order = arr(cl.order).filter(isNum);
  const dendro = isObj(cl.dendrogram) ? cl.dendrogram : null;
  const pca = isObj(v.pca) ? v.pca : {};
  const evr = arr(pca.explained_variance_ratio);
  const features: GcmsFeature[] = arr(v.features)
    .filter(isObj)
    .map((f, k) => ({
      id: str(f.id, `F${k + 1}`),
      rt_min: num(f.rt_min, NaN),
      rt_spread_min: num(f.rt_spread_min),
      areas: Array.from({ length: n }, (_, i) => num(arr(f.areas)[i])),
      detected: Array.from({ length: n }, (_, i) => Boolean(arr(f.detected)[i])),
      n_detected: num(f.n_detected),
      peak_numbers: Array.from({ length: n }, (_, i) => optNum(arr(f.peak_numbers)[i])),
      base_peak_mz: optNum(f.base_peak_mz),
      spectral_consistency: optNum(f.spectral_consistency),
      name: optStr(f.name),
      match_score: optNum(f.match_score),
      name_source: optStr(f.name_source),
    }))
    .filter((f) => Number.isFinite(f.rt_min));
  return {
    sample_names: names,
    groups,
    n_samples: n,
    note: optStr(v.note),
    feature_alignment: {
      rt_tolerance_min: num(fa.rt_tolerance_min, NaN),
      min_spectral_cosine: num(fa.min_spectral_cosine, NaN),
      area_measure: str(fa.area_measure, 'area %'),
      log_offset: num(fa.log_offset, NaN),
    },
    features,
    pairwise: arr(v.pairwise)
      .filter(isObj)
      .map((m) => ({
        key: str(m.key),
        label: str(m.label, str(m.key)),
        description: str(m.description),
        matrix: numMatrix(m.matrix, n),
      })),
    clustering: {
      method: optStr(cl.method) ?? undefined,
      distance: optStr(cl.distance) ?? undefined,
      order: order.length === n ? order : names.map((_, i) => i),
      dendrogram:
        dendro && arr(dendro.icoord).length > 0
          ? {
              icoord: arr(dendro.icoord).map((r) => arr(r).map((x) => num(x))),
              dcoord: arr(dendro.dcoord).map((r) => arr(r).map((x) => num(x))),
            }
          : null,
    },
    pca: {
      method: str(pca.method),
      explained_variance_ratio: [num(evr[0], NaN), num(evr[1], NaN)],
      scores: arr(pca.scores)
        .filter(isObj)
        .map((s) => ({
          sample_index: num(s.sample_index),
          sample_name: str(s.sample_name),
          group: optStr(s.group),
          pc1: num(s.pc1, NaN),
          pc2: num(s.pc2, NaN),
        })),
    },
    similarity_summary: str(v.similarity_summary),
  };
}

const VERDICT_LEVELS: GroupVerdictLevel[] = ['different', 'some_differences', 'no_evidence', 'underpowered', 'not_tested'];

/** Group tests; null when absent or malformed. */
function groupStatistics(v: unknown): GroupStatistics | null {
  if (!isObj(v)) return null;
  const verdict = isObj(v.verdict) ? v.verdict : {};
  const level = VERDICT_LEVELS.find((l) => l === verdict.level) ?? 'not_tested';
  const design = isObj(v.design) ? v.design : null;
  const perm = isObj(v.permanova) ? v.permanova : null;
  const ft = isObj(v.feature_tests) ? v.feature_tests : null;
  const strings = (x: unknown) => arr(x).filter((s): s is string => typeof s === 'string');
  const results: FeatureTestResult[] = arr(v.feature_results)
    .filter(isObj)
    .map((r) => {
      const between = arr(r.fold_change_between);
      return {
        feature_id: str(r.feature_id),
        group_means: arr(r.group_means).map(optNum),
        group_sds: arr(r.group_sds).map(optNum),
        group_detected: arr(r.group_detected).map((x) => num(x)),
        log2_fold_change: optNum(r.log2_fold_change),
        fold_change_between: [str(between[0]), str(between[1])] as [string, string],
        statistic: optNum(r.statistic),
        p_value: optNum(r.p_value),
        q_value: optNum(r.q_value),
        neg_log10_p: optNum(r.neg_log10_p),
        testable: optBool(r.testable),
        reason: optStr(r.reason),
        significant: optBool(r.significant),
      };
    });
  return {
    status: v.status === 'tested' ? 'tested' : 'not_tested',
    groups: arr(v.groups)
      .filter(isObj)
      .map((g) => ({
        name: str(g.name),
        n: num(g.n),
        sample_indices: arr(g.sample_indices).filter(isNum),
        samples: strings(g.samples),
        mean_within_distance: optNum(g.mean_within_distance),
      })),
    design: design
      ? {
          group_sizes: arr(design.group_sizes).filter(isNum),
          distinct_partitions: num(design.distinct_partitions),
          min_possible_p: optNum(design.min_possible_p),
          can_reach_alpha: optBool(design.can_reach_alpha),
          explanation: str(design.explanation),
        }
      : null,
    permanova: perm
      ? {
          pseudo_f: optNum(perm.pseudo_f),
          pseudo_f_infinite: optBool(perm.pseudo_f_infinite),
          r_squared: optNum(perm.r_squared),
          p_value: optNum(perm.p_value),
          permutations: num(perm.permutations),
          exact: optBool(perm.exact),
          distinct_partitions: num(perm.distinct_partitions),
          min_possible_p: optNum(perm.min_possible_p),
          note: optStr(perm.note),
          distance: str(perm.distance, 'Bray-Curtis'),
        }
      : null,
    feature_tests: ft
      ? {
          test: str(ft.test),
          transform: str(ft.transform),
          offset: num(ft.offset, NaN),
          fold_change: str(ft.fold_change),
          fdr_method: str(ft.fdr_method, 'Benjamini-Hochberg'),
          alpha: num(ft.alpha, 0.05),
          n_features: num(ft.n_features),
          n_tested: num(ft.n_tested),
          n_not_testable: num(ft.n_not_testable),
          n_significant: num(ft.n_significant),
          enabled: optBool(ft.enabled),
        }
      : null,
    feature_results: results,
    verdict: {
      level,
      headline: str(verdict.headline),
      details: strings(verdict.details),
      caveats: strings(verdict.caveats),
    },
  };
}

/**
 * True for results from the Python worker (Invoka shape), even when only the reduced
 * IPFS artifact was kept. Old R-worker results return false and use the legacy view.
 */
export function isModernGcmsResults(raw: unknown): boolean {
  if (!isObj(raw)) return false;
  if (arr(raw.samples).some((s) => isObj(s) && Array.isArray(s.quantitative_report))) return true;
  const peaks = arr(raw.integrated_peaks_details);
  if (peaks.some((p) => isObj(p) && ('baseline_start' in p || 'apex_intensity' in p || 'peak_type' in p))) return true;
  if (arr(raw.quantitative_report).some((q) => isObj(q) && 'peak_type' in q)) return true;
  if (arr(raw.library_matches).some((m) => isObj(m) && ('match_score' in m || 'alternatives' in m || 'pubchem' in m))) {
    return true;
  }
  if (isObj(raw.comparison) && isObj(raw.comparison.tic_metrics)) return true;
  if (isObj(raw.multi_comparison)) return true;
  return false;
}

/** Any results object to a fully populated GcmsAnalysisResults. */
export function normalizeGcmsResults(raw: unknown): GcmsAnalysisResults {
  const r: Obj = isObj(raw) ? raw : {};
  const chromAfter = multiChrom(r.chromatograms_after_alignment);
  const chromBefore = multiChrom(r.chromatograms_before_alignment);

  let samples = arr(r.samples)
    .filter(isObj)
    .map((s, i) => sample(s, i, chromAfter[i]));
  samples = samples.filter((s) => s.smoothed_chromatogram_data.length > 0 || s.quantitative_report.length > 0);
  if (samples.length === 0) {
    // Single-sample (or reduced) report: the first sample's data is at the top level.
    samples = [sample(r, 0, chromAfter[0])];
  }

  const primary = samples[0];
  return {
    samples,
    quantitative_report: primary.quantitative_report,
    integrated_peaks_details: primary.integrated_peaks_details,
    top_spectra_data: primary.top_spectra_data,
    raw_chromatogram_data: primary.raw_chromatogram_data,
    smoothed_chromatogram_data: primary.smoothed_chromatogram_data,
    baseline_chromatogram_data: primary.baseline_chromatogram_data,
    chromatograms_before_alignment: chromBefore,
    chromatograms_after_alignment: chromAfter,
    retention_time_deviation: deviations(r.retention_time_deviation),
    library_matches: libraryMatches(r.library_matches),
    mass_candidates: massCandidates(r.mass_candidates),
    mass_search: isObj(r.mass_search)
      ? {
          high_resolution: Boolean(r.mass_search.high_resolution),
          rule: optStr(r.mass_search.rule) ?? undefined,
          polarity: optStr(r.mass_search.polarity) ?? undefined,
          polarity_source: optStr(r.mass_search.polarity_source) ?? undefined,
          assumptions: arr(r.mass_search.assumptions).map((a) => str(a)),
          ppm: isNum(r.mass_search.ppm) ? r.mass_search.ppm : undefined,
          note: optStr(r.mass_search.note) ?? undefined,
        }
      : null,
    comparison: comparison(r.comparison),
    multi_comparison: multiComparison(r.multi_comparison),
    group_statistics: groupStatistics(r.group_statistics),
    spectral_library: isObj(r.spectral_library)
      ? {
          available: Boolean(r.spectral_library.available),
          source: optStr(r.spectral_library.source),
          source_url: optStr(r.spectral_library.source_url),
          downloaded: optStr(r.spectral_library.downloaded),
          records: optNum(r.spectral_library.records),
          license: optStr(r.spectral_library.license),
          attribution: optStr(r.spectral_library.attribution),
          scoring: optStr(r.spectral_library.scoring),
          error: optStr(r.spectral_library.error),
        }
      : null,
    warnings: arr(r.warnings).filter((w): w is string => typeof w === 'string'),
  };
}
