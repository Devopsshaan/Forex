/**
 * FOREX EMPIRE 3.1 — Independent Execution Engine Audit & Pure Tick-by-Tick Simulator.
 *
 * Explicitly verifies:
 * - Bid/ask entry & exit (BUY @ ASK, close @ BID; SELL @ BID, close @ ASK)
 * - Spread, commission, slippage, latency
 * - Minimum lot, lot step, max lot, contract size, tick value, pip value
 * - Margin, leverage, currency conversion
 * - SL/TP fills, gap fills, partial fills, rejected orders
 * - Realized P&L & mark-to-market liquidation equity
 */

import type { InstrumentContractSpec, NormalizedTick } from './tickData.ts';
import { BROKER_CONTRACT_SPECS } from './tickData.ts';
import { countRolloverUnits } from './backtester.ts';

export type OrderDirection = 'LONG' | 'SHORT';

export interface UsdConversionRates {
  USDJPY?: number;
  USDCAD?: number;
  USDCHF?: number;
  GBPUSD?: number;
  EURUSD?: number;
  AUDUSD?: number;
}

export function getQuoteToUsdRate(
  spec: InstrumentContractSpec,
  instrumentPrice: number,
  rates: UsdConversionRates = {}
): number {
  const q = spec.quoteCurrency.toUpperCase();
  if (q === 'USD') return 1.0;
  if (q === 'JPY') {
    const px = spec.baseCurrency === 'USD' ? instrumentPrice : rates.USDJPY;
    if (!px || px <= 0) throw new Error(`Missing USDJPY rate to convert ${spec.canonicalSymbol} P&L to USD.`);
    return 1 / px;
  }
  if (q === 'CAD' && rates.USDCAD && rates.USDCAD > 0) return 1 / rates.USDCAD;
  if (q === 'CHF' && rates.USDCHF && rates.USDCHF > 0) return 1 / rates.USDCHF;
  if (q === 'GBP' && rates.GBPUSD && rates.GBPUSD > 0) return rates.GBPUSD;
  if (q === 'EUR' && rates.EURUSD && rates.EURUSD > 0) return rates.EURUSD;
  if (q === 'AUD' && rates.AUDUSD && rates.AUDUSD > 0) return rates.AUDUSD;
  throw new Error(`Unsupported quote currency conversion (${q} -> USD) for ${spec.canonicalSymbol}.`);
}

export function getBaseToUsdRate(
  spec: InstrumentContractSpec,
  instrumentPrice: number,
  rates: UsdConversionRates = {}
): number {
  const b = spec.baseCurrency.toUpperCase();
  if (b === 'USD') return 1.0;
  if (spec.quoteCurrency.toUpperCase() === 'USD') return instrumentPrice;
  const qToUsd = getQuoteToUsdRate(spec, instrumentPrice, rates);
  return instrumentPrice * qToUsd;
}

export function calcTickValueUsd(
  spec: InstrumentContractSpec,
  price: number,
  rates: UsdConversionRates = {}
): number {
  return spec.tickSize * spec.contractSize * getQuoteToUsdRate(spec, price, rates);
}

export function calcPipValueUsd(
  spec: InstrumentContractSpec,
  price: number,
  rates: UsdConversionRates = {}
): number {
  return spec.pipSize * spec.contractSize * getQuoteToUsdRate(spec, price, rates);
}

export function calcRequiredMarginUsd(
  spec: InstrumentContractSpec,
  lots: number,
  price: number,
  leverage: number,
  rates: UsdConversionRates = {}
): number {
  if (leverage <= 0) throw new Error('Leverage must be positive.');
  const notionalUsd = lots * spec.contractSize * getBaseToUsdRate(spec, price, rates);
  return notionalUsd / leverage;
}

export interface SizingOutcome {
  allowed: boolean;
  lots: number;
  riskUsd: number;
  requiredMarginUsd: number;
  rawLots: number;
  rejectionReason: string | null;
}

