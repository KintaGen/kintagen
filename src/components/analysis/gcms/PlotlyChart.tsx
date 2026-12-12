// Ported from Invoka (PlotlyChart.tsx). Uses the plotly.js package installed here instead of
// plotly.js-dist-min, and exposes a PNG export for the analysis artifact.
//
// Every chart of the app goes through this wrapper, which also makes it fit small screens: it
// follows the width of its box (rotation, sidebar, window resizes), and below COMPACT_WIDTH it
// tightens the margins, shrinks fonts, thins the ticks and puts the legend under the plot. On
// touch screens dragging scrolls the page instead of zooming, and the toolbar is hidden.
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import Plotly from 'plotly.js';
import type { Config, Data, Layout } from 'plotly.js';
import { TOUCH_QUERY, useMediaQuery } from '../../../hooks/useMediaQuery';

/** The clicked point: its trace (curveNumber), x and y. */
export interface ChartClick {
  curveNumber: number;
  x: number;
  y: number;
  /** Index of the point in its trace, and the point's customdata (if the trace has any). */
  pointIndex?: number;
  customdata?: unknown;
}

export interface PlotlyChartHandle {
  /** PNG data URL of the chart as drawn, or null. */
  toImage: (opts?: { width?: number; height?: number }) => Promise<string | null>;
}

interface PlotlyChartProps {
  data: Data[];
  layout: Partial<Layout>;
  config?: Partial<Config>;
  className?: string;
  /** Called with the point nearest to a click (Plotly's plotly_click, within ~20 px of a point). */
  onPointClick?: (point: ChartClick) => void;
  /** Called for any click inside the plotting area, in data coordinates (drags are ignored). */
  onPlotClick?: (x: number, y: number) => void;
}

interface PlotAxis {
  _offset: number;
  _length: number;
  p2d: (pixel: number) => number;
}

type ClickableElement = HTMLDivElement & {
  on?: (
    event: string,
    handler: (e: {
      points?: { curveNumber: number; x: unknown; y: unknown; pointIndex?: number; pointNumber?: number; customdata?: unknown }[];
    }) => void
  ) => void;
  removeAllListeners?: (event: string) => void;
  _fullLayout?: { xaxis?: PlotAxis; yaxis?: PlotAxis };
};

/** Readable on a white card inside the app's dark panels. */
const BASE_FONT = { family: 'Inter, Arial, sans-serif', color: '#1f2937', size: 11 };

/** Charts narrower than this (px) get the compact layout. */
export const COMPACT_WIDTH = 520;

type AnyRecord = Record<string, unknown>;
const isRecord = (v: unknown): v is AnyRecord => typeof v === 'object' && v !== null && !Array.isArray(v);
const capSize = (font: unknown, max: number) => {
  const f = isRecord(font) ? font : {};
  const size = typeof f.size === 'number' ? Math.min(f.size, max) : max;
  return { ...f, size };
};
/** Plotly titles do not wrap: cut long ones to what fits in the width. */
const fitTitle = (text: string, width: number, px: number) => {
  const max = Math.max(12, Math.floor((width - 16) / (px * 0.58)));
  const plain = text.replace(/<[^>]+>/g, '');
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : text;
};

/**
 * The layout of a chart drawn in a narrow box: tighter margins (axes grow them back as needed with
 * automargin), smaller fonts, fewer ticks, a short title and the legend in rows under the plot.
 * Exported so a chart can be checked on its own; PlotlyChart applies it by itself.
 */
