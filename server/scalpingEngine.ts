/**
 * FOREX EMPIRE 3.0 — Execution-Grade Scalping Strategy Research, Daily Analytics,
 * Multiple-Testing Correction (BH-FDR & Deflated Sharpe) & AI Regime Filter Engine.
 *
 * ZERO fabricated market data. ZERO hindsight signals.
 * All decisions evaluate strictly on completed bar[t-1] and execute on bar[t] open.
 */

import type { InstrumentConfig, OHLCBar, Timeframe } from '../src/shared/types.ts';
import { MARKET_CENTERS, getZonedParts, isMarketCenterOpenAt } from '../src/shared/marketClock.ts';
import { computeAtr, computeEma, computeRsi, classifyRegime } from './features.ts';
import { countRolloverUnits, calcQuoteToUsdFactor } from './backtester.ts';
import { buildCompletedHigherTimeframeSeries, type CompletedHtfSnapshot } from './htfConfirm.ts';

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

export const SCALPING_STRATEGIES: Array<{
  id: ScalpingStrategyId;
  name: string;
  requiresRealVolume: boolean;
  maxHoldingBars: number;
  slAtrMult: number;
  tpAtrMult: number;
  summary: string;
}> = [
  { id: 'A_london_orb', name: 'A. London Opening-Range Breakout', requiresRealVolume: false, maxHoldingBars: 18, slAtrMult: 1.2, tpAtrMult: 2.2, summary: 'Breaks 08:00–08:30 LDN opening range during 08:30–11:30 LDN; skips wide >2.5x ATR ranges.' },
  { id: 'B_ny_momentum', name: 'B. New York Momentum Continuation', requiresRealVolume: false, maxHoldingBars: 14, slAtrMult: 1.3, tpAtrMult: 2.2, summary: '4-bar impulse > 0.8x ATR aligned with EMA9/21 during 08:00–12:00 NY.' },
  { id: 'C_trend_pullback', name: 'C. Trend Pullback Scalping', requiresRealVolume: false, maxHoldingBars: 16, slAtrMult: 1.2, tpAtrMult: 2.0, summary: 'EMA20/50 trend with touch pullback into EMA20 zone and rejection candle confirmation.' },
  { id: 'D_liquidity_sweep', name: 'D. Liquidity Sweep Reversal', requiresRealVolume: false, maxHoldingBars: 12, slAtrMult: 1.1, tpAtrMult: 1.8, summary: 'Wick sweep beyond 20-bar high/low that closes back inside the range.' },
  { id: 'E_vol_contraction', name: 'E. Volatility Contraction Breakout', requiresRealVolume: false, maxHoldingBars: 18, slAtrMult: 1.3, tpAtrMult: 2.4, summary: 'ATR(5)/ATR(20) < 0.65 compression squeeze breaking 12-bar range.' },
  { id: 'F_vwap_reversion', name: 'F. Session VWAP Mean Reversion', requiresRealVolume: true, maxHoldingBars: 12, slAtrMult: 1.2, tpAtrMult: 1.6, summary: 'Fades ±1.8σ distance from volume-weighted session VWAP; disabled when volume is absent.' },
  { id: 'G_mtf_confirm', name: 'G. Multi-Timeframe Trend Confirm', requiresRealVolume: false, maxHoldingBars: 20, slAtrMult: 1.5, tpAtrMult: 2.5, summary: 'Strictly causal completed H1+H4 candle trend confirmation (H4+D1 on H1 base) + EMA9/21 trigger.' },
  { id: 'H_session_adaptive', name: 'H. Session-Dependent Adaptive', requiresRealVolume: false, maxHoldingBars: 16, slAtrMult: 1.3, tpAtrMult: 2.1, summary: 'Routes London ORB (LDN open), Trend Pullback (LDN/NY overlap), Vol Squeeze (other active), flat in dead zone.' },
  { id: 'I_no_trade', name: 'I. No-Trade Baseline', requiresRealVolume: false, maxHoldingBars: 0, slAtrMult: 1.0, tpAtrMult: 1.0, summary: 'Zero-risk benchmark: 0 trades, 0% return, 0% drawdown.' },
];

export type CostScenario = 'normal' | 'pessimistic';

export interface ExecutionConfig {
  scenario: CostScenario;
  initialBalance: number;
  riskPerTradePct: number;
  maxLeverage: number;
  dailyLossLimitPct: number; // e.g. 3.0% stops trading for rest of UTC day
  baseSpreadPips: number;
  commissionPerLot: number;
  slippagePips: number;
  latencyPips: number;
  maxSpreadPipsAllowed: number;
  newsSpreadMultiplier: number;
  asianSpreadMultiplier: number;
  overlapSpreadMultiplier: number;
  swapLongPerLot: number;
  swapShortPerLot: number;
  minLot: number;
  lotStep: number;
  enableCompounding: boolean;
}

export function buildExecutionConfig(
  inst: InstrumentConfig,
  scenario: CostScenario,
  overrides?: Partial<ExecutionConfig>
): ExecutionConfig {
  const isGold = inst.symbol === 'XAUUSD';
  const base: ExecutionConfig =
    scenario === 'normal'
      ? {
          scenario,
          initialBalance: 100000,
          riskPerTradePct: 0.5,
          maxLeverage: 30,
          dailyLossLimitPct: 3.0,
          baseSpreadPips: inst.typicalSpreadPips,
          commissionPerLot: inst.commissionPerLot,
          slippagePips: isGold ? 0.4 : 0.2,
          latencyPips: isGold ? 0.2 : 0.05,
          maxSpreadPipsAllowed: isGold ? 6.0 : 3.0,
          newsSpreadMultiplier: 2.2,
          asianSpreadMultiplier: 1.4,
          overlapSpreadMultiplier: 0.85,
          swapLongPerLot: inst.swapLongPerLot,
          swapShortPerLot: inst.swapShortPerLot,
          minLot: 0.01,
          lotStep: 0.01,
          enableCompounding: true,
        }
      : {
          scenario,
          initialBalance: 100000,
          riskPerTradePct: 0.5,
          maxLeverage: 30,
          dailyLossLimitPct: 3.0,
          baseSpreadPips: inst.typicalSpreadPips * 1.35,
          commissionPerLot: inst.commissionPerLot + 3.0,
          slippagePips: isGold ? 1.2 : 0.6,
          latencyPips: isGold ? 0.5 : 0.2,
          maxSpreadPipsAllowed: isGold ? 8.0 : 4.0,
          newsSpreadMultiplier: 3.5,
          asianSpreadMultiplier: 1.8,
          overlapSpreadMultiplier: 1.0,
          swapLongPerLot: inst.swapLongPerLot * 1.2,
          swapShortPerLot: inst.swapShortPerLot,
          minLot: 0.01,
          lotStep: 0.01,
          enableCompounding: true,
        };
  return { ...base, ...(overrides ?? {}) };
}