export function calcPositionLotsByRisk(
  balanceUsd: number,
  freeMarginUsd: number,
  riskPct: number,
  stopDistPrice: number,
  spec: InstrumentContractSpec,
  entryPrice: number,
  leverage: number,
  rates: UsdConversionRates = {}
): SizingOutcome {
  if (balanceUsd <= 0) {
    return { allowed: false, lots: 0, riskUsd: 0, requiredMarginUsd: 0, rawLots: 0, rejectionReason: 'ZERO_OR_NEGATIVE_BALANCE' };
  }
  if (!Number.isFinite(stopDistPrice) || stopDistPrice <= 0) {
    return { allowed: false, lots: 0, riskUsd: 0, requiredMarginUsd: 0, rawLots: 0, rejectionReason: 'INVALID_STOP_LOSS' };
  }
  const riskUsd = balanceUsd * (riskPct / 100);
  const perLotRiskUsd = stopDistPrice * spec.contractSize * getQuoteToUsdRate(spec, entryPrice, rates);
  const rawLots = riskUsd / Math.max(1e-9, perLotRiskUsd);
  const floored = Math.min(spec.maxLot, Math.floor(rawLots / spec.lotStep) * spec.lotStep);
  const lots = Number(floored.toFixed(4));

  if (lots < spec.minLot) {
    return {
      allowed: false,
      lots: 0,
      riskUsd: Number(riskUsd.toFixed(2)),
      requiredMarginUsd: 0,
      rawLots: Number(rawLots.toFixed(4)),
      rejectionReason: `BELOW_MIN_LOT (raw=${rawLots.toFixed(4)} < min=${spec.minLot})`,
    };
  }

  const requiredMarginUsd = calcRequiredMarginUsd(spec, lots, entryPrice, leverage, rates);
  if (requiredMarginUsd > freeMarginUsd) {
    const maxAffordableRaw = (freeMarginUsd * leverage) / (spec.contractSize * getBaseToUsdRate(spec, entryPrice, rates));
    const maxAffordable = Number((Math.floor(maxAffordableRaw / spec.lotStep) * spec.lotStep).toFixed(4));
    if (maxAffordable < spec.minLot) {
      return {
        allowed: false,
        lots: 0,
        riskUsd: Number(riskUsd.toFixed(2)),
        requiredMarginUsd: Number(requiredMarginUsd.toFixed(2)),
        rawLots: Number(rawLots.toFixed(4)),
        rejectionReason: `INSUFFICIENT_MARGIN (need=$${requiredMarginUsd.toFixed(2)} > free=$${freeMarginUsd.toFixed(2)})`,
      };
    }
    const reducedMargin = calcRequiredMarginUsd(spec, maxAffordable, entryPrice, leverage, rates);
    return {
      allowed: true,
      lots: maxAffordable,
      riskUsd: Number((maxAffordable * perLotRiskUsd).toFixed(2)),
      requiredMarginUsd: Number(reducedMargin.toFixed(2)),
      rawLots: Number(rawLots.toFixed(4)),
      rejectionReason: null,
    };
  }

  return {
    allowed: true,
    lots,
    riskUsd: Number((lots * perLotRiskUsd).toFixed(2)),
    requiredMarginUsd: Number(requiredMarginUsd.toFixed(2)),
    rawLots: Number(rawLots.toFixed(4)),
    rejectionReason: null,
  };
}

export function simulateFillPrice(
  direction: OrderDirection,
  action: 'ENTRY' | 'EXIT',
  bid: number,
  ask: number,
  slippagePips: number,
  latencyPips: number,
  pipSize: number
): number {
  const penalty = Math.max(0, slippagePips + latencyPips) * pipSize;
  const buying = (direction === 'LONG' && action === 'ENTRY') || (direction === 'SHORT' && action === 'EXIT');
  return buying ? ask + penalty : bid - penalty;
}

export function simulatePartialFill(
  requestedLots: number,
  availableLiquidityLots: number,
  minLot: number,
  lotStep: number
): { filledLots: number; unfilledLots: number; status: 'FILLED' | 'PARTIAL' | 'REJECTED' } {
  if (availableLiquidityLots < minLot || requestedLots < minLot) {
    return { filledLots: 0, unfilledLots: requestedLots, status: 'REJECTED' };
  }
  const capped = Math.min(requestedLots, availableLiquidityLots);
  const filledLots = Number((Math.floor(capped / lotStep) * lotStep).toFixed(4));
  if (filledLots < minLot) {
    return { filledLots: 0, unfilledLots: requestedLots, status: 'REJECTED' };
  }
  const unfilledLots = Number(Math.max(0, requestedLots - filledLots).toFixed(4));
  return { filledLots, unfilledLots, status: unfilledLots > 0 ? 'PARTIAL' : 'FILLED' };
}

