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
import { MARKET_CENTERS, getZonedParts, isMarketCenterOpenAt } from '../src/shared/marketClock.ts';
import { buildCompletedHigherTimeframeSeries, type CompletedHtfSnapshot } from './htfConfirm.ts';

function computeSignalAt(
  i: number,
  bars: OHLCBar[],
  emaFast: number[],
  emaSlow: number[],
  ema50: number[],
  ema200: number[],
  rsi: number[],
  atr: number[],
  strategyId: StrategyId,
  params: Record<string, number>,
  neuralScores: Map<number, number>,
  htfSeries: CompletedHtfSnapshot[] | null
): 'LONG' | 'SHORT' | 'FLAT' {
  if (strategyId === 'no_trade_baseline') return 'FLAT';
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

  if (strategyId === 'london_breakout') {
    const dt = new Date(b.timestamp * 1000);
    const ldnCenter = MARKET_CENTERS[2]; // Europe/London
    if (!isMarketCenterOpenAt(ldnCenter, dt)) return 'FLAT';
    const ldnParts = getZonedParts(dt, ldnCenter.timeZone);
    if (ldnParts.hour < 8 || ldnParts.hour > 11) return 'FLAT';
    let maxH = -Infinity;
    let minL = Infinity;
    for (let j = Math.max(0, i - 8); j < i; j++) {
      if (bars[j].high > maxH) maxH = bars[j].high;
      if (bars[j].low < minL) minL = bars[j].low;
    }
    if (b.close > maxH && emaFast[i] >= emaSlow[i]) return 'LONG';
    if (b.close < minL && emaFast[i] <= emaSlow[i]) return 'SHORT';
    return 'FLAT';
  }

  if (strategyId === 'ny_momentum') {
    const dt = new Date(b.timestamp * 1000);
    const nyCenter = MARKET_CENTERS[3]; // America/New_York
    if (!isMarketCenterOpenAt(nyCenter, dt)) return 'FLAT';
    const nyParts = getZonedParts(dt, nyCenter.timeZone);
    if (nyParts.hour < 8 || nyParts.hour > 12) return 'FLAT';
    const ret = b.close - bars[i - 4].close;
    const thresh = atr[i] * 0.75;
    if (ret > thresh && b.close > emaFast[i]) return 'LONG';
    if (ret < -thresh && b.close < emaFast[i]) return 'SHORT';
    return 'FLAT';
  }

  if (strategyId === 'ldn_ny_overlap') {
    const dt = new Date(b.timestamp * 1000);
    if (!isMarketCenterOpenAt(MARKET_CENTERS[2], dt) || !isMarketCenterOpenAt(MARKET_CENTERS[3], dt)) {
      return 'FLAT';
    }
    const crossUp = emaFast[i] > emaSlow[i] && prev.close <= emaFast[i - 1] && b.close > emaFast[i];
    const crossDown = emaFast[i] < emaSlow[i] && prev.close >= emaFast[i - 1] && b.close < emaFast[i];
    if (crossUp && rsi[i] > 48 && rsi[i] < 72) return 'LONG';
    if (crossDown && rsi[i] < 52 && rsi[i] > 28) return 'SHORT';
    return 'FLAT';
  }

  if (strategyId === 'vol_regime_switch') {
    const regime = classifyRegime(emaFast[i], emaSlow[i], atr[i], atr[Math.max(0, i - 14)], b.close);
    if (regime === 'HIGH_VOL_CHOP') return 'FLAT';
    if (regime === 'TRENDING_UP' && emaFast[i - 1] <= emaSlow[i - 1] && emaFast[i] > emaSlow[i]) return 'LONG';
    if (regime === 'TRENDING_DOWN' && emaFast[i - 1] >= emaSlow[i - 1] && emaFast[i] < emaSlow[i]) return 'SHORT';
    if (regime === 'RANGING_LOW_VOL') {
      if (rsi[i - 1] <= 30 && rsi[i] > 30) return 'LONG';
      if (rsi[i - 1] >= 70 && rsi[i] < 70) return 'SHORT';
    }
    return 'FLAT';
  }

  if (strategyId === 'mtf_confirm') {
    // Genuine strictly causal completed higher-timeframe confirmation (H1+H4 for intraday, H4+D1 for H1)
    const htf = htfSeries?.[i];
    if (!htf || htf.bias === 0) return 'FLAT';
    const crossUp = emaFast[i - 1] <= emaSlow[i - 1] && emaFast[i] > emaSlow[i];
    const crossDown = emaFast[i - 1] >= emaSlow[i - 1] && emaFast[i] < emaSlow[i];
    if (htf.bias === 1 && crossUp) return 'LONG';
    if (htf.bias === -1 && crossDown) return 'SHORT';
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

const _nyHourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', hour12: false });
const _nyWeekdayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' });
const _rolloverCache = new Map<number, { ts: number; units: number } | null>();

function getRolloverEventForUtcDay(dayTs: number): { ts: number; units: number } | null {
  const cached = _rolloverCache.get(dayTs);
  if (cached !== undefined) return cached;
  let found: { ts: number; units: number } | null = null;
  for (const candidateHour of [21, 22]) {
    const ts = dayTs + candidateHour * 3600;
    const nyHour = Number(_nyHourFmt.format(new Date(ts * 1000))) % 24;
    if (nyHour === 17) {
      const wd = _nyWeekdayFmt.format(new Date(ts * 1000));
      if (wd === 'Sat' || wd === 'Sun') {
        found = null;
      } else {
        found = { ts, units: wd === 'Wed' ? 3 : 1 };
      }
      break;
    }
  }
  _rolloverCache.set(dayTs, found);
  return found;
}

/**
 * Counts FX rollover nights (17:00 America/New_York) crossed between entrySec and exitSec.
 * Applies standard triple swap on Wednesday rollover (covering Sat+Sun settlement) and skips Fri->Sun.
 * Day-level cached so 17,000+ bar backtests execute in milliseconds.
 */
export function countRolloverUnits(entrySec: number, exitSec: number): number {
  if (exitSec <= entrySec) return 0;
  let units = 0;
  const startDay = Math.floor(entrySec / 86400) * 86400;
  for (let dayTs = startDay; dayTs <= exitSec; dayTs += 86400) {
    const ev = getRolloverEventForUtcDay(dayTs);
    if (ev && ev.ts > entrySec && ev.ts <= exitSec) {
      units += ev.units;
    }
  }
  return units;
}

export function calcQuoteToUsdFactor(instrument: InstrumentConfig, price: number): number {
  if (instrument.quoteCurrency.toUpperCase() === 'USD') return 1;
  if (instrument.baseCurrency.toUpperCase() === 'USD') return price > 0 ? 1 / price : 1;
  throw new Error(
    `Non-USD cross conversion unavailable for ${instrument.symbol} (${instrument.baseCurrency}/${instrument.quoteCurrency}). Provide a USD quote FX pair or USD-quoted instrument.`
  );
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

  // Validate USD conversion upfront (never silently mis-convert non-USD crosses)
  calcQuoteToUsdFactor(instrument, bars[0].close);

  const closes = bars.map((b) => b.close);
  const fastPeriod = Math.max(4, Math.min(30, Math.round(config.strategyParams?.fastEma ?? 9)));
  const slowPeriod = Math.max(fastPeriod + 4, Math.min(80, Math.round(config.strategyParams?.slowEma ?? 21)));
  const emaFast = computeEma(closes, fastPeriod);
  const emaSlow = computeEma(closes, slowPeriod);
  const ema50 = computeEma(closes, 50);
  const ema200 = computeEma(closes, 200);
  const atr = computeAtr(bars, 14);
  const rsi = computeRsi(closes, 14);

  const needsNeural = config.strategyId === 'neural_prediction' || config.strategyId === 'adaptive_ensemble';
  const neuralScores = needsNeural ? buildCausalNeuralScores(bars) : new Map<number, number>();
  const htfSeries = config.strategyId === 'mtf_confirm' ? buildCompletedHigherTimeframeSeries(bars, config.timeframe) : null;

  const pipSize = instrument.pipSize;
  const contractSize = instrument.contractSize;
  const usdConversion = (price: number): number => calcQuoteToUsdFactor(instrument, price);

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
    entryMidPrice: number;
    entryPrice: number;
    entrySpreadPips: number;
    stopLoss: number;
    takeProfit: number;
    lots: number;
    entrySpreadCost: number;
    entrySlippageCost: number;
    commissionCost: number;
    regimeAtEntry: MarketRegime;
  } | null = null;

  let tradeId = 0;
  const trades: BacktestTrade[] = [];
  const equityCurve: BacktestResult['equityCurve'] = [];

  const checkExitOnBar = (bar: OHLCBar, barIdx: number, barSpreadPips: number, slippage: number) => {
    if (!openPos) return;
    const halfSpread = (barSpreadPips * pipSize) / 2;
    let exitPrice: number | null = null;
    let exitMidPrice: number | null = null;
    let exitReason: BacktestTrade['exitReason'] | null = null;
    let ambiguous = false;

    if (openPos.direction === 'LONG') {
      const hitSl = bar.low - halfSpread <= openPos.stopLoss;
      const hitTp = bar.high - halfSpread >= openPos.takeProfit;
      if (hitSl && hitTp) {
        // Conservative worst-case tie-break: SL fills before TP when intrabar sequence is unknown
        exitPrice = openPos.stopLoss - slippage;
        exitMidPrice = openPos.stopLoss + halfSpread;
        exitReason = 'STOP_LOSS';
        ambiguous = true;
      } else if (hitSl) {
        const fillBase = Math.min(openPos.stopLoss, bar.open - halfSpread);
        exitPrice = fillBase - slippage;
        exitMidPrice = fillBase + halfSpread;
        exitReason = 'STOP_LOSS';
      } else if (hitTp) {
        exitPrice = openPos.takeProfit - slippage;
        exitMidPrice = openPos.takeProfit + halfSpread;
        exitReason = 'TAKE_PROFIT';
      }
    } else {
      const hitSl = bar.high + halfSpread >= openPos.stopLoss;
      const hitTp = bar.low + halfSpread <= openPos.takeProfit;
      if (hitSl && hitTp) {
        exitPrice = openPos.stopLoss + slippage;
        exitMidPrice = openPos.stopLoss - halfSpread;
        exitReason = 'STOP_LOSS';
        ambiguous = true;
      } else if (hitSl) {
        const fillBase = Math.max(openPos.stopLoss, bar.open + halfSpread);
        exitPrice = fillBase + slippage;
        exitMidPrice = fillBase - halfSpread;
        exitReason = 'STOP_LOSS';
      } else if (hitTp) {
        exitPrice = openPos.takeProfit + slippage;
        exitMidPrice = openPos.takeProfit - halfSpread;
        exitReason = 'TAKE_PROFIT';
      }
    }

    if (barIdx === bars.length - 1 && exitPrice === null) {
      exitPrice = openPos.direction === 'LONG' ? bar.close - halfSpread - slippage : bar.close + halfSpread + slippage;
      exitMidPrice = bar.close;
      exitReason = 'END_OF_DATA';
    }

    if (exitPrice !== null && exitMidPrice !== null && exitReason !== null) {
      const holdingBars = barIdx - openPos.entryIdx;
      const dirSign = openPos.direction === 'LONG' ? 1 : -1;
      const convExit = usdConversion(exitPrice);
      const filledDiff = dirSign * (exitPrice - openPos.entryPrice);
      const midDiff = dirSign * (exitMidPrice - openPos.entryMidPrice);
      const midGrossPnl = midDiff * openPos.lots * contractSize * convExit;
      const exitSpreadCost = halfSpread * openPos.lots * contractSize * convExit;
      const exitSlippageCost = slippage * openPos.lots * contractSize * convExit;
      const totalSpreadCost = openPos.entrySpreadCost + exitSpreadCost;
      const totalSlippageCost = openPos.entrySlippageCost + exitSlippageCost;
      const filledGrossPnl = filledDiff * openPos.lots * contractSize * convExit;

      // Rollover swap (17:00 America/New_York, 3x Wednesday, skips weekends). Negative rate = cost paid.
      const rolloverUnits = countRolloverUnits(openPos.entryTime, bar.timestamp);
      const swapRate = openPos.direction === 'LONG' ? config.swapLongPerLot : config.swapShortPerLot;
      const swapCost = Number((rolloverUnits * -swapRate * openPos.lots).toFixed(2));
      const netPnl = filledGrossPnl - openPos.commissionCost - swapCost;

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
        grossPnl: Number(midGrossPnl.toFixed(2)),
        spreadCost: Number(totalSpreadCost.toFixed(2)),
        commissionCost: Number(openPos.commissionCost.toFixed(2)),
        slippageCost: Number(totalSlippageCost.toFixed(2)),
        swapCost,
        netPnl: Number(netPnl.toFixed(2)),
        exitReason,
        holdingBars,
        intrabarAmbiguityFlag: ambiguous,
        regimeAtEntry: openPos.regimeAtEntry,
      });
      openPos = null;
    }
  };

  for (let i = 52; i < bars.length; i++) {
    const bar = bars[i];
    // Respect explicit spreadPips === 0 for zero-cost sensitivity tests!
    const barSpreadPips = Math.max(0, Number.isFinite(config.spreadPips) && config.spreadPips >= 0 ? config.spreadPips : bar.spreadPips);
    const halfSpread = (barSpreadPips * pipSize) / 2;
    const slippage = Math.max(0, config.slippagePips) * pipSize;

    // 1. Check exits on currently open position using current bar OHLC
    if (openPos) {
      checkExitOnBar(bar, i, barSpreadPips, slippage);
    }

    // 2. Entry signal decided strictly on COMPLETED previous bar (i - 1) and filled at current bar OPEN
    if (!openPos && i < bars.length - 1 && balance > 0) {
      const sig = computeSignalAt(
        i - 1,
        bars,
        emaFast,
        emaSlow,
        ema50,
        ema200,
        rsi,
        atr,
        config.strategyId,
        config.strategyParams ?? {},
        neuralScores,
        htfSeries
      );

      if (sig !== 'FLAT') {
        const stopDist = Math.max(pipSize * 5, atr[i - 1] * config.stopLossAtrMult);
        const tpDist = Math.max(pipSize * 8, atr[i - 1] * config.takeProfitAtrMult);
        const riskUsd = balance * (Math.min(5, Math.max(0.1, config.riskPerTradePct)) / 100);
        const convOpen = usdConversion(bar.open);
        const dollarPerPriceUnitPerLot = contractSize * convOpen;
        const rawLots = riskUsd / Math.max(1e-6, stopDist * dollarPerPriceUnitPerLot);
        const maxMarginLots = (balance * Math.max(1, config.maxLeverage) * 0.95) / Math.max(1e-6, bar.open * dollarPerPriceUnitPerLot);
        const flooredLots = Math.floor(Math.min(rawLots, maxMarginLots) * 100) / 100;

        // Strict risk discipline: do NOT force 0.01 lot if min lot would exceed risk budget
        if (flooredLots >= 0.01) {
          const lots = flooredLots;
          const entryPrice = sig === 'LONG' ? bar.open + halfSpread + slippage : bar.open - halfSpread - slippage;
          const stopLoss = sig === 'LONG' ? entryPrice - stopDist : entryPrice + stopDist;
          const takeProfit = sig === 'LONG' ? entryPrice + tpDist : entryPrice - tpDist;
          const entrySpreadCost = halfSpread * lots * contractSize * convOpen;
          const entrySlippageCost = slippage * lots * contractSize * convOpen;
          const commissionCost = config.commissionPerLot * lots;

          tradeId++;
          openPos = {
            id: tradeId,
            direction: sig,
            entryIdx: i,
            entryTime: bar.timestamp,
            entryMidPrice: bar.open,
            entryPrice,
            entrySpreadPips: barSpreadPips,
            stopLoss,
            takeProfit,
            lots,
            entrySpreadCost,
            entrySlippageCost,
            commissionCost,
            regimeAtEntry: classifyRegime(emaFast[i - 1], ema50[i - 1], atr[i - 1], atr[Math.max(0, i - 15)], bars[i - 1].close),
          };

          // Also check intrabar SL/TP hit inside the entry bar itself (prevents optimistic entry-bar exemption)
          checkExitOnBar(bar, i, barSpreadPips, slippage);
        }
      }
    }

    // 3. True liquidation mark-to-market equity (includes incurred commission & accrued rollover swap)
    let floating = 0;
    if (openPos) {
      const mark = openPos.direction === 'LONG' ? bar.close - halfSpread - slippage : bar.close + halfSpread + slippage;
      const diff = openPos.direction === 'LONG' ? mark - openPos.entryPrice : openPos.entryPrice - mark;
      const accruedRoll = countRolloverUnits(openPos.entryTime, bar.timestamp);
      const swapRate = openPos.direction === 'LONG' ? config.swapLongPerLot : config.swapShortPerLot;
      const accruedSwap = accruedRoll * -swapRate * openPos.lots;
      floating = diff * openPos.lots * contractSize * usdConversion(mark) - openPos.commissionCost - accruedSwap;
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

  // Properly annualized Sharpe & Sortino using trades per year (NOT sqrt(totalTrades))
  const spanYears = Math.max(1 / 365.25, (bars[bars.length - 1].timestamp - bars[52].timestamp) / (365.25 * 86400));
  const tradesPerYear = trades.length / spanYears;
  const rets = trades.map((t) => t.netPnl / config.initialBalance);
  const meanRet = rets.length > 0 ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const stdRet = rets.length > 1 ? Math.sqrt(rets.reduce((a, b) => a + (b - meanRet) ** 2, 0) / (rets.length - 1)) : 0;
  const downRets = rets.filter((r) => r < 0);
  const downDev = downRets.length > 0 ? Math.sqrt(downRets.reduce((a, b) => a + b * b, 0) / downRets.length) : 0;
  const annFactor = Math.sqrt(Math.max(1, tradesPerYear));
  const rawSharpe = stdRet > 1e-6 && trades.length >= 10 ? (meanRet / stdRet) * annFactor : 0;
  const rawSortino = downDev > 1e-6 && trades.length >= 10 ? (meanRet / downDev) * annFactor : 0;
  const sharpeRatio = Math.max(-20, Math.min(20, rawSharpe));
  const sortinoRatio = Math.max(-20, Math.min(20, rawSortino));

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

  const reproPayload = JSON.stringify({ config, datasetVersion, strategyVersion: 'strat-2.0.0-audited', barCount: bars.length });
  const reproducibilityHash = crypto.createHash('sha256').update(reproPayload).digest('hex').slice(0, 16);

  return {
    runId: `bt_${crypto.randomUUID().slice(0, 8)}`,
    createdAt: new Date().toISOString(),
    config,
    datasetVersion,
    isSynthetic,
    dataStatus,
    strategyVersion: 'strat-2.0.0-audited',
    executionDisclosure:
      'Signals evaluated strictly on bar[t-1] close and filled at bar[t] open with round-trip bid/ask spread, round-trip slippage, commission, and NY 17:00 rollover swap (3x Wednesday). Entry-bar SL/TP checks apply with conservative SL-before-TP tie-break. Equity marks deduct accrued commission & swap. Sharpe/Sortino annualized by trades/year. Non-USD crosses require explicit USD quote rates.',
    metrics,
    trades,
    equityCurve: equityCurve.length > 240 ? equityCurve.filter((_, idx) => idx % Math.ceil(equityCurve.length / 240) === 0 || idx === equityCurve.length - 1) : equityCurve,
    monthlyPerformance,
    reproducibilityHash,
  };
}
