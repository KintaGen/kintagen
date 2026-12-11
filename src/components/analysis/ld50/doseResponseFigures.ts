// Plot figures for dose-response results, shared by the on-screen view and the PNG export.
import type { Data, Layout } from 'plotly.js';
import type { DoseResponseSample, EffectiveDose } from '../../../types/doseresponse';

/** Categorical slots in fixed order (validated light palette); the plots sit on white cards. */
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
/** Marker shapes per series, so identity never rests on colour alone. */
export const SYMBOLS = ['circle', 'square', 'diamond', 'triangle-up', 'triangle-down', 'pentagon', 'hexagon', 'star'];
export const LEVELS = [0.1, 0.5, 0.9] as const;

export function seriesColor(index: number): string {
  // Past eight series a generated hue would clash; fall back to grey (shapes still differ).
  return index < SERIES.length ? SERIES[index] : '#6b7280';
}

export function seriesSymbol(index: number): string {
  return SYMBOLS[index % SYMBOLS.length];
}

/** Four significant figures, without exponent noise for ordinary lab values. */
export function num(value: number | null | undefined, digits = 4): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) < 1e-3 || Math.abs(value) >= 1e6)) return value.toExponential(2);
  return String(Number(value.toPrecision(digits)));
}

export function withUnit(value: number | null | undefined, unit: string | null | undefined): string {
  const text = num(value);
  return text === '—' || !unit ? text : `${text} ${unit}`;
}

export function fmtP(p: number | null | undefined): string {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—';
  if (p < 0.001) return '< 0.001';
  return p < 0.1 ? p.toFixed(3) : p.toFixed(2);
}

const CONCENTRATION_UNIT = /\/\s*(l|ml|m3|m³)$|^ppm$|^ppb$|mol\/l|^m$|^mm$|^µm$|^um$|^nm$/i;

/** 'LD' for a dose, 'LC' for a concentration. */
export function effectPrefix(unit: string | null | undefined): 'LD' | 'LC' {
  return unit && CONCENTRATION_UNIT.test(unit) ? 'LC' : 'LD';
}

export function effectName(prefix: string, level: number): string {
  return `${prefix}${Math.round(level * 100)}`;
}

function isLevel(ed: EffectiveDose, level: number): boolean {
  return Math.abs(ed.level - level) < 1e-9;
}

/** The sample's LD10 / LD50 / LD90 for its best model (older results: from the model itself). */
export function sampleEffectiveDoses(sample: DoseResponseSample, link?: string): EffectiveDose[] {
  const model = sample.models?.[link ?? sample.best_model] ?? sample.models?.[sample.best_model];
  const source =
    !link && Array.isArray(sample.effective_doses) && sample.effective_doses.length
      ? sample.effective_doses
      : model?.effective_doses ?? [];
  return LEVELS.map(
    (level) => source.find((ed) => isLevel(ed, level)) ?? { level, dose: null, lower: null, upper: null }
  );
}

export function sampleTotals(sample: DoseResponseSample): { doses: number; individuals: number } {
  const observed = sample.observed ?? [];
  return {
    doses: observed.filter((o) => !o.control).length,
    individuals: observed.reduce((sum, o) => sum + (o.total || 0), 0),
  };
}

const AXIS = {
  showgrid: true,
  gridcolor: '#eef1f4',
  zeroline: false,
  linecolor: '#9ca3af',
  ticks: 'outside' as const,
};

/**
 * Plain-number ticks for a log axis spanning a decade or more (Plotly would label 20 as '2').
 * 1-2-5 per decade up to three decades, powers of ten beyond. Narrow ranges keep Plotly's ticks.
 */
export function logTicks(values: number[]): { tickvals?: number[]; ticktext?: string[] } {
  const positive = values.filter((v) => Number.isFinite(v) && v > 0);
  if (!positive.length) return {};
  const lo = Math.min(...positive);
  const hi = Math.max(...positive);
  const span = Math.log10(hi / lo);
  if (span < 1) return {};
  const steps = span <= 3 ? [1, 2, 5] : [1];
  const tickvals: number[] = [];
  for (let d = Math.floor(Math.log10(lo)); d <= Math.ceil(Math.log10(hi)); d += 1) {
    for (const m of steps) {
      const v = m * 10 ** d;
      if (v >= lo * 0.999 && v <= hi * 1.001) tickvals.push(Number(v.toPrecision(6)));
    }
  }
  return { tickvals, ticktext: tickvals.map((v) => num(v, 3)) };
}

