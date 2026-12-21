export type DataSourceStatus = 'LIVE' | 'DELAYED' | 'HISTORICAL' | 'SIMULATED' | 'DISCONNECTED';

export type Timeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1';

export type AssetClass = 'FOREX' | 'METAL' | 'OTHER';

export interface InstrumentConfig {
  symbol: string;
  displayName: string;
  assetClass: AssetClass;
  baseCurrency: string;
  quoteCurrency: string;
  pipSize: number;
  digits: number;
  contractSize: number;
  typicalSpreadPips: number;
  commissionPerLot: number;
  swapLongPerLot: number;
  swapShortPerLot: number;
  enabled: boolean;
  correlationGroup: string;
}

export interface OHLCBar {
  timestamp: number; // unix seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  tickVolume: number; // broker tick count proxy, NOT global traded volume
  spreadPips: number;
}

export interface DatasetMeta {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  sourceType: 'CSV_IMPORT' | 'BROKER_HISTORICAL' | 'MT5' | 'YAHOO_FINANCE' | 'SYNTHETIC_TEST_FIXTURE';
  status: DataSourceStatus;
  version: string;
  rowCount: number;
  firstTimestamp: number;
  lastTimestamp: number;
  importedAt: string;
  missingBarsCount: number;
  duplicateCount: number;
  invalidOhlcCount: number;
  isSynthetic: boolean;
  sha256: string;
  notes: string;
}

export interface SessionInfo {
  name: 'Sydney' | 'Tokyo' | 'London' | 'New York';
  sessionGroup: 'ASIAN' | 'LONDON' | 'NEW YORK';
  regionLabel: 'SYDNEY' | 'TOKYO' | 'EUROPEAN' | 'NORTH AMERICA';
  currencies: string[];
  openUtcHour: number;
  closeUtcHour: number;
  isOpen: boolean;
  minutesToChange: number;
  liquidityNote: string;
}

export interface PressureSnapshot {
  timestamp: number;
  symbol: string;
  timeframe: Timeframe;
  dataSourceLabel: string;
  dataStatus: DataSourceStatus;
  estimatedBuyingPressure: number; // 0..100
  estimatedSellingPressure: number; // 0..100
  netPressure: number; // -100..100
  pressureAcceleration: number;
  pressurePersistence: number; // 0..1
  spreadExpansionRatio: number;
  tickActivityRatio: number;
  pressureDivergence: 'NONE' | 'BULLISH_DIVERGENCE' | 'BEARISH_DIVERGENCE';
  volatilityAtr: number;
  imbalanceNote: string;
  series: Array<{
    timestamp: number;
    buying: number;
    selling: number;
    net: number;
    spreadPips: number;
    tickActivity: number;
    close: number;
  }>;
}

export type MarketRegime = 'TRENDING_UP' | 'TRENDING_DOWN' | 'RANGING_LOW_VOL' | 'HIGH_VOL_CHOP';

export interface CalibrationBin {
  binIndex: number;
  lower: number;
  upper: number;
  count: number;
  meanPredicted: number;
  observedFrequency: number;
  ciLower: number;
  ciUpper: number;
}

export interface CalibrationReport {
  sampleCount: number;
  status: 'VALIDATED' | 'INSUFFICIENT VALIDATION';
  brierScoreRaw: number | null;
  brierScorePlatt: number | null;
  brierScoreIsotonic: number | null;
  logLossRaw: number | null;
  logLossPlatt: number | null;
  logLossIsotonic: number | null;
  expectedCalibrationError: number | null;
  plattA: number | null;
  plattB: number | null;
  reliabilityRaw: CalibrationBin[];
  reliabilityPlatt: CalibrationBin[];
  reliabilityIsotonic: CalibrationBin[];
  byRegime: Record<
    string,
    { count: number; brierScore: number | null; logLoss: number | null; ece: number | null; status: string }
  >;
}

export type SignalGateState =
  | 'ACTIONABLE_CANDIDATE'
  | 'INSUFFICIENT VALIDATION'
  | 'DATA UNAVAILABLE'
  | 'LOW MODEL AGREEMENT'
  | 'NO TRADE';

export interface ModelCandidateMetrics {
  modelId: string;
  modelName: string;
  family: string;
  version: string;
  trainSamples: number;
  valSamples: number;
  testSamples: number;
  accuracy: number;
  brierScore: number;
  logLoss: number;
  rocAucProxy: number;
  lastProbUp: number;
  calibratedProbUp: number;
  healthStatus: 'HEALTHY' | 'DEGRADED' | 'INSUFFICIENT_DATA';
  trainedAt: string;
  featureImportance: Array<{ feature: string; weight: number }>;
  notes: string;
}

