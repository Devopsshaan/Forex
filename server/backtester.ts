import crypto from 'node:crypto';
import type {
  BacktestConfig,
  BacktestMetrics,
  BacktestResult,
  BacktestTrade,
  DataSourceStatus,
  InstrumentConfig,
  MarketRegime,
  OHLCBar,
  StrategyId,
} from '../src/shared/types.ts';
import { buildFeatureMatrix, classifyRegime, computeAtr, computeEma, computeRsi } from './features.ts';

function computeSignalAt(
  i: number,
  bars: OHLCBar[],
  emaFast: number[],
  emaSlow: number[],
  rsi: number[],
  atr: number[],
  strategyId: StrategyId,
  params: Record<string, number>,
  neuralScores: Map<number, number>
): 'LONG' | 'SHORT' | 'FLAT' {
  if (i < 52) return 'FLAT';
  const b = bars[i];
  const prev = bars[i - 1];

  if (strategyId === 'trend_following') {
    const crossUp = emaFast[i - 1] <= emaSlow[i - 1] && emaFast[i] > emaSlow[i];
    const crossDown = emaFast[i - 1] >= emaSlow[i - 1] && emaFast[i] < emaSlow[i];
    if (crossUp && b.close > emaSlow[i]) return 'LONG';
    if (crossDown && b.close < emaSlow[i]) return 'SHORT';
    return 'FLAT';
  }

  if (strategyId === 'breakout') {
    const lookback = Math.max(8, Math.min(40, Math.round(params.breakoutPeriod ?? 20)));
    let maxH = -Infinity;
    let minL = Infinity;
    for (let j = i - lookback; j < i; j++) {
      if (bars[j].high > maxH) maxH = bars[j].high;
      if (bars[j].low < minL) minL = bars[j].low;
    }
    if (b.close > maxH) return 'LONG';
    if (b.close < minL) return 'SHORT';
    return 'FLAT';
  }

  if (strategyId === 'mean_reversion') {
    const ov = params.rsiOversold ?? 30;
    const ob = params.rsiOverbought ?? 70;
    if (rsi[i - 1] <= ov && rsi[i] > ov) return 'LONG';
    if (rsi[i - 1] >= ob && rsi[i] < ob) return 'SHORT';
    return 'FLAT';
  }

  if (strategyId === 'momentum') {
    const momBars = Math.max(3, Math.min(20, Math.round(params.momentumPeriod ?? 8)));
    const ret = b.close - bars[i - momBars].close;
    const threshold = atr[i] * 0.9;
    if (ret > threshold && prev.close <= bars[i - momBars - 1].close + threshold) return 'LONG';
    if (ret < -threshold && prev.close >= bars[i - momBars - 1].close - threshold) return 'SHORT';
    return 'FLAT';
  }

  if (strategyId === 'neural_prediction') {
    const score = neuralScores.get(i);
    if (score === undefined) return 'FLAT';
    const thresh = params.probThreshold ?? 0.56;
    if (score >= thresh) return 'LONG';
    if (score <= 1 - thresh) return 'SHORT';
    return 'FLAT';
  }

  // adaptive_ensemble: combines trend filter + mean reversion in ranging regimes + neural score gate
  const regime = classifyRegime(emaFast[i], emaSlow[i], atr[i], atr[Math.max(0, i - 14)], b.close);
  const score = neuralScores.get(i) ?? 0.5;
  if (regime === 'TRENDING_UP' && score > 0.52 && b.close > emaFast[i]) return 'LONG';
  if (regime === 'TRENDING_DOWN' && score < 0.48 && b.close < emaFast[i]) return 'SHORT';
  if (regime === 'RANGING_LOW_VOL') {
    if (rsi[i] < 32 && score > 0.5) return 'LONG';
    if (rsi[i] > 68 && score < 0.5) return 'SHORT';
  }
  return 'FLAT';
}

/**
 * Generates strictly chronological causal out-of-sample logistic scores using ONLY past bars.
 * Warmup uses first 120 bars; scores for bar i only ever see labels resolved BEFORE bar i.
 */