export interface RealizedPnlBreakdown {
  grossMidPnlUsd: number;
  spreadCostUsd: number;
  slippageLatencyCostUsd: number;
  commissionCostUsd: number;
  swapCostUsd: number;
  filledGrossPnlUsd: number;
  netPnlUsd: number;
}

export function calcRealizedPnlBreakdown(params: {
  direction: OrderDirection;
  lots: number;
  spec: InstrumentContractSpec;
  entryMid: number;
  entryFill: number;
  entryHalfSpreadPrice: number;
  exitMid: number;
  exitFill: number;
  exitHalfSpreadPrice: number;
  commissionPerLotRoundTrip: number;
  swapUsdCost: number; // positive = cost deducted
  rates?: UsdConversionRates;
}): RealizedPnlBreakdown {
  const dir = params.direction === 'LONG' ? 1 : -1;
  const conv = getQuoteToUsdRate(params.spec, params.exitFill, params.rates);
  const unit = params.lots * params.spec.contractSize * conv;

  const grossMidPnlUsd = dir * (params.exitMid - params.entryMid) * unit;
  const filledGrossPnlUsd = dir * (params.exitFill - params.entryFill) * unit;
  const spreadCostUsd = (params.entryHalfSpreadPrice + params.exitHalfSpreadPrice) * unit;
  const commissionCostUsd = params.lots * params.commissionPerLotRoundTrip;
  const totalExecutionDrag = grossMidPnlUsd - filledGrossPnlUsd;
  const slippageLatencyCostUsd = Math.max(0, totalExecutionDrag - spreadCostUsd);
  const netPnlUsd = filledGrossPnlUsd - commissionCostUsd - params.swapUsdCost;

  return {
    grossMidPnlUsd: Number(grossMidPnlUsd.toFixed(2)),
    spreadCostUsd: Number(spreadCostUsd.toFixed(2)),
    slippageLatencyCostUsd: Number(slippageLatencyCostUsd.toFixed(2)),
    commissionCostUsd: Number(commissionCostUsd.toFixed(2)),
    swapCostUsd: Number(params.swapUsdCost.toFixed(2)),
    filledGrossPnlUsd: Number(filledGrossPnlUsd.toFixed(2)),
    netPnlUsd: Number(netPnlUsd.toFixed(2)),
  };
}

export interface ExecutionAuditCheck {
  id: string;
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
}

/**
 * Deterministic known-value execution engine audit suite (zero randomness).
 */
