import { useMemo } from 'react';
import { Globe, RotateCcw, Clock } from 'lucide-react';
import {
  COMMON_TIMEZONES,
  evaluateInstrumentAvailability,
  formatClock,
  formatCountdownMs,
  formatDateShort,
  formatOffsetLabel,
  getMarketCenterSnapshots,
  getUtcOffsetMinutes,
  isZoneInDst,
} from '../shared/marketClock.ts';

interface GlobalClockBarProps {
  now: Date;
  userTimeZone: string;
  systemTimeZone: string;
  isAutoTz: boolean;
  use24h: boolean;
  symbol: string;
  assetClass?: string;
  onSelectTz: (tz: string) => void;
  onResetAutoTz: () => void;
  onToggle24h: () => void;
  onOpenSessions: () => void;
}

export function GlobalClockBar({
  now,
  userTimeZone,
  systemTimeZone,
  isAutoTz,
  use24h,
  symbol,
  assetClass = 'FOREX',
  onSelectTz,
  onResetAutoTz,
  onToggle24h,
  onOpenSessions,
}: GlobalClockBarProps) {
  const snapshots = useMemo(
    () => getMarketCenterSnapshots(now, userTimeZone, use24h),
    [now, userTimeZone, use24h]
  );

  const availability = useMemo(
    () => evaluateInstrumentAvailability(symbol, assetClass, now),
    [symbol, assetClass, now]
  );

  const localTime = formatClock(now, userTimeZone, use24h, true);
  const localDate = formatDateShort(now, userTimeZone);
  const localOffset = formatOffsetLabel(getUtcOffsetMinutes(now, userTimeZone));
  const localIsDst = isZoneInDst(now, userTimeZone);

  const utcTime = formatClock(now, 'UTC', true, true);
  const utcDate = formatDateShort(now, 'UTC');

  // Identify next opening session across all 4 centres (or overlap state)
  const londonOpen = snapshots.find((s) => s.center.id === 'london')?.isOpen ?? false;
  const nyOpen = snapshots.find((s) => s.center.id === 'new_york')?.isOpen ?? false;
  const nextClosedToOpen = snapshots
    .filter((s) => !s.isOpen)
    .sort((a, b) => a.countdownMs - b.countdownMs)[0];

  const tzOptions = useMemo(() => {
    const base = COMMON_TIMEZONES;
    if (base.some((t) => t.id === systemTimeZone)) return base;
    return [{ id: systemTimeZone, label: `System Local (${systemTimeZone})` }, ...base];
  }, [systemTimeZone]);

  const availColor =
    availability.state === 'OPEN' || availability.state === 'EARLY_CLOSE_ACTIVE'
      ? 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15'
      : availability.state === 'MAINTENANCE_BREAK'
      ? 'text-amber-300 border-amber-400/40 bg-amber-500/15'
      : 'text-red-300 border-red-400/40 bg-red-500/15';

  return (
    <div className="relative z-20 shrink-0 border-b border-[#1f293d] bg-gradient-to-b from-[#131b2c] via-[#0e1422] to-[#0b101b] px-3 py-1.5 shadow-[0_8px_22px_-10px_rgba(0,0,0,0.9)] backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Local Auto-Detected Clock + UTC Reference */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="fe-3d-plate fe-3d-dark flex items-center gap-2.5 px-2.5 py-1">
            <div className="relative z-10 flex items-center gap-2">
              <div className="relative flex h-2 w-2 shrink-0">
                <span className="fe-beacon-ring bg-cyan-400" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-400" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-cyan-300">
                  <span>{isAutoTz ? 'LOCAL AUTO' : 'MANUAL TZ'}</span>
                  <span className="text-slate-500">·</span>
                  <span className="text-slate-300">{localOffset}</span>
                  {localIsDst && <span className="text-amber-300">DST</span>}
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-xs font-bold tabular-nums text-white">{localTime}</span>
                  <span className="hidden font-mono text-[10px] text-slate-400 sm:inline">{localDate}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="fe-3d-plate fe-3d-muted flex items-center gap-2 px-2.5 py-1">
            <div className="relative z-10">
              <div className="font-mono text-[9px] tracking-wider text-slate-400">UTC REF</div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono text-xs font-bold tabular-nums text-cyan-300">{utcTime}</span>
                <span className="hidden font-mono text-[10px] text-slate-500 xl:inline">{utcDate}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Center: 4 Global Financial-Centre 3D Live Clocks */}
        <div className="flex flex-wrap items-center gap-1.5">
          {snapshots.map((snap) => {
            const c = snap.center;
            const plateClass = snap.isOpen
              ? c.id === 'sydney' || c.id === 'tokyo'
                ? 'fe-3d-plate fe-3d-plate-active fe-3d-red fe-3d-red-active'
                : c.id === 'london'
                ? 'fe-3d-plate fe-3d-plate-active fe-3d-green fe-3d-green-active'
                : 'fe-3d-plate fe-3d-plate-active fe-3d-amber fe-3d-amber-active'
              : 'fe-3d-plate fe-3d-muted';
            const dotColor = snap.isOpen ? 'bg-white' : 'bg-slate-500';
            const clockStr = formatClock(now, c.timeZone, use24h, true);

            return (
              <button
                key={c.id}
                onClick={onOpenSessions}
                title={`${c.name} (${c.timeZone}) · ${snap.offsetLabel} · Local session ${snap.openInUserTz}–${snap.closeInUserTz} (${userTimeZone}) · ${snap.isOpen ? 'Closes' : 'Opens'} in ${snap.countdownFormatted}`}
                className={`${plateClass} px-2.5 py-1 text-left`}
              >
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-2 font-mono text-[9px] font-semibold tracking-wide">
                    <span className={snap.isOpen ? 'text-white' : 'text-slate-300'}>
                      {c.name.toUpperCase()}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="relative flex h-1.5 w-1.5">
                        {snap.isOpen && <span className={`fe-beacon-ring ${dotColor}`} />}
                        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${dotColor}`} />
                      </span>
                      <span className={snap.isOpen ? 'text-white' : 'text-slate-500'}>
                        {snap.isOpen ? 'OPEN' : 'OFF'}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className={`font-mono text-[11px] font-bold tabular-nums ${snap.isOpen ? 'text-white' : 'text-slate-200'}`}>
                      {clockStr}
                    </span>
                    <span className={`hidden font-mono text-[9px] md:inline ${snap.isOpen ? 'text-white/80' : 'text-slate-500'}`}>
                      {snap.localParts.zoneAbbr}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Right: Next Opening Countdown + Instrument Availability + TZ Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Next session / overlap badge */}
          <button
            onClick={onOpenSessions}
            className={`fe-3d-plate hidden items-center gap-1.5 px-2.5 py-1 font-mono text-[10px] sm:flex ${
              londonOpen && nyOpen ? 'fe-3d-green fe-3d-plate-active fe-3d-green-active text-white' : 'fe-3d-muted text-slate-300'
            }`}
            title="Click to open Session Intelligence & 24h Converter"
          >
            <Clock className="relative z-10 h-3 w-3 shrink-0" />
            <span className="relative z-10 whitespace-nowrap tabular-nums">
              {londonOpen && nyOpen
                ? 'LDN/NY OVERLAP'
                : nextClosedToOpen
                ? `${nextClosedToOpen.center.name.slice(0, 3).toUpperCase()} ${formatCountdownMs(nextClosedToOpen.countdownMs)}`
                : 'ALL OPEN'}
            </span>
          </button>

          {/* Current Instrument Market Availability */}
          <div
            className={`hidden items-center gap-1.5 border px-2 py-1 font-mono text-[10px] xl:flex ${availColor}`}
            title={`${availability.exchangeLabel}: ${availability.reason}`}
          >
            <span className="font-bold">{symbol}</span>
            <span className="opacity-70">·</span>
            <span>{availability.state.replace(/_/g, ' ')}</span>
          </div>

          {/* Timezone Selector + Reset to Auto */}
          <div className="flex items-center gap-1">
            <div className="relative flex items-center">
              <Globe className="pointer-events-none absolute left-2 h-3 w-3 text-cyan-400" />
              <select
                aria-label="Global Display Timezone"
                value={userTimeZone}
                onChange={(e) => onSelectTz(e.target.value)}
                className="max-w-[155px] border border-[#363a45] bg-[#0b0f19] py-1 pl-6 pr-2 font-mono text-[10px] text-cyan-200 outline-none focus:border-cyan-400"
              >
                {tzOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            {!isAutoTz && (
              <button
                onClick={onResetAutoTz}
                title={`Reset to detected OS timezone (${systemTimeZone})`}
                className="flex items-center gap-1 border border-cyan-500/50 bg-cyan-500/15 px-2 py-1 font-mono text-[10px] text-cyan-200 transition-colors hover:bg-cyan-500/25"
              >
                <RotateCcw className="h-3 w-3" />
                <span className="hidden sm:inline">Auto</span>
              </button>
            )}
            <button
              onClick={onToggle24h}
              className="border border-[#363a45] bg-[#0b0f19] px-1.5 py-1 font-mono text-[10px] text-slate-300 transition-colors hover:border-cyan-500/50"
              title="Toggle 12h / 24h clock format"
            >
              {use24h ? '24H' : '12H'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