function buildCausalNeuralScores(bars: OHLCBar[]): Map<number, number> {
  const scores = new Map<number, number>();
  const fvs = buildFeatureMatrix(bars, 30);
  if (fvs.length < 140) return scores;

  const d = fvs[0].values.length;
  const w = new Array<number>(d).fill(0);
  let b = 0;
  const lr = 0.04;
  const l2 = 0.05;

  for (let k = 1; k < fvs.length; k++) {
    // 1. Update online SGD weights using bar k-1 -> k outcome (strictly past & known at bar k)
    const prevFv = fvs[k - 1];
    const target = bars[fvs[k].index].close > prevFv.close ? 1 : 0;
    let zPrev = b;
    for (let j = 0; j < d; j++) zPrev += w[j] * prevFv.values[j];
    const pPrev = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, zPrev))));
    const err = pPrev - target;
    for (let j = 0; j < d; j++) {
      w[j] -= lr * (err * prevFv.values[j] + l2 * w[j]);
    }
    b -= lr * err;

    // 2. Only emit prediction after 100 online observations
    if (k >= 100) {
      const curFv = fvs[k];
      let z = b;
      for (let j = 0; j < d; j++) z += w[j] * curFv.values[j];
      const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
      scores.set(curFv.index, p);
    }
  }
  return scores;
}

