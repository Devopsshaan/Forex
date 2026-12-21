import { useEffect, useState, type ChangeEvent } from 'react';
import { Upload, Download, Trash2, RefreshCw } from 'lucide-react';
import type { DatasetMeta, OHLCBar, PressureSnapshot, Timeframe } from '../../shared/types.ts';
import { api, formatTs, statusColorClass, type OverviewResponse, type SessionAnalyticsReport } from '../../lib/api.ts';
import {
  COMMON_TIMEZONES,
  detectSystemTimeZone,
  evaluateInstrumentAvailability,
  formatClock,
  formatDateShort,
  formatOffsetLabel as mcFormatOffsetLabel,
  getUtcOffsetMinutes as mcGetUtcOffsetMinutes,
  isZoneInDst as mcIsZoneInDst,
} from '../../shared/marketClock.ts';
import { CandlestickChart } from '../CandlestickChart.tsx';
import { PressureSeriesChart } from '../Charts.tsx';
import { BrokerTickPanel } from '../BrokerTickPanel.tsx';
import type { PriceFlashDirection } from '../LiveTickerTape.tsx';

interface MarketViewProps {
  overview: OverviewResponse | null;
  datasets: DatasetMeta[];
  symbol: string;
  timeframe: Timeframe;
  marketBars: OHLCBar[];
  marketMeta: DatasetMeta | null;
  pressure: PressureSnapshot | null;
  onSelectSymbol: (s: string) => void;
  onSelectTimeframe: (t: Timeframe) => void;
  onRefreshAll: () => Promise<void>;
  onNavigate: (view: string) => void;
  userTimeZone?: string;
  use24h?: boolean;
  priceFlashes?: Record<string, { dir: PriceFlashDirection; seq: number }>;
}