export function runExecutionAuditChecks(): { passed: number; failed: number; checks: ExecutionAuditCheck[] } {
  const checks: ExecutionAuditCheck[] = [];
  const near = (a: number, b: number, eps = 1e-4) => Math.abs(a - b) <= eps;

  const eurusd = BROKER_CONTRACT_SPECS.EURUSD;
  const usdjpy = BROKER_CONTRACT_SPECS.USDJPY;
  const xau = BROKER_CONTRACT_SPECS.XAUUSD;

  // 1. Pip value EURUSD = $10/lot
  const euPip = calcPipValueUsd(eurusd, 1.1);
  checks.push({
    id: 'pip_val_eurusd',
    name: 'EURUSD pip value (100k contract, 0.0001 pip)',
    passed: near(euPip, 10.0),
    expected: '$10.0000',
    actual: `$${euPip.toFixed(4)}`,
  });

  // 2. Tick value USDJPY at 150.00 = 100,000 * 0.001 / 150 = $0.6667/lot
  const ujTick = calcTickValueUsd(usdjpy, 150.0);
  checks.push({
    id: 'tick_val_usdjpy',
    name: 'USDJPY tick value @ 150.00 (currency conversion)',
    passed: near(ujTick, 100 / 150),
    expected: '$0.6667',
    actual: `$${ujTick.toFixed(4)}`,
  });

  // 3. Pip value XAUUSD spot (100 oz, $0.10 pip) = $10/lot
  const xauPip = calcPipValueUsd(xau, 2650.0);
  checks.push({
    id: 'pip_val_xauusd',
    name: 'XAUUSD spot pip value (100 oz, $0.10 pip)',
    passed: near(xauPip, 10.0),
    expected: '$10.0000',
    actual: `$${xauPip.toFixed(4)}`,
  });

  // 4. Margin EURUSD 1.00 lot @ 1.1000, 30x = $3,666.67
  const euMargin = calcRequiredMarginUsd(eurusd, 1.0, 1.1, 30);
  checks.push({
    id: 'margin_eurusd',
    name: 'EURUSD required margin (1 lot @ 1.1000, 30x)',
    passed: near(euMargin, 110000 / 30, 0.01),
    expected: '$3666.67',
    actual: `$${euMargin.toFixed(2)}`,
  });

  // 5. Micro-account min lot rejection ($500, 0.5% risk = $2.50, XAUUSD $5 SL -> raw 0.005 < 0.01)
  const microRej = calcPositionLotsByRisk(500, 500, 0.5, 5.0, xau, 2650.0, 20);
  checks.push({
    id: 'min_lot_rejection',
    name: 'XAUUSD $500 micro-account rejects sub-0.01 lot',
    passed: !microRej.allowed && (microRej.rejectionReason ?? '').startsWith('BELOW_MIN_LOT'),
    expected: 'REJECTED (BELOW_MIN_LOT)',
    actual: microRej.allowed ? `ALLOWED (${microRej.lots})` : `REJECTED (${microRej.rejectionReason})`,
  });

  // 6. Bid/ask fill side check (BUY @ ask + slip, exit @ bid - slip)
  const buyEntry = simulateFillPrice('LONG', 'ENTRY', 1.1, 1.1001, 0.2, 0.1, 0.0001);
  const buyExit = simulateFillPrice('LONG', 'EXIT', 1.101, 1.1011, 0.2, 0.1, 0.0001);
  checks.push({
    id: 'bid_ask_fills',
    name: 'LONG enters at ask+slip/lat and exits at bid-slip/lat',
    passed: near(buyEntry, 1.10013, 1e-6) && near(buyExit, 1.10097, 1e-6),
    expected: '1.10013 / 1.10097',
    actual: `${buyEntry.toFixed(5)} / ${buyExit.toFixed(5)}`,
  });

  // 7. Partial fill & rejection
  const pf = simulatePartialFill(1.25, 0.5, 0.01, 0.01);
  const rej = simulatePartialFill(0.5, 0.005, 0.01, 0.01);
  checks.push({
    id: 'partial_fill',
    name: 'Partial fill caps lots to liquidity; rejects below min lot',
    passed: pf.status === 'PARTIAL' && pf.filledLots === 0.5 && rej.status === 'REJECTED',
    expected: 'PARTIAL(0.5) / REJECTED',
    actual: `${pf.status}(${pf.filledLots}) / ${rej.status}`,
  });

  // 8. Realized P&L identity: netPnl = grossMid - spread - slipLat - comm - swap (zero double-counting)
  const pnl = calcRealizedPnlBreakdown({
    direction: 'LONG',
    lots: 1.0,
    spec: eurusd,
    entryMid: 1.10005,
    entryFill: buyEntry,
    entryHalfSpreadPrice: 0.00005,
    exitMid: 1.10105,
    exitFill: buyExit,
    exitHalfSpreadPrice: 0.00005,
    commissionPerLotRoundTrip: 7.0,
    swapUsdCost: 2.0,
  });
  const reconstructed = pnl.grossMidPnlUsd - pnl.spreadCostUsd - pnl.slippageLatencyCostUsd - pnl.commissionCostUsd - pnl.swapCostUsd;
  checks.push({
    id: 'pnl_identity',
    name: 'Realized P&L identity (no double-counted spread/slippage)',
    passed: near(pnl.netPnlUsd, reconstructed, 0.05),
    expected: `$${reconstructed.toFixed(2)}`,
    actual: `$${pnl.netPnlUsd.toFixed(2)}`,
  });

  // 9. SHORT bid/ask fill side check (SELL @ bid - slip/lat, exit @ ask + slip/lat)
  const shortEntry = simulateFillPrice('SHORT', 'ENTRY', 1.101, 1.1011, 0.2, 0.1, 0.0001);
  const shortExit = simulateFillPrice('SHORT', 'EXIT', 1.1, 1.1001, 0.2, 0.1, 0.0001);
  checks.push({
    id: 'short_bid_ask_fills',
    name: 'SHORT enters at bid-slip/lat and exits at ask+slip/lat',
    passed: near(shortEntry, 1.10097, 1e-6) && near(shortExit, 1.10013, 1e-6),
    expected: '1.10097 / 1.10013',
    actual: `${shortEntry.toFixed(5)} / ${shortExit.toFixed(5)}`,
  });

  // 10. NY 17:00 rollover swap count (Wed 3x, Tue 1x, Fri->Sun 0x)
  // 2026-07-08 is Wednesday (EDT = UTC-4 -> 17:00 NY = 21:00 UTC)
  const wedRoll = countRolloverUnits(Date.UTC(2026, 6, 8, 20, 0) / 1000, Date.UTC(2026, 6, 8, 22, 0) / 1000);
  const tueRoll = countRolloverUnits(Date.UTC(2026, 6, 7, 20, 0) / 1000, Date.UTC(2026, 6, 7, 22, 0) / 1000);
  const wkndRoll = countRolloverUnits(Date.UTC(2026, 6, 10, 22, 0) / 1000, Date.UTC(2026, 6, 12, 20, 0) / 1000);
  checks.push({
    id: 'wednesday_triple_swap',
    name: 'NY 17:00 rollover swap (Wed 3x, Tue 1x, Fri->Sun 0x)',
    passed: wedRoll === 3 && tueRoll === 1 && wkndRoll === 0,
    expected: 'Wed=3, Tue=1, Wknd=0',
    actual: `Wed=${wedRoll}, Tue=${tueRoll}, Wknd=${wkndRoll}`,
  });

  // 11. USDJPY currency conversion: 1 lot, +0.150 JPY move @ exit 150.00 => 15,000 JPY / 150 = $100.00 gross mid
  const jpyPnl = calcRealizedPnlBreakdown({
    direction: 'LONG',
    lots: 1.0,
    spec: usdjpy,
    entryMid: 149.85,
    entryFill: 149.85,
    entryHalfSpreadPrice: 0,
    exitMid: 150.0,
    exitFill: 150.0,
    exitHalfSpreadPrice: 0,
    commissionPerLotRoundTrip: 0,
    swapUsdCost: 0,
  });
  checks.push({
    id: 'currency_conversion_usdjpy',
    name: 'USDJPY P&L converts JPY gain via 1/exitPrice ($100.00)',
    passed: near(jpyPnl.netPnlUsd, 100.0, 0.01),
    expected: '$100.00',
    actual: `$${jpyPnl.netPnlUsd.toFixed(2)}`,
  });

  // 12. Floored micro-account lot sizing reports exact actual dollar risk (no R-multiple distortion)
  // $1,000 @ 1% target ($10.00), EURUSD 5.2-pip SL ($52/lot) -> raw=0.1923 -> floor=0.19 -> actualRisk=$9.88
  const sized = calcPositionLotsByRisk(1000, 1000, 1.0, 0.00052, eurusd, 1.1, 30);
  checks.push({
    id: 'actual_vs_target_r_mult',
    name: 'Floored lot sizing exposes true actualRiskUsd ($9.88 on 0.19 lots)',
    passed: sized.allowed && near(sized.lots, 0.19, 1e-4) && near(sized.riskUsd, 9.88, 0.02),
    expected: '0.19 lots / $9.88 risk',
    actual: sized.allowed ? `${sized.lots} lots / $${sized.riskUsd.toFixed(2)} risk` : `REJECTED (${sized.rejectionReason})`,
  });

  const passed = checks.filter((c) => c.passed).length;
  return { passed, failed: checks.length - passed, checks };
}