export function runBacktest(
  bars: OHLCBar[],
  instrument: InstrumentConfig,
  config: BacktestConfig,
  datasetVersion: string,
  dataStatus: DataSourceStatus,
  isSynthetic: boolean
): BacktestResult {
  if (bars.length < 60) {
    throw new Error('At least 60 historical bars are required to execute a chronological backtest.');
  }

  const closes = bars.map((b) => b.close);
  const fastPeriod = Math.max(4, Math.min(30, Math.round(config.strategyParams?.fastEma ?? 9)));
  const slowPeriod = Math.max(fastPeriod + 4, Math.min(80, Math.round(config.strategyParams?.slowEma ?? 21)));
  const emaFast = computeEma(closes, fastPeriod);
  const emaSlow = computeEma(closes, slowPeriod);
  const ema50 = computeEma(closes, 50);
  const atr = computeAtr(bars, 14);
  const rsi = computeRsi(closes, 14);

  const needsNeural = config.strategyId === 'neural_prediction' || config.strategyId === 'adaptive_ensemble';
  const neuralScores = needsNeural ? buildCausalNeuralScores(bars) : new Map<number, number>();

  const pipSize = instrument.pipSize;
  const contractSize = instrument.contractSize;
  // Convert quote-currency P&L to USD approximately for JPY/CHF/CAD quote pairs
  const usdConversion = (price: number): number => {
    if (instrument.quoteCurrency === 'USD') return 1;
    return price > 0 ? 1 / price : 1;
  };

  let balance = config.initialBalance;
  let peakBalance = balance;
  let peakEquity = balance;
  let maxBalDdAbs = 0;
  let maxBalDdPct = 0;
  let maxEqDdPct = 0;

  let openPos: {
    id: number;
    direction: 'LONG' | 'SHORT';
    entryIdx: number;
    entryTime: number;
    entryPrice: number;
    stopLoss: number;
    takeProfit: number;
    lots: number;
    spreadCost: number;
    commissionCost: number;
    slippageCost: number;
    regimeAtEntry: MarketRegime;
  } | null = null;

  let tradeId = 0;
  const trades: BacktestTrade[] = [];
  const equityCurve: BacktestResult['equityCurve'] = [];

  for (let i = 52; i < bars.length; i++) {
    const bar = bars[i];
    const barSpreadPips = Math.max(0, config.spreadPips > 0 ? config.spreadPips : bar.spreadPips);
    const halfSpread = (barSpreadPips * pipSize) / 2;
    const slippage = config.slippagePips * pipSize;

    // 1. Check exits on currently open position using current bar OHLC
    if (openPos) {
      let exitPrice: number | null = null;
      let exitReason: BacktestTrade['exitReason'] | null = null;
      let ambiguous = false;

      if (openPos.direction === 'LONG') {
        const hitSl = bar.low - halfSpread <= openPos.stopLoss;
        const hitTp = bar.high - halfSpread >= openPos.takeProfit;
        if (hitSl && hitTp) {
          // Conservative assumption: SL executes before TP when intrabar ordering is unknown
          exitPrice = openPos.stopLoss - slippage;
          exitReason = 'STOP_LOSS';
          ambiguous = true;
        } else if (hitSl) {
          exitPrice = Math.min(openPos.stopLoss, bar.open - halfSpread) - slippage;
          exitReason = 'STOP_LOSS';
        } else if (hitTp) {
          exitPrice = openPos.takeProfit - slippage;
          exitReason = 'TAKE_PROFIT';
        }
      } else {
        const hitSl = bar.high + halfSpread >= openPos.stopLoss;
        const hitTp = bar.low + halfSpread <= openPos.takeProfit;
        if (hitSl && hitTp) {
          exitPrice = openPos.stopLoss + slippage;
          exitReason = 'STOP_LOSS';
          ambiguous = true;
        } else if (hitSl) {
          exitPrice = Math.max(openPos.stopLoss, bar.open + halfSpread) + slippage;
          exitReason = 'STOP_LOSS';
        } else if (hitTp) {
          exitPrice = openPos.takeProfit + slippage;
          exitReason = 'TAKE_PROFIT';
        }
      }

      if (i === bars.length - 1 && exitPrice === null) {
        exitPrice = openPos.direction === 'LONG' ? bar.close - halfSpread - slippage : bar.close + halfSpread + slippage;
        exitReason = 'END_OF_DATA';
      }

      if (exitPrice !== null && exitReason !== null) {
        const holdingBars = i - openPos.entryIdx;
        const priceDiff = openPos.direction === 'LONG' ? exitPrice - openPos.entryPrice : openPos.entryPrice - exitPrice;
        const grossPnl = priceDiff * openPos.lots * contractSize * usdConversion(exitPrice);
        const daysHeld = Math.max(0, (bar.timestamp - openPos.entryTime) / 86400);
        const swapRate = openPos.direction === 'LONG' ? config.swapLongPerLot : config.swapShortPerLot;
        const swapCost = Number((Math.floor(daysHeld) * -swapRate * openPos.lots).toFixed(2));
        const netPnl = grossPnl - openPos.commissionCost - swapCost;

        balance += netPnl;
        if (balance > peakBalance) peakBalance = balance;
        const ddAbs = peakBalance - balance;
        const ddPct = peakBalance > 0 ? (ddAbs / peakBalance) * 100 : 0;
        if (ddAbs > maxBalDdAbs) maxBalDdAbs = ddAbs;
        if (ddPct > maxBalDdPct) maxBalDdPct = ddPct;

        trades.push({
          id: openPos.id,
          direction: openPos.direction,
          entryTime: openPos.entryTime,
          exitTime: bar.timestamp,
          entryPrice: Number(openPos.entryPrice.toFixed(instrument.digits)),
          exitPrice: Number(exitPrice.toFixed(instrument.digits)),
          stopLoss: Number(openPos.stopLoss.toFixed(instrument.digits)),
          takeProfit: Number(openPos.takeProfit.toFixed(instrument.digits)),
          lots: Number(openPos.lots.toFixed(2)),
          grossPnl: Number(grossPnl.toFixed(2)),
          spreadCost: Number(openPos.spreadCost.toFixed(2)),
          commissionCost: Number(openPos.commissionCost.toFixed(2)),
          slippageCost: Number(openPos.slippageCost.toFixed(2)),
          swapCost,
          netPnl: Number(netPnl.toFixed(2)),
          exitReason,
          holdingBars,
          intrabarAmbiguityFlag: ambiguous,
          regimeAtEntry: openPos.regimeAtEntry,
        });
        openPos = null;
      }
    }

    // 2. Entry signal decided strictly on COMPLETED previous bar (i - 1) and filled at current bar OPEN (no look-ahead!)
    if (!openPos && i < bars.length - 1 && balance > 0) {
      const sig = computeSignalAt(
        i - 1,
        bars,
        emaFast,
        emaSlow,
        rsi,
        atr,
        config.strategyId,
        config.strategyParams ?? {},
        neuralScores
      );

      if (sig !== 'FLAT') {
        const stopDist = Math.max(pipSize * 5, atr[i - 1] * config.stopLossAtrMult);
        const tpDist = Math.max(pipSize * 8, atr[i - 1] * config.takeProfitAtrMult);
        const riskUsd = balance * (Math.min(5, Math.max(0.1, config.riskPerTradePct)) / 100);
        const dollarPerPriceUnitPerLot = contractSize * usdConversion(bar.open);
        const rawLots = riskUsd / Math.max(1e-6, stopDist * dollarPerPriceUnitPerLot);
        const maxMarginLots = (balance * config.maxLeverage) / Math.max(1e-6, bar.open * dollarPerPriceUnitPerLot);
        const lots = Math.max(0.01, Math.min(20, rawLots, maxMarginLots * 0.5));

        const entryPrice = sig === 'LONG' ? bar.open + halfSpread + slippage : bar.open - halfSpread - slippage;
        const stopLoss = sig === 'LONG' ? entryPrice - stopDist : entryPrice + stopDist;
        const takeProfit = sig === 'LONG' ? entryPrice + tpDist : entryPrice - tpDist;
        const spreadCost = barSpreadPips * pipSize * lots * contractSize * usdConversion(bar.open);
        const commissionCost = config.commissionPerLot * lots;
        const slippageCost = slippage * lots * contractSize * usdConversion(bar.open);

        tradeId++;
        openPos = {
          id: tradeId,
          direction: sig,
          entryIdx: i,
          entryTime: bar.timestamp,
          entryPrice,
          stopLoss,
          takeProfit,
          lots,
          spreadCost,
          commissionCost,
          slippageCost,
          regimeAtEntry: classifyRegime(emaFast[i - 1], ema50[i - 1], atr[i - 1], atr[Math.max(0, i - 15)], bars[i - 1].close),
        };
      }
    }

    // 3. Record equity curve point
    let floating = 0;
    if (openPos) {
      const mark = openPos.direction === 'LONG' ? bar.close - halfSpread : bar.close + halfSpread;
      const diff = openPos.direction === 'LONG' ? mark - openPos.entryPrice : openPos.entryPrice - mark;
      floating = diff * openPos.lots * contractSize * usdConversion(mark);
    }
    const equity = balance + floating;
    if (equity > peakEquity) peakEquity = equity;
    const eqDdPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (eqDdPct > maxEqDdPct) maxEqDdPct = eqDdPct;

    equityCurve.push({
      timestamp: bar.timestamp,
      balance: Number(balance.toFixed(2)),
      equity: Number(equity.toFixed(2)),
      drawdownPct: Number(eqDdPct.toFixed(2)),
    });
  }

  // Compute institutional summary metrics
  const winning = trades.filter((t) => t.netPnl > 0);
  const losing = trades.filter((t) => t.netPnl <= 0);
  const grossProfit = winning.reduce((a, b) => a + b.netPnl, 0);
  const grossLoss = Math.abs(losing.reduce((a, b) => a + b.netPnl, 0));
  const netProfit = balance - config.initialBalance;

  let maxConsecLoss = 0;
  let curConsecLoss = 0;
  for (const t of trades) {
    if (t.netPnl <= 0) {
      curConsecLoss++;
      if (curConsecLoss > maxConsecLoss) maxConsecLoss = curConsecLoss;
    } else {
      curConsecLoss = 0;
    }
  }

  // Per-trade returns for Sharpe/Sortino
  const rets = trades.map((t) => t.netPnl / config.initialBalance);
  const meanRet = rets.length > 0 ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdRet = rets.length > 1 ? Math.sqrt(rets.reduce((a, b) => a + (b - meanRet) ** 2, 0) / (rets.length - 1)) : 0;
  const downRets = rets.filter((r) => r < 0);
  const downDev = downRets.length > 0 ? Math.sqrt(downRets.reduce((a, b) => a + b * b, 0) / downRets.length) : 0;
  const annFactor = Math.sqrt(Math.max(1, trades.length));
  const sharpeRatio = stdRet > 1e-9 ? (meanRet / stdRet) * annFactor : 0;
  const sortinoRatio = downDev > 1e-9 ? (meanRet / downDev) * annFactor : 0;

  // Monthly breakdown
  const monthMap = new Map<string, { pnl: number; trades: number }>();
  for (const t of trades) {
    const d = new Date(t.exitTime * 1000);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const entry = monthMap.get(key) ?? { pnl: 0, trades: 0 };
    entry.pnl += t.netPnl;
    entry.trades += 1;
    monthMap.set(key, entry);
  }
  const monthlyPerformance = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({
      month,
      netPnl: Number(v.pnl.toFixed(2)),
      trades: v.trades,
      returnPct: Number(((v.pnl / config.initialBalance) * 100).toFixed(2)),
    }));

  const metrics: BacktestMetrics = {
    totalTrades: trades.length,
    winningTrades: winning.length,
    losingTrades: losing.length,
    winRate: trades.length > 0 ? Number(((winning.length / trades.length) * 100).toFixed(2)) : 0,
    grossProfit: Number(grossProfit.toFixed(2)),
    grossLoss: Number(grossLoss.toFixed(2)),
    netProfit: Number(netProfit.toFixed(2)),
    returnPct: Number(((netProfit / config.initialBalance) * 100).toFixed(2)),
    profitFactor: grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(3)) : null,
    expectedValue: trades.length > 0 ? Number((netProfit / trades.length).toFixed(2)) : 0,
    maxBalanceDrawdownPct: Number(maxBalDdPct.toFixed(2)),
    maxEquityDrawdownPct: Number(maxEqDdPct.toFixed(2)),
    maxBalanceDrawdownAbs: Number(maxBalDdAbs.toFixed(2)),
    sharpeRatio: Number(sharpeRatio.toFixed(3)),
    sortinoRatio: Number(sortinoRatio.toFixed(3)),
    recoveryFactor: maxBalDdAbs > 0 ? Number((netProfit / maxBalDdAbs).toFixed(3)) : null,
    avgHoldingBars:
      trades.length > 0 ? Number((trades.reduce((a, b) => a + b.holdingBars, 0) / trades.length).toFixed(1)) : 0,
    maxConsecutiveLosses: maxConsecLoss,
    finalBalance: Number(balance.toFixed(2)),
    totalSpreadCost: Number(trades.reduce((a, b) => a + b.spreadCost, 0).toFixed(2)),
    totalCommissionCost: Number(trades.reduce((a, b) => a + b.commissionCost, 0).toFixed(2)),
    totalSlippageCost: Number(trades.reduce((a, b) => a + b.slippageCost, 0).toFixed(2)),
    totalSwapCost: Number(trades.reduce((a, b) => a + b.swapCost, 0).toFixed(2)),
    intrabarAmbiguousTrades: trades.filter((t) => t.intrabarAmbiguityFlag).length,
  };

  const reproPayload = JSON.stringify({ config, datasetVersion, strategyVersion: 'strat-1.0.0', barCount: bars.length });
  const reproducibilityHash = crypto.createHash('sha256').update(reproPayload).digest('hex').slice(0, 16);

  return {
    runId: `bt_${crypto.randomUUID().slice(0, 8)}`,
    createdAt: new Date().toISOString(),
    config,
    datasetVersion,
    isSynthetic,
    dataStatus,
    strategyVersion: 'strat-1.0.0',
    executionDisclosure:
      'Signals are evaluated strictly on bar[t-1] close and entered at bar[t] open with bid/ask spread, slippage, commission, and swap. When both stop-loss and take-profit fall inside the same OHLC bar, stop-loss is executed first (conservative worst-case assumption).',
    metrics,
    trades,
    equityCurve: equityCurve.length > 240 ? equityCurve.filter((_, idx) => idx % Math.ceil(equityCurve.length / 240) === 0 || idx === equityCurve.length - 1) : equityCurve,
    monthlyPerformance,
    reproducibilityHash,
  };
}
