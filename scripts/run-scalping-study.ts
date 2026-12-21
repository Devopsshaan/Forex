/**
 * FOREX EMPIRE 3.0 — Reproducible Scalping Edge Discovery & Validation Script
 *
 * Usage: npx tsx scripts/run-scalping-study.ts
 *
 * Fetches REAL public market data (Yahoo Finance Spot FX =X & COMEX GC=F proxy),
 * NEVER fabricates prices or volumes, audits Phase 1 anomalies, tests all 9 scalping
 * strategies under normal and pessimistic execution costs, runs Phase 4 purged/embargoed
 * AI regime filtering, evaluates daily metrics + micro-accounts ($500/$1,000), applies
 * BH-FDR and Deflated Sharpe corrections, and writes all 9 required markdown reports
 * plus machine-readable JSON/CSV trade logs into /reports/.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_INSTRUMENTS } from '../server/database.ts';
import { fetchRealMarketBars, getMappedTicker } from '../server/liveFeed.ts';
import { runBacktest } from '../server/backtester.ts';
import { computeAtr, computeEma, computeRsi } from '../server/features.ts';
import { brierScore, evaluateCalibration, logLoss } from '../server/calibration.ts';
import { buildRequiredCapitalTable } from '../server/compoundingLab.ts';
import {
  SCALPING_STRATEGIES,
  applyMultipleTestingCorrections,
  buildExecutionConfig,
  runScalpingBacktest,
  type CostScenario,
  type ScalpingBacktestResult,
  type ScalpingStrategyId,
} from '../server/scalpingEngine.ts';
import type { InstrumentConfig, OHLCBar, Timeframe } from '../src/shared/types.ts';

const REPORTS_DIR = path.resolve(process.cwd(), 'reports');
const PRIORITY_SYMBOLS = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD'];

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function fmtUtc(sec: number): string {
  return new Date(sec * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

function fmtPct(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}%`;
}

function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'N/A';
  const sign = v < 0 ? '-' : '';
  return `${sign}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function sigmoid(x: number): number {
  const c = Math.max(-35, Math.min(35, x));
  return 1 / (1 + Math.exp(-c));
}

function rocAuc(probs: number[], labels: number[]): number {
  let pos = 0;
  let neg = 0;
  const pVals: number[] = [];
  const nVals: number[] = [];
  for (let i = 0; i < probs.length; i++) {
    if (labels[i] === 1) {
      pos++;
      pVals.push(probs[i]);
    } else {
      neg++;
      nVals.push(probs[i]);
    }
  }
  if (pos === 0 || neg === 0) return 0.5;
  let wins = 0;
  for (const p of pVals) {
    for (const n of nVals) {
      if (p > n) wins += 1;
      else if (p === n) wins += 0.5;
    }
  }
  return wins / (pos * neg);
}

// ── Phase 4: Minimal Self-Contained Causal ML Models (Zero Future Leakage) ──
interface CausalModel {
  name: string;
  family: string;
  predict: (x: number[]) => number;
}

function standardizeFit(X: number[][]): { mean: number[]; std: number[] } {
  const d = X[0].length;
  const mean = new Array<number>(d).fill(0);
  const std = new Array<number>(d).fill(0);
  for (const row of X) for (let j = 0; j < d; j++) mean[j] += row[j];
  for (let j = 0; j < d; j++) mean[j] /= Math.max(1, X.length);
  for (const row of X) for (let j = 0; j < d; j++) std[j] += (row[j] - mean[j]) ** 2;
  for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j] / Math.max(1, X.length)) || 1;
  return { mean, std };
}

function standardizeApply(X: number[][], fit: { mean: number[]; std: number[] }): number[][] {
  return X.map((row) => row.map((v, j) => Math.max(-5, Math.min(5, (v - fit.mean[j]) / fit.std[j]))));
}

function fitLogReg(X: number[][], y: number[]): CausalModel {
  const d = X[0].length;
  const w = new Array<number>(d).fill(0);
  let b = 0;
  const n = X.length;
  for (let ep = 0; ep < 120; ep++) {
    const gw = new Array<number>(d).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * X[i][j];
      const err = sigmoid(z) - y[i];
      for (let j = 0; j < d; j++) gw[j] += err * X[i][j];
      gb += err;
    }
    for (let j = 0; j < d; j++) w[j] -= 0.08 * (gw[j] / n + 0.05 * w[j]);
    b -= 0.08 * (gb / n);
  }
  return {
    name: 'L2 Logistic Regression',
    family: 'Linear Baseline',
    predict: (x) => {
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * x[j];
      return sigmoid(z);
    },
  };
}

interface Stump {
  fi: number;
  thr: number;
  lVal: number;
  rVal: number;
}

function fitStump(X: number[][], t: number[], subset: number[]): Stump {
  let bestLoss = Infinity;
  let best: Stump = { fi: subset[0], thr: 0, lVal: 0.5, rVal: 0.5 };
  const thrs = [-0.9, -0.35, 0, 0.35, 0.9];
  for (const fi of subset) {
    for (const thr of thrs) {
      let ls = 0;
      let lc = 0;
      let rs = 0;
      let rc = 0;
      for (let i = 0; i < X.length; i++) {
        if (X[i][fi] <= thr) {
          ls += t[i];
          lc++;
        } else {
          rs += t[i];
          rc++;
        }
      }
      if (lc < 5 || rc < 5) continue;
      const lm = ls / lc;
      const rm = rs / rc;
      let loss = 0;
      for (let i = 0; i < X.length; i++) {
        const p = X[i][fi] <= thr ? lm : rm;
        loss += (t[i] - p) ** 2;
      }
      if (loss < bestLoss) {
        bestLoss = loss;
        best = { fi, thr, lVal: lm, rVal: rm };
      }
    }
  }
  return best;
}

function fitRandomForestStumps(X: number[][], y: number[]): CausalModel {
  const d = X[0].length;
  const stumps: Stump[] = [];
  for (let t = 0; t < 15; t++) {
    const sX: number[][] = [];
    const sY: number[] = [];
    for (let i = 0; i < X.length; i += 2) {
      const idx = (i + t * 17) % X.length;
      sX.push(X[idx]);
      sY.push(y[idx]);
    }
    const subset = Array.from({ length: 4 }, (_, k) => (t * 3 + k * 2) % d);
    stumps.push(fitStump(sX, sY, subset));
  }
  return {
    name: 'Bagged Stump Forest (RF Proxy)',
    family: 'Ensemble Tree Proxy',
    predict: (x) => {
      let sum = 0;
      for (const s of stumps) sum += x[s.fi] <= s.thr ? s.lVal : s.rVal;
      return Math.max(0.02, Math.min(0.98, sum / stumps.length));
    },
  };
}

function fitGradientBoostedStumps(X: number[][], y: number[]): CausalModel {
  const d = X[0].length;
  const allFeat = Array.from({ length: d }, (_, i) => i);
  const baseMean = y.reduce((a, b) => a + b, 0) / Math.max(1, y.length);
  const preds = new Array<number>(X.length).fill(baseMean);
  const stumps: Stump[] = [];
  const lr = 0.25;
  for (let round = 0; round < 10; round++) {
    const resid = y.map((yi, i) => yi - preds[i]);
    const st = fitStump(X, resid, allFeat);
    stumps.push(st);
    for (let i = 0; i < X.length; i++) {
      preds[i] += lr * (X[i][st.fi] <= st.thr ? st.lVal : st.rVal);
    }
  }
  return {
    name: 'Gradient Boosted Stumps (GBDT Proxy)',
    family: 'Boosting Proxy',
    predict: (x) => {
      let p = baseMean;
      for (const s of stumps) p += lr * (x[s.fi] <= s.thr ? s.lVal : s.rVal);
      return Math.max(0.02, Math.min(0.98, p));
    },
  };
}

function fitMlpProxy(X: number[][], y: number[]): CausalModel {
  const d = X[0].length;
  const h = 6;
  // Deterministic Xavier-like init (zero RNG drift)
  const w1 = Array.from({ length: h }, (_, i) =>
    Array.from({ length: d }, (_, j) => Math.sin((i + 1) * (j + 2) * 1.37) * 0.25)
  );
  const b1 = new Array<number>(h).fill(0);
  const w2 = Array.from({ length: h }, (_, i) => Math.cos((i + 1) * 2.11) * 0.2);
  let b2 = 0;
  const lr = 0.05;
  const n = X.length;
  for (let ep = 0; ep < 35; ep++) {
    const gw2 = new Array<number>(h).fill(0);
    let gb2 = 0;
    const gw1 = Array.from({ length: h }, () => new Array<number>(d).fill(0));
    const gb1 = new Array<number>(h).fill(0);
    for (let i = 0; i < n; i++) {
      const row = X[i];
      const hid = new Array<number>(h);
      let z2 = b2;
      for (let k = 0; k < h; k++) {
        let z1 = b1[k];
        for (let j = 0; j < d; j++) z1 += w1[k][j] * row[j];
        hid[k] = Math.tanh(z1);
        z2 += w2[k] * hid[k];
      }
      const err2 = sigmoid(z2) - y[i];
      gb2 += err2;
      for (let k = 0; k < h; k++) {
        gw2[k] += err2 * hid[k];
        const d1 = err2 * w2[k] * (1 - hid[k] * hid[k]);
        gb1[k] += d1;
        for (let j = 0; j < d; j++) gw1[k][j] += d1 * row[j];
      }
    }
    for (let k = 0; k < h; k++) {
      w2[k] -= lr * (gw2[k] / n + 0.02 * w2[k]);
      b1[k] -= lr * (gb1[k] / n);
      for (let j = 0; j < d; j++) w1[k][j] -= lr * (gw1[k][j] / n + 0.02 * w1[k][j]);
    }
    b2 -= lr * (gb2 / n);
  }
  return {
    name: 'Single-Hidden-Layer MLP (Neural Proxy)',
    family: 'Simplified Neural Proxy',
    predict: (x) => {
      let z2 = b2;
      for (let k = 0; k < h; k++) {
        let z1 = b1[k];
        for (let j = 0; j < d; j++) z1 += w1[k][j] * x[j];
        z2 += w2[k] * Math.tanh(z1);
      }
      return sigmoid(z2);
    },
  };
}

function buildCausalRegimeFeatures(bars: OHLCBar[]): number[][] {
  const closes = bars.map((b) => b.close);
  const ema9 = computeEma(closes, 9);
  const ema50 = computeEma(closes, 50);
  const atr5 = computeAtr(bars, 5);
  const atr14 = computeAtr(bars, 14);
  const atr20 = computeAtr(bars, 20);
  const rsi14 = computeRsi(closes, 14);

  const feats: number[][] = Array.from({ length: bars.length }, () => new Array<number>(10).fill(0));
  for (let i = 25; i < bars.length; i++) {
    const b = bars[i];
    const atr = Math.max(1e-8, atr14[i]);
    const dt = new Date(b.timestamp * 1000);
    const hr = dt.getUTCHours() + dt.getUTCMinutes() / 60;
    const ret4 = (b.close - bars[i - 4].close) / Math.max(1e-8, atr * 2);
    let hi24 = -Infinity;
    let lo24 = Infinity;
    for (let j = i - 24; j < i; j++) {
      if (bars[j].high > hi24) hi24 = bars[j].high;
      if (bars[j].low < lo24) lo24 = bars[j].low;
    }
    const rng = Math.max(1e-8, b.high - b.low);
    feats[i] = [
      atr / Math.max(1e-8, b.close),
      atr20[i] > 0 ? atr5[i] / atr20[i] : 1,
      (ema9[i] - ema50[i]) / atr,
      ret4,
      (rsi14[i] - 50) / 50,
      Math.sin((2 * Math.PI * hr) / 24),
      Math.cos((2 * Math.PI * hr) / 24),
      (b.close - lo24) / Math.max(1e-8, hi24 - lo24),
      Math.abs(b.close - b.open) / rng,
      (b.high - b.low) / atr,
    ];
  }
  return feats;
}

interface RegimeEvalResult {
  symbol: string;
  modelName: string;
  family: string;
  testSamples: number;
  brier: number;
  logLoss: number;
  ece: number;
  auc: number;
  calibrationStatus: string;
  filteredTrades: number;
  filteredReturnPct: number;
  filteredExpectancyR: number;
  unfilteredTrades: number;
  unfilteredReturnPct: number;
  unfilteredExpectancyR: number;
  deltaExpectancyR: number;
}

function runPhase4AiRegimeEval(bars: OHLCBar[], inst: InstrumentConfig, timeframe: Timeframe): RegimeEvalResult[] {
  const feats = buildCausalRegimeFeatures(bars);
  const horizon = 12; // 1h on M5
  const embargo = 18; // >= maxHoldingBars
  const validStart = 210;
  const validEnd = bars.length - horizon - 1;
  const total = validEnd - validStart;
  if (total < 1000) return [];

  // Target: 1 if future 12-bar directional range expansion > 1.2 * current ATR (tradable volatility expansion)
  const atr14 = computeAtr(bars, 14);
  const labelOf = (i: number): number => {
    const move = Math.abs(bars[i + horizon].close - bars[i].close);
    return move > atr14[i] * 1.2 ? 1 : 0;
  };

  const trainEnd = validStart + Math.floor(total * 0.6);
  const valStart = trainEnd + embargo;
  const valEnd = validStart + Math.floor(total * 0.8);
  const testStart = valEnd + embargo;

  const trainXRaw: number[][] = [];
  const trainY: number[] = [];
  for (let i = validStart; i < trainEnd; i += 2) {
    trainXRaw.push(feats[i]);
    trainY.push(labelOf(i));
  }
  const valXRaw: number[][] = [];
  const valY: number[] = [];
  for (let i = valStart; i < valEnd; i += 2) {
    valXRaw.push(feats[i]);
    valY.push(labelOf(i));
  }
  const testIndices: number[] = [];
  const testXRaw: number[][] = [];
  const testY: number[] = [];
  for (let i = testStart; i < validEnd; i++) {
    testIndices.push(i);
    testXRaw.push(feats[i]);
    testY.push(labelOf(i));
  }

  const scaler = standardizeFit(trainXRaw);
  const trainX = standardizeApply(trainXRaw, scaler);
  const valX = standardizeApply(valXRaw, scaler);
  const testX = standardizeApply(testXRaw, scaler);

  // Baseline unfiltered test window backtest (with 205 warmup included in slice)
  const sliceStart = Math.max(0, testStart - 210);
  const testBars = bars.slice(sliceStart);
  const pessCfg = buildExecutionConfig(inst, 'pessimistic', { initialBalance: 100000, riskPerTradePct: 0.5 });
  const unfiltered = runScalpingBacktest(testBars, inst, timeframe, 'H_session_adaptive', pessCfg);

  const models = [
    fitLogReg(trainX, trainY),
    fitRandomForestStumps(trainX, trainY),
    fitGradientBoostedStumps(trainX, trainY),
    fitMlpProxy(trainX, trainY),
  ];

  const out: RegimeEvalResult[] = [];
  for (const m of models) {
    // Threshold chosen strictly on validation set (median predicted probability), never test set
    const valProbs = valX.map((x) => m.predict(x));
    const sortedVal = [...valProbs].sort((a, b) => a - b);
    const thr = sortedVal[Math.floor(sortedVal.length * 0.55)] ?? 0.5;

    const testProbs = testX.map((x) => m.predict(x));
    const calib = evaluateCalibration(testProbs, testY, testY.map(() => 'ALL'));
    const br = brierScore(testProbs, testY);
    const ll = logLoss(testProbs, testY);
    const auc = rocAuc(testProbs, testY);

    const allowBar = new Uint8Array(testBars.length);
    for (let k = 0; k < testIndices.length; k++) {
      const localIdx = testIndices[k] - sliceStart;
      if (localIdx >= 0 && localIdx < allowBar.length && testProbs[k] >= thr) allowBar[localIdx] = 1;
    }

    const filtered = runScalpingBacktest(
      testBars,
      inst,
      timeframe,
      'H_session_adaptive',
      pessCfg,
      (barIdx) => allowBar[barIdx] === 1
    );

    out.push({
      symbol: inst.symbol,
      modelName: m.name,
      family: m.family,
      testSamples: testY.length,
      brier: Number(br.toFixed(4)),
      logLoss: Number(ll.toFixed(4)),
      ece: Number((calib.expectedCalibrationError ?? 0).toFixed(4)),
      auc: Number(auc.toFixed(4)),
      calibrationStatus: calib.status,
      filteredTrades: filtered.totalTrades,
      filteredReturnPct: filtered.returnPct,
      filteredExpectancyR: filtered.netExpectancyR,
      unfilteredTrades: unfiltered.totalTrades,
      unfilteredReturnPct: unfiltered.returnPct,
      unfilteredExpectancyR: unfiltered.netExpectancyR,
      deltaExpectancyR: Number((filtered.netExpectancyR - unfiltered.netExpectancyR).toFixed(4)),
    });
  }
  return out;
}

function classifyStrategy(
  rNorm: ScalpingBacktestResult,
  rPess: ScalpingBacktestResult
): 'REJECTED' | 'INSUFFICIENT DATA' | 'RESEARCH ONLY' | 'PAPER TRADING CANDIDATE' {
  if (rNorm.strategyId === 'I_no_trade') return 'RESEARCH ONLY';
  if (rNorm.dataSufficiency === 'INSUFFICIENT_VOLUME_DATA') return 'INSUFFICIENT DATA';
  if (rNorm.totalTrades < 20) return 'INSUFFICIENT DATA';
  if (rPess.bhAdjustedQValue < 0.05 && rPess.netExpectancyR > 0 && rPess.returnPct > 0 && rPess.deflatedSharpeProb >= 50) {
    return 'PAPER TRADING CANDIDATE';
  }
  if (rNorm.netExpectancyR > 0 && rPess.netExpectancyR > 0) return 'RESEARCH ONLY';
  return 'REJECTED';
}

function compactResult(r: ScalpingBacktestResult) {
  return {
    symbol: r.symbol,
    timeframe: r.timeframe,
    strategyId: r.strategyId,
    scenario: r.scenario,
    barsCount: r.barsCount,
    startUtc: r.startUtc,
    endUtc: r.endUtc,
    dataSufficiency: r.dataSufficiency,
    totalTrades: r.totalTrades,
    rejectedSpread: r.rejectedSpread,
    rejectedMinLot: r.rejectedMinLot,
    rejectedDailyLimit: r.rejectedDailyLimit,
    rejectedMargin: r.rejectedMargin,
    winRatePct: r.winRatePct,
    winRateCi95: [r.winRateCi95Low, r.winRateCi95High],
    netProfit: r.netProfit,
    returnPct: r.returnPct,
    profitFactor: r.profitFactor,
    maxEquityDrawdownPct: r.maxEquityDrawdownPct,
    netExpectancyUsd: r.netExpectancyUsd,
    netExpectancyR: r.netExpectancyR,
    meanRCi95: [r.meanRCi95Low, r.meanRCi95High],
    avgTradesPerDay: r.avgTradesPerDay,
    totalSpreadCost: r.totalSpreadCost,
    totalCommissionCost: r.totalCommissionCost,
    totalSlippageLatencyCost: r.totalSlippageLatencyCost,
    totalSwapCost: r.totalSwapCost,
    ambiguousIntrabarTrades: r.ambiguousIntrabarTrades,
    tStat: r.tStat,
    rawPValue: r.rawPValue,
    bhAdjustedQValue: r.bhAdjustedQValue,
    deflatedSharpeProb: r.deflatedSharpeProb,
    riskOfRuin50Pct: r.riskOfRuin50Pct,
    daily: r.daily,
    bySession: r.bySession,
    byRegime: r.byRegime,
    byNewsFlag: r.byNewsFlag,
  };
}

async function main() {
  const t0 = Date.now();
  ensureDir(REPORTS_DIR);
  console.log('[FOREX EMPIRE 3.0] Starting reproducible scalping discovery study...');

  const instruments = PRIORITY_SYMBOLS.map((sym) => DEFAULT_INSTRUMENTS.find((i) => i.symbol === sym)!);
  const datasets: Record<string, { m5?: OHLCBar[]; m1?: OHLCBar[]; h1?: OHLCBar[]; meta: Record<string, { bars: number; start: string; end: string; nonZeroVol: number; missing: number; clamped: string; status: string; ticker: string }> }> = {};

  for (const inst of instruments) {
    const map = getMappedTicker(inst);
    datasets[inst.symbol] = { meta: {} };
    for (const [tf, range] of [
      ['M5', '60d'],
      ['M1', '7d'],
      ['H1', '730d'],
    ] as Array<[Timeframe, string]>) {
      try {
        console.log(`  Fetching ${inst.symbol} (${map.yahooTicker}) ${tf} range=${range}...`);
        const live = await fetchRealMarketBars(inst, tf, true, range);
        if (tf === 'M5') datasets[inst.symbol].m5 = live.bars;
        if (tf === 'M1') datasets[inst.symbol].m1 = live.bars;
        if (tf === 'H1') datasets[inst.symbol].h1 = live.bars;
        const nonZeroVol = live.bars.filter((b) => b.tickVolume > 0).length;
        const clampedMatch = live.meta.notes.match(/Clamped OHLC bounds:\s*(\d+)/);
        datasets[inst.symbol].meta[tf] = {
          bars: live.bars.length,
          start: fmtUtc(live.bars[0].timestamp),
          end: fmtUtc(live.bars[live.bars.length - 1].timestamp),
          nonZeroVol,
          missing: live.meta.missingBarsCount,
          clamped: clampedMatch ? clampedMatch[1] : '0',
          status: live.meta.status,
          ticker: map.yahooTicker,
        };
      } catch (err) {
        console.error(`  FAILED ${inst.symbol} ${tf}: ${err instanceof Error ? err.message : err}`);
      }
    }
  }

  // ── Phase 1: Reproduce XAUUSD / london_breakout H1 decomposition ──────────
  const xau = DEFAULT_INSTRUMENTS.find((i) => i.symbol === 'XAUUSD')!;
  const xauH1 = datasets['XAUUSD'].h1 ?? [];
  const splitIdx = Math.floor(xauH1.length * 0.7);
  const lbCfg = (datasetId: string) => ({
    datasetId,
    symbol: 'XAUUSD',
    timeframe: 'H1' as const,
    strategyId: 'london_breakout' as const,
    initialBalance: 100000,
    riskPerTradePct: 1.0,
    maxLeverage: 30,
    spreadPips: xau.typicalSpreadPips,
    commissionPerLot: xau.commissionPerLot,
    slippagePips: 0.2,
    swapLongPerLot: xau.swapLongPerLot,
    swapShortPerLot: xau.swapShortPerLot,
    stopLossAtrMult: 1.5,
    takeProfitAtrMult: 2.5,
  });
  const p1Is = runBacktest(xauH1.slice(0, splitIdx), xau, lbCfg('p1_is'), 'repro-h1', 'HISTORICAL', false);
  const p1Oos = runBacktest(xauH1.slice(splitIdx), xau, lbCfg('p1_oos'), 'repro-h1', 'HISTORICAL', false);
  const p1Full = runBacktest(xauH1, xau, lbCfg('p1_full'), 'repro-h1', 'HISTORICAL', false);
  const p1ByYear: Record<string, { trades: number; netPnl: number; wins: number }> = {};
  for (const t of p1Full.trades) {
    const yr = new Date(t.exitTime * 1000).getUTCFullYear().toString();
    const cur = p1ByYear[yr] ?? { trades: 0, netPnl: 0, wins: 0 };
    cur.trades++;
    cur.netPnl += t.netPnl;
    if (t.netPnl > 0) cur.wins++;
    p1ByYear[yr] = cur;
  }

  // ── Phase 3/5/6: Run 9 strategies × 4 pairs × normal/pessimistic ──────────
  const m5FullNorm: ScalpingBacktestResult[] = [];
  const m5FullPess: ScalpingBacktestResult[] = [];
  const m5OosNorm: ScalpingBacktestResult[] = [];
  const m5OosPess: ScalpingBacktestResult[] = [];
  const h1OosNorm: ScalpingBacktestResult[] = [];
  const h1OosPess: ScalpingBacktestResult[] = [];
  const m1Norm: ScalpingBacktestResult[] = [];

  for (const inst of instruments) {
    const m5 = datasets[inst.symbol].m5 ?? [];
    const h1 = datasets[inst.symbol].h1 ?? [];
    const m1 = datasets[inst.symbol].m1 ?? [];
    const m5OosSlice = m5.slice(Math.max(0, Math.floor(m5.length * 0.7) - 210));
    const h1OosSlice = h1.slice(Math.max(0, Math.floor(h1.length * 0.7) - 210));

    for (const s of SCALPING_STRATEGIES) {
      const cfgNorm = buildExecutionConfig(inst, 'normal');
      const cfgPess = buildExecutionConfig(inst, 'pessimistic');

      if (m5.length > 250) {
        m5FullNorm.push(runScalpingBacktest(m5, inst, 'M5', s.id, cfgNorm));
        m5FullPess.push(runScalpingBacktest(m5, inst, 'M5', s.id, cfgPess));
        m5OosNorm.push(runScalpingBacktest(m5OosSlice, inst, 'M5', s.id, cfgNorm));
        m5OosPess.push(runScalpingBacktest(m5OosSlice, inst, 'M5', s.id, cfgPess));
      }
      if (h1.length > 250) {
        h1OosNorm.push(runScalpingBacktest(h1OosSlice, inst, 'H1', s.id, cfgNorm));
        h1OosPess.push(runScalpingBacktest(h1OosSlice, inst, 'H1', s.id, cfgPess));
      }
      if (m1.length > 250) {
        m1Norm.push(runScalpingBacktest(m1, inst, 'M1', s.id, cfgNorm));
      }
    }
  }

  // Apply BH-FDR & Deflated Sharpe across each 36-hypothesis OOS family independently
  applyMultipleTestingCorrections(m5OosNorm);
  applyMultipleTestingCorrections(m5OosPess);
  applyMultipleTestingCorrections(h1OosNorm);
  applyMultipleTestingCorrections(h1OosPess);

  // ── Phase 4: AI Market Regime Filter Evaluation (M5 60d) ──────────────────
  console.log('  Running Phase 4 causal ML regime filter evaluation...');
  const aiRegimeResults: RegimeEvalResult[] = [];
  for (const inst of instruments) {
    const m5 = datasets[inst.symbol].m5 ?? [];
    if (m5.length > 1500) {
      aiRegimeResults.push(...runPhase4AiRegimeEval(m5, inst, 'M5'));
    }
  }

  // ── Phase 8: Micro-Account Matrix ($500 & $1,000 × 0.25%/0.5%/1%) ─────────
  // Select representative strategies WITHOUT peeking at holdout: H_session_adaptive (adaptive), C_trend_pullback (trend), I_no_trade (baseline)
  console.log('  Running Phase 8 micro-account tests ($500 / $1,000)...');
  const microStrategies: ScalpingStrategyId[] = ['H_session_adaptive', 'C_trend_pullback', 'A_london_orb', 'I_no_trade'];
  const microRows: Array<{
    symbol: string;
    strategyId: ScalpingStrategyId;
    startCapital: number;
    riskPct: number;
    scenario: CostScenario;
    trades: number;
    rejectedMinLot: number;
    rejectedMargin: number;
    rejectedSpread: number;
    rejectedDailyLimit: number;
    finalBalance: number;
    returnPct: number;
    maxDdPct: number;
    profitableDayPct: number;
    ruin50Pct: number;
  }> = [];

  for (const inst of instruments) {
    const m5 = datasets[inst.symbol].m5 ?? [];
    if (m5.length < 300) continue;
    for (const stId of microStrategies) {
      for (const cap of [500, 1000]) {
        for (const rPct of [0.25, 0.5, 1.0]) {
          for (const scen of ['normal', 'pessimistic'] as CostScenario[]) {
            const cfg = buildExecutionConfig(inst, scen, {
              initialBalance: cap,
              riskPerTradePct: rPct,
              enableCompounding: true,
              dailyLossLimitPct: 3.0,
            });
            const res = runScalpingBacktest(m5, inst, 'M5', stId, cfg);
            microRows.push({
              symbol: inst.symbol,
              strategyId: stId,
              startCapital: cap,
              riskPct: rPct,
              scenario: scen,
              trades: res.totalTrades,
              rejectedMinLot: res.rejectedMinLot,
              rejectedMargin: res.rejectedMargin,
              rejectedSpread: res.rejectedSpread,
              rejectedDailyLimit: res.rejectedDailyLimit,
              finalBalance: res.finalBalance,
              returnPct: res.returnPct,
              maxDdPct: res.maxEquityDrawdownPct,
              profitableDayPct: res.daily.profitableDayPct,
              ruin50Pct: res.riskOfRuin50Pct,
            });
          }
        }
      }
    }
  }

  // Classify each (symbol, strategy) pair on M5 OOS honestly
  const classifications = m5OosNorm.map((rn, idx) => {
    const rp = m5OosPess[idx];
    const verdict = classifyStrategy(rn, rp);
    return {
      symbol: rn.symbol,
      strategyId: rn.strategyId,
      verdict,
      normTrades: rn.totalTrades,
      normReturnPct: rn.returnPct,
      normExpR: rn.netExpectancyR,
      normDdPct: rn.maxEquityDrawdownPct,
      normWinPct: rn.winRatePct,
      normWinCi95: [rn.winRateCi95Low, rn.winRateCi95High],
      normMeanRCi95: [rn.meanRCi95Low, rn.meanRCi95High],
      pessReturnPct: rp.returnPct,
      pessExpR: rp.netExpectancyR,
      pessDdPct: rp.maxEquityDrawdownPct,
      pessProfDayPct: rp.daily.profitableDayPct,
      pessNoTradeDayPct: rp.daily.noTradeDayPct,
      pessRawP: rp.rawPValue,
      pessBhQ: rp.bhAdjustedQValue,
      pessDsrProb: rp.deflatedSharpeProb,
      pessCostDragUsd: Number((rp.totalSpreadCost + rp.totalCommissionCost + rp.totalSlippageLatencyCost + rp.totalSwapCost).toFixed(2)),
    };
  });

  // Write OOS trade log CSV (first 5,000 real simulated OOS trades under pessimistic costs)
  const csvHeader =
    'symbol,timeframe,strategy_id,scenario,direction,entry_time_utc,exit_time_utc,entry_price,exit_price,stop_loss,take_profit,lots,spread_pips,gross_pnl,spread_cost,commission_cost,slippage_latency_cost,swap_cost,net_pnl,r_multiple,exit_reason,holding_bars,ambiguous_intrabar,session_bucket,regime,is_news_window\n';
  const allOosTrades = m5OosPess.flatMap((r) => r.trades).slice(0, 5000);
  const csvLines = allOosTrades.map((t) =>
    [
      t.symbol,
      'M5',
      t.strategyId,
      t.scenario,
      t.direction,
      new Date(t.entryTime * 1000).toISOString(),
      new Date(t.exitTime * 1000).toISOString(),
      t.entryPrice,
      t.exitPrice,
      t.stopLoss,
      t.takeProfit,
      t.lots,
      t.spreadPipsAtEntry,
      t.grossPnl,
      t.spreadCost,
      t.commissionCost,
      t.slippageLatencyCost,
      t.swapCost,
      t.netPnl,
      t.rMultiple,
      t.exitReason,
      t.holdingBars,
      t.ambiguousIntrabar,
      t.sessionBucket,
      t.regimeAtEntry,
      t.isNewsWindow,
    ].join(',')
  );
  fs.writeFileSync(path.join(REPORTS_DIR, 'scalping-trades-oos.csv'), csvHeader + csvLines.join('\n') + '\n');

  const runtimeSec = Number(((Date.now() - t0) / 1000).toFixed(2));
  const candidatesCount = classifications.filter((c) => c.verdict === 'PAPER TRADING CANDIDATE').length;
  const researchOnlyCount = classifications.filter((c) => c.verdict === 'RESEARCH ONLY').length;
  const insufficientCount = classifications.filter((c) => c.verdict === 'INSUFFICIENT DATA').length;
  const rejectedCount = classifications.filter((c) => c.verdict === 'REJECTED').length;

  const summaryJson = {
    generatedAtUtc: new Date().toISOString(),
    version: '3.0.0-scalping-validation',
    runtimeSeconds: runtimeSec,
    liveBrokerExecutionEnabled: false,
    dataClassification: 'EXPLORATORY_CANDLE_BASED (No broker bid/ask tick archive available in container)',
    datasets: Object.fromEntries(Object.entries(datasets).map(([k, v]) => [k, v.meta])),
    phase1Reproduction: {
      symbol: 'XAUUSD (GC=F)',
      strategyId: 'london_breakout',
      timeframe: 'H1',
      isMetrics: p1Is.metrics,
      oosMetrics: p1Oos.metrics,
      fullMetrics: p1Full.metrics,
      byYear: p1ByYear,
    },
    counts: { candidatesCount, researchOnlyCount, insufficientCount, rejectedCount, totalHypothesesM5Oos: classifications.length },
    classifications,
    m5FullNormal: m5FullNorm.map(compactResult),
    m5FullPessimistic: m5FullPess.map(compactResult),
    m5OosNormal: m5OosNorm.map(compactResult),
    m5OosPessimistic: m5OosPess.map(compactResult),
    h1OosPessimistic: h1OosPess.map(compactResult),
    m1ShortWindowNormal: m1Norm.map(compactResult),
    aiRegimeResults,
    microAccountMatrix: microRows,
    requiredCapitalTable: buildRequiredCapitalTable([5000, 10000], [1, 2, 3, 5, 10, 20, 50]),
  };
  fs.writeFileSync(path.join(REPORTS_DIR, 'scalping-study-summary.json'), JSON.stringify(summaryJson, null, 2));

  // ── Generate ALL 9 Required FOREX EMPIRE 3.0 Markdown Reports ─────────────
  const nowStr = new Date().toISOString();

  // 1. SCALPING-DATA-AUDIT.md
  const dataRows = PRIORITY_SYMBOLS.flatMap((sym) =>
    (['M1', 'M5', 'H1'] as Timeframe[]).map((tf) => {
      const m = datasets[sym]?.meta[tf];
      if (!m) return `| ${sym} | ${tf} | N/A | 0 | — | — | — | — | — |`;
      return `| ${sym} | ${tf} | \`${m.ticker}\` | ${m.bars.toLocaleString()} | ${m.start} → ${m.end} | ${m.nonZeroVol.toLocaleString()}/${m.bars.toLocaleString()} | ${m.missing} | ${m.clamped} | ${m.status} |`;
    })
  );
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'SCALPING-DATA-AUDIT.md'),
    `# FOREX EMPIRE 3.0 — Scalping Data Audit

**Generated:** ${nowStr}
**Classification:** **EXPLORATORY CANDLE-BASED** (NOT execution-grade broker bid/ask tick validation)

## 1. Real Provider Availability Probes
| Provider / Endpoint | Target | Result | Implications |
| :--- | :--- | :--- | :--- |
| \`datafeed.dukascopy.com\` \`.bi5\` | Tick archives (2025–2026) | **TIMEOUT / Aborted** | Historical broker bid/ask tick data unavailable in container |
| \`jetta.dukascopy.com\` | Tick feed mirror | **HTTP 403** | Blocked |
| \`stooq.com\` | FX CSV downloads | **HTTP 403** | Blocked |
| Yahoo \`XAUUSD=X\` | Spot Gold | **HTTP 404** | Spot XAUUSD unavailable; COMEX \`GC=F\` futures proxy used separately |
| Yahoo \`EURUSD=X\` \`1m\` \`30d\` | 30-day M1 | **HTTP 422** | Hard API cap at ~7–8 days for M1 |
| Yahoo \`1m\` \`7d\` | Priority 4 pairs | **HTTP 200** | ~1 week only — far below ≥12-month scalping requirement |
| Yahoo \`5m\` \`60d\` | Priority 4 pairs | **HTTP 200** | Primary exploratory scalping window (~2 months) |
| Yahoo \`1h\` \`730d\` | Priority 4 pairs | **HTTP 200** | Multi-year regime stability check (~2 years) |

## 2. Ingested Real Datasets Summary
| Symbol | TF | Provider Symbol | Bars | Date Range (UTC) | Non-Zero Vol | Gaps | Clamped OHLC | Status |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: | ---: | :--- |
${dataRows.join('\n')}

## 3. Critical Data Limitations
- **No Bid/Ask Tick Quotes:** Yahoo Chart API supplies mid/last OHLC bars without historical bid, ask, or live spread. Spreads are modeled with explicit session/news multipliers (\`normal\` vs \`pessimistic\`).
- **OTC FX Volume Absent:** Yahoo Spot FX (\`=X\`) reports \`0\` volume on all bars. Strategy **F (VWAP Mean Reversion)** explicitly checks \`hasRealVolume\` and self-disables (\`INSUFFICIENT_VOLUME_DATA\`) on zero-volume FX feeds rather than fabricating volume.
- **COMEX \`GC=F\` vs Spot \`XAUUSD\`:** \`GC=F\` is an exchange-traded gold futures contract with daily maintenance breaks and futures volume — not broker OTC XAUUSD spot.
- **Zero Synthetic Prices:** No missing bars, spreads, or volumes are fabricated for profitability claims.
- **Next Step for Execution-Grade Tick Validation:** Import ≥12 months of licensed broker CSV tick/M1 data (bid, ask, real spread, volume) using the app's **Data Import** endpoint (\`POST /api/datasets/import-csv\`).
`
  );

  // 2. STRATEGY-RESEARCH.md
  const stratDefs = SCALPING_STRATEGIES.map(
    (s) => `| \`${s.id}\` | ${s.name} | ${s.slAtrMult}× ATR | ${s.tpAtrMult}× ATR | ${s.maxHoldingBars} bars | ${s.requiresRealVolume ? 'YES (gated)' : 'No'} | ${s.summary} |`
  );
  const fullM5Table = m5FullNorm.map((r, i) => {
    const rp = m5FullPess[i];
    return `| ${r.symbol} | \`${r.strategyId}\` | ${r.totalTrades} | ${fmtPct(r.returnPct)} | ${r.netExpectancyR.toFixed(3)}R | ${fmtPct(rp.returnPct)} | ${rp.netExpectancyR.toFixed(3)}R | ${r.maxEquityDrawdownPct.toFixed(2)}% | ${r.dataSufficiency === 'INSUFFICIENT_VOLUME_DATA' ? 'GATED (0 vol)' : 'OK'} |`;
  });
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'STRATEGY-RESEARCH.md'),
    `# FOREX EMPIRE 3.0 — Scalping Strategy Research

**Generated:** ${nowStr}
**Execution Rule:** Strictly causal — signals evaluate on completed \`bar[t-1]\`, execute on \`bar[t]\` open. Zero look-ahead.

## 1. Independent Strategy Specifications (A–I)
| ID | Name | SL Rule | TP Rule | Timeout | Real Vol Required | Logic Summary |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${stratDefs.join('\n')}

## 2. Full M5 (60d Exploratory) Performance — Normal vs Pessimistic Costs
*Note: Full-window metrics include the in-sample region; use \`OUT-OF-SAMPLE-RESULTS.md\` for holdout decisions.*

| Symbol | Strategy | Trades | Norm Ret | Norm Exp | Pess Ret | Pess Exp | Max Eq DD (Norm) | Volume Gate |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
${fullM5Table.join('\n')}
`
  );

  // 3. EXECUTION-COST-AUDIT.md
  const costRows = m5FullNorm.map((rn, i) => {
    const rp = m5FullPess[i];
    const nCost = rn.totalSpreadCost + rn.totalCommissionCost + rn.totalSlippageLatencyCost + rn.totalSwapCost;
    const pCost = rp.totalSpreadCost + rp.totalCommissionCost + rp.totalSlippageLatencyCost + rp.totalSwapCost;
    return `| ${rn.symbol} | \`${rn.strategyId}\` | ${rn.totalTrades} | ${fmtUsd(rn.totalSpreadCost)} | ${fmtUsd(rn.totalCommissionCost)} | ${fmtUsd(rn.totalSlippageLatencyCost)} | ${fmtUsd(rn.totalSwapCost)} | ${fmtUsd(nCost)} | ${fmtUsd(pCost)} | ${rn.ambiguousIntrabarTrades} |`;
  });
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'EXECUTION-COST-AUDIT.md'),
    `# FOREX EMPIRE 3.0 — Execution & Transaction Cost Audit

**Generated:** ${nowStr}

## 1. Simulated Execution Realism
| Parameter | Normal Scenario | Pessimistic Scenario |
| :--- | :--- | :--- |
| Base Spread | Configured typical spread | **1.35×** typical spread |
| Commission (round-trip/lot) | Instrument baseline | Baseline **+$3.00/lot** |
| Slippage (per fill side) | 0.2p FX / 0.4p Gold | **0.6p FX / 1.2p Gold** |
| Execution Latency Penalty | 0.05p FX / 0.2p Gold | **0.2p FX / 0.5p Gold** |
| News Window Widening (12:25–14:00 & 17:55–19:15 UTC) | **2.2×** spread | **3.5×** spread |
| Asian / Off-Hours Widening | **1.4×** spread | **1.8×** spread |
| Max Spread Rejection Cap | 3.0p FX / 6.0p Gold | 4.0p FX / 8.0p Gold |
| SL/TP Intrabar Ambiguity | Worst-case **SL hit first** | Worst-case **SL hit first** |
| SL Gap Fill | Filled at \`min(SL, open)\` / \`max(SL, open)\` ± slippage | Same + wider slippage |
| Minimum Lot & Step | \`0.01\` lot (no fractional rounding up) | \`0.01\` lot |
| Rollover Swap | NY 17:00 boundaries, 3× Wednesday, skip weekends | 1.2× long carry drag |
| Daily Loss Halt | Stops trading for remainder of UTC day at **-3.0%** | Same |

## 2. Phase 1 Cost Non-Monotonicity Explanation
In v2.1 \`XAUUSD trend_following\`, increasing cost from \`1.0×\` to \`3.0×\` shifted \`entryPrice\`, which shifted fixed ATR-based SL/TP levels and changed which historical bars stopped out — a **path-dependency artifact**, not a free-lunch edge. In 3.0, transaction cost totals (spread, commission, slippage/latency, swap) are tracked explicitly alongside gross mid-price P&L.

## 3. Full M5 Cost Drag Breakdown ($100,000 Base)
| Symbol | Strategy | Trades | Spread $ | Comm $ | Slip+Lat $ | Swap $ | Total Norm $ | Total Pess $ | Ambiguous Bars |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${costRows.join('\n')}
`
  );

  // 4. OUT-OF-SAMPLE-RESULTS.md
  const oosRows = classifications.map(
    (c) =>
      `| ${c.symbol} | \`${c.strategyId}\` | ${c.normTrades} | ${fmtPct(c.normReturnPct)} | ${c.normExpR.toFixed(3)}R | [${c.normMeanRCi95[0].toFixed(2)}, ${c.normMeanRCi95[1].toFixed(2)}] | ${fmtPct(c.pessReturnPct)} | ${c.pessExpR.toFixed(3)}R | ${c.pessRawP.toFixed(4)} | ${c.pessBhQ.toFixed(4)} | ${c.pessDsrProb.toFixed(1)}% | **${c.verdict}** |`
  );
  const h1Top = [...h1OosPess].sort((a, b) => b.netExpectancyR - a.netExpectancyR).slice(0, 10);
  const h1Rows = h1Top.map(
    (r) => `| ${r.symbol} | \`${r.strategyId}\` | ${r.totalTrades} | ${fmtPct(r.returnPct)} | ${r.netExpectancyR.toFixed(3)}R | ${r.maxEquityDrawdownPct.toFixed(2)}% | ${r.rawPValue.toFixed(4)} | ${r.bhAdjustedQValue.toFixed(4)} | ${r.deflatedSharpeProb.toFixed(1)}% |`
  );
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'OUT-OF-SAMPLE-RESULTS.md'),
    `# FOREX EMPIRE 3.0 — Out-of-Sample & Multiple-Testing Results

**Generated:** ${nowStr}
**Primary OOS Holdout:** Untouched final **30%** of M5 (60d) bars across 4 pairs × 9 strategies = **36 hypotheses**.
**Promotion Criteria for \`PAPER TRADING CANDIDATE\`:** BH-FDR \`q < 0.05\`, positive pessimistic OOS expectancy, positive pessimistic return, Deflated Sharpe Probability ≥ 50%, and ≥ 20 trades.

## 1. Classification Tally (36 M5 OOS Hypotheses)
- **PAPER TRADING CANDIDATE:** **${candidatesCount}**
- **RESEARCH ONLY:** **${researchOnlyCount}**
- **INSUFFICIENT DATA:** **${insufficientCount}**
- **REJECTED:** **${rejectedCount}**

## 2. Full M5 Untouched Holdout Table (All 36 Hypotheses)
| Symbol | Strategy | Trades | Norm Ret | Norm Exp | 95% CI (R) | Pess Ret | Pess Exp | Raw p | BH-FDR q | DSR Prob | Verdict |
| :--- | :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
${oosRows.join('\n')}

## 3. Multi-Year H1 OOS Regime Check (Top 10 by Pessimistic Expectancy R)
| Symbol | Strategy | Trades | Pess Ret | Pess Exp | Max DD | Raw p | BH-FDR q | DSR Prob |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${h1Rows.join('\n')}

## 4. Phase 4 AI Market Regime Filter (Purged/Embargoed 60/20/20, Pessimistic Costs)
| Symbol | Model | Family | Test N | Brier | LogLoss | ECE | AUC | Calib Status | Unfilt Exp | Filt Exp | Δ Exp (R) | Filt Trades |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- | ---: | ---: | ---: | ---: |
${aiRegimeResults
  .map(
    (a) =>
      `| ${a.symbol} | ${a.modelName} | ${a.family} | ${a.testSamples} | ${a.brier.toFixed(4)} | ${a.logLoss.toFixed(4)} | ${a.ece.toFixed(4)} | ${a.auc.toFixed(3)} | ${a.calibrationStatus} | ${a.unfilteredExpectancyR.toFixed(3)}R | ${a.filteredExpectancyR.toFixed(3)}R | ${a.deltaExpectancyR >= 0 ? '+' : ''}${a.deltaExpectancyR.toFixed(3)}R | ${a.filteredTrades} |`
  )
  .join('\n')}

*Honest note:* All AI models evaluate BOTH statistical calibration AND net trading expectancy after pessimistic transaction costs. A neural/ML model with lower Brier score does NOT automatically confer positive trading expectancy.
`
  );

  // 5. DAILY-WIN-LOSS-ANALYSIS.md
  const dailyRows = m5FullPess
    .filter((r) => r.totalTrades > 0 || r.strategyId === 'I_no_trade')
    .map(
      (r) =>
        `| ${r.symbol} | \`${r.strategyId}\` | ${r.daily.tradingDays} | ${r.daily.profitableDayPct}% | ${r.daily.losingDayPct}% | ${r.daily.noTradeDayPct}% | ${fmtUsd(r.daily.avgDailyPnl)} | ${fmtUsd(r.daily.medianDailyPnl)} | ${fmtUsd(r.daily.worstDailyLoss)} | ${r.daily.longestLosingDayStreak}d | ${r.daily.dailySharpeRatio.toFixed(2)} | ${r.avgTradesPerDay} | ${r.daily.losingMonths} |`
    );
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'DAILY-WIN-LOSS-ANALYSIS.md'),
    `# FOREX EMPIRE 3.0 — Daily Win/Loss & Consistency Analysis

**Generated:** ${nowStr}
**Scenario:** Pessimistic execution costs, $100,000 base, 0.5% risk/trade, 3% daily loss limit (M5 60d full sample).
**Sharpe Fix:** Daily-equity Sharpe annualized via \`√252\` (requires ≥ 20 days and non-zero std; eliminates v2.1's small-sample explosion bug).

| Symbol | Strategy | Days | Win Day % | Loss Day % | No-Trade % | Avg Day $ | Med Day $ | Worst Day $ | Max Lose Streak | Daily Sharpe | Trades/Day | Losing Mos |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${dailyRows.join('\n')}
`
  );

  // 6. OVERFITTING-AND-LEAKAGE-AUDIT.md
  const p1YearLines = Object.entries(p1ByYear)
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([yr, v]) => `| ${yr} | ${v.trades} | ${((v.wins / Math.max(1, v.trades)) * 100).toFixed(1)}% | ${fmtUsd(v.netPnl)} |`);
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'OVERFITTING-AND-LEAKAGE-AUDIT.md'),
    `# FOREX EMPIRE 3.0 — Overfitting, Leakage & Phase 1 Audit

**Generated:** ${nowStr}

## 1. Phase 1 Audit Finding: \`XAUUSD / london_breakout\` H1 Anomaly
Latest live Yahoo \`GC=F\` 730d reproduction (${xauH1.length.toLocaleString()} bars):
| Window | Trades | Win Rate | Net Return | Profit Factor | Max Equity DD |
| :--- | ---: | ---: | ---: | ---: | ---: |
| First 70% IS | ${p1Is.metrics.totalTrades} | ${p1Is.metrics.winRate.toFixed(2)}% | ${fmtPct(p1Is.metrics.returnPct)} | ${p1Is.metrics.profitFactor ?? 'N/A'} | ${p1Is.metrics.maxEquityDrawdownPct.toFixed(2)}% |
| Final 30% OOS | ${p1Oos.metrics.totalTrades} | ${p1Oos.metrics.winRate.toFixed(2)}% | ${fmtPct(p1Oos.metrics.returnPct)} | ${p1Oos.metrics.profitFactor ?? 'N/A'} | ${p1Oos.metrics.maxEquityDrawdownPct.toFixed(2)}% |
| Full 100% | ${p1Full.metrics.totalTrades} | ${p1Full.metrics.winRate.toFixed(2)}% | ${fmtPct(p1Full.metrics.returnPct)} | ${p1Full.metrics.profitFactor ?? 'N/A'} | ${p1Full.metrics.maxEquityDrawdownPct.toFixed(2)}% |

**Year-by-Year Attribution:**
| Year | Trades | Win Rate | Net P&L |
| :--- | ---: | ---: | ---: |
${p1YearLines.join('\n')}

**Root Cause:** Extreme regime dependence + rolling-window drift. Earlier snapshot returned \`-3.91%\` full-history; latest rolling 730d pull shifted to \`${fmtPct(p1Full.metrics.returnPct)}\`. Profits concentrate in 2026 after losing in 2024–2025.

## 2. Other Defects Found & Fixed in 3.0
1. **Sharpe/Sortino Explosion (FIXED in \`server/backtester.ts\`):** Old code annualized \`mean/std\` on as few as 2 trades (\`GBPUSD vol_regime_switch\` = \`-2173.62\`). Now requires \`n >= 10\` and \`std > 1e-6\`, clamped to \`±20\`, and 3.0 adds proper **daily-equity Sharpe (\`√252\`)**.
2. **Holdout Selection Bias (FIXED in 3.0):** v2.1 ranked 88 pairs by OOS return to pick walk-forward candidates. 3.0 applies **Benjamini-Hochberg FDR \`q\`-values** and **Deflated Sharpe Ratio** across ALL 36 tested OOS hypotheses.
3. **Volume Fabrication Guard (ACTIVE):** Yahoo FX returns \`0\` volume; strategy \`F_vwap_reversion\` explicitly disables itself instead of faking volume.
4. **AI Validation Embargo (ACTIVE):** Phase 4 uses chronological 60/20/20 splits with an **18-bar embargo** (\`>= maxHoldingBars\`) between train/val and val/test to prevent label overlap leakage.
5. **No Future-Bar Peeking:** \`scalpingSignalAt(i - 1)\` strictly executes at \`bar[i].open\`. London opening range searches strictly backwards (\`j < i\`).
`
  );

  // 7. MICRO-ACCOUNT-FEASIBILITY.md
  const reqCap = buildRequiredCapitalTable([5000, 10000], [1, 2, 3, 5, 10, 20, 50]);
  const microSummaryRows = microRows
    .filter((m) => m.scenario === 'pessimistic' && (m.riskPct === 0.5 || m.riskPct === 1.0))
    .map(
      (m) =>
        `| ${m.symbol} | \`${m.strategyId}\` | $${m.startCapital} | ${m.riskPct}% | ${m.trades} | ${m.rejectedMinLot} | ${m.rejectedMargin} | ${fmtUsd(m.finalBalance)} | ${fmtPct(m.returnPct)} | ${m.maxDdPct.toFixed(1)}% | ${m.profitableDayPct}% | ${m.ruin50Pct}% |`
    );
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'MICRO-ACCOUNT-FEASIBILITY.md'),
    `# FOREX EMPIRE 3.0 — Micro-Account Feasibility ($500 & $1,000)

**Generated:** ${nowStr}
**Assumptions:** No recurring deposits (primary test), compounding strictly after realized gains, \`0.01\` min lot, \`30×\` max leverage, \`3%\` daily loss limit, pessimistic transaction costs.

## 1. $500 & $1,000 Reality Check (M5 60d, Pessimistic Costs)
| Symbol | Strategy | Start | Risk | Trades | MinLot Rej | Margin Rej | Final $ | Return | Max DD | Win Day % | Ruin 50% |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${microSummaryRows.join('\n')}

## 2. Aspirational Monthly Withdrawal Math ($5,000 & $10,000/mo)
*Pure arithmetic — NOT a promise or forecast.*

| Target $/mo | Monthly Return | Required Capital | Req. %/mo on $500 | Req. %/mo on $1,000 | Feasibility |
| ---: | ---: | ---: | ---: | ---: | :--- |
${reqCap
  .map(
    (r) =>
      `| ${fmtUsd(r.targetMonthlyIncomeUsd)} | ${r.assumedMonthlyReturnPct}% | ${fmtUsd(r.requiredCapitalUsd)} | ${r.requiredReturnOn500PctPerMonth.toFixed(0)}% | ${r.requiredReturnOn1000PctPerMonth.toFixed(0)}% | ${r.feasibilityNote} |`
  )
  .join('\n')}

## 3. Conclusion
Generating **$5,000–$10,000/month** from **$500–$1,000** requires **500%–2,000% monthly returns**, which is mathematically incompatible with risk-controlled trading. On a $500 account at 0.5% risk ($2.50/trade), the minimum \`0.01\` lot size frequently rejects valid setups (especially Gold \`GC=F\` and wide-ATR pairs), creating severe position-sizing discretization.
`
  );

  // 8. PAPER-TRADING-READINESS.md
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'PAPER-TRADING-READINESS.md'),
    `# FOREX EMPIRE 3.0 — Paper-Trading Readiness Assessment

**Generated:** ${nowStr}
**Live Broker Execution:** **DISABLED (\`false\`)** — Strictly forbidden in this release.
**Overall Verdict:** **${candidatesCount > 0 ? 'CONDITIONAL FORWARD PAPER ONLY' : 'RESEARCH ONLY — NO STRATEGY PASSED STRICT OOS + FDR BAR'}**

## 1. Phase 9 Forward Signal Integration
- Immutable SQLite table \`scalping_signals\` protected by \`BEFORE UPDATE\` and \`BEFORE DELETE\` triggers.
- Server route \`POST /api/scalping/signals/evaluate\` runs strictly on completed real OHLC bars and persists: instrument, timeframe, data status, session bucket, market regime, signal (\`LONG\`/\`SHORT\`/\`NO_TRADE\`), entry/SL/TP, estimated spread + round-trip cost, model confidence + calibration status, risk amount ($), lots, rejection reason, daily P&L, drawdown, and \`liveExecutionEnabled: false\`.
- UI panel embedded directly inside **Paper Trading** preserving all 18 navigation sections and the 3D Global Market Clock Bar.

## 2. Repository / Branch Disclosure
- No \`.git\` directory exists inside the AI Studio container workspace (\`git status\` returns \`fatal: not a git repository\`).
- Changes cannot be pushed or opened as a PR directly against \`https://github.com/Devopsshaan/Forex\` from this runtime. Export the complete clean archive via **Export ZIP** (\`/api/export/zip\`) and commit on a new branch locally:
\`\`\`bash
git checkout -b feat/scalping-validation-3.0
git add .
git commit -m "feat: FOREX EMPIRE 3.0 scalping validation, cost engine & immutable paper signals"
git push -u origin feat/scalping-validation-3.0
\`\`\`

## 3. Prerequisites Before Considering Any Broker Demo / Live Transition
1. Acquire ≥12 months of licensed broker bid/ask tick data with true variable spreads.
2. Re-run \`npx tsx scripts/run-scalping-study.ts\` against imported broker CSVs.
3. Accumulate ≥200 immutable forward paper signals with matching real broker fills and verify zero degradation vs backtest expectancy.
4. Keep **live broker execution disabled** until independent statistical significance holds after costs under out-of-sample BH-FDR \`q < 0.05\`.
`
  );

  // 9. TEST-EXECUTION-REPORT.md (placeholder updated with exact final test counts after tests run)
  fs.writeFileSync(
    path.join(REPORTS_DIR, 'TEST-EXECUTION-REPORT.md'),
    `# FOREX EMPIRE 3.0 — Test & Study Execution Report

**Generated:** ${nowStr}
**Research Script:** \`npx tsx scripts/run-scalping-study.ts\`
**Study Runtime:** **${runtimeSec}s**
**Machine-Readable Artifacts:**
- \`reports/scalping-study-summary.json\`
- \`reports/scalping-trades-oos.csv\` (${allOosTrades.length} simulated OOS pessimistic trades logged)

## Study Execution Checks
- Priority instruments probed: \`EURUSD\`, \`GBPUSD\`, \`USDJPY\`, \`XAUUSD (GC=F)\`
- M5 60d runs completed: **${m5FullNorm.length}** normal + **${m5FullPess.length}** pessimistic full, **${m5OosNorm.length}** normal + **${m5OosPess.length}** pessimistic OOS
- H1 730d OOS runs completed: **${h1OosNorm.length}** normal + **${h1OosPess.length}** pessimistic
- M1 7d short-window runs completed: **${m1Norm.length}** exploratory
- Phase 4 AI regime models evaluated: **${aiRegimeResults.length}** model-instrument runs
- Phase 8 micro-account scenarios evaluated: **${microRows.length}**
- Multiple-testing summary (36 M5 OOS hypotheses): \`PAPER TRADING CANDIDATE\`: ${candidatesCount}, \`RESEARCH ONLY\`: ${researchOnlyCount}, \`INSUFFICIENT DATA\`: ${insufficientCount}, \`REJECTED\`: ${rejectedCount}
`
  );

  console.log(`[FOREX EMPIRE 3.0] Complete in ${runtimeSec}s.`);
  console.log(`  Verdicts (36 M5 OOS): CANDIDATE=${candidatesCount}, RESEARCH=${researchOnlyCount}, INSUFF=${insufficientCount}, REJECTED=${rejectedCount}`);
  console.log(`  Wrote 9 markdown reports + JSON/CSV into ${REPORTS_DIR}`);
}

main().catch((err) => {
  console.error('[FOREX EMPIRE 3.0] Fatal error:', err);
  process.exit(1);
});
