// Ported from Invoka (PlotlyChart.tsx). Uses the plotly.js package installed here instead of
// plotly.js-dist-min, and exposes a PNG export for the analysis artifact.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import Plotly from 'plotly.js';
import type { Config, Data, Layout } from 'plotly.js';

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

export const PlotlyChart = forwardRef<PlotlyChartHandle, PlotlyChartProps>(
  ({ data, layout, config, className = 'w-full h-96', onPointClick, onPlotClick }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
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
            return await Plotly.toImage(el, {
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

    useEffect(() => {
      let active = true;
      const el = containerRef.current as ClickableElement | null;
      if (!el) return;

      (async () => {
        try {
          await Plotly.react(
            el,
            data,
            { ...layout, font: { ...BASE_FONT, ...(layout.font ?? {}) } },
            { responsive: true, displaylogo: false, ...config }
          );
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
    }, [data, layout, config]);

    // Free Plotly's resources once, when the chart goes away.
    useEffect(() => {
      const el = containerRef.current;
      return () => {
        if (el) Plotly.purge(el);
      };
    }, []);

    return <div ref={containerRef} className={className} />;
  }
);
PlotlyChart.displayName = 'PlotlyChart';