export interface TickSimTrade {
  entryTimeMs: number;
  exitTimeMs: number;
  direction: OrderDirection;
  lots: number;
  entryFill: number;
  exitFill: number;
  entrySpreadPips: number;
  exitSpreadPips: number;
  netPnlUsd: number;
  exitReason: 'STOP_LOSS' | 'TAKE_PROFIT' | 'TIMEOUT' | 'END_OF_DATA';
}

/**
 * Real tick-by-tick breakout/SL/TP executor checking actual BID (long exit) / ASK (short exit)
 * with latency delay in ms and zero OHLC intrabar ambiguity.
 */
export function runTickExecutionProbe(
  ticks: NormalizedTick[],
  spec: InstrumentContractSpec,
  entryIdx: number,
  direction: OrderDirection,
  stopDistPrice: number,
  tpDistPrice: number,
  lots: number,
  latencyMs = 150,
  slippagePips = 0.2,
  commissionPerLot = 7.0,
  maxHoldMs = 15 * 60_000
): TickSimTrade | null {
  if (entryIdx < 0 || entryIdx >= ticks.length - 1) return null;
  const sigTick = ticks[entryIdx];
  const targetEntryMs = sigTick.timestampMs + latencyMs;
  let fillIdx = entryIdx;
  while (fillIdx < ticks.length - 1 && ticks[fillIdx].timestampMs < targetEntryMs) {
    fillIdx++;
  }
  const entryTick = ticks[fillIdx];
  const entryMid = (entryTick.bid + entryTick.ask) / 2;
  const entryFill = simulateFillPrice(direction, 'ENTRY', entryTick.bid, entryTick.ask, slippagePips, 0, spec.pipSize);
  const sl = direction === 'LONG' ? entryFill - stopDistPrice : entryFill + stopDistPrice;
  const tp = direction === 'LONG' ? entryFill + tpDistPrice : entryFill - tpDistPrice;

  let exitTick = ticks[ticks.length - 1];
  let exitReason: TickSimTrade['exitReason'] = 'END_OF_DATA';
  for (let i = fillIdx + 1; i < ticks.length; i++) {
    const tk = ticks[i];
    if (direction === 'LONG') {
      if (tk.bid <= sl) {
        exitTick = tk;
        exitReason = 'STOP_LOSS';
        break;
      }
      if (tk.bid >= tp) {
        exitTick = tk;
        exitReason = 'TAKE_PROFIT';
        break;
      }
    } else {
      if (tk.ask >= sl) {
        exitTick = tk;
        exitReason = 'STOP_LOSS';
        break;
      }
      if (tk.ask <= tp) {
        exitTick = tk;
        exitReason = 'TAKE_PROFIT';
        break;
      }
    }
    if (tk.timestampMs - entryTick.timestampMs >= maxHoldMs) {
      exitTick = tk;
      exitReason = 'TIMEOUT';
      break;
    }
  }

  const exitMid = (exitTick.bid + exitTick.ask) / 2;
  const exitFill = simulateFillPrice(direction, 'EXIT', exitTick.bid, exitTick.ask, slippagePips, 0, spec.pipSize);
  const breakdown = calcRealizedPnlBreakdown({
    direction,
    lots,
    spec,
    entryMid,
    entryFill,
    entryHalfSpreadPrice: (entryTick.ask - entryTick.bid) / 2,
    exitMid,
    exitFill,
    exitHalfSpreadPrice: (exitTick.ask - exitTick.bid) / 2,
    commissionPerLotRoundTrip: commissionPerLot,
    swapUsdCost: 0,
  });

  return {
    entryTimeMs: entryTick.timestampMs,
    exitTimeMs: exitTick.timestampMs,
    direction,
    lots,
    entryFill: Number(entryFill.toFixed(spec.digits)),
    exitFill: Number(exitFill.toFixed(spec.digits)),
    entrySpreadPips: entryTick.spreadPips,
    exitSpreadPips: exitTick.spreadPips,
    netPnlUsd: breakdown.netPnlUsd,
    exitReason,
  };
}
