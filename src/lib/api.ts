import type {
  AuditReport,
  BacktestConfig,
  BacktestResult,
  DataSourceStatus,
  DatasetMeta,
  InstrumentConfig,
  OHLCBar,
  PaperAccount,
  PaperPosition,
  PaperTradeHistoryItem,
  PredictionBundle,
  PredictionLogEntry,
  PressureSnapshot,
  RiskCheckResult,
  RiskConfig,
  SessionInfo,
  StrategyId,
  Timeframe,
  ValidationReport,
} from '../shared/types.ts';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export interface WatchlistRow {
  instrument: InstrumentConfig;
  status: DataSourceStatus;
  isSynthetic: boolean;
  lastClose: number | null;
  prevClose: number | null;
  changePct: number | null;
  spreadPips: number;
  lastTimestamp: number | null;
  netPressure: number;
  atr: number | null;
  tickActivity: number;
  rowCount: number;
  datasetVersion: string | null;
}

export interface OverviewResponse {
  overallStatus: DataSourceStatus;
  statusExplanation: string;
  sessions: SessionInfo[];
  watchlist: WatchlistRow[];
  riskEmergencyShutdown: boolean;
  paperEquity: number;
  paperPositionsCount: number;
  serverTimeUtc: string;
}

export interface SessionAnalyticsRow {
  session: 'Sydney' | 'Tokyo' | 'London' | 'New York' | 'London/NY Overlap';
  sampleBars: number;
  sufficiency: 'SUFFICIENT' | 'INSUFFICIENT_DATA';
  avgAtr: number | null;
  avgAtrPips: number | null;
  avgRealizedVolPctPerBar: number | null;
  avgRealizedVolAnnualizedPct: number | null;
  avgRangePrice: number | null;
  avgRangePips: number | null;
  avgSpreadPips: number | null;
  spreadIsFixedAssumption: boolean;
  tradeCount: number;
  tradeFrequencyPer100Bars: number | null;
  winRatePct: number | null;
  winRateCiLowPct: number | null;
  winRateCiHighPct: number | null;
  netExpectancyUsd: number | null;
  maxDrawdownUsd: number | null;
  maxDrawdownPct: number | null;
  totalNetPnlUsd: number;
  activityRank: number | null;
  note: string;
}

export interface SessionAnalyticsReport {
  symbol: string;
  timeframe: string;
  datasetId: string;
  datasetVersion: string;
  sourceType: DatasetMeta['sourceType'];
  dataStatus: DataSourceStatus;
  isSynthetic: boolean;
  strategyId: StrategyId;
  totalBars: number;
  totalTrades: number;
  rangeStartSec: number | null;
  rangeEndSec: number | null;
  hasZeroSpreadVariance: boolean;
  sessions: SessionAnalyticsRow[];
  disclaimer: string;
  generatedAtUtc: string;
}

export interface CompoundingResponse {
  symbol: string;
  timeframe: Timeframe;
  strategyId: StrategyId;
  datasetVersion: string;
  dataStatus: DataSourceStatus;
  sourceBars: number;
  sourceTrades: number;
  sourceReturnPct: number;
  sourceProfitFactor: number | null;
  sourceMaxDdPct: number;
  tradesPerMonthObserved: number;
  simulation: {
    config: {
      startingCapital: number;
      riskPerTradePct: number;
      monthlyDeposit: number;
      monthlyWithdrawal: number;
      horizonMonths: number;
      tradesPerMonth: number;
      ruinThresholdPct: number;
      iterations: number;
    };
    sourceTradesCount: number;
    sufficiency: 'SUFFICIENT' | 'INSUFFICIENT_DATA';
    meanR: number;
    stdR: number;
    winRatePct: number;
    expectancyPctPerTrade: number;
    probRuinPct: number;
    probFinishBelowStartPct: number;
    probReach5kPct: number;
    probReach10kPct: number;
    probSustainWithdrawalPct: number;
    p05EndBalance: number;
    p25EndBalance: number;
    p50EndBalance: number;
    p75EndBalance: number;
    p95EndBalance: number;
    p50MaxDrawdownPct: number;
    p95MaxDrawdownPct: number;
    medianMonthlyReturnPct: number;
    note: string;
  };
  requiredCapitalTable: Array<{
    targetMonthlyIncomeUsd: number;
    assumedMonthlyReturnPct: number;
    requiredCapitalUsd: number;
    requiredReturnOn500PctPerMonth: number;
    requiredReturnOn1000PctPerMonth: number;
    annualizedCompoundedPct: number;
    feasibilityNote: string;
  }>;
  disclaimer: string;
}