export interface ScalpingTrade {
  id: number;
  symbol: string;
  strategyId: ScalpingStrategyId;
  scenario: CostScenario;
  direction: 'LONG' | 'SHORT';
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  lots: number;
  spreadPipsAtEntry: number;
  grossPnl: number;
  spreadCost: number;
  commissionCost: number;
  slippageLatencyCost: number;
  swapCost: number;
  netPnl: number;
  rMultiple: number;
  exitReason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'TIMEOUT' | 'END_OF_DATA';
  holdingBars: number;
  ambiguousIntrabar: boolean;
  sessionBucket: 'ASIAN' | 'LONDON' | 'LDN_NY_OVERLAP' | 'NEW_YORK' | 'OFF_HOURS';
  regimeAtEntry: string;
  isNewsWindow: boolean;
}

export interface DailyPerfMetrics {
  tradingDays: number;
  activeTradeDays: number;
  profitableDays: number;
  losingDays: number;
  noTradeDays: number;
  profitableDayPct: number;
  losingDayPct: number;
  noTradeDayPct: number;
  avgDailyPnl: number;
  medianDailyPnl: number;
  worstDailyLoss: number;
  longestLosingDayStreak: number;
  dailySharpeRatio: number;
  losingMonths: number;
  winningMonths: number;
  worstMonthReturnPct: number;
  monthlyReturns: Array<{ month: string; netPnl: number; returnPct: number; trades: number }>;
}

