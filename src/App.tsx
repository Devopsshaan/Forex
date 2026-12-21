import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Cpu,
  Database,
  Download,
  FlaskConical,
  Globe,
  Grid,
  History,
  Layers,
  LayoutDashboard,
  LineChart,
  List,
  Menu,
  Pause,
  Radio,
  RefreshCw,
  Settings,
  ShieldCheck,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type {
  DatasetMeta,
  OHLCBar,
  PredictionBundle,
  PressureSnapshot,
  Timeframe,
} from './shared/types.ts';
import { api, statusColorClass, type OverviewResponse } from './lib/api.ts';
import { detectSystemTimeZone, isValidIanaTimeZone } from './shared/marketClock.ts';
import { GlobalClockBar } from './components/GlobalClockBar.tsx';
import { LiveTickerTape, type PriceFlashDirection } from './components/LiveTickerTape.tsx';
import {
  HeatmapView,
  MarketDataView,
  OverviewView,
  SessionsView,
  WatchlistView,
  XauusdIntelligenceView,
} from './components/views/MarketViews.tsx';
import {
  AnalyticsValidationView,
  BacktestingLabView,
  MultiTimeframeView,
  PredictionsView,
  PressureView,
  StrategyLabView,
} from './components/views/QuantViews.tsx';
import {
  ConfigView,
  DataSourceHealthView,
  PaperTradingView,
  PredictionHistoryView,
  RiskManagementView,
  SystemAuditView,
} from './components/views/ControlViews.tsx';

type NavKey =
  | 'overview'
  | 'watchlist'
  | 'xauusd'
  | 'sessions'
  | 'market_data'
  | 'pressure'
  | 'predictions'
  | 'mtf'
  | 'heatmap'
  | 'strategies'
  | 'backtesting'
  | 'history'
  | 'paper'
  | 'risk'
  | 'analytics'
  | 'health'
  | 'audit'
  | 'config';

const NAV_GROUPS: Array<{
  title: string;
  items: Array<{ key: NavKey; label: string; icon: typeof LayoutDashboard }>;
}> = [
  {
    title: 'Markets',
    items: [
      { key: 'overview', label: 'Global Overview', icon: LayoutDashboard },
      { key: 'watchlist', label: 'Forex Watchlist', icon: List },
      { key: 'xauusd', label: 'XAUUSD Intelligence', icon: TrendingUp },
      { key: 'sessions', label: 'Trading Sessions', icon: Clock },
      { key: 'market_data', label: 'Market Data & CSV', icon: Database },
      { key: 'heatmap', label: 'Market Heatmap', icon: Grid },
    ],
  },
  {
    title: 'Quantitative Engine',
    items: [
      { key: 'pressure', label: 'Buy/Sell Pressure', icon: Activity },
      { key: 'predictions', label: 'Neural Predictions', icon: Cpu },
      { key: 'mtf', label: 'Multi-Timeframe', icon: Layers },
      { key: 'strategies', label: 'Strategy Lab', icon: FlaskConical },
      { key: 'backtesting', label: 'Backtesting Lab', icon: LineChart },
      { key: 'analytics', label: 'Validation & Analytics', icon: BarChart3 },
    ],
  },
  {
    title: 'Execution & Governance',
    items: [
      { key: 'history', label: 'Prediction History', icon: History },
      { key: 'paper', label: 'Paper Trading', icon: Wallet },
      { key: 'risk', label: 'Risk Management', icon: ShieldCheck },
      { key: 'health', label: 'Data Source Health', icon: Globe },
      { key: 'audit', label: 'System Audit', icon: ShieldCheck },
      { key: 'config', label: 'Configuration', icon: Settings },
    ],
  },
];

const NAV_LABEL_MAP = new Map<NavKey, string>(
  NAV_GROUPS.flatMap((g) => g.items.map((it) => [it.key, it.label]))
);