export const ALL_STRATEGIES: StrategyId[] = [
  'trend_following',
  'breakout',
  'mean_reversion',
  'momentum',
  'london_breakout',
  'ny_momentum',
  'ldn_ny_overlap',
  'vol_regime_switch',
  'mtf_confirm',
  'neural_prediction',
  'adaptive_ensemble',
  'no_trade_baseline',
];

export type ScalpingStrategyId =
  | 'A_london_orb'
  | 'B_ny_momentum'
  | 'C_trend_pullback'
  | 'D_liquidity_sweep'
  | 'E_vol_contraction'
  | 'F_vwap_reversion'
  | 'G_mtf_confirm'
  | 'H_session_adaptive'
  | 'I_no_trade';

export interface ScalpingSignalEntry {
  id: string;
  createdAt: string;
  barTimestamp: number;
  symbol: string;
  timeframe: string;
  strategyId: ScalpingStrategyId;
  dataStatus: string;
  sessionBucket: string;
  regime: string;
  signal: 'LONG' | 'SHORT' | 'NO_TRADE';
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  estimatedSpreadPips: number;
  estimatedCostUsd: number;
  modelConfidence: number | null;
  modelCalibrationStatus: string;
  riskAmountUsd: number;
  computedLots: number;
  rejectionReason: string | null;
  dailyPnlAtSignal: number;
  drawdownPctAtSignal: number;
  noTradeStatus: boolean;
  liveExecutionEnabled: false;
}

export const SCALPING_STRATEGY_OPTIONS: Array<{ id: ScalpingStrategyId; label: string }> = [
  { id: 'A_london_orb', label: 'A. London ORB' },
  { id: 'B_ny_momentum', label: 'B. NY Momentum' },
  { id: 'C_trend_pullback', label: 'C. Trend Pullback' },
  { id: 'D_liquidity_sweep', label: 'D. Liquidity Sweep' },
  { id: 'E_vol_contraction', label: 'E. Vol Contraction' },
  { id: 'F_vwap_reversion', label: 'F. VWAP Reversion (Vol-gated)' },
  { id: 'G_mtf_confirm', label: 'G. MTF Trend Confirm' },
  { id: 'H_session_adaptive', label: 'H. Session Adaptive' },
  { id: 'I_no_trade', label: 'I. No-Trade Baseline' },
];

