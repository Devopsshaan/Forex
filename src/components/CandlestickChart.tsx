import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { OHLCBar } from '../shared/types.ts';

interface CandlestickChartProps {
  bars: OHLCBar[];
  digits: number;
  height?: number;
  showVolumeProxy?: boolean;
  showEmaOverlay?: boolean;
}

function calcEma(bars: OHLCBar[], period: number): Array<{ time: UTCTimestamp; value: number }> {
  if (bars.length < period) return [];
  const k = 2 / (period + 1);
  let ema = bars.slice(0, period).reduce((acc, b) => acc + b.close, 0) / period;
  const out: Array<{ time: UTCTimestamp; value: number }> = [{ time: bars[period - 1].timestamp as UTCTimestamp, value: ema }];
  for (let i = period; i < bars.length; i++) {
    ema = bars[i].close * k + ema * (1 - k);
    out.push({ time: bars[i].timestamp as UTCTimestamp, value: ema });
  }
  return out;
}

export function CandlestickChart({
  bars,
  digits,
  height = 340,
  showVolumeProxy = true,
  showEmaOverlay = true,
}: CandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const emaRef = useRef<ISeriesApi<'Line'> | null>(null);
  const hasFittedRef = useRef(false);
  const barsByTimeRef = useRef<Map<number, OHLCBar>>(new Map());

  const [hoveredBar, setHoveredBar] = useState<OHLCBar | null>(null);
  const [emaEnabled, setEmaEnabled] = useState(showEmaOverlay);

  const latestBar = bars.length > 0 ? bars[bars.length - 1] : null;
  const activeBar = hoveredBar ?? latestBar;
  const emaData = useMemo(() => (emaEnabled ? calcEma(bars, 20) : []), [bars, emaEnabled]);

  // Recreate chart only when structural props (digits, height, showVolumeProxy) change
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth || 720,
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#0c1018' },
        textColor: '#94a3b8',
        fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(30, 41, 59, 0.55)' },
        horzLines: { color: 'rgba(30, 41, 59, 0.55)' },
      },
      crosshair: {
        vertLine: {
          color: 'rgba(56, 189, 248, 0.45)',
          width: 1,
          style: 2,
          labelBackgroundColor: '#1e293b',
        },
        horzLine: {
          color: 'rgba(56, 189, 248, 0.45)',
          width: 1,
          style: 2,
          labelBackgroundColor: '#1e293b',
        },
      },
      rightPriceScale: {
        borderColor: 'rgba(51, 65, 85, 0.6)',
      },
      timeScale: {
        borderColor: 'rgba(51, 65, 85, 0.6)',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#10b981',
      downColor: '#f43f5e',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
      priceLineVisible: true,
      priceLineColor: '#22d3ee',
      priceLineStyle: 2,
      priceFormat: {
        type: 'price',
        precision: digits,
        minMove: 10 ** -digits,
      },
    });

    let volSeries: ISeriesApi<'Histogram'> | null = null;
    if (showVolumeProxy) {
      volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'vol',
      });
      chart.priceScale('vol').applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
    }

    const emaSeries = chart.addSeries(LineSeries, {
      color: '#38bdf8',
      lineWidth: 2,
      crosshairMarkerVisible: false,
      lastValueVisible: false,
      priceLineVisible: false,
    });

    chartRef.current = chart;
    candleRef.current = candleSeries;
    volRef.current = volSeries;
    emaRef.current = emaSeries;
    hasFittedRef.current = false;

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoveredBar(null);
        return;
      }
      const match = barsByTimeRef.current.get(param.time);
      setHoveredBar(match ?? null);
    });

    const observer = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volRef.current = null;
      emaRef.current = null;
    };
  }, [digits, height, showVolumeProxy]);

  // Smoothly update series data in-place on live polls (zero flicker!)
  useEffect(() => {
    const candleSeries = candleRef.current;
    if (!candleSeries || bars.length === 0) return;

    const map = new Map<number, OHLCBar>();
    for (const b of bars) map.set(b.timestamp, b);
    barsByTimeRef.current = map;

    candleSeries.setData(
      bars.map((b) => ({
        time: b.timestamp as UTCTimestamp,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }))
    );

    if (volRef.current) {
      volRef.current.setData(
        bars.map((b) => ({
          time: b.timestamp as UTCTimestamp,
          value: b.tickVolume,
          color: b.close >= b.open ? 'rgba(16, 185, 129, 0.34)' : 'rgba(244, 63, 94, 0.34)',
        }))
      );
    }

    if (emaRef.current) {
      emaRef.current.setData(emaData);
    }

    if (!hasFittedRef.current && chartRef.current) {
      chartRef.current.timeScale().fitContent();
      hasFittedRef.current = true;
    }
  }, [bars, emaData]);

  // Refit when switching instrument/dataset cleanly (first timestamp jumps significantly)
  const firstTs = bars[0]?.timestamp ?? 0;
  useEffect(() => {
    if (chartRef.current && bars.length > 0) {
      chartRef.current.timeScale().fitContent();
    }
  }, [firstTs]);

  if (bars.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex flex-col items-center justify-center gap-2 rounded bg-[#0c1018] text-xs text-slate-400"
      >
        <div className="fe-skeleton h-4 w-48" />
        <span>No OHLC bars loaded. Import a CSV dataset or click Sync Feed.</span>
      </div>
    );
  }

  const barPct = activeBar && activeBar.open > 0 ? ((activeBar.close - activeBar.open) / activeBar.open) * 100 : 0;
  const barUp = activeBar ? activeBar.close >= activeBar.open : true;

  return (
    <div className="relative w-full overflow-hidden rounded" style={{ height }}>
      {/* Live floating OHLC crosshair HUD */}
      {activeBar && (
        <div className="pointer-events-none absolute left-3 top-2 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-[#0c1018]/85 px-2.5 py-1 font-mono text-[11px] tabular-nums backdrop-blur-sm">
          <span className="text-slate-400">
            O <span className="text-slate-100">{activeBar.open.toFixed(digits)}</span>
          </span>
          <span className="text-slate-400">
            H <span className="text-emerald-300">{activeBar.high.toFixed(digits)}</span>
          </span>
          <span className="text-slate-400">
            L <span className="text-rose-300">{activeBar.low.toFixed(digits)}</span>
          </span>
          <span className="text-slate-400">
            C{' '}
            <span className={barUp ? 'font-semibold text-emerald-400' : 'font-semibold text-rose-400'}>
              {activeBar.close.toFixed(digits)}
            </span>
          </span>
          <span className={barUp ? 'text-emerald-400' : 'text-rose-400'}>
            {barPct >= 0 ? '+' : ''}
            {barPct.toFixed(3)}%
          </span>
          <span className="hidden text-slate-500 sm:inline">Vol {Math.round(activeBar.tickVolume)}</span>
        </div>
      )}

      {/* Optional EMA-20 quick toggle */}
      <button
        type="button"
        onClick={() => setEmaEnabled((v) => !v)}
        className={`absolute right-16 top-2 z-10 rounded px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
          emaEnabled
            ? 'bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
            : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
        }`}
        title="Toggle 20-bar EMA overlay"
      >
        EMA 20
      </button>

      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