function doseAxisTitle(unit: string | null | undefined): string {
  return unit ? `Dose (${unit}, log scale)` : 'Dose (log scale)';
}

/**
 * Every fitted curve with its observed points and, optionally, the LD10/LD50/LD90 markers.
 * No title inside the figure: the card above it carries the title, and the legend sits below.
 */
export function overlayFigure(
  samples: DoseResponseSample[],
  opts: { showLevels?: boolean; prefix?: string } = {}
): { data: Data[]; layout: Partial<Layout> } {
  const showLevels = opts.showLevels ?? true;
  const prefix = opts.prefix ?? effectPrefix(samples.find((s) => s.unit)?.unit);
  const traces: Data[] = [];
  samples.forEach((sample, i) => {
    const colour = seriesColor(i);
    const group = `s${i}`;
    if (sample.curve?.dose?.length) {
      traces.push({
        x: sample.curve.dose,
        y: sample.curve.proportion.map((p) => p * 100),
        type: 'scatter',
        mode: 'lines',
        name: sample.label,
        legendgroup: group,
        line: { color: colour, width: 2 },
        hovertemplate: `${sample.label}: %{x:.4g} → %{y:.1f}%<extra>${sample.best_model} fit</extra>`,
      });
    }
    const treated = (sample.observed ?? []).filter((o) => !o.control);
    traces.push({
      x: treated.map((o) => o.dose),
      y: treated.map((o) => o.proportion * 100),
      type: 'scatter',
      mode: 'markers',
      name: sample.label,
      legendgroup: group,
      showlegend: !sample.curve?.dose?.length,
      marker: { color: colour, size: 9, symbol: seriesSymbol(i), line: { color: '#ffffff', width: 1.5 } },
      customdata: treated.map((o) => [o.affected, o.total] as [number, number]),
      hovertemplate: `${sample.label}: %{x:.4g} — %{customdata[0]:.4g}/%{customdata[1]:.4g} (%{y:.1f}%)<extra>observed</extra>`,
    });
    if (showLevels) {
      const eds = sampleEffectiveDoses(sample).filter((ed) => ed.dose);
      traces.push({
        x: eds.map((ed) => ed.dose as number),
        y: eds.map((ed) => ed.level * 100),
        type: 'scatter',
        mode: 'markers',
        name: `${sample.label} ${prefix}10/50/90`,
        legendgroup: group,
        showlegend: false,
        marker: { color: '#ffffff', size: 11, symbol: 'diamond', line: { color: colour, width: 2.5 } },
        customdata: eds.map((ed) => [effectName(prefix, ed.level), num(ed.lower), num(ed.upper)]),
        hovertemplate: `${sample.label} %{customdata[0]}: %{x:.4g}<br>95% CI %{customdata[1]} – %{customdata[2]}<extra></extra>`,
      });
    }
  });

  const unit = samples.find((s) => s.unit)?.unit ?? null;
  const allDoses = samples.flatMap((s) => [
    ...(s.curve?.dose ?? []),
    ...(s.observed ?? []).filter((o) => !o.control).map((o) => o.dose),
  ]);
  const shapes: NonNullable<Partial<Layout>['shapes']> = showLevels
    ? LEVELS.map((level) => ({
        type: 'line' as const,
        xref: 'paper' as const,
        x0: 0,
        x1: 1,
        y0: level * 100,
        y1: level * 100,
        yref: 'y' as const,
        line: { color: '#cbd5e1', width: 1, dash: 'dot' as const },
        layer: 'below' as const,
      }))
    : [];
  const annotations: NonNullable<Partial<Layout>['annotations']> = showLevels
    ? LEVELS.map((level) => ({
        xref: 'paper' as const,
        x: 1,
        xanchor: 'left' as const,
        y: level * 100,
        yref: 'y' as const,
        text: effectName(prefix, level),
        showarrow: false,
        font: { size: 10, color: '#6b7280' },
      }))
    : [];

  const layout: Partial<Layout> = {
    shapes,
    annotations,
    xaxis: { title: { text: doseAxisTitle(unit) }, type: 'log', ...AXIS, ...logTicks(allDoses) },
    yaxis: { title: { text: 'Responding (%)' }, range: [-4, 104], tickvals: [0, 10, 25, 50, 75, 90, 100], ...AXIS },
    showlegend: true,
    legend: { orientation: 'h', x: 0, xanchor: 'left', y: -0.2, yanchor: 'top', font: { size: 11 } },
    paper_bgcolor: 'white',
    plot_bgcolor: 'white',
    margin: { l: 60, r: 46, t: 36, b: 70 },
    hovermode: 'closest',
  };
  return { data: traces, layout };
}