export function compactLayout(layout: Partial<Layout>, width: number): Partial<Layout> {
  const out: AnyRecord = { ...layout };
  out.font = capSize(layout.font, 10);

  const title = layout.title as unknown;
  if (typeof title === 'string') {
    out.title = { text: fitTitle(title, width, 12), font: { size: 12 }, x: 0.01, xanchor: 'left' };
  } else if (isRecord(title) && typeof title.text === 'string') {
    out.title = { ...title, text: fitTitle(title.text, width, 12), font: capSize(title.font, 12), x: 0.01, xanchor: 'left' };
  }
  const hasTitle = isRecord(out.title) && typeof out.title.text === 'string' && out.title.text.length > 0;

  const m = isRecord(layout.margin) ? layout.margin : {};
  const num = (v: unknown, d: number) => (typeof v === 'number' ? v : d);
  const showLegend = layout.showlegend !== false && !(isRecord(layout.legend) && (layout.legend as AnyRecord).visible === false);
  // Labels placed right of the plot (paper x >= 1, e.g. "LD50" level marks) keep room on that side.
  const labelsRight = (layout.annotations ?? []).some(
    (a) => isRecord(a) && a.xref === 'paper' && typeof a.x === 'number' && a.x >= 1
  );
  out.margin = {
    ...m,
    l: Math.min(num(m.l, 80), 44),
    r: Math.min(num(m.r, 80), labelsRight ? 40 : 10),
    t: Math.min(num(m.t, 100), hasTitle ? 34 : 12),
    b: Math.min(num(m.b, 80), 40),
    pad: 0,
  };

  for (const key of Object.keys(layout)) {
    if (!/^[xy]axis\d*$/.test(key)) continue;
    const axis = (layout as AnyRecord)[key];
    if (!isRecord(axis)) continue;
    const next: AnyRecord = { ...axis, tickfont: capSize(axis.tickfont, 9) };
    if (axis.automargin !== false) next.automargin = true;
    const categorical = axis.type === 'category' || Array.isArray(axis.tickvals);
    if (!categorical) next.nticks = Math.min(typeof axis.nticks === 'number' && axis.nticks > 0 ? axis.nticks : 6, key.startsWith('x') ? 5 : 6);
    if (isRecord(axis.title)) {
      next.title = { ...axis.title, font: capSize(axis.title.font, 10), standoff: 4 };
    }
    out[key] = next;
  }

  if (showLegend) {
    const legend = isRecord(layout.legend) ? layout.legend : {};
    out.legend = {
      ...legend,
      orientation: 'h',
      x: 0,
      xanchor: 'left',
      y: 0,
      yref: 'container',
      yanchor: 'bottom',
      font: capSize(legend.font, 9),
      itemwidth: 30,
      tracegroupgap: 0,
    };
  }

  if (Array.isArray(layout.annotations)) {
    out.annotations = layout.annotations.map((a) =>
      isRecord(a) ? { ...a, font: capSize((a as AnyRecord).font, 9) } : a
    );
  }
  return out as Partial<Layout>;
}