export default function App() {
  const [activeView, setActiveView] = useState<NavKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [symbol, setSymbol] = useState('EURUSD');
  const [timeframe, setTimeframe] = useState<Timeframe>('H1');

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [datasets, setDatasets] = useState<DatasetMeta[]>([]);
  const [marketBars, setMarketBars] = useState<OHLCBar[]>([]);
  const [marketMeta, setMarketMeta] = useState<DatasetMeta | null>(null);
  const [pressure, setPressure] = useState<PressureSnapshot | null>(null);
  const [prediction, setPrediction] = useState<PredictionBundle | null>(null);
  const [predictionBusy, setPredictionBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Genuine auto-polling live feed state (zero fabricated ticks)
  const [liveAutoEnabled, setLiveAutoEnabled] = useState<boolean>(true);
  const [pollIntervalSec, setPollIntervalSec] = useState<number>(30);
  const [secondsToNextPoll, setSecondsToNextPoll] = useState<number>(30);
  const [isPolling, setIsPolling] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [priceFlashes, setPriceFlashes] = useState<Record<string, { dir: PriceFlashDirection; seq: number }>>({});
  const prevPricesRef = useRef<Record<string, number>>({});
  const flashSeqRef = useRef<number>(0);
  const pollInFlightRef = useRef<boolean>(false);

  // Global OS/browser IANA timezone state (NEVER hardcoded to any country)
  const [now, setNow] = useState<Date>(() => new Date());
  const [systemTimeZone, setSystemTimeZone] = useState<string>(() => detectSystemTimeZone());
  const [manualTz, setManualTz] = useState<string | null>(() => {
    try {
      const saved = window.localStorage.getItem('fe_manual_tz');
      return saved && isValidIanaTimeZone(saved) ? saved : null;
    } catch {
      return null;
    }
  });
  const [use24h, setUse24h] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('fe_use_24h') !== '0';
    } catch {
      return true;
    }
  });

  const userTimeZone = manualTz ?? systemTimeZone;
  const isAutoTz = manualTz === null;

  const handleSelectTz = useCallback((tz: string) => {
    if (!isValidIanaTimeZone(tz)) return;
    setManualTz(tz);
    try {
      window.localStorage.setItem('fe_manual_tz', tz);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleResetAutoTz = useCallback(() => {
    const fresh = detectSystemTimeZone();
    setSystemTimeZone(fresh);
    setManualTz(null);
    try {
      window.localStorage.removeItem('fe_manual_tz');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleToggle24h = useCallback(() => {
    setUse24h((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('fe_use_24h', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Poll OS timezone every 30s to catch travel / computer timezone switches automatically
  useEffect(() => {
    const check = () => {
      const detected = detectSystemTimeZone();
      setSystemTimeZone((prev) => (prev !== detected ? detected : prev));
    };
    const id = window.setInterval(check, 30_000);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', check);
    };
  }, []);

  const applyOverviewWithFlash = useCallback((ov: OverviewResponse) => {
    const nextFlashes: Record<string, { dir: PriceFlashDirection; seq: number }> = {};
    let changed = false;
    for (const row of ov.watchlist) {
      if (row.lastClose === null) continue;
      const sym = row.instrument.symbol;
      const prev = prevPricesRef.current[sym];
      if (typeof prev === 'number' && prev !== row.lastClose) {
        flashSeqRef.current += 1;
        nextFlashes[sym] = {
          dir: row.lastClose > prev ? 'up' : 'down',
          seq: flashSeqRef.current,
        };
        changed = true;
      }
      prevPricesRef.current[sym] = row.lastClose;
    }
    if (changed) {
      setPriceFlashes((cur) => ({ ...cur, ...nextFlashes }));
    }
    setOverview(ov);
    setLastSyncedAt(new Date());
  }, []);

  const loadCore = useCallback(async () => {
    try {
      setGlobalError(null);
      const [ov, ds] = await Promise.all([api.getOverview(), api.getDatasets()]);
      applyOverviewWithFlash(ov);
      setDatasets(ds);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Unable to reach terminal backend');
    }
  }, [applyOverviewWithFlash]);

  const loadMarket = useCallback(async (sym: string, tf: Timeframe) => {
    try {
      setGlobalError(null);
      const data = await api.getMarketData(sym, tf, 300);
      setMarketBars(data.bars);
      setMarketMeta(data.dataset);
      setPressure(data.pressure);
    } catch (err) {
      setMarketBars([]);
      setMarketMeta(null);
      setPressure(null);
      setGlobalError(err instanceof Error ? err.message : `Failed to load real market data for ${sym} ${tf}`);
    }
  }, []);

  const handleSyncFeed = async () => {
    setSyncBusy(true);
    setGlobalError(null);
    try {
      await api.syncMarketData(symbol, timeframe);
      await api.syncAllMarketData();
      await loadCore();
      await loadMarket(symbol, timeframe);
      setSecondsToNextPoll(pollIntervalSec);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Real market feed sync failed');
    } finally {
      setSyncBusy(false);
    }
  };

  useEffect(() => {
    loadCore();
  }, [loadCore]);

  useEffect(() => {
    loadMarket(symbol, timeframe);
    setPrediction(null);
  }, [symbol, timeframe, loadMarket]);

  // Genuine auto-polling loop: fetches real Yahoo Finance updates for active chart + overview
  const runAutoPoll = useCallback(async () => {
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    setIsPolling(true);
    try {
      // Quietly refresh active symbol from real upstream feed when available
      await api.syncMarketData(symbol, timeframe).catch(() => null);
      const [ov, ds, mkt] = await Promise.all([
        api.getOverview(),
        api.getDatasets(),
        api.getMarketData(symbol, timeframe, 300).catch(() => null),
      ]);
      applyOverviewWithFlash(ov);
      setDatasets(ds);
      if (mkt) {
        setMarketBars(mkt.bars);
        setMarketMeta(mkt.dataset);
        setPressure(mkt.pressure);
      }
    } catch {
      // Silent retry on next interval so existing UI stays responsive
    } finally {
      pollInFlightRef.current = false;
      setIsPolling(false);
      setSecondsToNextPoll(pollIntervalSec);
    }
  }, [symbol, timeframe, pollIntervalSec, applyOverviewWithFlash]);

  useEffect(() => {
    if (!liveAutoEnabled) return;
    setSecondsToNextPoll(pollIntervalSec);
    const id = window.setInterval(() => {
      setSecondsToNextPoll((prev) => {
        if (prev <= 1) {
          void runAutoPoll();
          return pollIntervalSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [liveAutoEnabled, pollIntervalSec, runAutoPoll]);

  const handleRunPrediction = async () => {
    setPredictionBusy(true);
    setGlobalError(null);
    try {
      const bundle = await api.runPrediction(symbol, timeframe, true);
      setPrediction(bundle);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Prediction run failed');
    } finally {
      setPredictionBusy(false);
    }
  };

  const handleNavigate = (view: string) => {
    setActiveView(view as NavKey);
    setMobileMenuOpen(false);
  };

  const refreshAll = async () => {
    await loadCore();
    await loadMarket(symbol, timeframe);
  };

  const symbolsList = overview?.watchlist.map((w) => w.instrument.symbol) ?? [
    'EURUSD',
    'GBPUSD',
    'USDJPY',
    'AUDUSD',
    'USDCAD',
    'USDCHF',
    'NZDUSD',
    'XAUUSD',
  ];

  const renderView = () => {
    switch (activeView) {
      case 'overview':
        return (
          <OverviewView
            overview={overview}
            datasets={datasets}
            symbol={symbol}
            timeframe={timeframe}
            marketBars={marketBars}
            marketMeta={marketMeta}
            pressure={pressure}
            onSelectSymbol={setSymbol}
            onSelectTimeframe={setTimeframe}
            onRefreshAll={refreshAll}
            onNavigate={handleNavigate}
            userTimeZone={userTimeZone}
            use24h={use24h}
            priceFlashes={priceFlashes}
          />
        );
      case 'watchlist':
        return (
          <WatchlistView
            overview={overview}
            symbol={symbol}
            onSelectSymbol={(s) => {
              setSymbol(s);
              setActiveView('overview');
            }}
            onNavigate={handleNavigate}
          />
        );
      case 'xauusd':
        return (
          <XauusdIntelligenceView
            overview={overview}
            datasets={datasets}
            symbol={symbol}
            timeframe={timeframe}
            marketBars={marketBars}
            marketMeta={marketMeta}
            pressure={pressure}
            onSelectSymbol={setSymbol}
            onSelectTimeframe={setTimeframe}
            onRefreshAll={refreshAll}
            onNavigate={handleNavigate}
          />
        );
      case 'sessions':
        return (
          <SessionsView
            overview={overview}
            symbol={symbol}
            timeframe={timeframe}
            onSelectSymbol={setSymbol}
            onNavigate={handleNavigate}
            now={now}
            userTimeZone={userTimeZone}
            systemTimeZone={systemTimeZone}
            isAutoTz={isAutoTz}
            use24h={use24h}
            onSelectTz={handleSelectTz}
            onResetAutoTz={handleResetAutoTz}
            onToggle24h={handleToggle24h}
          />
        );
      case 'market_data':
        return (
          <MarketDataView
            overview={overview}
            datasets={datasets}
            symbol={symbol}
            timeframe={timeframe}
            marketBars={marketBars}
            marketMeta={marketMeta}
            pressure={pressure}
            onSelectSymbol={setSymbol}
            onSelectTimeframe={setTimeframe}
            onRefreshAll={refreshAll}
            onNavigate={handleNavigate}
          />
        );
      case 'heatmap':
        return <HeatmapView overview={overview} onSelectSymbol={setSymbol} onNavigate={handleNavigate} />;
      case 'pressure':
        return <PressureView symbol={symbol} timeframe={timeframe} pressure={pressure} />;
      case 'predictions':
        return (
          <PredictionsView
            symbol={symbol}
            timeframe={timeframe}
            prediction={prediction}
            onRunPrediction={handleRunPrediction}
            predictionBusy={predictionBusy}
          />
        );
      case 'mtf':
        return <MultiTimeframeView symbol={symbol} />;
      case 'strategies':
        return <StrategyLabView symbol={symbol} timeframe={timeframe} />;
      case 'backtesting':
        return <BacktestingLabView symbol={symbol} timeframe={timeframe} />;
      case 'analytics':
        return <AnalyticsValidationView symbol={symbol} timeframe={timeframe} />;
      case 'history':
        return <PredictionHistoryView />;
      case 'paper':
        return <PaperTradingView symbol={symbol} marketBars={marketBars} onRefreshOverview={loadCore} />;
      case 'risk':
        return <RiskManagementView onRefreshOverview={loadCore} />;
      case 'health':
        return <DataSourceHealthView />;
      case 'audit':
        return <SystemAuditView />;
      case 'config':
        return <ConfigView onRefreshAll={refreshAll} />;
      default:
        return null;
    }
  };

  const activeAssetClass =
    overview?.watchlist.find((w) => w.instrument.symbol === symbol)?.instrument.assetClass ??
    (symbol === 'XAUUSD' ? 'METAL' : 'FOREX');

  const lastSyncedLabel = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString([], { hour12: !use24h, hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '—';

  return (
    <div className="fe-terminal-bg flex h-screen w-full flex-col overflow-hidden text-[#e6ecf5]">
      {/* Global Market Clock Bar mounted ABOVE navigation & workspace */}
      <GlobalClockBar
        now={now}
        userTimeZone={userTimeZone}
        systemTimeZone={systemTimeZone}
        isAutoTz={isAutoTz}
        use24h={use24h}
        symbol={symbol}
        assetClass={activeAssetClass}
        onSelectTz={handleSelectTz}
        onResetAutoTz={handleResetAutoTz}
        onToggle24h={handleToggle24h}
        onOpenSessions={() => handleNavigate('sessions')}
      />

      {/* Seamless Live Scrolling Market Tape (100% real watchlist quotes) */}
      <LiveTickerTape
        rows={overview?.watchlist ?? []}
        activeSymbol={symbol}
        priceFlashes={priceFlashes}
        onSelectSymbol={setSymbol}
        liveAutoEnabled={liveAutoEnabled}
        secondsToNextPoll={secondsToNextPoll}
        lastSyncedLabel={lastSyncedLabel}
        isPolling={isPolling}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/75 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Institutional Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[244px] shrink-0 flex-col border-r border-[#1f293d] bg-[#0e131e]/95 backdrop-blur-md transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[#1f293d] px-4">
          <button
            onClick={() => handleNavigate('overview')}
            className="whitespace-nowrap bg-gradient-to-r from-white via-slate-100 to-cyan-200 bg-clip-text text-sm font-extrabold tracking-tight text-transparent transition-opacity hover:opacity-85"
          >
            FOREX EMPIRE
          </button>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="text-slate-400 hover:text-slate-200 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="mb-4">
              <div className="px-2.5 pb-1.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                {group.title}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => handleNavigate(item.key)}
                      className={`group flex w-full items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-left text-xs transition-all duration-150 ${
                        active
                          ? 'fe-nav-active font-semibold text-cyan-200'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                      }`}
                    >
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:scale-110 ${
                          active ? 'text-cyan-400' : 'text-slate-500 group-hover:text-slate-300'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-[#1f293d] px-4 py-2.5 text-[11px] text-slate-500">
          <div className="flex items-center justify-between">
            <span>Data Mode</span>
            <span className={`font-mono font-semibold ${statusColorClass(overview?.overallStatus ?? 'DISCONNECTED')}`}>
              {overview?.overallStatus ?? '—'}
            </span>
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">Paper only · No live orders</div>
        </div>
      </aside>

      {/* Main workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-[#1f293d] bg-[#0e131e]/90 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="text-slate-400 hover:text-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <span className="hidden text-slate-500 sm:inline">Terminal</span>
              <span className="hidden text-slate-600 sm:inline">/</span>
              <span className="truncate font-semibold text-white">
                {NAV_LABEL_MAP.get(activeView) ?? 'Overview'}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Live Auto-Sync Toggle + Interval */}
            <div className="hidden items-center overflow-hidden rounded-md border border-[#2a354d] bg-[#0a0f1a] sm:flex">
              <button
                type="button"
                onClick={() => setLiveAutoEnabled((v) => !v)}
                className={`flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  liveAutoEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Toggle automatic background polling of real Yahoo Finance market data"
              >
                {liveAutoEnabled ? (
                  <Radio className={`h-3 w-3 ${isPolling ? 'animate-pulse text-cyan-300' : 'text-emerald-400'}`} />
                ) : (
                  <Pause className="h-3 w-3" />
                )}
                <span>{liveAutoEnabled ? 'Live' : 'Paused'}</span>
              </button>
              <select
                aria-label="Auto refresh interval"
                value={pollIntervalSec}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setPollIntervalSec(next);
                  setSecondsToNextPoll(next);
                }}
                className="border-l border-[#2a354d] bg-[#0a0f1a] px-1.5 py-1 font-mono text-[10px] text-slate-300 outline-none"
              >
                <option value={15}>15s</option>
                <option value={30}>30s</option>
                <option value={60}>60s</option>
              </select>
            </div>

            <select
              aria-label="Active Instrument"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="rounded-md border border-[#2a354d] bg-[#0a0f1a] px-2.5 py-1 font-mono text-xs font-medium text-slate-100 outline-none transition-colors focus:border-cyan-400"
            >
              {symbolsList.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>
            <select
              aria-label="Active Timeframe"
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value as Timeframe)}
              className="rounded-md border border-[#2a354d] bg-[#0a0f1a] px-2 py-1 font-mono text-xs font-medium text-slate-100 outline-none transition-colors focus:border-cyan-400"
            >
              {(['M1', 'M5', 'M15', 'M30', 'H1'] as Timeframe[]).map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
            <button
              onClick={handleSyncFeed}
              disabled={syncBusy}
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[#2d3a54] bg-[#161e2e] px-2.5 py-1 text-xs font-medium text-slate-200 transition-all hover:border-cyan-400/60 hover:text-cyan-200 disabled:opacity-40"
              title="Fetch latest real market bars from Yahoo Finance"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncBusy || isPolling ? 'animate-spin text-cyan-300' : ''}`} />
              <span className="hidden md:inline">{syncBusy ? 'Syncing...' : 'Sync Feed'}</span>
            </button>
            <a
              href="/api/export/zip"
              className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1 text-xs font-semibold text-cyan-200 transition-all hover:border-cyan-400/70 hover:bg-cyan-500/25"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export ZIP</span>
            </a>
          </div>
        </header>

        {/* Scrollable viewport */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-5">
          {globalError && (
            <div className="mb-4 rounded-md border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
              {globalError}
            </div>
          )}
          <div key={activeView} className="fe-view-enter mx-auto max-w-[1440px]">
            {renderView()}
          </div>
        </main>
      </div>
      </div>
    </div>
  );
}