/** One file's curve, with error bars, the LD10/50/90 markers and the LD50 interval band. */
export function sampleFigure(
  sample: DoseResponseSample,
  link: string,
  prefix: string,
  colour = SERIES[0]
): { data: Data[]; layout: Partial<Layout> } {
  const model = sample.models?.[link] ?? sample.models?.[sample.best_model];
  const treated = (sample.observed ?? []).filter((o) => !o.control);
  const eds = sampleEffectiveDoses(sample, link).filter((ed) => ed.dose);
  const ed50 = eds.find((ed) => isLevel(ed, 0.5));

  // The stored curve is for the best model; draw the selected one from its own coefficients.
  const curveX = sample.curve?.dose ?? [];
  let curveY = (sample.curve?.proportion ?? []).map((p) => p * 100);
  if (model && !model.error && link !== sample.best_model && curveX.length) {
    curveY = curveX.map((d) => {
      const eta = model.intercept + model.slope * Math.log10(d);
      return 100 * (link === 'probit' ? normalCdf(eta) : 1 / (1 + Math.exp(-eta)));
    });
  }

  const traces: Data[] = [
    {
      x: curveX,
      y: curveY,
      type: 'scatter',
      mode: 'lines',
      name: `${link} fit`,
      line: { color: colour, width: 2 },
      hovertemplate: '%{x:.4g} → %{y:.1f}%<extra></extra>',
    },
    {
      x: treated.map((o) => o.dose),
      y: treated.map((o) => o.proportion * 100),
      type: 'scatter',
      mode: 'markers',
      name: 'observed (± binomial SE)',
      marker: { color: '#111827', size: 9, line: { color: '#ffffff', width: 1.5 } },
      error_y: {
        type: 'data',
        array: treated.map((o) => 100 * Math.sqrt((o.proportion * (1 - o.proportion)) / o.total)),
        color: '#6b7280',
        thickness: 1,
        width: 4,
      },
      customdata: treated.map((o) => [o.affected, o.total] as [number, number]),
      hovertemplate: '%{x:.4g}: %{customdata[0]:.4g}/%{customdata[1]:.4g} (%{y:.1f}%)<extra></extra>',
    },
  ];
  if (eds.length) {
    traces.push({
      x: eds.map((ed) => ed.dose as number),
      y: eds.map((ed) => ed.level * 100),
      type: 'scatter',
      mode: 'markers',
      name: `${prefix}10 / ${prefix}50 / ${prefix}90`,
      marker: { color: '#ffffff', size: 12, symbol: 'diamond', line: { color: '#dc2626', width: 2.5 } },
      customdata: eds.map((ed) => [effectName(prefix, ed.level), num(ed.lower), num(ed.upper)]),
      hovertemplate: '%{customdata[0]}: %{x:.4g}<br>95% CI %{customdata[1]} – %{customdata[2]}<extra></extra>',
    });
  }
  const shapes: NonNullable<Partial<Layout>['shapes']> = [];
  if (ed50?.dose && curveX.length) {
    shapes.push(
      { type: 'line', x0: ed50.dose, x1: ed50.dose, y0: 0, y1: 50, xref: 'x', yref: 'y',
        line: { color: '#dc2626', width: 1.2, dash: 'dash' } },
      { type: 'line', x0: curveX[0], x1: ed50.dose, y0: 50, y1: 50, xref: 'x', yref: 'y',
        line: { color: '#dc2626', width: 1.2, dash: 'dash' } },
    );
    if (ed50.lower && ed50.upper) {
      shapes.push({
        type: 'rect', x0: ed50.lower, x1: ed50.upper, y0: 0, y1: 100, xref: 'x', yref: 'y',
        fillcolor: 'rgba(220,38,38,0.08)', line: { width: 0 }, layer: 'below',
      });
    }
  }
  const layout: Partial<Layout> = {
    shapes,
    xaxis: {
      title: { text: doseAxisTitle(sample.unit) }, type: 'log', ...AXIS,
      ...logTicks([...curveX, ...treated.map((o) => o.dose)]),
    },
    yaxis: { title: { text: 'Responding (%)' }, range: [-4, 104], tickvals: [0, 10, 25, 50, 75, 90, 100], ...AXIS },
    showlegend: true,
    legend: { orientation: 'h', x: 0, xanchor: 'left', y: -0.2, yanchor: 'top', font: { size: 11 } },
    paper_bgcolor: 'white',
    plot_bgcolor: 'white',
    margin: { l: 60, r: 20, t: 36, b: 70 },
    hovermode: 'closest',
  };
  return { data: traces, layout };
}