export const api = {
  getHealth: () =>
    request<{
      ok: boolean;
      softwareVersion: string;
      liveFeedConnected: boolean;
      liveBrokerExecutionEnabled: boolean;
      overallDataStatus: DataSourceStatus;
      database: { ok: boolean; detail: string; migrationsApplied: number; sizeBytes: number };
      datasetCount: number;
      realDatasetCount: number;
      syntheticDatasetCount: number;
      serverTimeUtc: string;
    }>('/api/health'),
  getOverview: () => request<OverviewResponse>('/api/overview'),
  getInstruments: () => request<InstrumentConfig[]>('/api/instruments'),
  upsertInstrument: (inst: InstrumentConfig) =>
    request<{ ok: boolean; instruments: InstrumentConfig[] }>('/api/instruments', {
      method: 'POST',
      body: JSON.stringify(inst),
    }),
  getDatasets: () => request<DatasetMeta[]>('/api/datasets'),
  importCsv: (payload: { symbol: string; timeframe: Timeframe; csvText: string }) =>
    request<{ ok: boolean; dataset: DatasetMeta; warnings: string[] }>('/api/datasets/import-csv', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteDataset: (id: string) =>
    request<{ ok: boolean }>(`/api/datasets/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getMarketData: (symbol: string, timeframe: Timeframe, limit = 260) =>
    request<{ dataset: DatasetMeta; bars: OHLCBar[]; pressure: PressureSnapshot }>(
      `/api/market-data/${encodeURIComponent(symbol)}/${encodeURIComponent(timeframe)}?limit=${limit}`
    ),
  syncMarketData: (symbol: string, timeframe: Timeframe) =>
    request<{ ok: boolean; dataset: DatasetMeta }>('/api/market-data/sync', {
      method: 'POST',
      body: JSON.stringify({ symbol, timeframe }),
    }),
  syncAllMarketData: () =>
    request<{ ok: boolean; synced: string[]; failed: Array<{ symbol: string; error: string }> }>(
      '/api/market-data/sync-all',
      { method: 'POST' }
    ),
  getMtf: (symbol: string) =>
    request<{
      symbol: string;
      timeframes: Array<{
        timeframe: Timeframe;
        status: DataSourceStatus;
        isSynthetic: boolean;
        regime?: string;
        bullishProb?: number | null;
        bearishProb?: number | null;
        modelAgreement?: number;
        gateState: string;
        netPressure?: number;
        atr?: number;
        brierScore?: number | null;
      }>;
    }>(`/api/mtf/${encodeURIComponent(symbol)}`),
  runPrediction: (symbol: string, timeframe: Timeframe, logToHistory = true) =>
    request<PredictionBundle>('/api/predictions/run', {
      method: 'POST',
      body: JSON.stringify({ symbol, timeframe, logToHistory }),
    }),
  getPredictionHistory: (limit = 200) => request<PredictionLogEntry[]>(`/api/predictions/history?limit=${limit}`),
  runBacktest: (config: Partial<BacktestConfig> & { symbol: string; timeframe: Timeframe; strategyId: StrategyId }) =>
    request<BacktestResult>('/api/backtests/run', {
      method: 'POST',
      body: JSON.stringify(config),
    }),
  getBacktestHistory: () => request<BacktestResult[]>('/api/backtests/history'),
  compareStrategies: (symbol: string, timeframe: Timeframe, initialBalance = 100000, riskPerTradePct = 1.0) =>
    request<{
      symbol: string;
      timeframe: Timeframe;
      datasetVersion: string;
      isSynthetic: boolean;
      results: Array<{
        strategyId: StrategyId;
        reproducibilityHash: string;
        isSynthetic: boolean;
        dataStatus: DataSourceStatus;
        metrics: BacktestResult['metrics'];
      }>;
    }>('/api/backtests/compare', {
      method: 'POST',
      body: JSON.stringify({ symbol, timeframe, initialBalance, riskPerTradePct }),
    }),
  runValidation: (config: BacktestConfig) =>
    request<ValidationReport>('/api/validation/run', {
      method: 'POST',
      body: JSON.stringify(config),
    }),
  getPaperState: () =>
    request<{ account: PaperAccount; positions: PaperPosition[]; history: PaperTradeHistoryItem[] }>('/api/paper/state'),
  placePaperOrder: (payload: {
    symbol: string;
    direction: 'LONG' | 'SHORT';
    stopLoss: number;
    takeProfit: number;
    requestedLots?: number;
    strategyId: StrategyId;
    slippagePips?: number;
    isMartingaleAttempt?: boolean;
  }) =>
    request<{ ok: boolean; riskCheck: RiskCheckResult; position?: PaperPosition }>('/api/paper/order', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  closePaperPosition: (id: string) =>
    request<{ ok: boolean; closed: PaperTradeHistoryItem }>(`/api/paper/close/${encodeURIComponent(id)}`, {
      method: 'POST',
    }),
  resetPaperAccount: (initialBalance = 100000) =>
    request<{ ok: boolean; account: PaperAccount }>('/api/paper/reset', {
      method: 'POST',
      body: JSON.stringify({ initialBalance }),
    }),
  getRisk: () => request<RiskConfig>('/api/risk'),
  saveRisk: (risk: Omit<RiskConfig, 'prohibitMartingale' | 'prohibitUnboundedGrid' | 'prohibitLotDoublingAfterLoss'>) =>
    request<{ ok: boolean; risk: RiskConfig }>('/api/risk', {
      method: 'PUT',
      body: JSON.stringify(risk),
    }),
  runAudit: () => request<AuditReport>('/api/audit/run', { method: 'POST' }),
  getAuditReports: () => request<AuditReport[]>('/api/audit/reports'),
  backupDatabase: () =>
    request<{ ok: boolean; backupFile: string; bytes: number; createdAt: string }>('/api/database/backup', {
      method: 'POST',
    }),
  getSessionAnalytics: (symbol: string, timeframe: Timeframe, strategyId: StrategyId = 'trend_following') =>
    request<SessionAnalyticsReport>(
      `/api/sessions/analytics/${encodeURIComponent(symbol)}/${encodeURIComponent(timeframe)}?strategyId=${encodeURIComponent(strategyId)}`
    ),
  runCompounding: (payload: {
    symbol: string;
    timeframe: Timeframe;
    strategyId: StrategyId;
    startingCapital: number;
    riskPerTradePct: number;
    monthlyDeposit: number;
    monthlyWithdrawal: number;
    horizonMonths: number;
    ruinThresholdPct: number;
    iterations?: number;
  }) =>
    request<CompoundingResponse>('/api/compounding/run', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getScalpingSignals: (limit = 50) =>
    request<{
      liveBrokerExecutionEnabled: boolean;
      strategies: Array<{ id: ScalpingStrategyId; name: string; requiresRealVolume: boolean; summary: string }>;
      signals: ScalpingSignalEntry[];
    }>(`/api/scalping/signals?limit=${limit}`),
  evaluateScalpingSignal: (payload: {
    symbol: string;
    timeframe: Timeframe;
    strategyId: ScalpingStrategyId;
    riskPerTradePct?: number;
    logSignal?: boolean;
  }) =>
    request<{ ok: boolean; signal: ScalpingSignalEntry; dataNotice: string }>('/api/scalping/signals/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getDataProvenance: () =>
    request<{
      tickDatasets: Array<{
        datasetId: string;
        rawSymbol: string;
        canonicalSymbol: string;
        brokerName: string;
        sourceFormat: string;
        instrumentType: string;
        validationGrade: string;
        tickCount: number;
        activeTradingDays: number;
        spanDays: number;
        duplicatesRemoved: number;
        invertedSpreadSkipped: number;
        outlierTicksFlagged: number;
        suspiciousIntradayGaps: number;
        spreadMinPips: number;
        spreadMedianPips: number;
        spreadMeanPips: number;
        spreadP95Pips: number;
        spreadMaxPips: number;
        hasRealVolume: boolean;
        sha256: string;
        importedAt: string;
        warnings: string[];
      }>;
      ohlcDatasets: Array<DatasetMeta & { validationGrade: string; isFuturesProxy: boolean }>;
      liveBrokerExecutionEnabled: boolean;
    }>('/api/data/provenance'),
  importBrokerTicks: (payload: {
    symbol: string;
    brokerName: string;
    sourceFormat?: 'MT5_TICK_CSV' | 'DUKASCOPY_TICK_CSV' | 'GENERIC_TICK_CSV';
    csvText: string;
    aggregateTimeframe?: 'M1' | 'M5';
  }) =>
    request<{ ok: boolean; report: Record<string, unknown>; aggregatedBarsCount: number }>('/api/data/import-ticks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  verifyExecutionEngine: () =>
    request<{
      ok: boolean;
      passed: number;
      failed: number;
      checks: Array<{ id: string; name: string; passed: boolean; expected: string; actual: string }>;
    }>('/api/execution/verify', { method: 'POST' }),
  getDemoAdapterStatus: () =>
    request<{
      liveBrokerExecutionEnabled: boolean;
      adapters: Array<{ id: string; name: string; mode: string; status: string; note: string }>;
    }>('/api/adapters/demo-status'),
  getForwardStats: () =>
    request<{
      liveBrokerExecutionEnabled: boolean;
      totalSignalsLogged: number;
      activeSignalsCount: number;
      noTradeSignalsCount: number;
      totalFillsRecorded: number;
      avgLatencyMs: number;
      avgSlippagePips: number;
      avgSpreadPips: number;
      totalRealizedPnlUsd: number;
      dailyPnlUsd: number;
      totalDrawdownPct: number;
      rejections: Record<string, number>;
      recentFills: Array<{
        id: string;
        signalId: string;
        recordedAt: string;
        brokerSource: string;
        symbol: string;
        direction: 'LONG' | 'SHORT';
        latencyMs: number;
        signalPrice: number;
        fillPrice: number;
        slippagePips: number;
        actualSpreadPips: number;
        filledLots: number;
        fillStatus: string;
        realizedPnlUsd: number | null;
      }>;
    }>('/api/scalping/forward-stats'),
  recordForwardFill: (payload: {
    signalId: string;
    brokerSource: string;
    symbol: string;
    direction: 'LONG' | 'SHORT';
    signalPrice: number;
    fillPrice: number;
    actualSpreadPips: number;
    latencyMs: number;
    requestedLots: number;
    filledLots: number;
    fillStatus: 'FILLED' | 'PARTIAL' | 'REJECTED';
    rejectionReason?: string | null;
    realizedPnlUsd?: number | null;
  }) =>
    request<{ ok: boolean }>('/api/scalping/fills/record', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export function formatTs(unixSeconds: number | null | undefined): string {
  if (!unixSeconds) return '—';
  const d = new Date(unixSeconds * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export function statusColorClass(status: DataSourceStatus | string): string {
  switch (status) {
    case 'LIVE':
    case 'ACTIONABLE_CANDIDATE':
    case 'VALIDATED':
    case 'HEALTHY':
    case 'PASS':
      return 'text-emerald-400';
    case 'HISTORICAL':
    case 'DELAYED':
      return 'text-cyan-400';
    case 'SIMULATED':
    case 'INSUFFICIENT VALIDATION':
    case 'LOW MODEL AGREEMENT':
    case 'NO TRADE':
    case 'DEGRADED':
      return 'text-amber-400';
    case 'DISCONNECTED':
    case 'DATA UNAVAILABLE':
    case 'FAIL':
      return 'text-red-400';
    default:
      return 'text-slate-400';
  }
}

export function strategyLabel(id: StrategyId): string {
  const map: Record<StrategyId, string> = {
    trend_following: 'Trend Following (EMA Cross)',
    breakout: 'Donchian Breakout',
    mean_reversion: 'Mean Reversion (RSI)',
    momentum: 'ATR Momentum',
    london_breakout: 'London Session Breakout',
    ny_momentum: 'NY Session Momentum',
    ldn_ny_overlap: 'London–NY Overlap',
    vol_regime_switch: 'Volatility Regime Switch',
    mtf_confirm: 'MTF Trend Confirm (EMA50/200)',
    neural_prediction: 'Neural Prediction (Online Proxy)',
    adaptive_ensemble: 'Adaptive Regime Ensemble',
    no_trade_baseline: 'No-Trade Baseline (0% Risk)',
  };
  return map[id] ?? id;
}

export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
