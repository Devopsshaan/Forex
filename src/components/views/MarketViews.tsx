import { useEffect, useState, type ChangeEvent } from 'react';
import { Upload, Download, Trash2, RefreshCw } from 'lucide-react';
import type { DatasetMeta, OHLCBar, PressureSnapshot, Timeframe } from '../../shared/types.ts';
import { api, formatTs, statusColorClass, type OverviewResponse } from '../../lib/api.ts';
import { CandlestickChart } from '../CandlestickChart.tsx';
import { PressureSeriesChart } from '../Charts.tsx';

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
}: MarketViewProps) {
  if (!overview) {
    return <div className="p-6 text-sm text-slate-400">Loading terminal overview...</div>;
  }
  const activeRow = overview.watchlist.find((w) => w.instrument.symbol === symbol) ?? overview.watchlist[0];
  const digits = activeRow?.instrument.digits ?? 5;
  const openSessions = overview.sessions.filter((s) => s.isOpen).map((s) => s.name);

  return (
    <div className="space-y-5">
      {/* Data provenance notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2a2e39] bg-[#1e222d] px-4 py-3 text-xs">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className={`font-mono font-semibold ${statusColorClass(overview.overallStatus)}`}>
              {overview.overallStatus}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-300">{overview.statusExplanation}</span>
          </div>
          <div className="text-slate-500">
            Real prices via Yahoo Finance (FX =X spot pairs &amp; COMEX GC=F futures proxy for XAUUSD). Bid/ask spreads &amp; OTC FX volume are not published by chart APIs. Paper trading only — no live broker orders.
          </div>
        </div>
        <button
          onClick={() => onNavigate('market_data')}
          className="shrink-0 whitespace-nowrap border border-[#363a45] bg-[#242936] px-3 py-1.5 text-xs font-medium text-cyan-300 transition-colors hover:border-cyan-500/50 hover:text-cyan-200"
        >
          Import Broker CSV
        </button>
      </div>

      <LiveKillZoneStrip onNavigate={onNavigate} />

      {/* Top KPI summary row */}
      <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] lg:grid-cols-4">
        <div className="bg-[#1e222d] px-4 py-3.5">
          <div className="text-xs text-slate-400">Active Instrument</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-lg font-semibold text-slate-100">{symbol}</span>
            <span className="text-xs text-slate-400">{timeframe}</span>
          </div>
          <div className="mt-1 font-mono text-xs tabular-nums text-slate-500">
            {activeRow?.lastClose !== null ? activeRow?.lastClose.toFixed(digits) : '—'} · Spread {activeRow?.spreadPips ?? '—'}p
          </div>
        </div>
        <div className="bg-[#1e222d] px-4 py-3.5">
          <div className="text-xs text-slate-400">Paper Equity (Isolated)</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
            ${overview.paperEquity.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {overview.paperPositionsCount} open paper position{overview.paperPositionsCount === 1 ? '' : 's'}
          </div>
        </div>
        <div className="bg-[#1e222d] px-4 py-3.5">
          <div className="text-xs text-slate-400">Open FX Sessions (UTC)</div>
          <div className="mt-1 text-lg font-semibold text-slate-100">
            {openSessions.length > 0 ? openSessions.join(' / ') : 'Off-Hours'}
          </div>
          <div className="mt-1 font-mono text-xs tabular-nums text-slate-500">
            UTC {overview.serverTimeUtc.slice(11, 16)}
          </div>
        </div>
        <div className="bg-[#1e222d] px-4 py-3.5">
          <div className="text-xs text-slate-400">Risk Shutdown Switch</div>
          <div className={`mt-1 text-lg font-semibold ${overview.riskEmergencyShutdown ? 'text-red-400' : 'text-emerald-400'}`}>
            {overview.riskEmergencyShutdown ? 'LOCKED / HALTED' : 'ARMED'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Anti-martingale invariant locked</div>
        </div>
      </div>

      {/* Main split: Chart + Watchlist */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="border border-[#2a2e39] bg-[#1e222d] xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e39] px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-100">
                {symbol} {timeframe}
              </span>
              <span className="text-slate-600">·</span>
              <span className={`font-mono ${statusColorClass(marketMeta?.status ?? 'DISCONNECTED')}`}>
                {marketMeta?.isSynthetic ? 'SIMULATED / SYNTHETIC FIXTURE' : marketMeta?.status ?? 'DISCONNECTED'}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-mono text-slate-500">{marketMeta?.rowCount ?? 0} bars</span>
            </div>
            <button
              onClick={() => onNavigate('predictions')}
              className="whitespace-nowrap text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Run Neural Forecast →
            </button>
          </div>
          <div className="p-2">
            <CandlestickChart bars={marketBars} digits={digits} height={330} />
          </div>
        </div>

        <div className="border border-[#2a2e39] bg-[#1e222d] xl:col-span-4">
          <div className="flex items-center justify-between border-b border-[#2a2e39] px-4 py-2.5">
            <h2 className="text-xs font-semibold text-slate-200">Forex &amp; Gold Watchlist</h2>
            <span className="font-mono text-[11px] text-slate-500">H1 Snapshot</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2a2e39] text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Symbol</th>
                  <th className="px-3 py-2 text-right font-medium">Last</th>
                  <th className="px-3 py-2 text-right font-medium">24b %</th>
                  <th className="px-3 py-2 text-right font-medium">Net Press.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222631]">
                {overview.watchlist.map((row) => {
                  const active = row.instrument.symbol === symbol;
                  return (
                    <tr
                      key={row.instrument.symbol}
                      onClick={() => onSelectSymbol(row.instrument.symbol)}
                      className={`cursor-pointer transition-colors ${active ? 'bg-[#2962ff1f]' : 'hover:bg-[#242936]'}`}
                    >
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-semibold text-slate-100">{row.instrument.symbol}</div>
                        <div className={`text-[10px] ${statusColorClass(row.status)}`}>
                          {row.isSynthetic ? 'SYNTH' : row.status}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {row.lastClose !== null ? row.lastClose.toFixed(row.instrument.digits) : '—'}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                          row.changePct === null
                            ? 'text-slate-500'
                            : row.changePct >= 0
                            ? 'text-emerald-400'
                            : 'text-red-400'
                        }`}
                      >
                        {row.changePct !== null ? `${row.changePct >= 0 ? '+' : ''}${row.changePct.toFixed(2)}%` : '—'}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                          row.netPressure >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {row.netPressure >= 0 ? '+' : ''}
                        {row.netPressure.toFixed(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Pressure preview */}
      {pressure && (
        <div className="border border-[#2a2e39] bg-[#1e222d] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Net Buying / Selling Pressure Proxy ({symbol})</h2>
              <p className="text-xs text-slate-500">{pressure.dataSourceLabel}</p>
            </div>
            <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
              <span className="text-emerald-400">Buy {pressure.estimatedBuyingPressure.toFixed(1)}%</span>
              <span className="text-red-400">Sell {pressure.estimatedSellingPressure.toFixed(1)}%</span>
              <span className={pressure.netPressure >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                Net {pressure.netPressure >= 0 ? '+' : ''}
                {pressure.netPressure.toFixed(1)}
              </span>
            </div>
          </div>
          <PressureSeriesChart series={pressure.series} height={190} />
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
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const val = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
    if (val === 'GMT' || val === 'UTC') return 0;
    const m = val.match(/^GMT([+-])(\d{1,2})(?::(\d{2}))?$/);
    if (!m) return 0;
    const sign = m[1] === '-' ? -1 : 1;
    return sign * (Number(m[2]) * 60 + Number(m[3] ?? '0'));
  } catch {
    return 0;
  }
}

function isZoneInDst(date: Date, timeZone: string): boolean {
  const year = date.getUTCFullYear();
  const janOffset = getUtcOffsetMinutes(new Date(Date.UTC(year, 0, 15, 12, 0, 0)), timeZone);
  const julOffset = getUtcOffsetMinutes(new Date(Date.UTC(year, 6, 15, 12, 0, 0)), timeZone);
  if (janOffset === julOffset) return false;
  const standardOffset = Math.min(janOffset, julOffset);
  return getUtcOffsetMinutes(date, timeZone) > standardOffset;
}

function formatUtcWindowInTz(openUtcHour: number, closeUtcHour: number, targetTz: string, refDate: Date): string {
  const y = refDate.getUTCFullYear();
  const m = refDate.getUTCMonth();
  const d = refDate.getUTCDate();
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: targetTz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const start = fmt.format(new Date(Date.UTC(y, m, d, openUtcHour, 0, 0))).replace(' ', '');
  const end = fmt.format(new Date(Date.UTC(y, m, d, closeUtcHour, 0, 0))).replace(' ', '');
  return `${start} – ${end}`;
}

function formatOffsetLabel(offsetMin: number): string {
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = Math.floor(abs / 60);
  const mm = abs % 60;
  return `UTC${sign}${hh}${mm > 0 ? `:${String(mm).padStart(2, '0')}` : ''}`;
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

function LiveKillZoneStrip({ onNavigate }: { onNavigate: (tab: any) => void }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const kzs = computeKillZones(now);
  const utcClock = formatZoneClock(now, 'UTC');
  const istClock = formatZoneClock(now, 'Asia/Kolkata');

  return (
    <div className="grid grid-cols-1 gap-px border border-[#2a2e39] bg-[#2a2e39] md:grid-cols-4">
      <div className="bg-[#1e222d] px-3.5 py-2.5">
        <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>LIVE CLOCKS</span>
          <button
            onClick={() => onNavigate('sessions')}
            className="text-cyan-400 hover:text-cyan-300"
          >
            Sessions →
          </button>
        </div>
        <div className="mt-1 flex items-baseline justify-between font-mono text-xs tabular-nums">
          <span className="text-slate-100">{istClock.time} <span className="text-[10px] text-slate-500">IST</span></span>
          <span className="text-cyan-400">{utcClock.time} <span className="text-[10px] text-slate-500">UTC</span></span>
        </div>
      </div>
      {kzs.map((kz) => (
        <button
          key={kz.id}
          onClick={() => onNavigate('sessions')}
          className="bg-[#1e222d] px-3.5 py-2.5 text-left transition-colors hover:bg-[#242936]"
        >
          <div className="flex items-center justify-between font-mono text-[10px]">
            <span className="font-semibold text-slate-200">{kz.label} KILL ZONE</span>
            <span className={kz.active ? 'font-semibold text-emerald-400' : 'text-slate-500'}>
              {kz.active ? 'ACTIVE' : 'WAIT'}
            </span>
          </div>
          <div className="mt-1 flex items-baseline justify-between font-mono text-[11px] tabular-nums">
            <span className="text-slate-300">{formatUtcWindowInTz(kz.openUtcHour, kz.closeUtcHour, 'Asia/Kolkata', now)} IST</span>
            <span className="text-[10px] text-slate-500">{kz.countdownLabel}</span>
          </div>
        </button>
      ))}
    </div>
  );
}

const SESSION_ZONES: Record<'Sydney' | 'Tokyo' | 'London' | 'New York', { tz: string; country: string; localOpen: string }> = {
  Sydney: { tz: 'Australia/Sydney', country: 'Australia', localOpen: '08:00–17:00 local' },
  Tokyo: { tz: 'Asia/Tokyo', country: 'Japan', localOpen: '09:00–18:00 local' },
  London: { tz: 'Europe/London', country: 'United Kingdom / Europe', localOpen: '08:00–17:00 local' },
  'New York': { tz: 'America/New_York', country: 'United States / Canada', localOpen: '08:00–17:00 local' },
};

const CONVERTER_TIMEZONES: { id: string; label: string }[] = [
  { id: 'Asia/Kolkata', label: 'Kolkata (IST +5:30)' },
  { id: 'UTC', label: 'UTC (GMT +0)' },
  { id: 'Europe/London', label: 'London (UK)' },
  { id: 'America/New_York', label: 'New York (ET)' },
  { id: 'Asia/Tokyo', label: 'Tokyo (JST)' },
  { id: 'Australia/Sydney', label: 'Sydney (AET)' },
  { id: 'Asia/Dubai', label: 'Dubai (GST)' },
  { id: 'Asia/Singapore', label: 'Singapore (SGT)' },
  { id: 'Europe/Berlin', label: 'Frankfurt (CET)' },
  { id: 'Europe/Zurich', label: 'Zurich (CET)' },
];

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
      barClass: 'bg-blue-600/80 border border-blue-400/50',
      labelClass: 'text-blue-400',
      weight: 0.7,
      flagBg: 'bg-blue-900/70 text-blue-200 border-blue-500/40',
    },
    {
      name: 'Tokyo',
      code: 'JP',
      tz: SESSION_ZONES.Tokyo.tz,
      openUtcMin: 0,
      closeUtcMin: 9 * 60,
      barClass: 'bg-fuchsia-700/75 border border-fuchsia-400/50',
      labelClass: 'text-fuchsia-400',
      weight: 1.0,
      flagBg: 'bg-red-900/60 text-red-200 border-red-500/40',
    },
    {
      name: 'London',
      code: 'UK',
      tz: SESSION_ZONES.London.tz,
      openUtcMin: (londonIsDst ? 7 : 8) * 60,
      closeUtcMin: (londonIsDst ? 16 : 17) * 60,
      barClass: 'bg-sky-500/80 border border-sky-300/60',
      labelClass: 'text-sky-400',
      weight: 1.9,
      flagBg: 'bg-sky-900/60 text-sky-200 border-sky-500/40',
    },
    {
      name: 'New York',
      code: 'US',
      tz: SESSION_ZONES['New York'].tz,
      openUtcMin: (nyIsDst ? 12 : 13) * 60,
      closeUtcMin: (nyIsDst ? 21 : 22) * 60,
      barClass: 'bg-emerald-500/80 border border-emerald-300/60',
      labelClass: 'text-emerald-400',
      weight: 1.8,
      flagBg: 'bg-emerald-900/60 text-emerald-200 border-emerald-500/40',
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

                      {/* Wrapped session bars */}
                      {segs.map((seg, idx) => (
                        <div
                          key={idx}
                          className={`absolute bottom-2 h-6 ${r.barClass} ${isOpen ? 'opacity-100' : 'opacity-65'}`}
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
  onSelectSymbol,
  onNavigate,
}: Pick<MarketViewProps, 'overview' | 'onSelectSymbol' | 'onNavigate'>) {
  const [now, setNow] = useState(() => new Date());
  const systemTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [selectedTz, setSelectedTz] = useState<string>('Asia/Kolkata');
  const [use24h, setUse24h] = useState<boolean>(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!overview) return <div className="p-6 text-sm text-slate-400">Loading sessions...</div>;

  const activeDisplayTz = selectedTz;
  const activeDisplayLabel =
    selectedTz === 'Asia/Kolkata'
      ? 'IST (UTC+5:30)'
      : selectedTz === 'UTC'
      ? 'UTC (UTC+0)'
      : `${selectedTz} (${formatOffsetLabel(getUtcOffsetMinutes(now, selectedTz))})`;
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

  // Determine LIVE open/closed accurately from each country's local weekday business hours (Mon–Fri)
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
        className="flex items-center justify-between border border-[#2a2e39] bg-[#171b26] px-2.5 py-1.5 font-mono text-[11px] tabular-nums transition-colors hover:border-cyan-500/60"
      >
        <span className="font-semibold text-slate-200">{row.instrument.symbol}</span>
        <span className="text-slate-400">
          {row.lastClose !== null ? row.lastClose.toFixed(row.instrument.digits) : '—'}
        </span>
      </button>
    ));
  };

  const overlaps = [
    {
      name: 'Sydney / Tokyo Overlap',
      window: '00:00–06:00 UTC · 09:00–15:00 JST',
      active: sydneyOpenLive && tokyoOpenLive,
      note: 'AUD · NZD · JPY Asian consolidation & breakout zone',
    },
    {
      name: 'Tokyo / London Overlap',
      window: '07:00–09:00 UTC · 08:00–10:00 UK',
      active: tokyoOpenLive && londonOpenLive,
      note: 'Transition into European EUR · GBP · CHF liquidity',
    },
    {
      name: 'London / New York Overlap',
      window: '12:00–16:00 UTC · 08:00–12:00 ET',
      active: londonOpenLive && nyOpenLive,
      note: 'Peak global FX & Gold (GC=F) volume and tightest institutional spreads',
    },
  ];

  const liveCountryClocks = [
    { label: 'Sydney', country: 'Australia', clock: sydneyClock, open: sydneyOpenLive, hours: '08:00–17:00 local' },
    { label: 'Tokyo', country: 'Japan', clock: tokyoClock, open: tokyoOpenLive, hours: '09:00–18:00 local' },
    { label: 'London', country: 'UK / Europe', clock: londonClock, open: londonOpenLive, hours: '08:00–17:00 local' },
    { label: 'New York', country: 'USA / Canada', clock: nyClock, open: nyOpenLive, hours: '08:00–17:00 local' },
  ];

  return (
    <div className="space-y-5">
      {/* Live Country Clocks Strip (1-second real tick, DST-aware) */}
      <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] lg:grid-cols-5">
        <div className="bg-[#1e222d] px-4 py-3">
          <div className="text-[11px] text-slate-400">Master UTC</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-cyan-400">{utcClock.time}</div>
          <div className="font-mono text-[10px] text-slate-500">{utcClock.dateStr} · UTC</div>
        </div>
        {liveCountryClocks.map((c) => (
          <div key={c.label} className="bg-[#1e222d] px-4 py-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-300">{c.label}</span>
              <span className={`font-mono font-semibold ${c.open ? 'text-emerald-400' : 'text-slate-500'}`}>
                {c.open ? 'OPEN' : 'CLOSED'}
              </span>
            </div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">{c.clock.time}</div>
            <div className="font-mono text-[10px] text-slate-500">
              {c.country} · {c.clock.zone} · {c.hours}
            </div>
          </div>
        ))}
      </div>

      {/* Live Forex Market Time Zone Converter (aligns ALL panels below) */}
      <ForexMarketHoursConverter
        now={now}
        selectedTz={selectedTz}
        systemTz={systemTz}
        onSelectTz={setSelectedTz}
        use24h={use24h}
        onToggle24h={() => setUse24h((v) => !v)}
        liveOpenByName={liveOpenByName}
      />

      {/* Structured Hierarchy Diagram (matches user specification) */}
      <div className="border border-[#2a2e39] bg-[#1e222d] p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e39] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Forex Trading Sessions &amp; Currency Mapping</h2>
            <p className="text-xs text-slate-500">
              Live country-local open/close logic (Mon–Fri business hours, DST-aware IANA timezones).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
            <span className={asianOpen ? 'text-red-400' : 'text-slate-500'}>
              ASIAN: {asianOpen ? 'OPEN' : 'CLOSED'}
            </span>
            <span className={londonOpen ? 'text-emerald-400' : 'text-slate-500'}>
              LONDON: {londonOpen ? 'OPEN' : 'CLOSED'}
            </span>
            <span className={nyOpen ? 'text-amber-400' : 'text-slate-500'}>
              NEW YORK: {nyOpen ? 'OPEN' : 'CLOSED'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* ASIAN GROUP: SYDNEY + TOKYO -> ASIAN -> (AUD - NZD - JPY) */}
          <div className="flex flex-col">
            <div className="grid grid-cols-2 gap-2">
              <div
                className={`border px-3 py-2 text-center ${
                  sydneyOpenLive
                    ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-200'
                    : 'border-[#363a45] bg-[#242936] text-slate-300'
                }`}
              >
                <div className="text-xs font-semibold tracking-wide">SYDNEY</div>
                <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-100">
                  {sydneyClock.time}
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  {sydneyClock.zone} · {sydneyOpenLive ? 'OPEN' : 'CLOSED'}
                </div>
              </div>
              <div
                className={`border px-3 py-2 text-center ${
                  tokyoOpenLive
                    ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-200'
                    : 'border-[#363a45] bg-[#242936] text-slate-300'
                }`}
              >
                <div className="text-xs font-semibold tracking-wide">TOKYO</div>
                <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-100">
                  {tokyoClock.time}
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  {tokyoClock.zone} · {tokyoOpenLive ? 'OPEN' : 'CLOSED'}
                </div>
              </div>
            </div>

            <svg viewBox="0 0 240 42" className="mx-auto h-10 w-full max-w-[260px]" aria-hidden="true">
              <line x1="60" y1="2" x2="116" y2="36" stroke="#38bdf8" strokeOpacity="0.65" strokeWidth="1.6" />
              <line x1="180" y1="2" x2="124" y2="36" stroke="#38bdf8" strokeOpacity="0.65" strokeWidth="1.6" />
              <polygon points="120,41 114,32 126,32" fill="#38bdf8" fillOpacity="0.85" />
            </svg>

            <div
              className={`border px-4 py-2.5 text-center ${
                asianOpen
                  ? 'border-red-500/60 bg-red-500/15 text-red-200'
                  : 'border-red-500/25 bg-red-500/5 text-red-300/70'
              }`}
            >
              <div className="text-sm font-bold tracking-wider">ASIAN</div>
              <div className="font-mono text-[10px]">{asianOpen ? 'ACTIVE SESSION' : 'INACTIVE'}</div>
            </div>

            <div className="mt-2 border border-[#363a45] bg-[#131722] px-3 py-2 text-center font-mono text-xs font-semibold tracking-wide text-slate-100">
              ( AUD – NZD – JPY )
            </div>

            <div className="mt-2 space-y-1.5">{renderPairChips(['AUD', 'NZD', 'JPY'])}</div>
          </div>

          {/* LONDON GROUP: EUROPEAN -> LONDON -> (EUR - GBP - CHF) */}
          <div className="flex flex-col">
            <div
              className={`border px-3 py-2 text-center ${
                londonOpenLive
                  ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-200'
                  : 'border-[#363a45] bg-[#242936] text-slate-300'
              }`}
            >
              <div className="text-xs font-semibold tracking-wide">EUROPEAN</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-100">
                {londonClock.time}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                {londonClock.zone} · {londonOpenLive ? 'OPEN' : 'CLOSED'}
              </div>
            </div>

            <svg viewBox="0 0 240 42" className="mx-auto h-10 w-full max-w-[260px]" aria-hidden="true">
              <line x1="120" y1="2" x2="120" y2="35" stroke="#10b981" strokeOpacity="0.7" strokeWidth="1.6" />
              <polygon points="120,41 114,32 126,32" fill="#10b981" fillOpacity="0.85" />
            </svg>

            <div
              className={`border px-4 py-2.5 text-center ${
                londonOpen
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300/70'
              }`}
            >
              <div className="text-sm font-bold tracking-wider">LONDON</div>
              <div className="font-mono text-[10px]">{londonOpen ? 'ACTIVE SESSION' : 'INACTIVE'}</div>
            </div>

            <div className="mt-2 border border-[#363a45] bg-[#131722] px-3 py-2 text-center font-mono text-xs font-semibold tracking-wide text-slate-100">
              ( EUR – GBP – CHF )
            </div>

            <div className="mt-2 space-y-1.5">{renderPairChips(['EUR', 'GBP', 'CHF'])}</div>
          </div>

          {/* NEW YORK GROUP: NORTH AMERICA -> NEW YORK -> (USD - CAD) */}
          <div className="flex flex-col">
            <div
              className={`border px-3 py-2 text-center ${
                nyOpenLive
                  ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-200'
                  : 'border-[#363a45] bg-[#242936] text-slate-300'
              }`}
            >
              <div className="text-xs font-semibold tracking-wide">NORTH AMERICA</div>
              <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-100">
                {nyClock.time}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                {nyClock.zone} · {nyOpenLive ? 'OPEN' : 'CLOSED'}
              </div>
            </div>

            <svg viewBox="0 0 240 42" className="mx-auto h-10 w-full max-w-[260px]" aria-hidden="true">
              <line x1="120" y1="2" x2="120" y2="35" stroke="#f59e0b" strokeOpacity="0.7" strokeWidth="1.6" />
              <polygon points="120,41 114,32 126,32" fill="#f59e0b" fillOpacity="0.85" />
            </svg>

            <div
              className={`border px-4 py-2.5 text-center ${
                nyOpen
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-amber-500/25 bg-amber-500/5 text-amber-300/70'
              }`}
            >
              <div className="text-sm font-bold tracking-wider">NEW YORK</div>
              <div className="font-mono text-[10px]">{nyOpen ? 'ACTIVE SESSION' : 'INACTIVE'}</div>
            </div>

            <div className="mt-2 border border-[#363a45] bg-[#131722] px-3 py-2 text-center font-mono text-xs font-semibold tracking-wide text-slate-100">
              ( USD – CAD )
            </div>

            <div className="mt-2 space-y-1.5">{renderPairChips(['USD', 'CAD'])}</div>
          </div>
        </div>
      </div>

      {/* DST vs Non-DST Seasonal Timing Matrix (aligned to user snapshot, real IANA DST math) */}
      <div className="border border-[#2a2e39] bg-[#1e222d] p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#2a2e39] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Seasonal Session Schedule — Daylight Saving Time (DST) vs Non-DST
            </h2>
            <p className="text-xs text-slate-500">
              Live IANA regime detection ({now.toISOString().slice(0, 10)}) · Viewing in{' '}
              <span className="font-mono text-cyan-400">{activeDisplayLabel}</span> · Current time:{' '}
              <span className="font-mono tabular-nums text-slate-200">{displayClock.time}</span>
            </p>
          </div>
          <div className="flex items-center border border-[#363a45] bg-[#131722] font-mono text-[11px]">
            {[
              { id: 'Asia/Kolkata', label: 'IST +5:30' },
              { id: systemTz, label: 'System Local' },
              { id: 'UTC', label: 'UTC' },
            ].map((opt) => (
              <button
                key={opt.label}
                onClick={() => setSelectedTz(opt.id)}
                className={`px-3 py-1.5 transition-colors ${
                  selectedTz === opt.id
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Top DST regime banner */}
        <div className="mb-4 flex flex-wrap items-center justify-center gap-3">
          <div
            className={`border px-4 py-1.5 font-mono text-xs font-semibold tracking-wider ${
              northernDstActive
                ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-200'
                : 'border-[#363a45] bg-[#131722] text-slate-400'
            }`}
          >
            DAYLIGHT SAVING TIME (MAR – NOV) · {northernDstActive ? 'ACTIVE NOW' : 'INACTIVE NOW'}
          </div>
          <div
            className={`border px-4 py-1.5 font-mono text-xs font-semibold tracking-wider ${
              !northernDstActive
                ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                : 'border-[#363a45] bg-[#131722] text-slate-400'
            }`}
          >
            NON-DST / STANDARD (NOV – MAR) · {!northernDstActive ? 'ACTIVE NOW' : 'INACTIVE NOW'}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* ASIAN Column */}
          <div className="flex flex-col items-stretch">
            <div className="border border-red-500/50 bg-red-500/15 px-4 py-2 text-center">
              <div className="text-sm font-bold tracking-wider text-red-200">ASIAN</div>
              <div className="font-mono text-[10px] text-red-300/80">
                Tokyo (No DST · JST) · Sydney ({sydneyIsDst ? 'AEDT DST' : 'AEST Std'})
              </div>
            </div>

            <svg viewBox="0 0 120 26" className="mx-auto h-6 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="19" stroke="#94a3b8" strokeOpacity="0.6" strokeWidth="1.6" />
              <polygon points="60,25 55,17 65,17" fill="#94a3b8" fillOpacity="0.8" />
            </svg>

            <div
              className={`border px-3 py-2.5 text-center ${
                northernDstActive
                  ? 'border-cyan-500/70 bg-cyan-500/10'
                  : 'border-[#363a45] bg-[#131722]'
              }`}
            >
              <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
                <span>DST Window (00:00–09:00 UTC)</span>
                {northernDstActive && <span className="font-semibold text-cyan-400">LIVE</span>}
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {formatUtcWindowInTz(0, 9, activeDisplayTz, now)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                Real Tokyo open all year (Japan has no DST)
              </div>
            </div>

            <svg viewBox="0 0 120 34" className="mx-auto h-8 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="27" stroke="#94a3b8" strokeOpacity="0.6" strokeWidth="1.6" />
              <polygon points="60,33 55,25 65,25" fill="#94a3b8" fillOpacity="0.8" />
            </svg>

            <div
              className={`border px-3 py-2.5 text-center ${
                !northernDstActive
                  ? 'border-emerald-500/60 bg-emerald-500/10'
                  : 'border-[#363a45] bg-[#131722]'
              }`}
            >
              <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
                <span>Non-DST Chart Window (01:00–10:00 UTC)</span>
                {!northernDstActive && <span className="font-semibold text-amber-400">REF</span>}
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {formatUtcWindowInTz(1, 10, activeDisplayTz, now)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                Sydney real open: {formatUtcWindowInTz(sydneyIsDst ? 21 : 22, sydneyIsDst ? 6 : 7, activeDisplayTz, now)}
              </div>
            </div>
          </div>

          {/* LONDON Column */}
          <div className="flex flex-col items-stretch">
            <div className="border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-center">
              <div className="text-sm font-bold tracking-wider text-emerald-200">LONDON</div>
              <div className="font-mono text-[10px] text-emerald-300/80">
                Europe/London · Live: {londonIsDst ? 'BST (UTC+1 · DST)' : 'GMT (UTC+0 · Non-DST)'}
              </div>
            </div>

            <svg viewBox="0 0 120 26" className="mx-auto h-6 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="19" stroke="#10b981" strokeOpacity="0.7" strokeWidth="1.6" />
              <polygon points="60,25 55,17 65,17" fill="#10b981" fillOpacity="0.85" />
            </svg>

            <div
              className={`border px-3 py-2.5 text-center ${
                londonIsDst
                  ? 'border-cyan-500/70 bg-cyan-500/10'
                  : 'border-[#363a45] bg-[#131722]'
              }`}
            >
              <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
                <span>BST / DST (07:00–16:00 UTC)</span>
                {londonIsDst && <span className="font-semibold text-cyan-400">LIVE</span>}
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {formatUtcWindowInTz(7, 16, activeDisplayTz, now)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                08:00–17:00 BST (Mar–Oct)
              </div>
            </div>

            <div className="mx-auto my-1.5 border border-[#363a45] bg-[#131722] px-2.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-slate-300">
              NON DST (NOV – MAR)
            </div>

            <svg viewBox="0 0 120 18" className="mx-auto h-4 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="12" stroke="#10b981" strokeOpacity="0.7" strokeWidth="1.6" />
              <polygon points="60,17 55,10 65,10" fill="#10b981" fillOpacity="0.85" />
            </svg>

            <div
              className={`border px-3 py-2.5 text-center ${
                !londonIsDst
                  ? 'border-emerald-500/70 bg-emerald-500/10'
                  : 'border-[#363a45] bg-[#131722]'
              }`}
            >
              <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
                <span>GMT / Non-DST (08:00–17:00 UTC)</span>
                {!londonIsDst && <span className="font-semibold text-emerald-400">ACTIVE</span>}
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {formatUtcWindowInTz(8, 17, activeDisplayTz, now)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                08:00–17:00 GMT (Oct–Mar)
              </div>
            </div>
          </div>

          {/* NEW YORK Column */}
          <div className="flex flex-col items-stretch">
            <div className="border border-amber-500/50 bg-amber-500/15 px-4 py-2 text-center">
              <div className="text-sm font-bold tracking-wider text-amber-200">NEW YORK</div>
              <div className="font-mono text-[10px] text-amber-300/80">
                America/New_York · Live: {nyIsDst ? 'EDT (UTC-4 · DST)' : 'EST (UTC-5 · Non-DST)'}
              </div>
            </div>

            <svg viewBox="0 0 120 26" className="mx-auto h-6 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="19" stroke="#f59e0b" strokeOpacity="0.7" strokeWidth="1.6" />
              <polygon points="60,25 55,17 65,17" fill="#f59e0b" fillOpacity="0.85" />
            </svg>

            <div
              className={`border px-3 py-2.5 text-center ${
                nyIsDst
                  ? 'border-cyan-500/70 bg-cyan-500/10'
                  : 'border-[#363a45] bg-[#131722]'
              }`}
            >
              <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
                <span>EDT / DST (12:00–21:00 UTC)</span>
                {nyIsDst && <span className="font-semibold text-cyan-400">LIVE</span>}
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {formatUtcWindowInTz(12, 21, activeDisplayTz, now)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                08:00–17:00 EDT (Mar–Nov)
              </div>
            </div>

            <svg viewBox="0 0 120 34" className="mx-auto h-8 w-24" aria-hidden="true">
              <line x1="60" y1="0" x2="60" y2="27" stroke="#f59e0b" strokeOpacity="0.7" strokeWidth="1.6" />
              <polygon points="60,33 55,25 65,25" fill="#f59e0b" fillOpacity="0.85" />
            </svg>

            <div
              className={`border px-3 py-2.5 text-center ${
                !nyIsDst
                  ? 'border-emerald-500/70 bg-emerald-500/10'
                  : 'border-[#363a45] bg-[#131722]'
              }`}
            >
              <div className="flex items-center justify-center gap-2 font-mono text-[10px] text-slate-400">
                <span>EST / Non-DST (13:00–22:00 UTC)</span>
                {!nyIsDst && <span className="font-semibold text-emerald-400">ACTIVE</span>}
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {formatUtcWindowInTz(13, 22, activeDisplayTz, now)}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                08:00–17:00 EST (Nov–Mar)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Kill Zones (SMC / ICT Peak Volatility Windows — Live DST-Aware) */}
      <div className="border border-[#2a2e39] bg-[#1e222d] p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#2a2e39] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Kill Zones — SMC &amp; ICT Peak Activity Windows
            </h2>
            <p className="text-xs text-slate-500">
              High-liquidity, high-volatility windows (2–3 hr) followed by SMC &amp; ICT traders. Automatically shifted for live DST/Non-DST in{' '}
              <span className="font-mono text-cyan-400">{activeDisplayLabel}</span>.
            </p>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-slate-400">
            Live {displayClock.time} {displayClock.zone}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {computeKillZones(now).map((kz) => {
            const colorMap = {
              red: {
                header: 'border-red-500/50 bg-red-500/15 text-red-200',
                arrow: '#f87171',
                activeBox: 'border-red-500/70 bg-red-500/10',
              },
              emerald: {
                header: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200',
                arrow: '#10b981',
                activeBox: 'border-emerald-500/70 bg-emerald-500/10',
              },
              amber: {
                header: 'border-amber-500/50 bg-amber-500/15 text-amber-200',
                arrow: '#f59e0b',
                activeBox: 'border-amber-500/70 bg-amber-500/10',
              },
            }[kz.accent];

            const isAsian = kz.id === 'asian';
            const liveWindowLabel = formatUtcWindowInTz(kz.openUtcHour, kz.closeUtcHour, activeDisplayTz, now);
            const dstRefLabel = formatUtcWindowInTz(kz.dstOpenUtcHour, kz.dstCloseUtcHour, activeDisplayTz, now);
            const nonDstRefLabel = formatUtcWindowInTz(kz.nonDstOpenUtcHour, kz.nonDstCloseUtcHour, activeDisplayTz, now);

            return (
              <div key={kz.id} className="flex flex-col items-stretch">
                <div className={`border px-4 py-2 text-center ${colorMap.header}`}>
                  <div className="text-sm font-bold tracking-wider">{kz.label}</div>
                  <div className="font-mono text-[10px] opacity-80">
                    {kz.durationLabel} · {kz.currencies}
                  </div>
                </div>

                <svg viewBox="0 0 120 30" className="mx-auto h-7 w-24" aria-hidden="true">
                  <line x1="60" y1="0" x2="60" y2="23" stroke={colorMap.arrow} strokeOpacity="0.7" strokeWidth="1.6" />
                  <polygon points="60,29 55,21 65,21" fill={colorMap.arrow} fillOpacity="0.85" />
                </svg>

                <div
                  className={`border px-4 py-3 text-center ${
                    kz.active ? colorMap.activeBox : 'border-[#363a45] bg-[#131722]'
                  }`}
                >
                  <div className="flex items-center justify-center gap-2 font-mono text-[10px]">
                    <span className={kz.active ? 'font-semibold text-emerald-400' : 'text-slate-400'}>
                      {kz.active ? 'KILL ZONE ACTIVE NOW' : 'INACTIVE'}
                    </span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">{kz.countdownLabel}</span>
                  </div>
                  <div className="mt-1.5 font-mono text-base font-semibold tabular-nums text-slate-100">
                    {liveWindowLabel}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-cyan-400">
                    {String(kz.openUtcHour).padStart(2, '0')}:00–{String(kz.closeUtcHour).padStart(2, '0')}:00 UTC ({isAsian ? 'JST fixed' : kz.isDst ? 'DST active' : 'Non-DST active'})
                  </div>
                  <div className="mt-2 flex items-center justify-center gap-3 border-t border-[#2a2e39] pt-2 font-mono text-[10px] text-slate-500">
                    <span>DST: {dstRefLabel}</span>
                    <span>·</span>
                    <span>Non-DST: {nonDstRefLabel}</span>
                  </div>
                </div>
                <div className="mt-2 border border-[#363a45] bg-[#131722] px-3 py-2 text-center font-mono text-xs font-semibold tracking-wider text-slate-100">
                  ( {kz.id === 'asian' ? 'AUD – NZD – JPY' : kz.id === 'london' ? 'EUR – GBP – CHF' : 'USD – CAD'} )
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-4 border-t border-[#2a2e39] pt-2.5 text-[11px] text-slate-500">
          Note: Snapshot values (<span className="font-mono text-slate-400">05:30AM–7:30AM</span>, <span className="font-mono text-slate-400">12:30PM–3:30PM</span>, <span className="font-mono text-slate-400">05:30PM–8:30PM</span> IST) correspond to Daylight Saving Time (Mar–Nov). During Northern Hemisphere Non-DST (Nov–Mar), London shifts to <span className="font-mono text-slate-400">01:30PM–4:30PM IST</span> and New York shifts to <span className="font-mono text-slate-400">06:30PM–9:30PM IST</span>. Japan has no DST, so the true Tokyo open Kill Zone remains <span className="font-mono text-slate-400">00:00–02:00 UTC</span> year-round.
        </div>
      </div>

      {/* Overlap monitor */}
      <div className="grid grid-cols-1 gap-px border border-[#2a2e39] bg-[#2a2e39] md:grid-cols-3">
        {overlaps.map((ov) => (
          <div key={ov.name} className="bg-[#1e222d] px-4 py-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200">{ov.name}</span>
              <span className={`font-mono text-[11px] font-semibold ${ov.active ? 'text-emerald-400' : 'text-slate-500'}`}>
                {ov.active ? 'ACTIVE' : 'OFF'}
              </span>
            </div>
            <div className="mt-1 font-mono text-[11px] text-cyan-400">{ov.window}</div>
            <div className="mt-1 text-[11px] text-slate-500">{ov.note}</div>
          </div>
        ))}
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
  if (!overview) return <div className="p-6 text-sm text-slate-400">Loading heatmap...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Market Pressure &amp; 24-Bar Return Heatmap</h2>
          <p className="text-xs text-slate-500">Cell intensity maps actual calculated net pressure proxy (-100 to +100). Click any instrument to focus.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {overview.watchlist.map((row) => {
          const strength = Math.min(1, Math.abs(row.netPressure) / 60);
          const bg =
            row.netPressure >= 0
              ? `rgba(16, 185, 129, ${(0.08 + strength * 0.28).toFixed(2)})`
              : `rgba(239, 68, 68, ${(0.08 + strength * 0.28).toFixed(2)})`;
          return (
            <button
              key={row.instrument.symbol}
              onClick={() => {
                onSelectSymbol(row.instrument.symbol);
                onNavigate('overview');
              }}
              style={{ backgroundColor: bg }}
              className="border border-[#2a2e39] p-4 text-left transition-colors hover:border-cyan-400/60"
            >
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-sm font-semibold text-slate-100">{row.instrument.symbol}</span>
                <span className="font-mono text-[10px] text-slate-400">
                  {row.isSynthetic ? 'SYNTH' : row.status}
                </span>
              </div>
              <div className="mt-3 font-mono text-lg font-semibold tabular-nums text-slate-100">
                {row.lastClose !== null ? row.lastClose.toFixed(row.instrument.digits) : '—'}
              </div>
              <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums">
                <span className={row.netPressure >= 0 ? 'text-emerald-300' : 'text-red-300'}>
                  Press {row.netPressure >= 0 ? '+' : ''}
                  {row.netPressure.toFixed(1)}
                </span>
                <span className="text-slate-300">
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