/** Forest plot: one row per file, the effective dose at `level` with its 95% interval. */
export function forestFigure(
  samples: DoseResponseSample[],
  level: number,
  prefix: string
): { data: Data[]; layout: Partial<Layout>; height: number } {
  const traces: Data[] = [];
  const extent: number[] = [];
  const unbounded: NonNullable<Partial<Layout>['annotations']> = [];
  const labels = samples.map((s) => s.label);
  samples.forEach((sample, i) => {
    const ed = sampleEffectiveDoses(sample).find((e) => isLevel(e, level));
    if (!ed?.dose) return;
    const bounded = Boolean(ed.lower && ed.upper);
    extent.push(ed.dose, ...(bounded ? [ed.lower as number, ed.upper as number] : []));
    traces.push({
      x: [ed.dose],
      y: [sample.label],
      type: 'scatter',
      mode: 'markers',
      name: sample.label,
      showlegend: false,
      marker: { color: seriesColor(i), size: 12, symbol: seriesSymbol(i), line: { color: '#ffffff', width: 1.5 } },
      error_x: bounded
        ? {
            type: 'data',
            symmetric: false,
            array: [(ed.upper as number) - ed.dose],
            arrayminus: [ed.dose - (ed.lower as number)],
            color: seriesColor(i),
            thickness: 2,
            width: 6,
          }
        : undefined,
      customdata: [[num(ed.lower), num(ed.upper)]],
      hovertemplate: bounded
        ? `${sample.label} ${effectName(prefix, level)}: %{x:.4g}<br>95% CI %{customdata[0]} – %{customdata[1]}<extra></extra>`
        : `${sample.label} ${effectName(prefix, level)}: %{x:.4g}<br>95% CI not bounded<extra></extra>`,
    });
    if (!bounded) {
      unbounded.push({
        x: Math.log10(ed.dose), y: sample.label, xref: 'x', yref: 'y', text: 'CI not bounded',
        showarrow: false, yshift: 14, font: { size: 10, color: '#b45309' },
      });
    }
  });
  const unit = samples.find((s) => s.unit)?.unit ?? null;
  const height = Math.max(200, 90 + 48 * samples.length);
  const layout: Partial<Layout> = {
    annotations: unbounded,
    xaxis: {
      title: { text: `${effectName(prefix, level)} — ${doseAxisTitle(unit)}` }, type: 'log', ...AXIS,
      ...logTicks(extent),
    },
    yaxis: {
      type: 'category',
      categoryorder: 'array',
      categoryarray: [...labels].reverse(),
      automargin: true,
      showgrid: false,
      linecolor: '#9ca3af',
      ticks: 'outside',
    },
    showlegend: false,
    paper_bgcolor: 'white',
    plot_bgcolor: 'white',
    margin: { l: 20, r: 24, t: 32, b: 52 },
    hovermode: 'closest',
  };
  return { data: traces, layout, height };
}

/** Standard normal CDF (Abramowitz-Stegun 7.1.26 on erf), enough for drawing a curve. */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(x * x) / 2);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}