export interface PredictionTaskResult {
  taskId: 'TASK_A' | 'TASK_B' | 'TASK_C' | 'TASK_D' | 'TASK_E';
  label: string;
  horizonBars: number;
  bullishProb: number | null;
  bearishProb: number | null;
  expectedLow: number | null;
  expectedHigh: number | null;
  expectedMid: number | null;
  upperBarrierProb: number | null;
  lowerBarrierProb: number | null;
  neitherBarrierProb: number | null;
  gateState: SignalGateState;
  rationale: string;
}

export interface PredictionBundle {
  id: string;
  timestamp: number;
  symbol: string;
  timeframe: Timeframe;
  datasetId: string;
  datasetVersion: string;
  dataStatus: DataSourceStatus;
  isSynthetic: boolean;
  regime: MarketRegime;
  modelAgreement: number; // 0..1
  gateState: SignalGateState;
  gateReasons: string[];
  ensembleVersion: string;
  models: ModelCandidateMetrics[];
  tasks: PredictionTaskResult[];
  calibration: CalibrationReport;
  pressureSnapshot: {
    netPressure: number;
    buying: number;
    selling: number;
    divergence: string;
  };
  inputBarTimestamp: number;
  expectedVolatilityAtr: number;
}

export interface PredictionLogEntry {
  id: string;
  createdAt: string;
  inputBarTimestamp: number;
  symbol: string;
  timeframe: Timeframe;
  modelVersion: string;
  datasetId: string;
  datasetVersion: string;
  isSynthetic: boolean;
  horizonBars: number;
  bullishProb: number;
  bearishProb: number;
  expectedLow: number;
  expectedHigh: number;
  expectedVolatilityAtr: number;
  regime: MarketRegime;
  netPressure: number;
  modelAgreement: number;
  gateState: SignalGateState;
  eventualClose: number | null;
  eventualOutcome: 'UP' | 'DOWN' | 'FLAT' | 'PENDING';
  predictionError: number | null;
  brierContribution: number | null;
  resolvedAt: string | null;
}

export type StrategyId =
  | 'trend_following'
  | 'breakout'
  | 'mean_reversion'
  | 'momentum'
  | 'london_breakout'
  | 'ny_momentum'
  | 'ldn_ny_overlap'
  | 'vol_regime_switch'
  | 'mtf_confirm'
  | 'neural_prediction'
  | 'adaptive_ensemble'
  | 'no_trade_baseline';

export interface BacktestConfig {
  datasetId: string;
  symbol: string;
  timeframe: Timeframe;
  strategyId: StrategyId;
  initialBalance: number;
  riskPerTradePct: number;
  maxLeverage: number;
  spreadPips: number;
  commissionPerLot: number;
  slippagePips: number;
  swapLongPerLot: number;
  swapShortPerLot: number;
  stopLossAtrMult: number;
  takeProfitAtrMult: number;
  startTimestamp?: number;
  endTimestamp?: number;
  strategyParams?: Record<string, number>;
}

export interface BacktestTrade {
  id: number;
  direction: 'LONG' | 'SHORT';
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  lots: number;
  grossPnl: number;
  spreadCost: number;
  commissionCost: number;
  slippageCost: number;
  swapCost: number;
  netPnl: number;
  exitReason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'SIGNAL_EXIT' | 'END_OF_DATA' | 'RISK_STOP';
  holdingBars: number;
  intrabarAmbiguityFlag: boolean;
  regimeAtEntry: MarketRegime;
}

export interface BacktestMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  grossProfit: number;
  grossLoss: number;
  netProfit: number;
  returnPct: number;
  profitFactor: number | null;
  expectedValue: number;
  maxBalanceDrawdownPct: number;
  maxEquityDrawdownPct: number;
  maxBalanceDrawdownAbs: number;
  sharpeRatio: number;
  sortinoRatio: number;
  recoveryFactor: number | null;
  avgHoldingBars: number;
  maxConsecutiveLosses: number;
  finalBalance: number;
  totalSpreadCost: number;
  totalCommissionCost: number;
  totalSlippageCost: number;
  totalSwapCost: number;
  intrabarAmbiguousTrades: number;
}

export interface BacktestResult {
  runId: string;
  createdAt: string;
  config: BacktestConfig;
  datasetVersion: string;
  isSynthetic: boolean;
  dataStatus: DataSourceStatus;
  strategyVersion: string;
  executionDisclosure: string;
  metrics: BacktestMetrics;
  trades: BacktestTrade[];
  equityCurve: Array<{ timestamp: number; balance: number; equity: number; drawdownPct: number }>;
  monthlyPerformance: Array<{ month: string; netPnl: number; trades: number; returnPct: number }>;
  reproducibilityHash: string;
}