export interface ScalpingBacktestResult {
  symbol: string;
  timeframe: Timeframe;
  strategyId: ScalpingStrategyId;
  scenario: CostScenario;
  barsCount: number;
  startUtc: string;
  endUtc: string;
  dataSufficiency: 'EXPLORATORY_CANDLE_BASED' | 'INSUFFICIENT_VOLUME_DATA';
  totalTrades: number;
  rejectedSpread: number;
  rejectedMinLot: number;
  rejectedDailyLimit: number;
  rejectedMargin: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  winRateCi95Low: number;
  winRateCi95High: number;
  netProfit: number;
  returnPct: number;
  profitFactor: number | null;
  maxEquityDrawdownPct: number;
  netExpectancyUsd: number;
  netExpectancyR: number;
  meanRCi95Low: number;
  meanRCi95High: number;
  avgTradesPerDay: number;
  totalSpreadCost: number;
  totalCommissionCost: number;
  totalSlippageLatencyCost: number;
  totalSwapCost: number;
  ambiguousIntrabarTrades: number;
  tStat: number;
  rawPValue: number;
  deflatedSharpeProb: number; // adjusted for N trials later
  bhAdjustedQValue: number; // filled during multi-strategy comparison
  riskOfRuin50Pct: number;
  finalBalance: number;
  daily: DailyPerfMetrics;
  bySession: Record<string, { trades: number; winRatePct: number; netPnl: number; expectancyR: number }>;
  byRegime: Record<string, { trades: number; winRatePct: number; netPnl: number; expectancyR: number }>;
  byNewsFlag: {
    news: { trades: number; netPnl: number; expectancyR: number };
    nonNews: { trades: number; netPnl: number; expectancyR: number };
  };
  trades: ScalpingTrade[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normCdf(z: number): number {
  // Abramowitz & Stegun approximation
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

function wilsonCi95(wins: number, total: number): [number, number] {
  if (total === 0) return [0, 0];
  const z = 1.95996;
  const p = wins / total;
  const denom = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) / denom;
  return [Number(Math.max(0, (center - margin) * 100).toFixed(2)), Number(Math.min(100, (center + margin) * 100).toFixed(2))];
}

function utcDayKey(sec: number): string {
  return new Date(sec * 1000).toISOString().slice(0, 10);
}

function isNewsLikeWindowUtc(sec: number): boolean {
  const d = new Date(sec * 1000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const mins = h * 60 + m;
  // Major USD/EUR macro release windows: 12:25–14:00 UTC (NFP/CPI/Retail) and 17:55–19:15 UTC (FOMC)
  return (mins >= 12 * 60 + 25 && mins <= 14 * 60) || (mins >= 17 * 60 + 55 && mins <= 19 * 60 + 15);
}

const sessionBucketCache = new Map<number, ScalpingTrade['sessionBucket']>();
const ldnPartsCache = new Map<number, ReturnType<typeof getZonedParts>>();
const nyOpenCache = new Map<number, { open: boolean; hour: number }>();

function getLdnPartsCached(sec: number) {
  const mk = Math.floor(sec / 60);
  let v = ldnPartsCache.get(mk);
  if (!v) {
    v = getZonedParts(new Date(sec * 1000), MARKET_CENTERS[2].timeZone);
    if (ldnPartsCache.size > 150000) ldnPartsCache.clear();
    ldnPartsCache.set(mk, v);
  }
  return v;
}

function getNyStateCached(sec: number) {
  const mk = Math.floor(sec / 60);
  let v = nyOpenCache.get(mk);
  if (!v) {
    const dt = new Date(sec * 1000);
    const open = isMarketCenterOpenAt(MARKET_CENTERS[3], dt);
    const p = getZonedParts(dt, MARKET_CENTERS[3].timeZone);
    v = { open, hour: p.hour };
    if (nyOpenCache.size > 150000) nyOpenCache.clear();
    nyOpenCache.set(mk, v);
  }
  return v;
}

function getSessionBucket(sec: number): ScalpingTrade['sessionBucket'] {
  const mk = Math.floor(sec / 60);
  const hit = sessionBucketCache.get(mk);
  if (hit) return hit;
  const dt = new Date(sec * 1000);
  const ldn = isMarketCenterOpenAt(MARKET_CENTERS[2], dt);
  const ny = isMarketCenterOpenAt(MARKET_CENTERS[3], dt);
  let res: ScalpingTrade['sessionBucket'];
  if (ldn && ny) res = 'LDN_NY_OVERLAP';
  else if (ldn) res = 'LONDON';
  else if (ny) res = 'NEW_YORK';
  else if (isMarketCenterOpenAt(MARKET_CENTERS[0], dt) || isMarketCenterOpenAt(MARKET_CENTERS[1], dt)) res = 'ASIAN';
  else res = 'OFF_HOURS';
  if (sessionBucketCache.size > 150000) sessionBucketCache.clear();
  sessionBucketCache.set(mk, res);
  return res;
}

function computeEffectiveSpreadPips(cfg: ExecutionConfig, sec: number): { spreadPips: number; isNews: boolean; bucket: ScalpingTrade['sessionBucket'] } {
  const isNews = isNewsLikeWindowUtc(sec);
  const bucket = getSessionBucket(sec);
  let mult = 1.0;
  if (bucket === 'LDN_NY_OVERLAP') mult = cfg.overlapSpreadMultiplier;
  else if (bucket === 'ASIAN' || bucket === 'OFF_HOURS') mult = cfg.asianSpreadMultiplier;
  if (isNews) mult = Math.max(mult, cfg.newsSpreadMultiplier);
  return { spreadPips: cfg.baseSpreadPips * mult, isNews, bucket };
}

interface PrecomputedIndicators {
  ema9: number[];
  ema20: number[];
  ema21: number[];
  ema50: number[];
  ema200: number[];
  atr5: number[];
  atr14: number[];
  atr20: number[];
  rsi14: number[];
  vwap: number[];
  vwapStd: number[];
  hasRealVolume: boolean;
  londonOrb: Map<string, { high: number; low: number; ready: boolean }>;
  htfSeries: CompletedHtfSnapshot[];
}

function precomputeIndicators(bars: OHLCBar[], timeframe: Timeframe): PrecomputedIndicators {
  const closes = bars.map((b) => b.close);
  const ema9 = computeEma(closes, 9);
  const ema20 = computeEma(closes, 20);
  const ema21 = computeEma(closes, 21);
  const ema50 = computeEma(closes, 50);
  const ema200 = computeEma(closes, 200);
  const atr5 = computeAtr(bars, 5);
  const atr14 = computeAtr(bars, 14);
  const atr20 = computeAtr(bars, 20);
  const rsi14 = computeRsi(closes, 14);

  const nonZeroVol = bars.filter((b) => b.tickVolume > 0).length;
  const hasRealVolume = nonZeroVol / Math.max(1, bars.length) >= 0.5;

  // Strictly causal session VWAP & London ORB built bar-by-bar
  const vwap = new Array<number>(bars.length).fill(0);
  const vwapStd = new Array<number>(bars.length).fill(0);
  let curDay = '';
  let sumPv = 0;
  let sumV = 0;
  let sumP2v = 0;

  for (let i = 0; i < bars.length; i++) {
    const dk = utcDayKey(bars[i].timestamp);
    if (dk !== curDay) {
      curDay = dk;
      sumPv = 0;
      sumV = 0;
      sumP2v = 0;
    }
    const typ = (bars[i].high + bars[i].low + bars[i].close) / 3;
    const v = Math.max(0, bars[i].tickVolume);
    sumPv += typ * v;
    sumP2v += typ * typ * v;
    sumV += v;
    if (sumV > 0) {
      const m = sumPv / sumV;
      vwap[i] = m;
      vwapStd[i] = Math.sqrt(Math.max(0, sumP2v / sumV - m * m));
    } else {
      vwap[i] = typ;
      vwapStd[i] = 0;
    }
  }

  // Genuine strictly causal completed higher-timeframe (H1/H4 or H4/D1) candle series
  const htfSeries = buildCompletedHigherTimeframeSeries(bars, timeframe);
  return { ema9, ema20, ema21, ema50, ema200, atr5, atr14, atr20, rsi14, vwap, vwapStd, hasRealVolume, londonOrb: new Map(), htfSeries };
}

function getCausalLondonOpeningRange(bars: OHLCBar[], i: number): { high: number; low: number; valid: boolean } {
  const b = bars[i];
  const p = getLdnPartsCached(b.timestamp);
  const mins = p.hour * 60 + p.minute;
  // Must be after 08:30 LDN and before 11:30 LDN
  if (p.weekdayIndex === 0 || p.weekdayIndex === 6 || mins < 8 * 60 + 30 || mins > 11 * 60 + 30) {
    return { high: 0, low: 0, valid: false };
  }
  const dayKey = `${p.year}-${p.month}-${p.day}`;
  let high = -Infinity;
  let low = Infinity;
  let found = 0;
  for (let j = i - 1; j >= Math.max(0, i - 45); j--) {
    const pj = getLdnPartsCached(bars[j].timestamp);
    if (`${pj.year}-${pj.month}-${pj.day}` !== dayKey) break;
    const mj = pj.hour * 60 + pj.minute;
    if (mj >= 8 * 60 && mj < 8 * 60 + 30) {
      if (bars[j].high > high) high = bars[j].high;
      if (bars[j].low < low) low = bars[j].low;
      found++;
    }
    // For H1 bars where no 08:00-08:30 sub-bar exists, use exact 08:00 bar as opening range
    if (found === 0 && mj === 8 * 60) {
      high = bars[j].high;
      low = bars[j].low;
      found = 1;
    }
  }
  if (found === 0 || !Number.isFinite(high) || !Number.isFinite(low) || high <= low) {
    return { high: 0, low: 0, valid: false };
  }
  return { high, low, valid: true };
}

function scalpingSignalAt(
  i: number,
  bars: OHLCBar[],
  ind: PrecomputedIndicators,
  strategyId: ScalpingStrategyId,
  timeframe: Timeframe
): 'LONG' | 'SHORT' | 'FLAT' {
  if (strategyId === 'I_no_trade' || i < 205) return 'FLAT';
  const b = bars[i];
  const prev = bars[i - 1];
  const atr = ind.atr14[i];
  if (!Number.isFinite(atr) || atr <= 0) return 'FLAT';

  const evalOrb = (): 'LONG' | 'SHORT' | 'FLAT' => {
    const orb = getCausalLondonOpeningRange(bars, i);
    if (!orb.valid) return 'FLAT';
    const rng = orb.high - orb.low;
    if (rng > atr * 2.5) return 'FLAT'; // Invalidation: over-extended opening range
    if (b.close > orb.high && prev.close <= orb.high) return 'LONG';
    if (b.close < orb.low && prev.close >= orb.low) return 'SHORT';
    return 'FLAT';
  };

  const evalNyMom = (): 'LONG' | 'SHORT' | 'FLAT' => {
    const nyState = getNyStateCached(b.timestamp);
    if (!nyState.open || nyState.hour < 8 || nyState.hour > 12) return 'FLAT';
    const impulse = b.close - bars[i - 4].close;
    const body = Math.abs(b.close - b.open);
    if (impulse > atr * 0.8 && ind.ema9[i] > ind.ema21[i] && b.close > b.open && body > atr * 0.25) return 'LONG';
    if (impulse < -atr * 0.8 && ind.ema9[i] < ind.ema21[i] && b.close < b.open && body > atr * 0.25) return 'SHORT';
    return 'FLAT';
  };

  const evalPullback = (): 'LONG' | 'SHORT' | 'FLAT' => {
    const up = ind.ema20[i] > ind.ema50[i] && b.close > ind.ema50[i];
    const dn = ind.ema20[i] < ind.ema50[i] && b.close < ind.ema50[i];
    if (up && prev.low <= ind.ema20[i - 1] * 1.0004 && b.close > ind.ema20[i] && b.close > prev.high) return 'LONG';
    if (dn && prev.high >= ind.ema20[i - 1] * 0.9996 && b.close < ind.ema20[i] && b.close < prev.low) return 'SHORT';
    return 'FLAT';
  };

  const evalSweep = (): 'LONG' | 'SHORT' | 'FLAT' => {
    let hi20 = -Infinity;
    let lo20 = Infinity;
    for (let j = i - 20; j < i; j++) {
      if (bars[j].high > hi20) hi20 = bars[j].high;
      if (bars[j].low < lo20) lo20 = bars[j].low;
    }
    const sweptHigh = b.high > hi20 && b.close < hi20 && b.close < b.open;
    const sweptLow = b.low < lo20 && b.close > lo20 && b.close > b.open;
    if (sweptHigh) return 'SHORT';
    if (sweptLow) return 'LONG';
    return 'FLAT';
  };

  const evalVolContraction = (): 'LONG' | 'SHORT' | 'FLAT' => {
    const ratio = ind.atr20[i] > 0 ? ind.atr5[i] / ind.atr20[i] : 1;
    const prevRatio = ind.atr20[i - 1] > 0 ? ind.atr5[i - 1] / ind.atr20[i - 1] : 1;
    if (prevRatio >= 0.65 && ratio >= 0.65) return 'FLAT';
    let hi12 = -Infinity;
    let lo12 = Infinity;
    for (let j = i - 12; j < i; j++) {
      if (bars[j].high > hi12) hi12 = bars[j].high;
      if (bars[j].low < lo12) lo12 = bars[j].low;
    }
    if (b.close > hi12) return 'LONG';
    if (b.close < lo12) return 'SHORT';
    return 'FLAT';
  };

  const evalVwap = (): 'LONG' | 'SHORT' | 'FLAT' => {
    if (!ind.hasRealVolume || ind.vwapStd[i] <= 0) return 'FLAT';
    const z = (b.close - ind.vwap[i]) / ind.vwapStd[i];
    if (z <= -1.8 && b.close > b.open && ind.rsi14[i] < 40) return 'LONG';
    if (z >= 1.8 && b.close < b.open && ind.rsi14[i] > 60) return 'SHORT';
    return 'FLAT';
  };

  const evalMtf = (): 'LONG' | 'SHORT' | 'FLAT' => {
    // Genuine completed higher-timeframe candle confirmation (H1+H4 for intraday, H4+D1 for H1)
    const htf = ind.htfSeries[i];
    if (!htf || htf.bias === 0) return 'FLAT';
    const crossUp = ind.ema9[i - 1] <= ind.ema21[i - 1] && ind.ema9[i] > ind.ema21[i];
    const crossDn = ind.ema9[i - 1] >= ind.ema21[i - 1] && ind.ema9[i] < ind.ema21[i];
    if (htf.bias === 1 && crossUp) return 'LONG';
    if (htf.bias === -1 && crossDn) return 'SHORT';
    return 'FLAT';
  };

  switch (strategyId) {
    case 'A_london_orb':
      return evalOrb();
    case 'B_ny_momentum':
      return evalNyMom();
    case 'C_trend_pullback':
      return evalPullback();
    case 'D_liquidity_sweep':
      return evalSweep();
    case 'E_vol_contraction':
      return evalVolContraction();
    case 'F_vwap_reversion':
      return evalVwap();
    case 'G_mtf_confirm':
      return evalMtf();
    case 'H_session_adaptive': {
      const bucket = getSessionBucket(b.timestamp);
      if (bucket === 'OFF_HOURS' || bucket === 'ASIAN') return 'FLAT';
      if (bucket === 'LONDON') return evalOrb();
      if (bucket === 'LDN_NY_OVERLAP') return evalPullback();
      return timeframe === 'H1' ? evalMtf() : evalVolContraction();
    }
    default:
      return 'FLAT';
  }
}

export function runScalpingBacktest(
  bars: OHLCBar[],
  inst: InstrumentConfig,
  timeframe: Timeframe,
  strategyId: ScalpingStrategyId,
  cfg: ExecutionConfig,
  signalFilter?: (barIdx: number) => boolean
): ScalpingBacktestResult {
  const meta = SCALPING_STRATEGIES.find((s) => s.id === strategyId)!;
  const ind = precomputeIndicators(bars, timeframe);

  const allDayKeys: string[] = [];
  const daySeen = new Set<string>();
  for (let i = 205; i < bars.length; i++) {
    const dk = utcDayKey(bars[i].timestamp);
    if (!daySeen.has(dk)) {
      daySeen.add(dk);
      allDayKeys.push(dk);
    }
  }

  const insufficientVol = meta.requiresRealVolume && !ind.hasRealVolume;

  let balance = cfg.initialBalance;
  let peakEquity = balance;
  let maxEqDdPct = 0;
  let rejectedSpread = 0;
  let rejectedMinLot = 0;
  let rejectedDailyLimit = 0;
  let rejectedMargin = 0;

  let curDay = '';
  let dayStartBal = balance;
  let dayRealizedPnl = 0;
  let dayHalted = false;
  const dailyPnlMap = new Map<string, number>();

  const trades: ScalpingTrade[] = [];
  let tradeId = 0;

  let openPos: {
    id: number;
    direction: 'LONG' | 'SHORT';
    entryIdx: number;
    entryTime: number;
    entryMid: number;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    lots: number;
    riskUsd: number;
    spreadPipsAtEntry: number;
    entrySpreadCost: number;
    entrySlipLatCost: number;
    commCost: number;
    sessionBucket: ScalpingTrade['sessionBucket'];
    regimeAtEntry: string;
    isNewsWindow: boolean;
  } | null = null;

  const pipSize = inst.pipSize;
  const contractSize = inst.contractSize;
  const slippagePrice = Math.max(0, cfg.slippagePips + cfg.latencyPips) * pipSize;

  const closePos = (bar: OHLCBar, barIdx: number, exitPrice: number, exitMid: number, reason: ScalpingTrade['exitReason'], ambiguous: boolean, exitHalfSpread: number) => {
    if (!openPos) return;
    const conv = calcQuoteToUsdFactor(inst, exitPrice);
    const dir = openPos.direction === 'LONG' ? 1 : -1;
    const midGross = dir * (exitMid - openPos.entryMid) * openPos.lots * contractSize * conv;
    const filledGross = dir * (exitPrice - openPos.entryPrice) * openPos.lots * contractSize * conv;
    const exitSpreadCost = exitHalfSpread * openPos.lots * contractSize * conv;
    const exitSlipLatCost = slippagePrice * openPos.lots * contractSize * conv;
    const rollUnits = countRolloverUnits(openPos.entryTime, bar.timestamp);
    const swapRate = openPos.direction === 'LONG' ? cfg.swapLongPerLot : cfg.swapShortPerLot;
    const swapCost = Number((rollUnits * -swapRate * openPos.lots).toFixed(2));
    const netPnl = filledGross - openPos.commCost - swapCost;
    const rMult = openPos.riskUsd > 0 ? netPnl / openPos.riskUsd : 0;

    balance += netPnl;
    dayRealizedPnl += netPnl;
    const exitDay = utcDayKey(bar.timestamp);
    dailyPnlMap.set(exitDay, (dailyPnlMap.get(exitDay) ?? 0) + netPnl);

    if (dayStartBal > 0 && -dayRealizedPnl >= dayStartBal * (cfg.dailyLossLimitPct / 100)) {
      dayHalted = true;
    }

    trades.push({
      id: openPos.id,
      symbol: inst.symbol,
      strategyId,
      scenario: cfg.scenario,
      direction: openPos.direction,
      entryTime: openPos.entryTime,
      exitTime: bar.timestamp,
      entryPrice: Number(openPos.entryPrice.toFixed(inst.digits)),
      exitPrice: Number(exitPrice.toFixed(inst.digits)),
      stopLoss: Number(openPos.stopLoss.toFixed(inst.digits)),
      takeProfit: Number(openPos.takeProfit.toFixed(inst.digits)),
      lots: openPos.lots,
      spreadPipsAtEntry: Number(openPos.spreadPipsAtEntry.toFixed(2)),
      grossPnl: Number(midGross.toFixed(2)),
      spreadCost: Number((openPos.entrySpreadCost + exitSpreadCost).toFixed(2)),
      commissionCost: Number(openPos.commCost.toFixed(2)),
      slippageLatencyCost: Number((openPos.entrySlipLatCost + exitSlipLatCost).toFixed(2)),
      swapCost,
      netPnl: Number(netPnl.toFixed(2)),
      rMultiple: Number(Math.max(-10, Math.min(10, rMult)).toFixed(4)),
      exitReason: reason,
      holdingBars: barIdx - openPos.entryIdx,
      ambiguousIntrabar: ambiguous,
      sessionBucket: openPos.sessionBucket,
      regimeAtEntry: openPos.regimeAtEntry,
      isNewsWindow: openPos.isNewsWindow,
    });
    openPos = null;
  };

  const checkExit = (bar: OHLCBar, barIdx: number, halfSpread: number) => {
    if (!openPos) return;
    if (openPos.direction === 'LONG') {
      const hitSl = bar.low - halfSpread <= openPos.stopLoss;
      const hitTp = bar.high - halfSpread >= openPos.takeProfit;
      if (hitSl && hitTp) {
        closePos(bar, barIdx, openPos.stopLoss - slippagePrice, openPos.stopLoss + halfSpread, 'STOP_LOSS', true, halfSpread);
      } else if (hitSl) {
        const base = Math.min(openPos.stopLoss, bar.open - halfSpread); // realistic SL gap fill
        closePos(bar, barIdx, base - slippagePrice, base + halfSpread, 'STOP_LOSS', false, halfSpread);
      } else if (hitTp) {
        closePos(bar, barIdx, openPos.takeProfit - slippagePrice, openPos.takeProfit + halfSpread, 'TAKE_PROFIT', false, halfSpread);
      }
    } else {
      const hitSl = bar.high + halfSpread >= openPos.stopLoss;
      const hitTp = bar.low + halfSpread <= openPos.takeProfit;
      if (hitSl && hitTp) {
        closePos(bar, barIdx, openPos.stopLoss + slippagePrice, openPos.stopLoss - halfSpread, 'STOP_LOSS', true, halfSpread);
      } else if (hitSl) {
        const base = Math.max(openPos.stopLoss, bar.open + halfSpread);
        closePos(bar, barIdx, base + slippagePrice, base - halfSpread, 'STOP_LOSS', false, halfSpread);
      } else if (hitTp) {
        closePos(bar, barIdx, openPos.takeProfit + slippagePrice, openPos.takeProfit - halfSpread, 'TAKE_PROFIT', false, halfSpread);
      }
    }

    if (openPos && meta.maxHoldingBars > 0 && barIdx - openPos.entryIdx >= meta.maxHoldingBars) {
      const ex = openPos.direction === 'LONG' ? bar.close - halfSpread - slippagePrice : bar.close + halfSpread + slippagePrice;
      closePos(bar, barIdx, ex, bar.close, 'TIMEOUT', false, halfSpread);
    } else if (openPos && barIdx === bars.length - 1) {
      const ex = openPos.direction === 'LONG' ? bar.close - halfSpread - slippagePrice : bar.close + halfSpread + slippagePrice;
      closePos(bar, barIdx, ex, bar.close, 'END_OF_DATA', false, halfSpread);
    }
  };

  if (!insufficientVol && strategyId !== 'I_no_trade' && bars.length > 210) {
    for (let i = 206; i < bars.length; i++) {
      const bar = bars[i];
      const dk = utcDayKey(bar.timestamp);
      if (dk !== curDay) {
        curDay = dk;
        dayStartBal = balance;
        dayRealizedPnl = 0;
        dayHalted = false;
      }

      const eff = computeEffectiveSpreadPips(cfg, bar.timestamp);
      const halfSpread = (eff.spreadPips * pipSize) / 2;

      if (openPos) {
        checkExit(bar, i, halfSpread);
      }

      if (!openPos && i < bars.length - 1 && balance > 0) {
        const sig = scalpingSignalAt(i - 1, bars, ind, strategyId, timeframe);
        if (sig !== 'FLAT' && (!signalFilter || signalFilter(i - 1))) {
          if (dayHalted) {
            rejectedDailyLimit++;
          } else if (eff.spreadPips > cfg.maxSpreadPipsAllowed) {
            rejectedSpread++;
          } else {
            const atrPrev = Math.max(pipSize * 4, ind.atr14[i - 1]);
            const stopDist = Math.max(pipSize * 4, atrPrev * meta.slAtrMult);
            const tpDist = Math.max(pipSize * 6, atrPrev * meta.tpAtrMult);
            const sizingBase = cfg.enableCompounding ? balance : Math.min(balance, cfg.initialBalance);
            const riskUsd = sizingBase * (cfg.riskPerTradePct / 100);
            const conv = calcQuoteToUsdFactor(inst, bar.open);
            const perLotValue = contractSize * conv;
            const rawLots = riskUsd / Math.max(1e-6, stopDist * perLotValue);
            const maxMarginLots = (balance * cfg.maxLeverage * 0.9) / Math.max(1e-6, bar.open * perLotValue);
            const floored = Math.floor(Math.min(rawLots, maxMarginLots) / cfg.lotStep) * cfg.lotStep;
            const lots = Number(floored.toFixed(2));

            if (rawLots < cfg.minLot) {
              rejectedMinLot++;
            } else if (maxMarginLots < cfg.minLot || lots < cfg.minLot) {
              rejectedMargin++;
            } else {
              const entryPrice = sig === 'LONG' ? bar.open + halfSpread + slippagePrice : bar.open - halfSpread - slippagePrice;
              const sl = sig === 'LONG' ? entryPrice - stopDist : entryPrice + stopDist;
              const tp = sig === 'LONG' ? entryPrice + tpDist : entryPrice - tpDist;
              const actualRiskUsd = lots * stopDist * perLotValue;
              tradeId++;
              openPos = {
                id: tradeId,
                direction: sig,
                entryIdx: i,
                entryTime: bar.timestamp,
                entryMid: bar.open,
                entryPrice,
                stopLoss: sl,
                takeProfit: tp,
                lots,
                riskUsd: actualRiskUsd > 0 ? actualRiskUsd : riskUsd,
                spreadPipsAtEntry: eff.spreadPips,
                entrySpreadCost: halfSpread * lots * contractSize * conv,
                entrySlipLatCost: slippagePrice * lots * contractSize * conv,
                commCost: cfg.commissionPerLot * lots,
                sessionBucket: eff.bucket,
                regimeAtEntry: classifyRegime(ind.ema9[i - 1], ind.ema50[i - 1], ind.atr14[i - 1], ind.atr20[Math.max(0, i - 14)], bars[i - 1].close),
                isNewsWindow: eff.isNews,
              };
              checkExit(bar, i, halfSpread);
            }
          }
        }
      }

      // Mark-to-market liquidation equity (includes incurred commission & accrued rollover swap)
      let floating = 0;
      if (openPos) {
        const mark = openPos.direction === 'LONG' ? bar.close - halfSpread - slippagePrice : bar.close + halfSpread + slippagePrice;
        const diff = openPos.direction === 'LONG' ? mark - openPos.entryPrice : openPos.entryPrice - mark;
        const accruedRoll = countRolloverUnits(openPos.entryTime, bar.timestamp);
        const swapRate = openPos.direction === 'LONG' ? cfg.swapLongPerLot : cfg.swapShortPerLot;
        const accruedSwap = accruedRoll * -swapRate * openPos.lots;
        floating = diff * openPos.lots * contractSize * calcQuoteToUsdFactor(inst, mark) - openPos.commCost - accruedSwap;
      }
      const eq = balance + floating;
      if (eq > peakEquity) peakEquity = eq;
      const dd = peakEquity > 0 ? ((peakEquity - eq) / peakEquity) * 100 : 0;
      if (dd > maxEqDdPct) maxEqDdPct = dd;
    }
  }

  // Daily performance analytics (ALL trading days in sample, incl. zero-trade days)
  const dayPnls = allDayKeys.map((dk) => dailyPnlMap.get(dk) ?? 0);
  const tradeDaySet = new Set(trades.map((t) => utcDayKey(t.exitTime)));
  let profitableDays = 0;
  let losingDays = 0;
  let noTradeDays = 0;
  let curLoseStreak = 0;
  let longestLosingDayStreak = 0;
  for (let idx = 0; idx < allDayKeys.length; idx++) {
    const dk = allDayKeys[idx];
    const p = dayPnls[idx];
    if (!tradeDaySet.has(dk)) {
      noTradeDays++;
      curLoseStreak = 0;
    } else if (p > 0) {
      profitableDays++;
      curLoseStreak = 0;
    } else {
      losingDays++;
      curLoseStreak++;
      if (curLoseStreak > longestLosingDayStreak) longestLosingDayStreak = curLoseStreak;
    }
  }
  const tradingDays = Math.max(1, allDayKeys.length);
  const sortedDayPnls = [...dayPnls].sort((a, b) => a - b);
  const avgDailyPnl = dayPnls.reduce((a, b) => a + b, 0) / tradingDays;
  const medianDailyPnl = sortedDayPnls[Math.floor(sortedDayPnls.length / 2)] ?? 0;
  const worstDailyLoss = sortedDayPnls[0] ?? 0;
  const dayRets = dayPnls.map((p) => p / cfg.initialBalance);
  const meanDr = dayRets.reduce((a, b) => a + b, 0) / Math.max(1, dayRets.length);
  const stdDr = dayRets.length > 1 ? Math.sqrt(dayRets.reduce((a, b) => a + (b - meanDr) ** 2, 0) / (dayRets.length - 1)) : 0;
  const dailySharpeRatio = dayRets.length >= 20 && stdDr > 1e-6 ? Math.max(-20, Math.min(20, (meanDr / stdDr) * Math.sqrt(252))) : 0;

  // Monthly breakdown
  const monthMap = new Map<string, { pnl: number; trades: number }>();
  for (const t of trades) {
    const m = utcDayKey(t.exitTime).slice(0, 7);
    const cur = monthMap.get(m) ?? { pnl: 0, trades: 0 };
    cur.pnl += t.netPnl;
    cur.trades++;
    monthMap.set(m, cur);
  }
  const monthlyReturns = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({
      month,
      netPnl: Number(v.pnl.toFixed(2)),
      returnPct: Number(((v.pnl / cfg.initialBalance) * 100).toFixed(2)),
      trades: v.trades,
    }));
  const losingMonths = monthlyReturns.filter((m) => m.netPnl < 0).length;
  const winningMonths = monthlyReturns.filter((m) => m.netPnl > 0).length;
  const worstMonthReturnPct = monthlyReturns.length > 0 ? Math.min(...monthlyReturns.map((m) => m.returnPct)) : 0;

  // Trade statistics, t-stat, p-value, bootstrap 95% CI, and risk of ruin
  const wins = trades.filter((t) => t.netPnl > 0);
  const losses = trades.filter((t) => t.netPnl <= 0);
  const grossProfit = wins.reduce((a, b) => a + b.netPnl, 0);
  const grossLoss = Math.abs(losses.reduce((a, b) => a + b.netPnl, 0));
  const netProfit = balance - cfg.initialBalance;
  const [wrLow, wrHigh] = wilsonCi95(wins.length, trades.length);

  const rs = trades.map((t) => t.rMultiple);
  const meanR = rs.length > 0 ? rs.reduce((a, b) => a + b, 0) / rs.length : 0;
  const stdR = rs.length > 1 ? Math.sqrt(rs.reduce((a, b) => a + (b - meanR) ** 2, 0) / (rs.length - 1)) : 0;
  const tStat = rs.length >= 10 && stdR > 1e-6 ? meanR / (stdR / Math.sqrt(rs.length)) : 0;
  const rawPValue = rs.length >= 10 && stdR > 1e-6 ? 2 * (1 - normCdf(Math.abs(tStat))) : 1.0;

  // Deterministic 500-resample bootstrap CI for mean R and risk of ruin (50% DD)
  const rng = mulberry32(42 + strategyId.length * 13);
  let meanRCiLow = 0;
  let meanRCiHigh = 0;
  let ruinCount = 0;
  if (rs.length >= 10) {
    const bootMeans: number[] = [];
    const horizonTrades = Math.min(250, Math.max(50, rs.length));
    const ruinLevel = cfg.initialBalance * 0.5;
    const riskFrac = cfg.riskPerTradePct / 100;
    for (let b = 0; b < 500; b++) {
      let sum = 0;
      let simBal = cfg.initialBalance;
      let hitRuin = false;
      for (let k = 0; k < rs.length; k++) {
        sum += rs[Math.floor(rng() * rs.length)];
      }
      bootMeans.push(sum / rs.length);
      for (let k = 0; k < horizonTrades; k++) {
        simBal += simBal * riskFrac * rs[Math.floor(rng() * rs.length)];
        if (simBal <= ruinLevel) {
          hitRuin = true;
          break;
        }
      }
      if (hitRuin) ruinCount++;
    }
    bootMeans.sort((a, b) => a - b);
    meanRCiLow = bootMeans[Math.floor(bootMeans.length * 0.025)] ?? 0;
    meanRCiHigh = bootMeans[Math.floor(bootMeans.length * 0.975)] ?? 0;
  }

  // Breakdowns by session, regime, news window
  const groupStats = (keyFn: (t: ScalpingTrade) => string) => {
    const m = new Map<string, ScalpingTrade[]>();
    for (const t of trades) {
      const k = keyFn(t);
      const arr = m.get(k) ?? [];
      arr.push(t);
      m.set(k, arr);
    }
    const out: Record<string, { trades: number; winRatePct: number; netPnl: number; expectancyR: number }> = {};
    for (const [k, arr] of m.entries()) {
      const w = arr.filter((x) => x.netPnl > 0).length;
      out[k] = {
        trades: arr.length,
        winRatePct: Number(((w / arr.length) * 100).toFixed(1)),
        netPnl: Number(arr.reduce((a, b) => a + b.netPnl, 0).toFixed(2)),
        expectancyR: Number((arr.reduce((a, b) => a + b.rMultiple, 0) / arr.length).toFixed(3)),
      };
    }
    return out;
  };

  const newsTrades = trades.filter((t) => t.isNewsWindow);
  const nonNewsTrades = trades.filter((t) => !t.isNewsWindow);

  return {
    symbol: inst.symbol,
    timeframe,
    strategyId,
    scenario: cfg.scenario,
    barsCount: bars.length,
    startUtc: bars.length > 0 ? new Date(bars[0].timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ') : '',
    endUtc: bars.length > 0 ? new Date(bars[bars.length - 1].timestamp * 1000).toISOString().slice(0, 16).replace('T', ' ') : '',
    dataSufficiency: insufficientVol ? 'INSUFFICIENT_VOLUME_DATA' : 'EXPLORATORY_CANDLE_BASED',
    totalTrades: trades.length,
    rejectedSpread,
    rejectedMinLot,
    rejectedDailyLimit,
    rejectedMargin,
    winningTrades: wins.length,
    losingTrades: losses.length,
    winRatePct: trades.length > 0 ? Number(((wins.length / trades.length) * 100).toFixed(2)) : 0,
    winRateCi95Low: wrLow,
    winRateCi95High: wrHigh,
    netProfit: Number(netProfit.toFixed(2)),
    returnPct: Number(((netProfit / cfg.initialBalance) * 100).toFixed(2)),
    profitFactor: grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(3)) : null,
    maxEquityDrawdownPct: Number(maxEqDdPct.toFixed(2)),
    netExpectancyUsd: trades.length > 0 ? Number((netProfit / trades.length).toFixed(2)) : 0,
    netExpectancyR: Number(meanR.toFixed(4)),
    meanRCi95Low: Number(meanRCiLow.toFixed(4)),
    meanRCi95High: Number(meanRCiHigh.toFixed(4)),
    avgTradesPerDay: Number((trades.length / tradingDays).toFixed(2)),
    totalSpreadCost: Number(trades.reduce((a, b) => a + b.spreadCost, 0).toFixed(2)),
    totalCommissionCost: Number(trades.reduce((a, b) => a + b.commissionCost, 0).toFixed(2)),
    totalSlippageLatencyCost: Number(trades.reduce((a, b) => a + b.slippageLatencyCost, 0).toFixed(2)),
    totalSwapCost: Number(trades.reduce((a, b) => a + b.swapCost, 0).toFixed(2)),
    ambiguousIntrabarTrades: trades.filter((t) => t.ambiguousIntrabar).length,
    tStat: Number(tStat.toFixed(3)),
    rawPValue: Number(rawPValue.toFixed(4)),
    deflatedSharpeProb: 0,
    bhAdjustedQValue: 1,
    riskOfRuin50Pct: rs.length >= 10 ? Number(((ruinCount / 500) * 100).toFixed(1)) : 0,
    finalBalance: Number(balance.toFixed(2)),
    daily: {
      tradingDays,
      activeTradeDays: tradeDaySet.size,
      profitableDays,
      losingDays,
      noTradeDays,
      profitableDayPct: Number(((profitableDays / tradingDays) * 100).toFixed(1)),
      losingDayPct: Number(((losingDays / tradingDays) * 100).toFixed(1)),
      noTradeDayPct: Number(((noTradeDays / tradingDays) * 100).toFixed(1)),
      avgDailyPnl: Number(avgDailyPnl.toFixed(2)),
      medianDailyPnl: Number(medianDailyPnl.toFixed(2)),
      worstDailyLoss: Number(worstDailyLoss.toFixed(2)),
      longestLosingDayStreak,
      dailySharpeRatio: Number(dailySharpeRatio.toFixed(3)),
      losingMonths,
      winningMonths,
      worstMonthReturnPct: Number(worstMonthReturnPct.toFixed(2)),
      monthlyReturns,
    },
    bySession: groupStats((t) => t.sessionBucket),
    byRegime: groupStats((t) => t.regimeAtEntry),
    byNewsFlag: {
      news: {
        trades: newsTrades.length,
        netPnl: Number(newsTrades.reduce((a, b) => a + b.netPnl, 0).toFixed(2)),
        expectancyR: newsTrades.length > 0 ? Number((newsTrades.reduce((a, b) => a + b.rMultiple, 0) / newsTrades.length).toFixed(3)) : 0,
      },
      nonNews: {
        trades: nonNewsTrades.length,
        netPnl: Number(nonNewsTrades.reduce((a, b) => a + b.netPnl, 0).toFixed(2)),
        expectancyR: nonNewsTrades.length > 0 ? Number((nonNewsTrades.reduce((a, b) => a + b.rMultiple, 0) / nonNewsTrades.length).toFixed(3)) : 0,
      },
    },
    trades,
  };
}

/**
 * Applies Benjamini-Hochberg FDR multiple-testing adjustment & Deflated Sharpe Ratio proxy
 * across all tested strategies/instruments to guard against data-snooping / winner's curse.
 */
export function applyMultipleTestingCorrections(results: ScalpingBacktestResult[]): void {
  const m = results.length;
  if (m === 0) return;

  // BH-FDR q-values
  const indexed = results.map((r, i) => ({ i, p: r.rawPValue })).sort((a, b) => a.p - b.p);
  const qVals = new Array<number>(m).fill(1);
  let minSoFar = 1;
  for (let rank = m; rank >= 1; rank--) {
    const item = indexed[rank - 1];
    const adj = Math.min(1, (item.p * m) / rank);
    minSoFar = Math.min(minSoFar, adj);
    qVals[item.i] = Number(minSoFar.toFixed(4));
  }

  // Bailey & López de Prado Deflated Sharpe benchmark (approx E[max SR] under N trials)
  const euler = 0.57721566;
  const sr0 =
    m > 1
      ? Math.sqrt(2 * Math.log(m)) * (1 - euler / Math.log(Math.max(3, m)))
      : 0;

  for (let i = 0; i < m; i++) {
    const r = results[i];
    r.bhAdjustedQValue = qVals[i];
    if (r.daily.tradingDays >= 20 && r.totalTrades >= 10) {
      const srDaily = r.daily.dailySharpeRatio / Math.sqrt(252);
      const srBenchDaily = sr0 / Math.sqrt(252);
      const z = (srDaily - srBenchDaily) * Math.sqrt(Math.max(1, r.daily.tradingDays - 1));
      r.deflatedSharpeProb = Number((normCdf(z) * 100).toFixed(1));
    } else {
      r.deflatedSharpeProb = 0;
    }
  }
}

/**
 * Generates an immutable forward scalping signal snapshot using ONLY completed bar[last]
 * (never peeking at future bars).
 */
export function evaluateLiveScalpingSignal(
  bars: OHLCBar[],
  inst: InstrumentConfig,
  timeframe: Timeframe,
  strategyId: ScalpingStrategyId,
  accountBalance: number,
  riskPerTradePct: number,
  dailyPnl: number,
  drawdownPct: number
): {
  signal: 'LONG' | 'SHORT' | 'NO_TRADE';
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  estimatedSpreadPips: number;
  estimatedCostUsd: number;
  riskAmountUsd: number;
  computedLots: number;
  sessionBucket: string;
  regime: string;
  rejectionReason: string | null;
  barTimestamp: number;
} {
  const meta = SCALPING_STRATEGIES.find((s) => s.id === strategyId)!;
  const last = bars[bars.length - 1];
  const cfg = buildExecutionConfig(inst, 'normal', { initialBalance: accountBalance, riskPerTradePct });
  const eff = computeEffectiveSpreadPips(cfg, last.timestamp);
  const ind = precomputeIndicators(bars, timeframe);
  const regime = classifyRegime(
    ind.ema9[bars.length - 1],
    ind.ema50[bars.length - 1],
    ind.atr14[bars.length - 1],
    ind.atr20[Math.max(0, bars.length - 15)],
    last.close
  );

  if (bars.length < 210) {
    return {
      signal: 'NO_TRADE',
      entryPrice: last.close,
      stopLoss: null,
      takeProfit: null,
      estimatedSpreadPips: Number(eff.spreadPips.toFixed(2)),
      estimatedCostUsd: 0,
      riskAmountUsd: 0,
      computedLots: 0,
      sessionBucket: eff.bucket,
      regime,
      rejectionReason: 'Insufficient bars (<210) for EMA200 & indicators.',
      barTimestamp: last.timestamp,
    };
  }

  if (meta.requiresRealVolume && !ind.hasRealVolume) {
    return {
      signal: 'NO_TRADE',
      entryPrice: last.close,
      stopLoss: null,
      takeProfit: null,
      estimatedSpreadPips: Number(eff.spreadPips.toFixed(2)),
      estimatedCostUsd: 0,
      riskAmountUsd: 0,
      computedLots: 0,
      sessionBucket: eff.bucket,
      regime,
      rejectionReason: 'Real volume unavailable on OTC FX feed (VWAP disabled).',
      barTimestamp: last.timestamp,
    };
  }

  const rawSig = scalpingSignalAt(bars.length - 1, bars, ind, strategyId, timeframe);
  if (rawSig === 'FLAT') {
    return {
      signal: 'NO_TRADE',
      entryPrice: last.close,
      stopLoss: null,
      takeProfit: null,
      estimatedSpreadPips: Number(eff.spreadPips.toFixed(2)),
      estimatedCostUsd: 0,
      riskAmountUsd: 0,
      computedLots: 0,
      sessionBucket: eff.bucket,
      regime,
      rejectionReason: 'No strategy trigger on completed bar.',
      barTimestamp: last.timestamp,
    };
  }

  if (drawdownPct >= 10 || -dailyPnl >= accountBalance * 0.03) {
    return {
      signal: 'NO_TRADE',
      entryPrice: last.close,
      stopLoss: null,
      takeProfit: null,
      estimatedSpreadPips: Number(eff.spreadPips.toFixed(2)),
      estimatedCostUsd: 0,
      riskAmountUsd: 0,
      computedLots: 0,
      sessionBucket: eff.bucket,
      regime,
      rejectionReason: 'Daily loss (3%) or total drawdown (10%) risk stop active.',
      barTimestamp: last.timestamp,
    };
  }

  if (eff.spreadPips > cfg.maxSpreadPipsAllowed) {
    return {
      signal: 'NO_TRADE',
      entryPrice: last.close,
      stopLoss: null,
      takeProfit: null,
      estimatedSpreadPips: Number(eff.spreadPips.toFixed(2)),
      estimatedCostUsd: 0,
      riskAmountUsd: 0,
      computedLots: 0,
      sessionBucket: eff.bucket,
      regime,
      rejectionReason: `Spread ${eff.spreadPips.toFixed(2)}p exceeds cap ${cfg.maxSpreadPipsAllowed}p.`,
      barTimestamp: last.timestamp,
    };
  }

  const atr = Math.max(inst.pipSize * 4, ind.atr14[bars.length - 1]);
  const stopDist = atr * meta.slAtrMult;
  const tpDist = atr * meta.tpAtrMult;
  const halfSpread = (eff.spreadPips * inst.pipSize) / 2;
  const entry = rawSig === 'LONG' ? last.close + halfSpread : last.close - halfSpread;
  const sl = rawSig === 'LONG' ? entry - stopDist : entry + stopDist;
  const tp = rawSig === 'LONG' ? entry + tpDist : entry - tpDist;
  const riskUsd = accountBalance * (riskPerTradePct / 100);
  const conv = calcQuoteToUsdFactor(inst, entry);
  const lots = Number((Math.floor((riskUsd / Math.max(1e-6, stopDist * inst.contractSize * conv)) * 100) / 100).toFixed(2));
  const estCost = (eff.spreadPips + cfg.slippagePips * 2 + cfg.latencyPips * 2) * inst.pipSize * lots * inst.contractSize * conv + cfg.commissionPerLot * lots;

  if (lots < 0.01) {
    return {
      signal: 'NO_TRADE',
      entryPrice: Number(entry.toFixed(inst.digits)),
      stopLoss: Number(sl.toFixed(inst.digits)),
      takeProfit: Number(tp.toFixed(inst.digits)),
      estimatedSpreadPips: Number(eff.spreadPips.toFixed(2)),
      estimatedCostUsd: 0,
      riskAmountUsd: Number(riskUsd.toFixed(2)),
      computedLots: 0,
      sessionBucket: eff.bucket,
      regime,
      rejectionReason: `Minimum 0.01 lot exceeds risk budget ($${riskUsd.toFixed(2)}).`,
      barTimestamp: last.timestamp,
    };
  }

  return {
    signal: rawSig,
    entryPrice: Number(entry.toFixed(inst.digits)),
    stopLoss: Number(sl.toFixed(inst.digits)),
    takeProfit: Number(tp.toFixed(inst.digits)),
    estimatedSpreadPips: Number(eff.spreadPips.toFixed(2)),
    estimatedCostUsd: Number(estCost.toFixed(2)),
    riskAmountUsd: Number(riskUsd.toFixed(2)),
    computedLots: lots,
    sessionBucket: eff.bucket,
    regime,
    rejectionReason: null,
    barTimestamp: last.timestamp,
  };
}