export const PlotlyChart = forwardRef<PlotlyChartHandle, PlotlyChartProps>(
  ({ data, layout, config, className = 'w-full h-96', onPointClick, onPlotClick }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const touch = useMediaQuery(TOUCH_QUERY);
    // Width of the chart's box (-1 until first measured; small changes are ignored to avoid redraws).
    const [boxWidth, setBoxWidth] = useState(typeof ResizeObserver === 'undefined' ? 0 : -1);
    const measured = boxWidth >= 0;
    const compact = boxWidth > 0 && boxWidth < COMPACT_WIDTH;
    // The figure as given, for a full-size export whatever the screen.
    const figureRef = useRef({ data, layout, config });
    figureRef.current = { data, layout, config };
    // The latest handlers, so a new callback does not redraw the chart.
    const clickRef = useRef(onPointClick);
    clickRef.current = onPointClick;
    const plotClickRef = useRef(onPlotClick);
    plotClickRef.current = onPlotClick;

    useImperativeHandle(
      ref,
      () => ({
        toImage: async (opts) => {
          const el = containerRef.current;
          if (!el || !(el as ClickableElement)._fullLayout) return null;
          try {
            // Drawn compact: export the full layout instead, so the file looks the same from any device.
            const narrow = el.clientWidth > 0 && el.clientWidth < COMPACT_WIDTH;
            const fig = figureRef.current;
            const source = narrow
              ? {
                  data: fig.data,
                  layout: { ...fig.layout, font: { ...BASE_FONT, ...(fig.layout.font ?? {}) } },
                  config: { displaylogo: false, ...fig.config },
                }
              : el;
            return await Plotly.toImage(source, {
              format: 'png',
              width: opts?.width ?? 1200,
              height: opts?.height ?? 600,
              scale: 1,
            });
          } catch (e) {
            console.error('Plot export failed:', e);
            return null;
          }
        },
      }),
      []
    );

    // Any click in the plotting area (not only near a data point), converted to data coordinates.
    // The press is caught on the chart; the release on the window, because Plotly covers the page
    // with its own drag layer while the button is down (the release never reaches the chart).
    useEffect(() => {
      const el = containerRef.current as ClickableElement | null;
      if (!el) return;
      let down: { x: number; y: number } | null = null;
      const onDown = (e: MouseEvent) => {
        down = { x: e.clientX, y: e.clientY };
      };
      const onUp = (e: MouseEvent) => {
        const start = down;
        down = null;
        if (!start || !plotClickRef.current) return;
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return; // a drag (zoom), not a click
        const xa = el._fullLayout?.xaxis;
        const ya = el._fullLayout?.yaxis;
        if (!xa || !ya || typeof xa.p2d !== 'function' || typeof ya.p2d !== 'function') return;
        const rect = el.getBoundingClientRect();
        const px = e.clientX - rect.left - xa._offset;
        const py = e.clientY - rect.top - ya._offset;
        if (px < 0 || px > xa._length || py < 0 || py > ya._length) return;
        const x = xa.p2d(px);
        const y = ya.p2d(py);
        if (Number.isFinite(x)) plotClickRef.current(x, y);
      };
      el.addEventListener('mousedown', onDown, true);
      window.addEventListener('mouseup', onUp, true);
      return () => {
        el.removeEventListener('mousedown', onDown, true);
        window.removeEventListener('mouseup', onUp, true);
      };
    }, []);

    // Follow the box: redraw at the new size, and switch to the compact layout when narrow.
    useEffect(() => {
      const el = containerRef.current;
      if (!el || typeof ResizeObserver === 'undefined') return;
      let frame = 0;
      const ro = new ResizeObserver((entries) => {
        const w = Math.round(entries[0]?.contentRect.width ?? 0);
        setBoxWidth((prev) =>
          prev < 0 || Math.abs(prev - w) >= 8 || (prev < COMPACT_WIDTH) !== (w < COMPACT_WIDTH) ? w : prev
        );
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          if ((el as ClickableElement)._fullLayout) {
            try {
              Plotly.Plots.resize(el);
            } catch {
              /* not drawn yet */
            }
          }
        });
      });
      ro.observe(el);
      return () => {
        cancelAnimationFrame(frame);
        ro.disconnect();
      };
    }, []);

    const shownLayout = useMemo(() => {
      const base = compact ? compactLayout(layout, boxWidth) : layout;
      const font = { ...BASE_FONT, ...(compact ? { size: 10 } : {}), ...(base.font ?? {}) };
      // On touch screens a drag scrolls the page; a tap still selects and shows the hover label.
      return { ...base, font, autosize: true, ...(touch ? { dragmode: false as const } : {}) };
      // boxWidth only matters when compact (title length); rounding keeps redraws rare.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [layout, compact, compact ? boxWidth : 0, touch]);

    const shownConfig = useMemo<Partial<Config>>(
      () => ({
        responsive: true,
        displaylogo: false,
        ...config,
        ...(compact || touch ? { displayModeBar: false, scrollZoom: false } : {}),
      }),
      [config, compact, touch]
    );

    useEffect(() => {
      let active = true;
      const el = containerRef.current as ClickableElement | null;
      // Wait for the first measure, so a phone does not draw the wide layout first.
      if (!el || !measured) return;

      (async () => {
        try {
          await Plotly.react(el, data, shownLayout, shownConfig);
        } catch (e) {
          console.error('Plotly render failed:', e);
          return;
        }
        if (!active) return;
        el.removeAllListeners?.('plotly_click');
        el.on?.('plotly_click', (event) => {
          const p = event.points?.[0];
          if (!p || !clickRef.current) return;
          const x = Number(p.x);
          const y = Number(p.y);
          if (Number.isFinite(x) || p.customdata !== undefined) {
            clickRef.current({
              curveNumber: p.curveNumber,
              x,
              y,
              pointIndex: p.pointIndex ?? p.pointNumber,
              customdata: p.customdata,
            });
          }
        });
      })();

      return () => {
        active = false;
      };
    }, [data, shownLayout, shownConfig, measured]);

    // Free Plotly's resources once, when the chart goes away.
    useEffect(() => {
      const el = containerRef.current;
      return () => {
        if (el) Plotly.purge(el);
      };
    }, []);

    // min-w-0 / max-w-full: a chart never pushes its column (or the page) wider than the screen.
    return <div ref={containerRef} className={`min-w-0 max-w-full ${className}`} />;
  }
);
PlotlyChart.displayName = 'PlotlyChart';
