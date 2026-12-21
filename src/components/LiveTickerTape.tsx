import { TrendingDown, TrendingUp } from 'lucide-react';
import type { WatchlistRow } from '../lib/api.ts';

export type PriceFlashDirection = 'up' | 'down' | null;

interface LiveTickerTapeProps {
  rows: WatchlistRow[];
  activeSymbol: string;
  priceFlashes: Record<string, { dir: PriceFlashDirection; seq: number }>;
  onSelectSymbol: (sym: string) => void;
  liveAutoEnabled: boolean;
  secondsToNextPoll: number;
  lastSyncedLabel: string;
  isPolling: boolean;
}

export function LiveTickerTape({
  rows,
  activeSymbol,
  priceFlashes,
  onSelectSymbol,
  liveAutoEnabled,
  secondsToNextPoll,
  lastSyncedLabel,
  isPolling,
}: LiveTickerTapeProps) {
  if (!rows || rows.length === 0) {
    return (
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#1d2536] bg-[#0d111a] px-3 text-[11px] text-slate-500">
        <div className="flex items-center gap-3">
          <div className="fe-skeleton h-3.5 w-24" />
          <div className="fe-skeleton h-3.5 w-28" />
          <div className="fe-skeleton hidden h-3.5 w-24 sm:block" />
          <div className="fe-skeleton hidden h-3.5 w-28 md:block" />
        </div>
        <span className="font-mono text-[10px]">Connecting feed...</span>
      </div>
    );
  }

  const renderStrip = (suffix: string) =>
    rows.map((row) => {
      const sym = row.instrument.symbol;
      const isActive = sym === activeSymbol;
      const flash = priceFlashes[sym];
      const flashClass =
        flash?.dir === 'up' ? 'fe-flash-up' : flash?.dir === 'down' ? 'fe-flash-down' : '';
      const chg = row.changePct;
      const positive = chg !== null && chg >= 0;
      const pressWidth = Math.min(100, Math.abs(row.netPressure));

      return (
        <button
          key={`${sym}-${suffix}-${flash?.seq ?? 0}`}
          type="button"
          onClick={() => onSelectSymbol(sym)}
          className={`group flex shrink-0 items-center gap-2.5 border-r border-[#1e2638] px-3.5 py-1 text-left transition-colors ${
            isActive ? 'bg-[#172236]' : 'hover:bg-[#141b2a]'
          } ${flashClass}`}
          title={`Focus ${sym} (${row.isSynthetic ? 'Synthetic' : row.status}) · Net Pressure ${row.netPressure.toFixed(1)}`}
        >
          <span className={`font-mono text-[11px] font-semibold tracking-tight ${isActive ? 'text-cyan-300' : 'text-slate-100'}`}>
            {sym}
          </span>
          <span className="font-mono text-[11px] font-medium tabular-nums text-slate-200">
            {row.lastClose !== null ? row.lastClose.toFixed(row.instrument.digits) : '—'}
          </span>
          {chg !== null ? (
            <span
              className={`flex items-center gap-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                positive ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {positive ? <TrendingUp className="h-2.5 w-2.5" /> : <TrendingDown className="h-2.5 w-2.5" />}
              {positive ? '+' : ''}
              {chg.toFixed(2)}%
            </span>
          ) : (
            <span className="font-mono text-[10px] text-slate-500">—</span>
          )}
          {/* Mini live pressure bar */}
          <div className="hidden h-1 w-8 overflow-hidden rounded-full bg-slate-800 sm:block" aria-hidden="true">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                row.netPressure >= 0 ? 'bg-emerald-400' : 'bg-rose-400'
              }`}
              style={{ width: `${Math.max(10, pressWidth)}%` }}
            />
          </div>
        </button>
      );
    });

  return (
    <div className="relative z-10 flex h-8 shrink-0 items-center border-b border-[#1d2536] bg-[#0c1019]/95">
      {/* Left truthful live-poll indicator */}
      <div className="flex h-full shrink-0 items-center gap-2 border-r border-[#1e2638] bg-[#101624] px-3">
        <span className="relative flex h-2 w-2 shrink-0">
          {liveAutoEnabled && (
            <span
              className={`fe-beacon-ring ${isPolling ? 'bg-cyan-400' : 'bg-emerald-400'}`}
            />
          )}
          <span
            className={`relative inline-flex h-2 w-2 rounded-full ${
              !liveAutoEnabled ? 'bg-slate-500' : isPolling ? 'bg-cyan-400' : 'bg-emerald-400'
            }`}
          />
        </span>
        <span className="whitespace-nowrap font-mono text-[10px] font-semibold tabular-nums text-slate-200">
          {!liveAutoEnabled
            ? 'PAUSED'
            : isPolling
            ? 'SYNCING'
            : `POLL ${String(secondsToNextPoll).padStart(2, '0')}s`}
        </span>
      </div>

      {/* Marquee Viewport */}
      <div className="fe-ticker-viewport relative min-w-0 flex-1 overflow-hidden">
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-6 bg-gradient-to-r from-[#0c1019] to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-[#0c1019] to-transparent" />
        <div className="fe-ticker-track">
          <div className="flex">{renderStrip('a')}</div>
          <div className="flex" aria-hidden="true">
            {renderStrip('b')}
          </div>
        </div>
      </div>

      {/* Right truthful last-sync timestamp */}
      <div className="hidden h-full shrink-0 items-center border-l border-[#1e2638] bg-[#101624] px-3 font-mono text-[10px] tabular-nums text-slate-400 md:flex">
        Updated {lastSyncedLabel}
      </div>
    </div>
  );
}