export interface WalkForwardFold {
  foldIndex: number;
  trainStart: number;
  trainEnd: number;
  embargoBars: number;
  testStart: number;
  testEnd: number;
  inSampleReturnPct: number;
  outOfSampleReturnPct: number;
  outOfSampleTrades: number;
  outOfSampleWinRate: number;
  outOfSampleMaxDdPct: number;
  outOfSampleSharpe: number;
}

export interface ValidationReport {
  runId: string;
  symbol: string;
  timeframe: Timeframe;
  strategyId: StrategyId;
  datasetId: string;
  isSynthetic: boolean;
  folds: WalkForwardFold[];
  avgOutOfSampleReturnPct: number;
  avgInSampleReturnPct: number;
  overfitGapPct: number;
  parameterStability: Array<{ paramValue: number; netReturnPct: number; profitFactor: number | null; maxDdPct: number }>;
  regimeBreakdown: Array<{ regime: MarketRegime; trades: number; winRate: number; netPnl: number }>;
  monteCarlo: {
    iterations: number;
    p05FinalBalance: number;
    p50FinalBalance: number;
    p95FinalBalance: number;
    p95MaxDrawdownPct: number;
    probLossPct: number;
  };
  bootstrapCi95: {
    meanTradePnlLower: number;
    meanTradePnlUpper: number;
    winRateLower: number;
    winRateUpper: number;
  };
  costSensitivity: Array<{ multiplier: number; netProfit: number; profitFactor: number | null; returnPct: number }>;
  slippageStress: Array<{ slippagePips: number; netProfit: number; returnPct: number }>;
  leakageChecks: Array<{ testName: string; passed: boolean; detail: string }>;
}

export interface RiskConfig {
  riskPerTradePct: number;
  maxDailyLossPct: number;
  maxTotalDrawdownPct: number;
  maxExposureLots: number;
  maxCorrelatedPositions: number;
  maxLeverage: number;
  maxSpreadPipsForex: number;
  maxSpreadPipsGold: number;
  newsBlackoutEnabled: boolean;
  newsBlackoutWindowsUtc: Array<{ label: string; startIso: string; endIso: string }>;
  staleDataMaxAgeSec: number;
  emergencyShutdown: boolean;
  prohibitMartingale: true; // hard-locked invariant
  prohibitUnboundedGrid: true; // hard-locked invariant
  prohibitLotDoublingAfterLoss: true; // hard-locked invariant
}

export interface RiskCheckResult {
  allowed: boolean;
  reasons: string[];
  computedLots: number;
  marginRequired: number;
  projectedExposureLots: number;
}

export interface PaperAccount {
  id: string;
  initialBalance: number;
  balance: number;
  equity: number;
  dailyStartBalance: number;
  dailyPnl: number;
  peakBalance: number;
  totalDrawdownPct: number;
  usedMargin: number;
  freeMargin: number;
  updatedAt: string;
  isolationNotice: string;
}

export interface PaperPosition {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  lots: number;
  entryPrice: number;
  currentPrice: number;
  stopLoss: number;
  takeProfit: number;
  strategyId: StrategyId;
  openedAt: string;
  floatingPnl: number;
  spreadCost: number;
  commissionCost: number;
  slippageCost: number;
  isSyntheticPrice: boolean;
}

export interface PaperTradeHistoryItem {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  lots: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  strategyId: StrategyId;
  openedAt: string;
  closedAt: string;
  grossPnl: number;
  spreadCost: number;
  commissionCost: number;
  slippageCost: number;
  netPnl: number;
  exitReason: string;
  isSyntheticPrice: boolean;
}

export interface AuditCheckResult {
  auditId: string;
  category:
    | 'A. Data integrity'
    | 'B. Timestamp integrity'
    | 'C. Look-ahead bias'
    | 'D. Data leakage'
    | 'E. Strategy implementation'
    | 'F. Prediction calibration'
    | 'G. Backtesting execution'
    | 'H. Risk management'
    | 'I. Paper-trading accuracy'
    | 'J. Database integrity'
    | 'K. API reliability'
    | 'L. UI functionality'
    | 'M. Application security';
  testDate: string;
  softwareVersion: string;
  dataVersion: string;
  testDescription: string;
  actualResult: string;
  expectedResult: string;
  passed: boolean;
  evidence: string;
  severity: 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  remediation: string;
}

export interface AuditReport {
  runId: string;
  executedAt: string;
  softwareVersion: string;
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  checks: AuditCheckResult[];
  productionReady: boolean;
  readinessNote: string;
}