export function OverviewView({
  overview,
  symbol,
  timeframe,
  marketBars,
  marketMeta,
  pressure,
  onSelectSymbol,
  onNavigate,
  userTimeZone,
  use24h,
  priceFlashes = {},
}: MarketViewProps) {
  if (!overview) {
    return (
      <div className="space-y-5">
        <div className="fe-skeleton h-14 w-full rounded-lg" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="fe-skeleton h-24 rounded-lg" />
          <div className="fe-skeleton h-24 rounded-lg" />
          <div className="fe-skeleton h-24 rounded-lg" />
          <div className="fe-skeleton h-24 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="fe-skeleton h-[380px] rounded-lg xl:col-span-8" />
          <div className="fe-skeleton h-[380px] rounded-lg xl:col-span-4" />
        </div>
      </div>
    );
  }
  const activeRow = overview.watchlist.find((w) => w.instrument.symbol === symbol) ?? overview.watchlist[0];
  const digits = activeRow?.instrument.digits ?? 5;
  const openSessions = overview.sessions.filter((s) => s.isOpen).map((s) => s.name);
  const activeFlash = priceFlashes[symbol];
  const activeFlashClass =
    activeFlash?.dir === 'up' ? 'fe-flash-up' : activeFlash?.dir === 'down' ? 'fe-flash-down' : '';
  const activeChg = activeRow?.changePct ?? null;

  return (
    <div className="fe-stagger space-y-5">
      {/* Data provenance notice */}
      <div className="fe-panel flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-xs">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-mono font-semibold ${statusColorClass(overview.overallStatus)}`}>
              {overview.overallStatus}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-200">{overview.statusExplanation}</span>
          </div>
          <div className="text-slate-400">
            Real prices via Yahoo Finance (FX =X spot pairs &amp; COMEX GC=F futures proxy for XAUUSD). Bid/ask spreads &amp; OTC FX volume are not published by chart APIs. Paper trading only — no live broker orders.
          </div>
        </div>
        <button
          onClick={() => onNavigate('market_data')}
          className="shrink-0 whitespace-nowrap rounded-md border border-cyan-500/40 bg-cyan-500/12 px-3 py-1.5 text-xs font-semibold text-cyan-200 transition-all hover:border-cyan-400/70 hover:bg-cyan-500/20"
        >
          Import Broker CSV
        </button>
      </div>

      <LiveKillZoneStrip onNavigate={onNavigate} userTimeZone={userTimeZone} use24h={use24h} />

      {/* Top Elevated Animated KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div
          key={`kpi-px-${symbol}-${activeFlash?.seq ?? 0}`}
          className={`fe-kpi-card rounded-lg px-4 py-3.5 ${activeFlashClass}`}
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Active Instrument</span>
            <span className="font-mono text-[10px] text-slate-500">{timeframe}</span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span className="text-xl font-bold tracking-tight text-white">
              {activeRow?.lastClose !== null ? activeRow?.lastClose.toFixed(digits) : '—'}
            </span>
            {activeChg !== null && (
              <span
                className={`text-xs font-semibold ${
                  activeChg >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {activeChg >= 0 ? '+' : ''}
                {activeChg.toFixed(2)}%
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-slate-400">
            <span className="font-semibold text-cyan-300">{symbol}</span>
            <span className="text-slate-600">·</span>
            <span>Spread {activeRow?.spreadPips ?? '—'}p</span>
          </div>
        </div>

        <div className="fe-kpi-card rounded-lg px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-400">Paper Equity (Isolated)</div>
          <div className="mt-1.5 font-mono text-xl font-bold tracking-tight tabular-nums text-white">
            ${overview.paperEquity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            {overview.paperPositionsCount} open paper position{overview.paperPositionsCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="fe-kpi-card rounded-lg px-4 py-3.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
            <span>Open FX Sessions</span>
            {openSessions.length > 0 && (
              <span className="relative flex h-2 w-2">
                <span className="fe-beacon-ring bg-emerald-400" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
            )}
          </div>
          <div className="mt-1.5 truncate text-lg font-bold text-white">
            {openSessions.length > 0 ? openSessions.join(' / ') : 'Off-Hours'}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-400">
            UTC {overview.serverTimeUtc.slice(11, 16)}
          </div>
        </div>

        <div className="fe-kpi-card rounded-lg px-4 py-3.5">
          <div className="text-[11px] font-medium text-slate-400">Risk Shutdown Switch</div>
          <div
            className={`mt-1.5 text-lg font-bold tracking-tight ${
              overview.riskEmergencyShutdown ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {overview.riskEmergencyShutdown ? 'LOCKED / HALTED' : 'ARMED'}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">Anti-martingale invariant locked</div>
        </div>
      </div>

      {/* Main split: Live Chart + Interactive Watchlist */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="fe-panel overflow-hidden rounded-lg xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#20293d] px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold text-white">
                {symbol} {timeframe}
              </span>
              <span className="text-slate-600">·</span>
              <span className={`font-mono font-medium ${statusColorClass(marketMeta?.status ?? 'DISCONNECTED')}`}>
                {marketMeta?.isSynthetic ? 'SIMULATED / SYNTHETIC FIXTURE' : marketMeta?.status ?? 'DISCONNECTED'}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-mono text-slate-400">{marketMeta?.rowCount ?? 0} bars</span>
            </div>
            <button
              onClick={() => onNavigate('predictions')}
              className="whitespace-nowrap rounded px-2.5 py-1 text-xs font-semibold text-cyan-300 transition-colors hover:bg-cyan-500/15 hover:text-cyan-200"
            >
              Run Neural Forecast →
            </button>
          </div>
          <div className="p-2.5">
            <CandlestickChart bars={marketBars} digits={digits} height={350} />
          </div>
        </div>

        <div className="fe-panel overflow-hidden rounded-lg xl:col-span-4">
          <div className="flex items-center justify-between border-b border-[#20293d] px-4 py-2.5">
            <h2 className="text-xs font-semibold text-slate-100">Forex &amp; Gold Watchlist</h2>
            <span className="font-mono text-[10px] text-slate-400">H1 Snapshot</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#20293d] text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-semibold">Symbol</th>
                  <th className="px-3 py-2 text-right font-semibold">Last</th>
                  <th className="px-3 py-2 text-right font-semibold">24b %</th>
                  <th className="px-3 py-2 text-right font-semibold">Pressure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1a2233]">
                {overview.watchlist.map((row) => {
                  const sym = row.instrument.symbol;
                  const active = sym === symbol;
                  const flash = priceFlashes[sym];
                  const flashClass =
                    flash?.dir === 'up' ? 'fe-flash-up' : flash?.dir === 'down' ? 'fe-flash-down' : '';
                  const barPct = Math.min(100, Math.abs(row.netPressure));
                  return (
                    <tr
                      key={`${sym}-${flash?.seq ?? 0}`}
                      onClick={() => onSelectSymbol(sym)}
                      className={`cursor-pointer transition-colors ${
                        active ? 'bg-cyan-500/12' : 'hover:bg-white/[0.03]'
                      } ${flashClass}`}
                    >
                      <td className="px-3 py-2.5">
                        <div className={`font-mono font-semibold ${active ? 'text-cyan-200' : 'text-slate-100'}`}>
                          {sym}
                        </div>
                        <div className={`text-[10px] ${statusColorClass(row.status)}`}>
                          {row.isSynthetic ? 'SYNTH' : row.status}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium tabular-nums text-slate-100">
                        {row.lastClose !== null ? row.lastClose.toFixed(row.instrument.digits) : '—'}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          row.changePct === null
                            ? 'text-slate-500'
                            : row.changePct >= 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {row.changePct !== null ? `${row.changePct >= 0 ? '+' : ''}${row.changePct.toFixed(2)}%` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div
                          className={`font-mono text-[11px] font-semibold tabular-nums ${
                            row.netPressure >= 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {row.netPressure >= 0 ? '+' : ''}
                          {row.netPressure.toFixed(1)}
                        </div>
                        <div className="ml-auto mt-1 h-1 w-12 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              row.netPressure >= 0 ? 'bg-emerald-400' : 'bg-rose-400'
                            }`}
                            style={{ width: `${Math.max(8, barPct)}%` }}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Animated Pressure Tug-of-War Meter + Series Chart */}
      {pressure && (
        <div className="fe-panel rounded-lg p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Net Buying / Selling Pressure Proxy ({symbol})</h2>
              <p className="text-xs text-slate-400">{pressure.dataSourceLabel}</p>
            </div>
            <div className="flex items-center gap-4 font-mono text-xs font-semibold tabular-nums">
              <span className="text-emerald-400">Buy {pressure.estimatedBuyingPressure.toFixed(1)}%</span>
              <span className="text-rose-400">Sell {pressure.estimatedSellingPressure.toFixed(1)}%</span>
              <span className={pressure.netPressure >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                Net {pressure.netPressure >= 0 ? '+' : ''}
                {pressure.netPressure.toFixed(1)}
              </span>
            </div>
          </div>

          {/* Dual animated pressure balance bar */}
          <div className="mb-4 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-900/90 shadow-inner">
            <div
              className="fe-gauge-active h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-700 ease-out"
              style={{ width: `${Math.max(0, Math.min(100, pressure.estimatedBuyingPressure))}%` }}
            />
            <div
              className="fe-gauge-active h-full bg-gradient-to-r from-rose-500 to-rose-400 transition-all duration-700 ease-out"
              style={{ width: `${Math.max(0, Math.min(100, pressure.estimatedSellingPressure))}%` }}
            />
          </div>

          <PressureSeriesChart series={pressure.series} height={195} />
        </div>
      )}
    </div>
  );
}

export function WatchlistView({
  overview,
  symbol,
  onSelectSymbol,
  onNavigate,
}: Pick<MarketViewProps, 'overview' | 'symbol' | 'onSelectSymbol' | 'onNavigate'>) {
  if (!overview) return <div className="p-6 text-sm text-slate-400">Loading watchlist...</div>;
  return (
    <div className="border border-[#2a2e39] bg-[#1e222d]">
      <div className="flex items-center justify-between border-b border-[#2a2e39] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Forex &amp; Metals Watchlist</h2>
          <p className="text-xs text-slate-500">All 8 core instruments plus user-configured additions from Configuration.</p>
        </div>
        <button
          onClick={() => onNavigate('config')}
          className="border border-[#363a45] px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300"
        >
          Add Instrument
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#2a2e39] text-[11px] text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Instrument</th>
              <th className="px-4 py-2.5 font-medium">Class</th>
              <th className="px-4 py-2.5 font-medium">Source Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Last Close</th>
              <th className="px-4 py-2.5 text-right font-medium">24-Bar Change</th>
              <th className="px-4 py-2.5 text-right font-medium">Spread (p)</th>
              <th className="px-4 py-2.5 text-right font-medium">ATR (14)</th>
              <th className="px-4 py-2.5 text-right font-medium">Tick Act.</th>
              <th className="px-4 py-2.5 text-right font-medium">Net Press.</th>
              <th className="px-4 py-2.5 font-medium">Last Timestamp (UTC)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222631]">
            {overview.watchlist.map((row) => (
              <tr
                key={row.instrument.symbol}
                onClick={() => onSelectSymbol(row.instrument.symbol)}
                className={`cursor-pointer ${row.instrument.symbol === symbol ? 'bg-[#2962ff1f]' : 'hover:bg-[#242936]'}`}
              >
                <td className="px-4 py-2.5">
                  <div className="font-mono font-semibold text-slate-100">{row.instrument.symbol}</div>
                  <div className="text-[11px] text-slate-500">{row.instrument.displayName}</div>
                </td>
                <td className="px-4 py-2.5 text-slate-400">{row.instrument.assetClass}</td>
                <td className={`px-4 py-2.5 font-mono ${statusColorClass(row.status)}`}>
                  {row.isSynthetic ? 'SIMULATED (SYNTH)' : row.status}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                  {row.lastClose !== null ? row.lastClose.toFixed(row.instrument.digits) : '—'}
                </td>
                <td
                  className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                    row.changePct === null ? 'text-slate-500' : row.changePct >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {row.changePct !== null ? `${row.changePct >= 0 ? '+' : ''}${row.changePct.toFixed(3)}%` : '—'}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">{row.spreadPips.toFixed(2)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                  {row.atr !== null ? row.atr.toFixed(row.instrument.digits) : '—'}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">{row.tickActivity.toFixed(2)}x</td>
                <td
                  className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                    row.netPressure >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {row.netPressure >= 0 ? '+' : ''}
                  {row.netPressure.toFixed(1)}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-500">{formatTs(row.lastTimestamp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function XauusdIntelligenceView({
  overview,
  timeframe,
  marketBars,
  marketMeta,
  pressure,
  onSelectSymbol,
  onNavigate,
}: MarketViewProps) {
  const goldRow = overview?.watchlist.find((w) => w.instrument.symbol === 'XAUUSD');
  const goldActive = marketMeta?.symbol === 'XAUUSD';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2a2e39] bg-[#1e222d] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">XAUUSD (Spot Gold) Intelligence Desk</h2>
          <p className="text-xs text-slate-500">
            Higher typical spread &amp; contract sensitivity (100 oz/lot, $0.10 pip). Dedicated spread cap applies in the independent risk engine.
          </p>
        </div>
        {!goldActive ? (
          <button
            onClick={() => onSelectSymbol('XAUUSD')}
            className="border border-cyan-500/50 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
          >
            Load XAUUSD Series
          </button>
        ) : (
          <button
            onClick={() => onNavigate('backtesting')}
            className="border border-[#363a45] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50"
          >
            Backtest Gold Strategy
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] lg:grid-cols-4">
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Reference Close</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
            {goldRow?.lastClose !== null && goldRow?.lastClose !== undefined ? `$${goldRow.lastClose.toFixed(2)}` : '—'}
          </div>
          <div className={`mt-1 font-mono text-[11px] ${statusColorClass(goldRow?.status ?? 'DISCONNECTED')}`}>
            {goldRow?.isSynthetic ? 'SIMULATED / SYNTHETIC' : goldRow?.status ?? 'DISCONNECTED'}
          </div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">ATR (14) Volatility</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
            {goldRow?.atr !== null && goldRow?.atr !== undefined ? `$${goldRow.atr.toFixed(2)}` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Per {timeframe} bar range</div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Spread (Latest)</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
            {goldRow ? `${goldRow.spreadPips.toFixed(2)} p` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Risk cap enforced separately for Gold</div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Net Pressure Proxy</div>
          <div
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              (goldRow?.netPressure ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {goldRow ? `${goldRow.netPressure >= 0 ? '+' : ''}${goldRow.netPressure.toFixed(1)}` : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">OTC tick/CLV proxy</div>
        </div>
      </div>

      {goldActive ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="border border-[#2a2e39] bg-[#1e222d] p-3">
            <div className="mb-2 text-xs font-semibold text-slate-200">XAUUSD {timeframe} Candles</div>
            <CandlestickChart bars={marketBars} digits={2} height={300} />
          </div>
          <div className="border border-[#2a2e39] bg-[#1e222d] p-3">
            <div className="mb-2 text-xs font-semibold text-slate-200">XAUUSD Pressure Proxy Series</div>
            {pressure ? <PressureSeriesChart series={pressure.series} height={300} /> : null}
          </div>
        </div>
      ) : (
        <div className="border border-[#2a2e39] bg-[#1e222d] p-6 text-xs text-slate-400">
          Currently viewing {marketMeta?.symbol ?? 'another pair'}. Click &ldquo;Load XAUUSD Series&rdquo; above to inspect Gold candles and pressure proxy.
        </div>
      )}
    </div>
  );
}

function formatZoneClock(date: Date, timeZone: string): { time: string; zone: string; dateStr: string } {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'short',
  }).formatToParts(date);
  const zone = parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
  const dateStr = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  }).format(date);
  return { time, zone, dateStr };
}

function getZoneHour(date: Date, timeZone: string): number {
  const h = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    hour12: false,
  }).format(date);
  return Number(h) % 24;
}

function getUtcOffsetMinutes(date: Date, timeZone: string): number {
  return mcGetUtcOffsetMinutes(date, timeZone);
}

function isZoneInDst(date: Date, timeZone: string): boolean {
  return mcIsZoneInDst(date, timeZone);
}

function formatUtcWindowInTz(openUtcHour: number, closeUtcHour: number, targetTz: string, refDate: Date, use24h = false): string {
  const y = refDate.getUTCFullYear();
  const m = refDate.getUTCMonth();
  const d = refDate.getUTCDate();
  const fmt = new Intl.DateTimeFormat(use24h ? 'en-GB' : 'en-US', {
    timeZone: targetTz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: !use24h,
  });
  const start = fmt.format(new Date(Date.UTC(y, m, d, openUtcHour, 0, 0))).replace(' ', '');
  const end = fmt.format(new Date(Date.UTC(y, m, d, closeUtcHour, 0, 0))).replace(' ', '');
  return `${start} – ${end}`;
}

function formatOffsetLabel(offsetMin: number): string {
  return mcFormatOffsetLabel(offsetMin);
}

interface KillZoneStatus {
  id: 'asian' | 'london' | 'ny';
  label: string;
  durationLabel: string;
  openUtcHour: number;
  closeUtcHour: number;
  dstOpenUtcHour: number;
  dstCloseUtcHour: number;
  nonDstOpenUtcHour: number;
  nonDstCloseUtcHour: number;
  isDst: boolean;
  active: boolean;
  countdownLabel: string;
  currencies: string;
  accent: 'red' | 'emerald' | 'amber';
}

function formatMinutesDelta(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

function computeKillZones(now: Date): KillZoneStatus[] {
  const londonIsDst = isZoneInDst(now, SESSION_ZONES.London.tz);
  const nyIsDst = isZoneInDst(now, SESSION_ZONES['New York'].tz);
  const utcDay = now.getUTCDay();
  const isWeekday = utcDay >= 1 && utcDay <= 5;
  const utcMin = now.getUTCHours() * 60 + now.getUTCMinutes();

  const build = (cfg: Omit<KillZoneStatus, 'active' | 'countdownLabel'>): KillZoneStatus => {
    const startMin = cfg.openUtcHour * 60;
    const endMin = cfg.closeUtcHour * 60;
    const inWindow = utcMin >= startMin && utcMin < endMin;
    const active = isWeekday && inWindow;
    let countdownLabel: string;
    if (active) {
      countdownLabel = `Closes in ${formatMinutesDelta(endMin - utcMin)}`;
    } else if (!isWeekday) {
      countdownLabel = 'Weekend (Mon–Fri)';
    } else if (utcMin < startMin) {
      countdownLabel = `Opens in ${formatMinutesDelta(startMin - utcMin)}`;
    } else {
      countdownLabel = `Next in ${formatMinutesDelta(1440 - utcMin + startMin)}`;
    }
    return { ...cfg, active, countdownLabel };
  };

  return [
    build({
      id: 'asian',
      label: 'ASIAN',
      durationLabel: '2hr window',
      openUtcHour: 0,
      closeUtcHour: 2,
      dstOpenUtcHour: 0,
      dstCloseUtcHour: 2,
      nonDstOpenUtcHour: 1,
      nonDstCloseUtcHour: 3,
      isDst: false,
      currencies: 'AUD · NZD · JPY',
      accent: 'red',
    }),
    build({
      id: 'london',
      label: 'LONDON',
      durationLabel: '3hr window',
      openUtcHour: londonIsDst ? 7 : 8,
      closeUtcHour: londonIsDst ? 10 : 11,
      dstOpenUtcHour: 7,
      dstCloseUtcHour: 10,
      nonDstOpenUtcHour: 8,
      nonDstCloseUtcHour: 11,
      isDst: londonIsDst,
      currencies: 'EUR · GBP · CHF',
      accent: 'emerald',
    }),
    build({
      id: 'ny',
      label: 'NEW YORK',
      durationLabel: '3hr window',
      openUtcHour: nyIsDst ? 12 : 13,
      closeUtcHour: nyIsDst ? 15 : 16,
      dstOpenUtcHour: 12,
      dstCloseUtcHour: 15,
      nonDstOpenUtcHour: 13,
      nonDstCloseUtcHour: 16,
      isDst: nyIsDst,
      currencies: 'USD · CAD · XAUUSD',
      accent: 'amber',
    }),
  ];
}

function LiveKillZoneStrip({
  onNavigate,
  userTimeZone,
  use24h = true,
}: {
  onNavigate: (tab: any) => void;
  userTimeZone?: string;
  use24h?: boolean;
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const displayTz = userTimeZone ?? detectSystemTimeZone();
  const kzs = computeKillZones(now);
  const utcClock = formatClock(now, 'UTC', true, true);
  const localClock = formatClock(now, displayTz, use24h, true);
  const localParts = formatZoneClock(now, displayTz);

  return (
    <div className="fe-3d-stage grid grid-cols-1 gap-2.5 md:grid-cols-4">
      <div className="fe-3d-plate fe-3d-dark px-3.5 py-2.5">
        <div className="relative z-10">
          <div className="flex items-center justify-between font-mono text-[10px] text-cyan-300">
            <span>LOCAL · {localParts.zone}</span>
            <button onClick={() => onNavigate('sessions')} className="text-cyan-300 hover:text-white">
              Sessions →
            </button>
          </div>
          <div className="mt-1 flex items-baseline justify-between font-mono text-xs tabular-nums">
            <span className="font-bold text-white">{localClock}</span>
            <span className="text-cyan-300">{utcClock} <span className="text-[10px] text-slate-400">UTC</span></span>
          </div>
        </div>
      </div>
      {kzs.map((kz) => {
        const plateCls = kz.active
          ? kz.accent === 'red'
            ? 'fe-3d-plate fe-3d-plate-active fe-3d-red fe-3d-red-active'
            : kz.accent === 'emerald'
            ? 'fe-3d-plate fe-3d-plate-active fe-3d-green fe-3d-green-active'
            : 'fe-3d-plate fe-3d-plate-active fe-3d-amber fe-3d-amber-active'
          : 'fe-3d-plate fe-3d-muted';
        return (
          <button
            key={kz.id}
            onClick={() => onNavigate('sessions')}
            className={`${plateCls} px-3.5 py-2.5 text-left`}
          >
            <div className="relative z-10">
              <div className="flex items-center justify-between font-mono text-[10px]">
                <span className={`font-bold ${kz.active ? 'text-white' : 'text-slate-200'}`}>
                  {kz.label} KILL ZONE
                </span>
                <span className="flex items-center gap-1.5">
                  {kz.active && (
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="fe-beacon-ring bg-white" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-white" />
                    </span>
                  )}
                  <span className={kz.active ? 'font-bold text-white' : 'text-slate-500'}>
                    {kz.active ? 'ACTIVE' : 'WAIT'}
                  </span>
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between font-mono text-[11px] tabular-nums">
                <span className={kz.active ? 'font-semibold text-white' : 'text-slate-300'}>
                  {formatUtcWindowInTz(kz.openUtcHour, kz.closeUtcHour, displayTz, now, use24h)}
                </span>
                <span className={`text-[10px] ${kz.active ? 'text-white/85' : 'text-slate-500'}`}>
                  {kz.countdownLabel}
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

const SESSION_ZONES: Record<'Sydney' | 'Tokyo' | 'London' | 'New York', { tz: string; country: string; localOpen: string }> = {
  Sydney: { tz: 'Australia/Sydney', country: 'Australia', localOpen: '08:00–17:00 local' },
  Tokyo: { tz: 'Asia/Tokyo', country: 'Japan', localOpen: '09:00–18:00 local' },
  London: { tz: 'Europe/London', country: 'United Kingdom / Europe', localOpen: '08:00–17:00 local' },
  'New York': { tz: 'America/New_York', country: 'United States / Canada', localOpen: '08:00–17:00 local' },
};

const CONVERTER_TIMEZONES = COMMON_TIMEZONES;

function getLocalMinutesInTz(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return h * 60 + m;
}

function getSessionBarSegmentsInTz(
  openUtcMin: number,
  closeUtcMin: number,
  targetTz: string,
  refDate: Date
): Array<{ leftPct: number; widthPct: number }> {
  const offsetMin = getUtcOffsetMinutes(refDate, targetTz);
  const dur = ((closeUtcMin - openUtcMin) % 1440 + 1440) % 1440;
  const start = ((openUtcMin + offsetMin) % 1440 + 1440) % 1440;
  const end = start + dur;
  if (end <= 1440) {
    return [{ leftPct: (start / 1440) * 100, widthPct: (dur / 1440) * 100 }];
  }
  return [
    { leftPct: (start / 1440) * 100, widthPct: ((1440 - start) / 1440) * 100 },
    { leftPct: 0, widthPct: ((end - 1440) / 1440) * 100 },
  ];
}

function formatShortClockInTz(date: Date, timeZone: string, use24h: boolean): string {
  return new Intl.DateTimeFormat(use24h ? 'en-GB' : 'en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: !use24h,
  }).format(date);
}

function ForexMarketHoursConverter({
  now,
  selectedTz,
  systemTz,
  onSelectTz,
  use24h,
  onToggle24h,
  liveOpenByName,
}: {
  now: Date;
  selectedTz: string;
  systemTz: string;
  onSelectTz: (tz: string) => void;
  use24h: boolean;
  onToggle24h: () => void;
  liveOpenByName: Record<'Sydney' | 'Tokyo' | 'London' | 'New York', boolean>;
}) {
  const [hoverHour, setHoverHour] = useState<number | null>(null);

  const sydneyIsDst = isZoneInDst(now, SESSION_ZONES.Sydney.tz);
  const londonIsDst = isZoneInDst(now, SESSION_ZONES.London.tz);
  const nyIsDst = isZoneInDst(now, SESSION_ZONES['New York'].tz);

  const rows: Array<{
    name: 'Sydney' | 'Tokyo' | 'London' | 'New York';
    code: string;
    tz: string;
    openUtcMin: number;
    closeUtcMin: number;
    barClass: string;
    labelClass: string;
    weight: number;
    flagBg: string;
  }> = [
    {
      name: 'Sydney',
      code: 'AU',
      tz: SESSION_ZONES.Sydney.tz,
      openUtcMin: (sydneyIsDst ? 21 : 22) * 60,
      closeUtcMin: (sydneyIsDst ? 6 : 7) * 60,
      barClass: 'fe-3d-bar bg-gradient-to-b from-blue-400 via-blue-600 to-blue-800 border border-blue-300/60',
      labelClass: 'text-blue-400',
      weight: 0.7,
      flagBg: 'bg-blue-900/80 text-blue-100 border-blue-400/50',
    },
    {
      name: 'Tokyo',
      code: 'JP',
      tz: SESSION_ZONES.Tokyo.tz,
      openUtcMin: 0,
      closeUtcMin: 9 * 60,
      barClass: 'fe-3d-bar bg-gradient-to-b from-fuchsia-400 via-fuchsia-600 to-fuchsia-900 border border-fuchsia-300/60',
      labelClass: 'text-fuchsia-400',
      weight: 1.0,
      flagBg: 'bg-red-900/80 text-red-100 border-red-400/50',
    },
    {
      name: 'London',
      code: 'UK',
      tz: SESSION_ZONES.London.tz,
      openUtcMin: (londonIsDst ? 7 : 8) * 60,
      closeUtcMin: (londonIsDst ? 16 : 17) * 60,
      barClass: 'fe-3d-bar bg-gradient-to-b from-sky-300 via-sky-500 to-sky-700 border border-sky-200/70',
      labelClass: 'text-sky-400',
      weight: 1.9,
      flagBg: 'bg-sky-900/80 text-sky-100 border-sky-400/50',
    },
    {
      name: 'New York',
      code: 'US',
      tz: SESSION_ZONES['New York'].tz,
      openUtcMin: (nyIsDst ? 12 : 13) * 60,
      closeUtcMin: (nyIsDst ? 21 : 22) * 60,
      barClass: 'fe-3d-bar bg-gradient-to-b from-emerald-300 via-emerald-500 to-emerald-800 border border-emerald-200/70',
      labelClass: 'text-emerald-400',
      weight: 1.8,
      flagBg: 'bg-emerald-900/80 text-emerald-100 border-emerald-400/50',
    },
  ];

  const liveMinInSelectedTz = getLocalMinutesInTz(now, selectedTz);
  const livePct = (liveMinInSelectedTz / 1440) * 100;
  const weekdayInSelected = new Intl.DateTimeFormat('en-US', {
    timeZone: selectedTz,
    weekday: 'long',
  }).format(now);
  const liveTimeStr = formatShortClockInTz(now, selectedTz, use24h);
  const tzOffsetMin = getUtcOffsetMinutes(now, selectedTz);

  // Build deterministic 96-point session-overlap relative liquidity curve in the selected timezone
  const sampleCount = 96;
  const rawWeights: number[] = [];
  for (let i = 0; i <= sampleCount; i++) {
    const localMin = (i / sampleCount) * 1440;
    const utcMin = ((localMin - tzOffsetMin) % 1440 + 1440) % 1440;
    let sum = 0.25;
    for (const r of rows) {
      const inSession =
        r.openUtcMin < r.closeUtcMin
          ? utcMin >= r.openUtcMin && utcMin < r.closeUtcMin
          : utcMin >= r.openUtcMin || utcMin < r.closeUtcMin;
      if (inSession) sum += r.weight;
    }
    rawWeights.push(sum);
  }
  // Smooth with small moving average kernel for clean visual overlap profile
  const smoothed = rawWeights.map((_, idx) => {
    let acc = 0;
    let count = 0;
    for (let k = -3; k <= 3; k++) {
      const j = (idx + k + rawWeights.length) % rawWeights.length;
      acc += rawWeights[j];
      count++;
    }
    return acc / count;
  });
  const maxW = Math.max(...smoothed, 1);
  const curvePoints = smoothed.map((w, idx) => {
    const x = (idx / sampleCount) * 1000;
    const y = 66 - (w / maxW) * 56;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const linePath = `M ${curvePoints.join(' L ')}`;
  const areaPath = `${linePath} L 1000,70 L 0,70 Z`;

  const currentIdx = Math.min(sampleCount, Math.round((liveMinInSelectedTz / 1440) * sampleCount));
  const currentRel = smoothed[currentIdx] / maxW;
  const volumeLevel: 'High' | 'Moderate' | 'Low' =
    liveOpenByName.London && liveOpenByName['New York']
      ? 'High'
      : liveOpenByName.London || liveOpenByName['New York']
      ? 'Moderate'
      : currentRel >= 0.45
      ? 'Moderate'
      : 'Low';

  const volumeColor =
    volumeLevel === 'High'
      ? 'text-emerald-400 border-emerald-500/50 bg-emerald-500/10'
      : volumeLevel === 'Moderate'
      ? 'text-amber-400 border-amber-500/50 bg-amber-500/10'
      : 'text-slate-400 border-slate-600/50 bg-slate-800/40';

  const hourLabels = Array.from({ length: 24 }, (_, h) => {
    if (use24h) return String(h).padStart(2, '0');
    if (h === 0) return '12';
    if (h <= 12) return String(h);
    return String(h - 12);
  });

  const tzOptions = CONVERTER_TIMEZONES.some((t) => t.id === systemTz)
    ? CONVERTER_TIMEZONES
    : [{ id: systemTz, label: `System Local (${systemTz})` }, ...CONVERTER_TIMEZONES];

  return (
    <div className="border border-[#2a2e39] bg-[#1e222d] p-5">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#2a2e39] pb-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Forex Market Time Zone Converter
          </h2>
          <p className="text-xs text-slate-500">
            Real DST-aware market hours converted dynamically across all panels below. Hover timeline to inspect any hour.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="tz-converter-select" className="font-mono text-[10px] tracking-wider text-slate-400">
              TIMEZONE
            </label>
            <select
              id="tz-converter-select"
              value={selectedTz}
              onChange={(e) => onSelectTz(e.target.value)}
              className="border border-cyan-500/50 bg-[#131722] px-3 py-1.5 font-mono text-xs text-cyan-200 focus:border-cyan-400 focus:outline-none"
            >
              {tzOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={onToggle24h}
            className="mt-4 flex items-center gap-2 border border-[#363a45] bg-[#131722] px-3 py-1.5 font-mono text-[11px] text-slate-300 transition-colors hover:border-cyan-500/50"
          >
            <span className={!use24h ? 'text-cyan-400 font-semibold' : 'text-slate-500'}>12h</span>
            <span className="text-slate-600">/</span>
            <span className={use24h ? 'text-cyan-400 font-semibold' : 'text-slate-500'}>24h</span>
          </button>
        </div>
      </div>

      {/* Main Aligned Grid: Left city info | Right 24h timeline + live vertical pin */}
      <div className="mt-5 overflow-x-auto">
        <div className="min-w-[780px]">
          {/* Header Hour Axis + Live Time Pin Callout */}
          <div className="grid grid-cols-[210px_1fr] items-end gap-3 pb-2">
            <div className="font-mono text-[10px] text-slate-500">
              Offset: {formatOffsetLabel(tzOffsetMin)} · {selectedTz}
            </div>
            <div className="relative pt-14">
              {/* Live floating time pin */}
              <div
                className="pointer-events-none absolute top-0 z-20 -translate-x-1/2"
                style={{ left: `${livePct}%` }}
              >
                <div className="whitespace-nowrap border border-cyan-400/80 bg-[#0b1729] px-2.5 py-1 text-center shadow-lg">
                  <div className="font-mono text-[11px] font-bold tabular-nums text-cyan-300">
                    {liveTimeStr}
                  </div>
                  <div className="font-mono text-[9px] text-slate-400">{weekdayInSelected}</div>
                </div>
                <div className="mx-auto h-2 w-px bg-cyan-400" />
              </div>

              {/* Hover hour readout */}
              {hoverHour !== null && (
                <div className="absolute right-0 top-0 font-mono text-[10px] text-amber-300">
                  Hover: {String(hoverHour).padStart(2, '0')}:00 {formatOffsetLabel(tzOffsetMin)}
                </div>
              )}

              <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] text-center font-mono text-[10px] text-slate-400">
                {hourLabels.map((lbl, h) => (
                  <div
                    key={h}
                    onMouseEnter={() => setHoverHour(h)}
                    onMouseLeave={() => setHoverHour(null)}
                    className={`cursor-crosshair py-0.5 ${
                      h === 6
                        ? 'text-amber-300'
                        : h === 18
                        ? 'text-indigo-300'
                        : ''
                    }`}
                    title={`${String(h).padStart(2, '0')}:00 in ${selectedTz}`}
                  >
                    {h === 0 ? '•' : lbl}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 4 Session Tracks + Continuous Live Vertical Pin */}
          <div className="relative">
            {/* Vertical live marker spanning all 4 session tracks */}
            <div
              className="pointer-events-none absolute bottom-0 top-0 z-10 grid grid-cols-[210px_1fr] gap-3"
              style={{ left: 0, right: 0 }}
            >
              <div />
              <div className="relative">
                <div
                  className="absolute bottom-0 top-0 w-[2px] -translate-x-1/2 bg-cyan-400/90"
                  style={{ left: `${livePct}%` }}
                />
              </div>
            </div>

            <div className="space-y-2">
              {rows.map((r) => {
                const isOpen = liveOpenByName[r.name];
                const cityClock = formatShortClockInTz(now, r.tz, use24h);
                const cityZoneInfo = formatZoneClock(now, r.tz);
                const cityOffset = formatOffsetLabel(getUtcOffsetMinutes(now, r.tz));
                const segs = getSessionBarSegmentsInTz(r.openUtcMin, r.closeUtcMin, selectedTz, now);

                return (
                  <div
                    key={r.name}
                    className="grid grid-cols-[210px_1fr] items-center gap-3 border border-[#2a2e39] bg-[#171b26]"
                  >
                    <div className="flex items-center gap-2.5 px-3 py-2.5">
                      <div className={`flex h-7 w-7 shrink-0 items-center justify-center border font-mono text-[10px] font-bold ${r.flagBg}`}>
                        {r.code}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-100">{r.name}</div>
                        <div className="font-mono text-[11px] font-semibold tabular-nums text-slate-200">
                          {cityClock}
                        </div>
                        <div className="truncate font-mono text-[9px] text-slate-500">
                          {cityZoneInfo.dateStr} {cityZoneInfo.zone} ({cityOffset})
                        </div>
                      </div>
                    </div>

                    <div className="relative h-14 overflow-hidden border-l border-[#2a2e39] pr-0">
                      {/* Hour gridlines */}
                      <div className="absolute inset-0 grid grid-cols-[repeat(24,minmax(0,1fr))]">
                        {Array.from({ length: 24 }, (_, h) => (
                          <div
                            key={h}
                            onMouseEnter={() => setHoverHour(h)}
                            onMouseLeave={() => setHoverHour(null)}
                            className={`border-r border-[#252936]/70 ${hoverHour === h ? 'bg-amber-400/10' : ''}`}
                          />
                        ))}
                      </div>

                      {/* Top status label */}
                      <div className={`absolute left-2 top-1 z-[2] font-mono text-[9px] font-semibold tracking-wider ${isOpen ? r.labelClass : 'text-slate-500'}`}>
                        {r.name.toUpperCase()} SESSION {isOpen ? 'OPEN' : 'CLOSED'}
                      </div>

                      {/* Wrapped 3D glossy session bars */}
                      {segs.map((seg, idx) => (
                        <div
                          key={idx}
                          className={`absolute bottom-2 h-6 ${r.barClass} ${isOpen ? 'fe-3d-bar-active opacity-100' : 'opacity-50'}`}
                          style={{
                            left: `${seg.leftPct}%`,
                            width: `${seg.widthPct}%`,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Overlap-Derived Relative Liquidity Profile (honestly labeled) */}
            <div className="mt-3 grid grid-cols-[210px_1fr] items-center gap-3 border border-[#2a2e39] bg-[#171b26]">
              <div className="px-3 py-3">
                <div className="text-[11px] font-medium leading-snug text-slate-300">
                  Typical session overlap liquidity is{' '}
                  <span className="font-semibold text-slate-100">{volumeLevel.toLowerCase()}</span> right now.
                </div>
                <div className="mt-2 inline-flex items-center gap-2 border px-2.5 py-1 font-mono text-[11px] font-semibold">
                  <span className={volumeColor.split(' ')[0]}>●</span>
                  <span className={volumeColor.split(' ')[0]}>{volumeLevel}</span>
                </div>
                <div className="mt-1.5 text-[9px] leading-tight text-slate-500">
                  Structural overlap curve (not live global OTC FX volume).
                </div>
              </div>

              <div className="relative h-20 border-l border-[#2a2e39]">
                <svg viewBox="0 0 1000 72" preserveAspectRatio="none" className="h-full w-full">
                  <defs>
                    <linearGradient id="feLiqGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
                      <stop offset="65%" stopColor="#f59e0b" stopOpacity="0.10" />
                      <stop offset="100%" stopColor="#ef4444" stopOpacity="0.02" />
                    </linearGradient>
                    <linearGradient id="feStrokeGrad" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#22d3ee" />
                      <stop offset="50%" stopColor="#10b981" />
                      <stop offset="100%" stopColor="#f59e0b" />
                    </linearGradient>
                  </defs>
                  <path d={areaPath} fill="url(#feLiqGrad)" />
                  <path d={linePath} fill="none" stroke="url(#feStrokeGrad)" strokeWidth="2" />
                </svg>

                {/* Live indicator dot on the curve */}
                <div
                  className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${livePct}%`,
                    top: `${((66 - (smoothed[currentIdx] / maxW) * 56) / 72) * 100}%`,
                  }}
                >
                  <div
                    className={`h-3 w-3 border-2 border-[#131722] ${
                      volumeLevel === 'High'
                        ? 'bg-emerald-400'
                        : volumeLevel === 'Moderate'
                        ? 'bg-amber-400'
                        : 'bg-slate-400'
                    }`}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SessionsView({
  overview,
  symbol = 'EURUSD',
  timeframe = 'H1',
  onSelectSymbol,
  onNavigate,
  now: externalNow,
  userTimeZone: externalTz,
  systemTimeZone: externalSystemTz,
  isAutoTz: externalIsAuto,
  use24h: externalUse24h,
  onSelectTz: externalSelectTz,
  onResetAutoTz: externalResetAuto,
  onToggle24h: externalToggle24h,
}: Pick<MarketViewProps, 'overview' | 'onSelectSymbol' | 'onNavigate'> & {
  symbol?: string;
  timeframe?: Timeframe;
  now?: Date;
  userTimeZone?: string;
  systemTimeZone?: string;
  isAutoTz?: boolean;
  use24h?: boolean;
  onSelectTz?: (tz: string) => void;
  onResetAutoTz?: () => void;
  onToggle24h?: () => void;
}) {
  const [localNow, setLocalNow] = useState(() => new Date());
  const detectedTz = externalSystemTz ?? detectSystemTimeZone();
  const [localTz, setLocalTz] = useState<string>(detectedTz);
  const [localUse24h, setLocalUse24h] = useState<boolean>(true);
  const [analytics, setAnalytics] = useState<SessionAnalyticsReport | null>(null);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [analyticsBusy, setAnalyticsBusy] = useState(false);

  const now = externalNow ?? localNow;
  const selectedTz = externalTz ?? localTz;
  const use24h = externalUse24h ?? localUse24h;
  const isAutoTz = externalIsAuto ?? selectedTz === detectedTz;
  const setSelectedTz = externalSelectTz ?? setLocalTz;
  const toggle24h = externalToggle24h ?? (() => setLocalUse24h((v) => !v));

  useEffect(() => {
    if (externalNow) return;
    const id = window.setInterval(() => setLocalNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [externalNow]);

  useEffect(() => {
    let active = true;
    setAnalyticsBusy(true);
    setAnalyticsError(null);
    api
      .getSessionAnalytics(symbol, timeframe)
      .then((rep) => {
        if (active) setAnalytics(rep);
      })
      .catch((err) => {
        if (active) {
          setAnalytics(null);
          setAnalyticsError(err instanceof Error ? err.message : 'Unable to load real-data session analytics');
        }
      })
      .finally(() => {
        if (active) setAnalyticsBusy(false);
      });
    return () => {
      active = false;
    };
  }, [symbol, timeframe]);

  if (!overview) return <div className="p-6 text-sm text-slate-400">Loading sessions...</div>;

  const activeDisplayTz = selectedTz;
  const activeDisplayLabel = `${selectedTz} (${formatOffsetLabel(getUtcOffsetMinutes(now, selectedTz))})${isAutoTz ? ' · AUTO' : ''}`;
  const displayClock = formatZoneClock(now, activeDisplayTz);

  const londonIsDst = isZoneInDst(now, SESSION_ZONES.London.tz);
  const nyIsDst = isZoneInDst(now, SESSION_ZONES['New York'].tz);
  const sydneyIsDst = isZoneInDst(now, SESSION_ZONES.Sydney.tz);
  const northernDstActive = londonIsDst || nyIsDst;

  const utcClock = formatZoneClock(now, 'UTC');
  const sydneyClock = formatZoneClock(now, SESSION_ZONES.Sydney.tz);
  const tokyoClock = formatZoneClock(now, SESSION_ZONES.Tokyo.tz);
  const londonClock = formatZoneClock(now, SESSION_ZONES.London.tz);
  const nyClock = formatZoneClock(now, SESSION_ZONES['New York'].tz);

  const isWeekdayInZone = (tz: string) => {
    const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(now);
    return wd !== 'Sat' && wd !== 'Sun';
  };
  const sydneyHour = getZoneHour(now, SESSION_ZONES.Sydney.tz);
  const tokyoHour = getZoneHour(now, SESSION_ZONES.Tokyo.tz);
  const londonHour = getZoneHour(now, SESSION_ZONES.London.tz);
  const nyHour = getZoneHour(now, SESSION_ZONES['New York'].tz);

  const sydneyOpenLive = isWeekdayInZone(SESSION_ZONES.Sydney.tz) && sydneyHour >= 8 && sydneyHour < 17;
  const tokyoOpenLive = isWeekdayInZone(SESSION_ZONES.Tokyo.tz) && tokyoHour >= 9 && tokyoHour < 18;
  const londonOpenLive = isWeekdayInZone(SESSION_ZONES.London.tz) && londonHour >= 8 && londonHour < 17;
  const nyOpenLive = isWeekdayInZone(SESSION_ZONES['New York'].tz) && nyHour >= 8 && nyHour < 17;

  const liveOpenByName: Record<'Sydney' | 'Tokyo' | 'London' | 'New York', boolean> = {
    Sydney: sydneyOpenLive,
    Tokyo: tokyoOpenLive,
    London: londonOpenLive,
    'New York': nyOpenLive,
  };

  const asianOpen = sydneyOpenLive || tokyoOpenLive;
  const londonOpen = londonOpenLive;
  const nyOpen = nyOpenLive;

  const renderPairChips = (currencies: string[]) => {
    const rows = overview.watchlist.filter((w) => {
      if (currencies.includes('USD') && currencies.includes('CAD')) {
        return w.instrument.symbol === 'USDCAD' || w.instrument.symbol === 'XAUUSD';
      }
      if (currencies.includes('AUD')) {
        return ['AUDUSD', 'NZDUSD', 'USDJPY'].includes(w.instrument.symbol);
      }
      return ['EURUSD', 'GBPUSD', 'USDCHF'].includes(w.instrument.symbol);
    });
    return rows.map((row) => (
      <button
        key={row.instrument.symbol}
        onClick={() => {
          onSelectSymbol(row.instrument.symbol);
          onNavigate('overview');
        }}
        className="fe-3d-plate fe-3d-muted flex w-full items-center justify-between px-3 py-1.5 font-mono text-[11px] tabular-nums hover:border-cyan-400/60"
      >
        <span className="relative z-10 font-semibold text-slate-100">{row.instrument.symbol}</span>
        <span className="relative z-10 text-cyan-300">
          {row.lastClose !== null ? row.lastClose.toFixed(row.instrument.digits) : '—'}
        </span>
      </button>
    ));
  };

  const overlaps = [
    {
      name: 'Sydney / Tokyo Overlap',
      window: `${formatUtcWindowInTz(0, 6, activeDisplayTz, now, use24h)} (${displayClock.zone}) · 00:00–06:00 UTC`,
      active: sydneyOpenLive && tokyoOpenLive,
      note: 'AUD · NZD · JPY Asian consolidation & breakout zone',
    },
    {
      name: 'Tokyo / London Overlap',
      window: `${formatUtcWindowInTz(7, 9, activeDisplayTz, now, use24h)} (${displayClock.zone}) · 07:00–09:00 UTC`,
      active: tokyoOpenLive && londonOpenLive,
      note: 'Transition into European EUR · GBP · CHF liquidity',
    },
    {
      name: 'London / New York Overlap',
      window: `${formatUtcWindowInTz(12, 16, activeDisplayTz, now, use24h)} (${displayClock.zone}) · 12:00–16:00 UTC`,
      active: londonOpenLive && nyOpenLive,
      note: 'Historically peak FX & Gold (GC=F) overlap activity',
    },
  ];

  const liveCountryClocks = [
    { label: 'Sydney', country: 'Australia', clock: sydneyClock, tz: SESSION_ZONES.Sydney.tz, open: sydneyOpenLive, hours: '08:00–17:00 local', plate: 'fe-3d-red fe-3d-red-active' },
    { label: 'Tokyo', country: 'Japan', clock: tokyoClock, tz: SESSION_ZONES.Tokyo.tz, open: tokyoOpenLive, hours: '09:00–18:00 local', plate: 'fe-3d-red fe-3d-red-active' },
    { label: 'London', country: 'UK / Europe', clock: londonClock, tz: SESSION_ZONES.London.tz, open: londonOpenLive, hours: '08:00–17:00 local', plate: 'fe-3d-green fe-3d-green-active' },
    { label: 'New York', country: 'USA / Canada', clock: nyClock, tz: SESSION_ZONES['New York'].tz, open: nyOpenLive, hours: '08:00–17:00 local', plate: 'fe-3d-amber fe-3d-amber-active' },
  ];

  // Separate regulated exchange calendars vs decentralized OTC Spot FX
  const calendarRows = [
    evaluateInstrumentAvailability('EURUSD', 'FOREX', now, 'SPOT_FOREX'),
    evaluateInstrumentAvailability('XAUUSD_SPOT', 'METAL', now, 'SPOT_XAUUSD_BROKER'),
    evaluateInstrumentAvailability('XAUUSD (GC=F)', 'METAL', now, 'COMEX_GC_FUTURES'),
    evaluateInstrumentAvailability('US EQUITIES', 'OTHER', now, 'US_EQUITIES'),
  ];

  return (
    <div className="space-y-5">
      {/* Live 3D Country Clocks Strip (1-second real tick, DST-aware, auto-detected local timezone) */}
      <div className="fe-3d-stage grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="fe-3d-plate fe-3d-dark px-4 py-3">
          <div className="relative z-10">
            <div className="flex items-center justify-between text-[10px] font-mono text-cyan-300">
              <span>MASTER UTC</span>
              <span>ISO</span>
            </div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-cyan-300">{utcClock.time}</div>
            <div className="font-mono text-[10px] text-slate-400">{utcClock.dateStr} · UTC+0</div>
          </div>
        </div>
        {liveCountryClocks.map((c) => (
          <div
            key={c.label}
            className={`fe-3d-plate px-4 py-3 ${c.open ? `fe-3d-plate-active ${c.plate}` : 'fe-3d-muted'}`}
          >
            <div className="relative z-10">
              <div className="flex items-center justify-between text-[11px]">
                <span className={`font-bold ${c.open ? 'text-white' : 'text-slate-300'}`}>{c.label}</span>
                <span className="flex items-center gap-1.5 font-mono text-[10px] font-bold">
                  {c.open && (
                    <span className="relative flex h-2 w-2">
                      <span className="fe-beacon-ring bg-white" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                    </span>
                  )}
                  <span className={c.open ? 'text-white' : 'text-slate-500'}>
                    {c.open ? 'OPEN' : 'CLOSED'}
                  </span>
                </span>
              </div>
              <div className={`mt-1 font-mono text-lg font-bold tabular-nums ${c.open ? 'text-white' : 'text-slate-100'}`}>
                {formatClock(now, c.tz, use24h, true)}
              </div>
              <div className={`font-mono text-[10px] ${c.open ? 'text-white/85' : 'text-slate-500'}`}>
                {c.country} · {formatDateShort(now, c.tz)} · {c.clock.zone}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Live Forex Market Time Zone Converter (synced globally with auto-detected OS timezone) */}
      <ForexMarketHoursConverter
        now={now}
        selectedTz={selectedTz}
        systemTz={detectedTz}
        onSelectTz={setSelectedTz}
        use24h={use24h}
        onToggle24h={toggle24h}
        liveOpenByName={liveOpenByName}
      />

      {/* Realistic 3D Beveled Hierarchy Diagram (animated flowing connectors + live active highlights) */}
      <div className="fe-3d-stage border border-[#2a2e39] bg-gradient-to-b from-[#1e2433] via-[#1a1f2c] to-[#151924] p-5 shadow-[0_14px_36px_-12px_rgba(0,0,0,0.8)]">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e39] pb-3">
          <div>
            <h2 className="text-sm font-bold tracking-wide text-slate-100">
              Forex Trading Sessions &amp; Currency Mapping (Live 3D View)
            </h2>
            <p className="text-xs text-slate-400">
              Country-local IANA schedules (Mon–Fri business hours, automatic DST transitions). Active sessions illuminate with live sheen.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] font-bold">
            <span className={`px-2 py-0.5 border ${asianOpen ? 'border-red-400/70 bg-red-500/20 text-red-200' : 'border-[#363a45] text-slate-500'}`}>
              ASIAN: {asianOpen ? 'OPEN' : 'CLOSED'}
            </span>
            <span className={`px-2 py-0.5 border ${londonOpen ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200' : 'border-[#363a45] text-slate-500'}`}>
              LONDON: {londonOpen ? 'OPEN' : 'CLOSED'}
            </span>
            <span className={`px-2 py-0.5 border ${nyOpen ? 'border-amber-400/70 bg-amber-500/20 text-amber-200' : 'border-[#363a45] text-slate-500'}`}>
              NEW YORK: {nyOpen ? 'OPEN' : 'CLOSED'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-7 lg:grid-cols-3">
          {/* ASIAN GROUP: SYDNEY + TOKYO -> ASIAN -> (AUD - NZD - JPY) */}
          <div className="flex flex-col">
            <div className="grid grid-cols-2 gap-2.5">
              <div className={`fe-3d-plate fe-3d-blue ${sydneyOpenLive ? 'fe-3d-plate-active fe-3d-blue-active' : 'opacity-75'} px-3 py-2.5 text-center`}>
                <div className="relative z-10">
                  <div className="text-xs font-extrabold tracking-wider text-white drop-shadow">SYDNEY</div>
                  <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-white/95">
                    {formatClock(now, SESSION_ZONES.Sydney.tz, use24h, true)}
                  </div>
                  <div className="font-mono text-[9px] font-semibold text-blue-100">
                    {sydneyClock.zone} · {sydneyOpenLive ? 'OPEN' : 'CLOSED'}
                  </div>
                </div>
              </div>
              <div className={`fe-3d-plate fe-3d-blue ${tokyoOpenLive ? 'fe-3d-plate-active fe-3d-blue-active' : 'opacity-75'} px-3 py-2.5 text-center`}>
                <div className="relative z-10">
                  <div className="text-xs font-extrabold tracking-wider text-white drop-shadow">TOKYO</div>
                  <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-white/95">
                    {formatClock(now, SESSION_ZONES.Tokyo.tz, use24h, true)}
                  </div>
                  <div className="font-mono text-[9px] font-semibold text-blue-100">
                    {tokyoClock.zone} · {tokyoOpenLive ? 'OPEN' : 'CLOSED'}
                  </div>
                </div>
              </div>
            </div>

            <svg viewBox="0 0 240 48" className="mx-auto h-12 w-full max-w-[260px]" aria-hidden="true">
              <defs>
                <filter id="feGlowBlue" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <line x1="58" y1="2" x2="116" y2="39" stroke="#38bdf8" strokeOpacity="0.25" strokeWidth="5" strokeLinecap="round" />
              <line x1="182" y1="2" x2="124" y2="39" stroke="#38bdf8" strokeOpacity="0.25" strokeWidth="5" strokeLinecap="round" />
              <line x1="58" y1="2" x2="116" y2="39" stroke="#60a5fa" strokeWidth="2.4" strokeLinecap="round" className={sydneyOpenLive ? 'fe-flow-line' : ''} filter="url(#feGlowBlue)" />
              <line x1="182" y1="2" x2="124" y2="39" stroke="#60a5fa" strokeWidth="2.4" strokeLinecap="round" className={tokyoOpenLive ? 'fe-flow-line' : ''} filter="url(#feGlowBlue)" />
              <polygon points="120,46 111,33 129,33" fill="#60a5fa" filter="url(#feGlowBlue)" />
            </svg>

            <div className={`fe-3d-plate fe-3d-red ${asianOpen ? 'fe-3d-plate-active fe-3d-red-active' : 'opacity-75'} px-4 py-3 text-center`}>
              <div className="relative z-10">
                <div className="text-base font-extrabold tracking-widest text-white drop-shadow">ASIAN</div>
                <div className="font-mono text-[10px] font-semibold tracking-wider text-red-100">
                  {asianOpen ? '● ACTIVE SESSION' : 'INACTIVE'}
                </div>
              </div>
            </div>

            <div className="fe-3d-plate fe-3d-dark mt-2.5 px-3 py-2 text-center font-mono text-xs font-bold tracking-widest text-white">
              <span className="relative z-10">( AUD – NZD – JPY )</span>
            </div>

            <div className="mt-2.5 space-y-1.5">{renderPairChips(['AUD', 'NZD', 'JPY'])}</div>
          </div>

          {/* LONDON GROUP: EUROPEAN -> LONDON -> (EUR - GBP - CHF) */}
          <div className="flex flex-col">
            <div className={`fe-3d-plate fe-3d-blue ${londonOpenLive ? 'fe-3d-plate-active fe-3d-blue-active' : 'opacity-75'} px-3 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="text-xs font-extrabold tracking-wider text-white drop-shadow">EUROPEAN</div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-white/95">
                  {formatClock(now, SESSION_ZONES.London.tz, use24h, true)}
                </div>
                <div className="font-mono text-[9px] font-semibold text-blue-100">
                  {londonClock.zone} · {londonOpenLive ? 'OPEN' : 'CLOSED'}
                </div>
              </div>
            </div>

            <svg viewBox="0 0 240 48" className="mx-auto h-12 w-full max-w-[260px]" aria-hidden="true">
              <defs>
                <filter id="feGlowGreen" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <line x1="120" y1="2" x2="120" y2="38" stroke="#10b981" strokeOpacity="0.28" strokeWidth="6" strokeLinecap="round" />
              <line x1="120" y1="2" x2="120" y2="38" stroke="#34d399" strokeWidth="2.6" strokeLinecap="round" className={londonOpenLive ? 'fe-flow-line' : ''} filter="url(#feGlowGreen)" />
              <polygon points="120,46 111,33 129,33" fill="#34d399" filter="url(#feGlowGreen)" />
            </svg>

            <div className={`fe-3d-plate fe-3d-green ${londonOpen ? 'fe-3d-plate-active fe-3d-green-active' : 'opacity-75'} px-4 py-3 text-center`}>
              <div className="relative z-10">
                <div className="text-base font-extrabold tracking-widest text-white drop-shadow">LONDON</div>
                <div className="font-mono text-[10px] font-semibold tracking-wider text-emerald-100">
                  {londonOpen ? '● ACTIVE SESSION' : 'INACTIVE'}
                </div>
              </div>
            </div>

            <div className="fe-3d-plate fe-3d-dark mt-2.5 px-3 py-2 text-center font-mono text-xs font-bold tracking-widest text-white">
              <span className="relative z-10">( EUR – GBP – CHF )</span>
            </div>

            <div className="mt-2.5 space-y-1.5">{renderPairChips(['EUR', 'GBP', 'CHF'])}</div>
          </div>

          {/* NEW YORK GROUP: NORTH AMERICA -> NEW YORK -> (USD - CAD) */}
          <div className="flex flex-col">
            <div className={`fe-3d-plate fe-3d-blue ${nyOpenLive ? 'fe-3d-plate-active fe-3d-blue-active' : 'opacity-75'} px-3 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="text-xs font-extrabold tracking-wider text-white drop-shadow">NORTH AMERICA</div>
                <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-white/95">
                  {formatClock(now, SESSION_ZONES['New York'].tz, use24h, true)}
                </div>
                <div className="font-mono text-[9px] font-semibold text-blue-100">
                  {nyClock.zone} · {nyOpenLive ? 'OPEN' : 'CLOSED'}
                </div>
              </div>
            </div>

            <svg viewBox="0 0 240 48" className="mx-auto h-12 w-full max-w-[260px]" aria-hidden="true">
              <defs>
                <filter id="feGlowAmber" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <line x1="120" y1="2" x2="120" y2="38" stroke="#f59e0b" strokeOpacity="0.28" strokeWidth="6" strokeLinecap="round" />
              <line x1="120" y1="2" x2="120" y2="38" stroke="#fbbf24" strokeWidth="2.6" strokeLinecap="round" className={nyOpenLive ? 'fe-flow-line' : ''} filter="url(#feGlowAmber)" />
              <polygon points="120,46 111,33 129,33" fill="#fbbf24" filter="url(#feGlowAmber)" />
            </svg>

            <div className={`fe-3d-plate fe-3d-amber ${nyOpen ? 'fe-3d-plate-active fe-3d-amber-active' : 'opacity-75'} px-4 py-3 text-center`}>
              <div className="relative z-10">
                <div className="text-base font-extrabold tracking-widest text-white drop-shadow">NEW YORK</div>
                <div className="font-mono text-[10px] font-semibold tracking-wider text-amber-100">
                  {nyOpen ? '● ACTIVE SESSION' : 'INACTIVE'}
                </div>
              </div>
            </div>

            <div className="fe-3d-plate fe-3d-dark mt-2.5 px-3 py-2 text-center font-mono text-xs font-bold tracking-widest text-white">
              <span className="relative z-10">( USD – CAD )</span>
            </div>

            <div className="mt-2.5 space-y-1.5">{renderPairChips(['USD', 'CAD'])}</div>
          </div>
        </div>
      </div>

      {/* DST vs Non-DST Seasonal Timing Matrix (3D beveled, converted dynamically to userTimeZone) */}
      <div className="fe-3d-stage border border-[#2a2e39] bg-gradient-to-b from-[#1e2433] to-[#161a25] p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#2a2e39] pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              Seasonal Session Schedule — Daylight Saving Time (DST) vs Non-DST
            </h2>
            <p className="text-xs text-slate-400">
              Live IANA regime detection ({now.toISOString().slice(0, 10)}) · Viewing in{' '}
              <span className="font-mono text-cyan-300">{activeDisplayLabel}</span> · Current time:{' '}
              <span className="font-mono tabular-nums text-white">{formatClock(now, activeDisplayTz, use24h, true)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
            <button
              onClick={() => (externalResetAuto ? externalResetAuto() : setSelectedTz(detectedTz))}
              className={`border px-3 py-1.5 transition-colors ${
                isAutoTz
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                  : 'border-[#363a45] bg-[#131722] text-slate-300 hover:border-cyan-400/60'
              }`}
            >
              Auto Local ({detectedTz})
            </button>
            <button
              onClick={() => setSelectedTz('UTC')}
              className={`border px-3 py-1.5 transition-colors ${
                selectedTz === 'UTC'
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                  : 'border-[#363a45] bg-[#131722] text-slate-300 hover:border-cyan-400/60'
              }`}
            >
              UTC
            </button>
          </div>
        </div>

        <div className="mb-5 flex flex-wrap items-center justify-center gap-3">
          <div
            className={`fe-3d-plate px-4 py-1.5 font-mono text-xs font-bold tracking-wider ${
              northernDstActive ? 'fe-3d-blue fe-3d-blue-active text-white' : 'fe-3d-muted text-slate-400'
            }`}
          >
            <span className="relative z-10">
              DAYLIGHT SAVING TIME (MAR – NOV) · {northernDstActive ? 'ACTIVE NOW' : 'INACTIVE'}
            </span>
          </div>
          <div
            className={`fe-3d-plate px-4 py-1.5 font-mono text-xs font-bold tracking-wider ${
              !northernDstActive ? 'fe-3d-green fe-3d-green-active text-white' : 'fe-3d-muted text-slate-400'
            }`}
          >
            <span className="relative z-10">
              NON-DST / STANDARD (NOV – MAR) · {!northernDstActive ? 'ACTIVE NOW' : 'INACTIVE'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* ASIAN Column */}
          <div className="flex flex-col items-stretch">
            <div className={`fe-3d-plate fe-3d-red ${asianOpen ? 'fe-3d-plate-active fe-3d-red-active' : 'opacity-85'} px-4 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="text-sm font-extrabold tracking-widest text-white">ASIAN</div>
                <div className="font-mono text-[10px] text-red-100">
                  Tokyo (No DST · JST) · Sydney ({sydneyIsDst ? 'AEDT DST' : 'AEST Std'})
                </div>
              </div>
            </div>
            <svg viewBox="0 0 120 28" className="mx-auto h-7 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="21" stroke="#f87171" strokeWidth="2.4" className="fe-flow-line" />
              <polygon points="60,27 54,18 66,18" fill="#f87171" />
            </svg>
            <div className={`fe-3d-plate ${northernDstActive ? 'fe-3d-dark border-cyan-400/70' : 'fe-3d-muted'} px-3 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-300">
                  <span>Tokyo Window (00:00–09:00 UTC)</span>
                  {northernDstActive && <span className="font-bold text-cyan-300">LIVE</span>}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
                  {formatUtcWindowInTz(0, 9, activeDisplayTz, now, use24h)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-400">Japan does not observe DST</div>
              </div>
            </div>
            <svg viewBox="0 0 120 28" className="mx-auto h-7 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="21" stroke="#94a3b8" strokeOpacity="0.6" strokeWidth="2" />
              <polygon points="60,27 54,18 66,18" fill="#94a3b8" />
            </svg>
            <div className={`fe-3d-plate ${!northernDstActive ? 'fe-3d-dark border-emerald-400/60' : 'fe-3d-muted'} px-3 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-300">
                  <span>Sydney Local ({sydneyIsDst ? '21:00–06:00' : '22:00–07:00'} UTC)</span>
                  {!northernDstActive && <span className="font-bold text-emerald-300">REF</span>}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
                  {formatUtcWindowInTz(sydneyIsDst ? 21 : 22, sydneyIsDst ? 6 : 7, activeDisplayTz, now, use24h)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-400">Auto-shifted for Southern Hemisphere DST</div>
              </div>
            </div>
          </div>

          {/* LONDON Column */}
          <div className="flex flex-col items-stretch">
            <div className={`fe-3d-plate fe-3d-green ${londonOpen ? 'fe-3d-plate-active fe-3d-green-active' : 'opacity-85'} px-4 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="text-sm font-extrabold tracking-widest text-white">LONDON</div>
                <div className="font-mono text-[10px] text-emerald-100">
                  Europe/London · Live: {londonIsDst ? 'BST (DST)' : 'GMT (Std)'}
                </div>
              </div>
            </div>
            <svg viewBox="0 0 120 28" className="mx-auto h-7 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="21" stroke="#34d399" strokeWidth="2.4" className="fe-flow-line" />
              <polygon points="60,27 54,18 66,18" fill="#34d399" />
            </svg>
            <div className={`fe-3d-plate ${londonIsDst ? 'fe-3d-dark border-cyan-400/70' : 'fe-3d-muted'} px-3 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-300">
                  <span>BST / DST (07:00–16:00 UTC)</span>
                  {londonIsDst && <span className="font-bold text-cyan-300">LIVE</span>}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
                  {formatUtcWindowInTz(7, 16, activeDisplayTz, now, use24h)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-400">08:00–17:00 BST (Mar–Oct)</div>
              </div>
            </div>
            <div className="fe-3d-plate fe-3d-dark mx-auto my-2 px-3 py-0.5 font-mono text-[10px] font-bold tracking-wider text-slate-200">
              <span className="relative z-10">NON-DST (OCT – MAR)</span>
            </div>
            <div className={`fe-3d-plate ${!londonIsDst ? 'fe-3d-dark border-emerald-400/70' : 'fe-3d-muted'} px-3 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-300">
                  <span>GMT / Std (08:00–17:00 UTC)</span>
                  {!londonIsDst && <span className="font-bold text-emerald-300">ACTIVE</span>}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
                  {formatUtcWindowInTz(8, 17, activeDisplayTz, now, use24h)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-400">08:00–17:00 GMT (Oct–Mar)</div>
              </div>
            </div>
          </div>

          {/* NEW YORK Column */}
          <div className="flex flex-col items-stretch">
            <div className={`fe-3d-plate fe-3d-amber ${nyOpen ? 'fe-3d-plate-active fe-3d-amber-active' : 'opacity-85'} px-4 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="text-sm font-extrabold tracking-widest text-white">NEW YORK</div>
                <div className="font-mono text-[10px] text-amber-100">
                  America/New_York · Live: {nyIsDst ? 'EDT (DST)' : 'EST (Std)'}
                </div>
              </div>
            </div>
            <svg viewBox="0 0 120 28" className="mx-auto h-7 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="21" stroke="#fbbf24" strokeWidth="2.4" className="fe-flow-line" />
              <polygon points="60,27 54,18 66,18" fill="#fbbf24" />
            </svg>
            <div className={`fe-3d-plate ${nyIsDst ? 'fe-3d-dark border-cyan-400/70' : 'fe-3d-muted'} px-3 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-300">
                  <span>EDT / DST (12:00–21:00 UTC)</span>
                  {nyIsDst && <span className="font-bold text-cyan-300">LIVE</span>}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
                  {formatUtcWindowInTz(12, 21, activeDisplayTz, now, use24h)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-400">08:00–17:00 EDT (Mar–Nov)</div>
              </div>
            </div>
            <svg viewBox="0 0 120 28" className="mx-auto h-7 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="21" stroke="#fbbf24" strokeOpacity="0.6" strokeWidth="2" />
              <polygon points="60,27 54,18 66,18" fill="#fbbf24" />
            </svg>
            <div className={`fe-3d-plate ${!nyIsDst ? 'fe-3d-dark border-emerald-400/70' : 'fe-3d-muted'} px-3 py-2.5 text-center`}>
              <div className="relative z-10">
                <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-300">
                  <span>EST / Std (13:00–22:00 UTC)</span>
                  {!nyIsDst && <span className="font-bold text-emerald-300">ACTIVE</span>}
                </div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums text-white">
                  {formatUtcWindowInTz(13, 22, activeDisplayTz, now, use24h)}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-400">08:00–17:00 EST (Nov–Mar)</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Kill Zones — Realistic 3D SMC / ICT Peak Activity Windows */}
      <div className="fe-3d-stage border border-[#2a2e39] bg-gradient-to-b from-[#1e2433] to-[#161a25] p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#2a2e39] pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              Kill Zones — SMC &amp; ICT Peak Activity Windows
            </h2>
            <p className="text-xs text-slate-400">
              High-activity 2–3 hour windows automatically shifted for live DST/Non-DST in{' '}
              <span className="font-mono text-cyan-300">{activeDisplayLabel}</span>.
            </p>
          </div>
          <span className="font-mono text-xs font-bold tabular-nums text-cyan-300">
            {formatClock(now, activeDisplayTz, use24h, true)} {displayClock.zone}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {computeKillZones(now).map((kz) => {
            const theme = {
              red: { header: 'fe-3d-red', active: 'fe-3d-red-active', arrow: '#f87171', border: 'border-red-400/70' },
              emerald: { header: 'fe-3d-green', active: 'fe-3d-green-active', arrow: '#34d399', border: 'border-emerald-400/70' },
              amber: { header: 'fe-3d-amber', active: 'fe-3d-amber-active', arrow: '#fbbf24', border: 'border-amber-400/70' },
            }[kz.accent];

            const isAsian = kz.id === 'asian';
            const liveWindowLabel = formatUtcWindowInTz(kz.openUtcHour, kz.closeUtcHour, activeDisplayTz, now, use24h);
            const dstRefLabel = formatUtcWindowInTz(kz.dstOpenUtcHour, kz.dstCloseUtcHour, activeDisplayTz, now, use24h);
            const nonDstRefLabel = formatUtcWindowInTz(kz.nonDstOpenUtcHour, kz.nonDstCloseUtcHour, activeDisplayTz, now, use24h);

            return (
              <div key={kz.id} className="flex flex-col items-stretch">
                <div className={`fe-3d-plate ${theme.header} ${kz.active ? `fe-3d-plate-active ${theme.active}` : 'opacity-85'} px-4 py-2.5 text-center`}>
                  <div className="relative z-10">
                    <div className="text-base font-extrabold tracking-widest text-white drop-shadow">{kz.label}</div>
                    <div className="font-mono text-[10px] font-semibold text-white/90">
                      {kz.durationLabel} · {kz.currencies}
                    </div>
                  </div>
                </div>

                <svg viewBox="0 0 120 34" className="mx-auto h-8 w-24" aria-hidden="true">
                  <line x1="60" y1="0" x2="60" y2="26" stroke={theme.arrow} strokeOpacity="0.28" strokeWidth="6" />
                  <line x1="60" y1="0" x2="60" y2="26" stroke={theme.arrow} strokeWidth="2.4" className={kz.active ? 'fe-flow-line' : ''} />
                  <polygon points="60,33 53,23 67,23" fill={theme.arrow} />
                </svg>

                <div className={`fe-3d-plate ${kz.active ? `fe-3d-dark ${theme.border}` : 'fe-3d-muted'} px-4 py-3 text-center`}>
                  <div className="relative z-10">
                    <div className="flex items-center justify-center gap-2 font-mono text-[10px]">
                      <span className={kz.active ? 'font-bold text-emerald-300' : 'text-slate-400'}>
                        {kz.active ? '● KILL ZONE ACTIVE' : 'INACTIVE'}
                      </span>
                      <span className="text-slate-600">·</span>
                      <span className="text-slate-300">{kz.countdownLabel}</span>
                    </div>
                    <div className="mt-1.5 font-mono text-base font-bold tabular-nums text-white">
                      {liveWindowLabel}
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-cyan-300">
                      {String(kz.openUtcHour).padStart(2, '0')}:00–{String(kz.closeUtcHour).padStart(2, '0')}:00 UTC ({isAsian ? 'JST fixed' : kz.isDst ? 'DST active' : 'Non-DST active'})
                    </div>
                    <div className="mt-2 flex items-center justify-center gap-2 border-t border-[#2a2e39] pt-2 font-mono text-[9px] text-slate-400">
                      <span>DST: {dstRefLabel}</span>
                      <span>·</span>
                      <span>Std: {nonDstRefLabel}</span>
                    </div>
                  </div>
                </div>
                <div className="fe-3d-plate fe-3d-dark mt-2.5 px-3 py-2 text-center font-mono text-xs font-bold tracking-widest text-white">
                  <span className="relative z-10">
                    ( {kz.id === 'asian' ? 'AUD – NZD – JPY' : kz.id === 'london' ? 'EUR – GBP – CHF' : 'USD – CAD'} )
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Overlap monitor */}
      <div className="fe-3d-stage grid grid-cols-1 gap-3 md:grid-cols-3">
        {overlaps.map((ov) => (
          <div key={ov.name} className={`fe-3d-plate px-4 py-3 text-xs ${ov.active ? 'fe-3d-dark border-emerald-400/60' : 'fe-3d-muted'}`}>
            <div className="relative z-10">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-100">{ov.name}</span>
                <span className={`font-mono text-[10px] font-bold ${ov.active ? 'text-emerald-300' : 'text-slate-500'}`}>
                  {ov.active ? '● ACTIVE' : 'OFF'}
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-cyan-300">{ov.window}</div>
              <div className="mt-1 text-[11px] text-slate-400">{ov.note}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Separate Instrument Trading Calendars (OTC FX vs Broker XAUUSD vs COMEX GC=F vs US Equities) */}
      <div className="border border-[#2a2e39] bg-[#1e222d] p-5">
        <div className="mb-3 border-b border-[#2a2e39] pb-2.5">
          <h2 className="text-sm font-bold text-slate-100">Instrument Trading Calendars (OTC vs Regulated Exchanges)</h2>
          <p className="text-xs text-slate-400">
            Decentralized Spot FX liquidity sessions are kept strictly separate from regulated exchange schedules, maintenance breaks, holidays, and early closes.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#2a2e39] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Instrument / Venue</th>
                <th className="py-2 pr-3">Live Status</th>
                <th className="py-2 pr-3">Daily Break / Hours</th>
                <th className="py-2">Schedule Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2e39]/70">
              {calendarRows.map((row) => (
                <tr key={row.exchangeLabel} className="hover:bg-[#242936]/50">
                  <td className="py-2.5 pr-3 font-semibold text-slate-100">{row.exchangeLabel}</td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] font-bold">
                    <span
                      className={
                        row.state === 'OPEN' || row.state === 'EARLY_CLOSE_ACTIVE'
                          ? 'text-emerald-400'
                          : row.state === 'MAINTENANCE_BREAK'
                          ? 'text-amber-400'
                          : 'text-red-400'
                      }
                    >
                      {row.state.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">{row.dailyBreakNote}</td>
                  <td className="py-2.5 text-[11px] text-slate-400">{row.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Real-Data Historical Session Intelligence Analytics */}
      <div className="border border-[#2a2e39] bg-[#1e222d] p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e39] pb-2.5">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              Historical Session Intelligence — {symbol} {timeframe}
            </h2>
            <p className="text-xs text-slate-400">
              Computed strictly from persisted real market bars (DST-aware IANA bucketing). No fabricated volatility or win-rate figures.
            </p>
          </div>
          {analytics && (
            <span className="font-mono text-[10px] text-cyan-300">
              {analytics.totalBars} real bars · {analytics.totalTrades} baseline trades · {analytics.dataStatus}
            </span>
          )}
        </div>

        {analyticsBusy && <div className="py-4 text-xs text-slate-400">Computing session metrics from real historical bars...</div>}
        {analyticsError && <div className="border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">{analyticsError}</div>}

        {analytics && !analyticsBusy && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left font-mono text-[11px] tabular-nums">
                <thead>
                  <tr className="border-b border-[#2a2e39] text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3 font-sans">Session</th>
                    <th className="py-2 pr-3">Bars (n)</th>
                    <th className="py-2 pr-3">Avg ATR</th>
                    <th className="py-2 pr-3">Avg Range</th>
                    <th className="py-2 pr-3">Realized Vol/yr</th>
                    <th className="py-2 pr-3">Avg Spread</th>
                    <th className="py-2 pr-3">Trades / Freq</th>
                    <th className="py-2 pr-3">Win Rate (95% CI)</th>
                    <th className="py-2 pr-3">Net Exp.</th>
                    <th className="py-2">Max DD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2a2e39]/70">
                  {analytics.sessions.map((s) => (
                    <tr key={s.session} className="hover:bg-[#242936]/60">
                      <td className="py-2.5 pr-3 font-sans font-semibold text-slate-100">
                        {s.session}
                        {s.activityRank === 1 && (
                          <span className="ml-2 font-mono text-[9px] font-bold text-amber-300">MOST ACTIVE</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">{s.sampleBars}</td>
                      <td className="py-2.5 pr-3 text-slate-200">{s.avgAtrPips !== null ? `${s.avgAtrPips.toFixed(1)}p` : '—'}</td>
                      <td className="py-2.5 pr-3 text-cyan-300">{s.avgRangePips !== null ? `${s.avgRangePips.toFixed(1)}p` : '—'}</td>
                      <td className="py-2.5 pr-3 text-slate-200">
                        {s.avgRealizedVolAnnualizedPct !== null ? `${s.avgRealizedVolAnnualizedPct.toFixed(1)}%` : '—'}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {s.avgSpreadPips !== null ? `${s.avgSpreadPips.toFixed(1)}p` : '—'}
                        {s.spreadIsFixedAssumption && <span className="ml-1 text-[9px] text-amber-400" title="Configured fixed spread assumption">*</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-300">
                        {s.tradeCount} {s.tradeFrequencyPer100Bars !== null ? `(${s.tradeFrequencyPer100Bars.toFixed(1)}%)` : ''}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-200">
                        {s.winRatePct !== null ? `${s.winRatePct.toFixed(1)}% [${s.winRateCiLowPct?.toFixed(0)}–${s.winRateCiHighPct?.toFixed(0)}%]` : '—'}
                      </td>
                      <td className={`py-2.5 pr-3 font-semibold ${(s.netExpectancyUsd ?? 0) > 0 ? 'text-emerald-400' : (s.netExpectancyUsd ?? 0) < 0 ? 'text-red-400' : 'text-slate-400'}`}>
                        {s.netExpectancyUsd !== null ? `$${s.netExpectancyUsd.toFixed(0)}` : '—'}
                      </td>
                      <td className="py-2.5 text-red-300">
                        {s.maxDrawdownPct !== null ? `${s.maxDrawdownPct.toFixed(2)}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 border-t border-[#2a2e39] pt-2 text-[11px] text-slate-500">
              {analytics.disclaimer}
              {analytics.hasZeroSpreadVariance && (
                <span className="ml-1 text-amber-400/90">
                  * Spread reflects a configured fixed assumption because live bid/ask quotes are unavailable on the chart API.
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function MarketDataView({
  datasets,
  symbol,
  timeframe,
  marketBars,
  marketMeta,
  onRefreshAll,
}: MarketViewProps) {
  const [importSymbol, setImportSymbol] = useState(symbol);
  const [importTf, setImportTf] = useState<Timeframe>(timeframe);
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result);
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await api.importCsv({ symbol: importSymbol, timeframe: importTf, csvText });
      setMessage(
        `Imported ${res.dataset.rowCount} bars (${res.dataset.version})${res.warnings.length ? ` — ${res.warnings.join(' ')}` : ''}`
      );
      setCsvText('');
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await api.deleteDataset(id);
      await onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="space-y-5">
      {/* CSV Importer */}
      <div className="border border-[#2a2e39] bg-[#1e222d] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Historical Broker CSV Ingestion</h2>
            <p className="text-xs text-slate-500">
              Supports MetaTrader 5, TradingView, or standard OHLC CSVs (timestamp/date, open, high, low, close, optional tick_volume &amp; spread). Tagged as HISTORICAL.
            </p>
          </div>
          <a
            href={`/api/market-data/${encodeURIComponent(symbol)}/${encodeURIComponent(timeframe)}/export-csv`}
            className="flex items-center gap-1.5 border border-[#363a45] px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300"
          >
            <Download className="h-3.5 w-3.5" />
            Export Active CSV
          </a>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            value={importSymbol}
            onChange={(e) => setImportSymbol(e.target.value.toUpperCase())}
            placeholder="Symbol (e.g. EURUSD)"
            className="border border-[#363a45] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500"
          />
          <select
            value={importTf}
            onChange={(e) => setImportTf(e.target.value as Timeframe)}
            className="border border-[#363a45] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-cyan-500"
          >
            {(['M1', 'M5', 'M15', 'M30', 'H1'] as Timeframe[]).map((tf) => (
              <option key={tf} value={tf}>
                {tf}
              </option>
            ))}
          </select>
          <label className="flex cursor-pointer items-center justify-center gap-2 border border-[#363a45] bg-[#242936] px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/50">
            <Upload className="h-3.5 w-3.5" />
            Choose CSV File
            <input type="file" accept=".csv,.txt" onChange={handleFileChange} className="hidden" />
          </label>
          <button
            onClick={handleImport}
            disabled={busy || csvText.trim().length < 50}
            className="bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? 'Validating...' : 'Validate & Import'}
          </button>
        </div>

        <textarea
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          rows={4}
          placeholder="timestamp,open,high,low,close,tick_volume,spread_pips"
          className="mt-3 w-full border border-[#363a45] bg-[#090d16] p-3 font-mono text-[11px] text-slate-200 outline-none focus:border-cyan-500"
        />

        {message && <div className="mt-2 text-xs text-emerald-400">{message}</div>}
        {error && <div className="mt-2 text-xs text-red-400">{error}</div>}
      </div>

      {/* FOREX EMPIRE 3.1: Real Broker Bid/Ask Tick Ingestion & Provenance */}
      <BrokerTickPanel onRefreshAll={onRefreshAll} />

      {/* Stored Datasets table */}
      <div className="border border-[#2a2e39] bg-[#1e222d]">
        <div className="flex items-center justify-between border-b border-[#2a2e39] px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-100">Persisted SQLite Datasets ({datasets.length})</h2>
          <button
            onClick={onRefreshAll}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-cyan-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#2a2e39] text-[11px] text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Symbol / TF</th>
                <th className="px-4 py-2 font-medium">Source</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 text-right font-medium">Bars</th>
                <th className="px-4 py-2 text-right font-medium">Missing</th>
                <th className="px-4 py-2 text-right font-medium">Dupes</th>
                <th className="px-4 py-2 text-right font-medium">Invalid</th>
                <th className="px-4 py-2 font-medium">Version</th>
                <th className="px-4 py-2 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631]">
              {datasets.map((d) => (
                <tr key={d.id} className="hover:bg-[#242936]">
                  <td className="px-4 py-2 font-mono font-semibold text-slate-100">
                    {d.symbol} <span className="text-slate-500">{d.timeframe}</span>
                  </td>
                  <td className="px-4 py-2 text-slate-400">{d.sourceType}</td>
                  <td className={`px-4 py-2 font-mono ${statusColorClass(d.status)}`}>
                    {d.isSynthetic ? 'SIMULATED (SYNTH)' : d.status}
                  </td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-200">{d.rowCount}</td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-400">{d.missingBarsCount}</td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-400">{d.duplicateCount}</td>
                  <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-400">{d.invalidOhlcCount}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{d.version}</td>
                  <td className="px-4 py-2">
                    <button
                      onClick={() => handleDelete(d.id)}
                      className="text-slate-500 hover:text-red-400"
                      title="Delete dataset"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Latest OHLC preview */}
      <div className="border border-[#2a2e39] bg-[#1e222d]">
        <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
          Recent OHLC Bars — {marketMeta?.symbol} {marketMeta?.timeframe} (last 12 of {marketBars.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-[11px] tabular-nums">
            <thead className="border-b border-[#2a2e39] text-slate-500">
              <tr>
                <th className="px-4 py-2">Timestamp (UTC)</th>
                <th className="px-4 py-2 text-right">Open</th>
                <th className="px-4 py-2 text-right">High</th>
                <th className="px-4 py-2 text-right">Low</th>
                <th className="px-4 py-2 text-right">Close</th>
                <th className="px-4 py-2 text-right">Tick Vol (Proxy)</th>
                <th className="px-4 py-2 text-right">Spread (p)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631]">
              {marketBars.slice(-12).reverse().map((b) => (
                <tr key={b.timestamp} className="hover:bg-[#242936]">
                  <td className="px-4 py-1.5 text-slate-400">{formatTs(b.timestamp)}</td>
                  <td className="px-4 py-1.5 text-right text-slate-200">{b.open}</td>
                  <td className="px-4 py-1.5 text-right text-emerald-400">{b.high}</td>
                  <td className="px-4 py-1.5 text-right text-red-400">{b.low}</td>
                  <td className="px-4 py-1.5 text-right font-semibold text-slate-100">{b.close}</td>
                  <td className="px-4 py-1.5 text-right text-slate-400">{b.tickVolume}</td>
                  <td className="px-4 py-1.5 text-right text-slate-400">{b.spreadPips.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function HeatmapView({
  overview,
  onSelectSymbol,
  onNavigate,
}: Pick<MarketViewProps, 'overview' | 'onSelectSymbol' | 'onNavigate'>) {
  if (!overview) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="fe-skeleton h-28 rounded-lg" />
        ))}
      </div>
    );
  }

  return (
    <div className="fe-stagger space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-white">Market Pressure &amp; 24-Bar Return Heatmap</h2>
          <p className="text-xs text-slate-400">Cell intensity maps actual calculated net pressure proxy (-100 to +100). Click any instrument to focus.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {overview.watchlist.map((row) => {
          const strength = Math.min(1, Math.abs(row.netPressure) / 60);
          const pos = row.netPressure >= 0;
          const bg = pos
            ? `linear-gradient(155deg, rgba(16, 185, 129, ${(0.12 + strength * 0.28).toFixed(2)}), rgba(12, 18, 28, 0.94))`
            : `linear-gradient(155deg, rgba(244, 63, 94, ${(0.12 + strength * 0.28).toFixed(2)}), rgba(12, 18, 28, 0.94))`;
          return (
            <button
              key={row.instrument.symbol}
              onClick={() => {
                onSelectSymbol(row.instrument.symbol);
                onNavigate('overview');
              }}
              style={{ background: bg }}
              className="fe-panel-interactive rounded-lg border border-white/10 p-4 text-left shadow-lg"
            >
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-sm font-bold text-white">{row.instrument.symbol}</span>
                <span className="font-mono text-[10px] text-slate-300">
                  {row.isSynthetic ? 'SYNTH' : row.status}
                </span>
              </div>
              <div className="mt-3 font-mono text-xl font-bold tabular-nums text-white">
                {row.lastClose !== null ? row.lastClose.toFixed(row.instrument.digits) : '—'}
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/35">
                <div
                  className={`fe-gauge-active h-full rounded-full transition-all duration-700 ${
                    pos ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                  style={{ width: `${Math.max(10, Math.min(100, Math.abs(row.netPressure)))}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between font-mono text-[11px] font-semibold tabular-nums">
                <span className={pos ? 'text-emerald-300' : 'text-rose-300'}>
                  Press {pos ? '+' : ''}
                  {row.netPressure.toFixed(1)}
                </span>
                <span className={row.changePct !== null && row.changePct >= 0 ? 'text-emerald-200' : 'text-rose-200'}>
                  {row.changePct !== null ? `${row.changePct >= 0 ? '+' : ''}${row.changePct.toFixed(2)}%` : '—'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
