import type {
  InstrumentConfig,
  PaperPosition,
  RiskCheckResult,
  RiskConfig,
} from '../src/shared/types.ts';

export interface ProposedOrder {
  symbol: string;
  direction: 'LONG' | 'SHORT';
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  currentSpreadPips: number;
  dataAgeSeconds: number;
  requestedLots?: number;
  isMartingaleAttempt?: boolean;
  isGridDoublingAttempt?: boolean;
}

/**
 * Independent Risk Engine.
 * Executes completely separately from neural predictions and strategy signals.
 * Prohibits unbounded martingale, unlimited grids, and automatic lot doubling after losses.
 */
export function evaluateRiskOrder(
  order: ProposedOrder,
  instrument: InstrumentConfig,
  risk: RiskConfig,
  account: { balance: number; equity: number; dailyStartBalance: number; peakBalance: number },
  openPositions: PaperPosition[],
  instrumentsMap: Map<string, InstrumentConfig>
): RiskCheckResult {
  const reasons: string[] = [];

  if (risk.emergencyShutdown) {
    reasons.push('EMERGENCY SHUTDOWN is active. All new orders are blocked.');
  }

  if (order.isMartingaleAttempt || order.isGridDoublingAttempt) {
    reasons.push('PROHIBITED: Martingale, unbounded grids, and automatic lot doubling after losses are permanently forbidden.');
  }

  // Daily loss check
  const dailyLossPct =
    account.dailyStartBalance > 0 ? ((account.dailyStartBalance - account.equity) / account.dailyStartBalance) * 100 : 0;
  if (dailyLossPct >= risk.maxDailyLossPct) {
    reasons.push(`Daily loss limit breached (${dailyLossPct.toFixed(2)}% >= ${risk.maxDailyLossPct.toFixed(2)}%).`);
  }

  // Total drawdown check
  const totalDdPct = account.peakBalance > 0 ? ((account.peakBalance - account.equity) / account.peakBalance) * 100 : 0;
  if (totalDdPct >= risk.maxTotalDrawdownPct) {
    reasons.push(`Maximum total drawdown limit breached (${totalDdPct.toFixed(2)}% >= ${risk.maxTotalDrawdownPct.toFixed(2)}%).`);
  }

  // Spread filter
  const maxAllowedSpread = instrument.assetClass === 'METAL' ? risk.maxSpreadPipsGold : risk.maxSpreadPipsForex;
  if (order.currentSpreadPips > maxAllowedSpread) {
    reasons.push(
      `Spread filter triggered (${order.currentSpreadPips.toFixed(2)} pips > max ${maxAllowedSpread.toFixed(2)} pips for ${instrument.symbol}).`
    );
  }

  // Stale data filter
  if (order.dataAgeSeconds > risk.staleDataMaxAgeSec) {
    reasons.push(
      `Stale-data filter active (data age ${Math.round(order.dataAgeSeconds)}s > max ${risk.staleDataMaxAgeSec}s). Switch to acknowledged HISTORICAL/SIMULATED override only for backtesting.`
    );
  }

  // News blackout window filter
  if (risk.newsBlackoutEnabled && risk.newsBlackoutWindowsUtc.length > 0) {
    const nowMs = Date.now();
    for (const w of risk.newsBlackoutWindowsUtc) {
      const start = Date.parse(w.startIso);
      const end = Date.parse(w.endIso);
      if (Number.isFinite(start) && Number.isFinite(end) && nowMs >= start && nowMs <= end) {
        reasons.push(`News blackout window active: ${w.label}.`);
        break;
      }
    }
  }

  // Mandatory stop-loss validation
  const stopDist = Math.abs(order.entryPrice - order.stopLoss);
  if (!Number.isFinite(stopDist) || stopDist < instrument.pipSize * 2) {
    reasons.push('Invalid or missing stop-loss. Minimum distance is 2 pips.');
  }
  if (order.direction === 'LONG' && order.stopLoss >= order.entryPrice) {
    reasons.push('LONG stop-loss must be strictly below entry price.');
  }
  if (order.direction === 'SHORT' && order.stopLoss <= order.entryPrice) {
    reasons.push('SHORT stop-loss must be strictly above entry price.');
  }
  if (order.direction === 'LONG' && order.takeProfit <= order.entryPrice) {
    reasons.push('LONG take-profit must be strictly above entry price.');
  }
  if (order.direction === 'SHORT' && order.takeProfit >= order.entryPrice) {
    reasons.push('SHORT take-profit must be strictly below entry price.');
  }

  // Correlated position limit
  const correlatedCount = openPositions.filter((p) => {
    const pi = instrumentsMap.get(p.symbol);
    return pi && pi.correlationGroup === instrument.correlationGroup;
  }).length;
  if (correlatedCount >= risk.maxCorrelatedPositions) {
    reasons.push(
      `Correlated position cap reached (${correlatedCount}/${risk.maxCorrelatedPositions} in group ${instrument.correlationGroup}).`
    );
  }

  // Explicit USD conversion check (never mis-convert non-USD crosses)
  let usdConversion = 1;
  if (instrument.quoteCurrency.toUpperCase() === 'USD') {
    usdConversion = 1;
  } else if (instrument.baseCurrency.toUpperCase() === 'USD') {
    usdConversion = 1 / Math.max(1e-6, order.entryPrice);
  } else {
    reasons.push(`Missing USD conversion rate for cross pair ${instrument.symbol}.`);
    usdConversion = 1;
  }

  // Strict risk-based position sizing (never silently exceed risk budget)
  const dollarPerPriceUnitPerLot = instrument.contractSize * usdConversion;
  const riskUsd = account.equity * (risk.riskPerTradePct / 100);
  const riskBasedLots = stopDist > 0 ? riskUsd / (stopDist * dollarPerPriceUnitPerLot) : 0;
  const flooredRiskLots = Math.floor(riskBasedLots * 100) / 100;
  if (flooredRiskLots < 0.01) {
    reasons.push(
      `Account equity too small for minimum 0.01 lot within ${risk.riskPerTradePct.toFixed(2)}% risk budget ($${riskUsd.toFixed(2)}).`
    );
  }
  const rawLots =
    typeof order.requestedLots === 'number' && order.requestedLots > 0
      ? Math.min(order.requestedLots, flooredRiskLots)
      : flooredRiskLots;
  if (typeof order.requestedLots === 'number' && order.requestedLots > flooredRiskLots + 0.001 && flooredRiskLots >= 0.01) {
    reasons.push(
      `Requested lots (${order.requestedLots.toFixed(2)}) capped to risk-budget maximum (${flooredRiskLots.toFixed(2)} lots).`
    );
  }
  const computedLots = Math.max(0.01, Number(Math.min(Math.max(0.01, rawLots), risk.maxExposureLots).toFixed(2)));

  // Exposure check
  const currentExposureLots = openPositions.reduce((a, b) => a + b.lots, 0);
  const projectedExposureLots = Number((currentExposureLots + computedLots).toFixed(2));
  if (projectedExposureLots > risk.maxExposureLots) {
    reasons.push(
      `Max exposure limit exceeded (projected ${projectedExposureLots.toFixed(2)} lots > max ${risk.maxExposureLots.toFixed(2)} lots).`
    );
  }

  // Leverage / margin check
  const notionalUsd = computedLots * instrument.contractSize * order.entryPrice * usdConversion;
  const marginRequired = Number((notionalUsd / Math.max(1, risk.maxLeverage)).toFixed(2));
  const usedMargin = openPositions.reduce((sum, p) => {
    const pi = instrumentsMap.get(p.symbol);
    if (!pi) return sum;
    const conv = pi.quoteCurrency.toUpperCase() === 'USD' ? 1 : 1 / Math.max(1e-6, p.currentPrice);
    return sum + (p.lots * pi.contractSize * p.currentPrice * conv) / Math.max(1, risk.maxLeverage);
  }, 0);
  if (usedMargin + marginRequired > account.equity) {
    reasons.push(
      `Insufficient free margin under ${risk.maxLeverage}x leverage cap (required $${marginRequired.toFixed(2)}).`
    );
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    computedLots,
    marginRequired,
    projectedExposureLots,
  };
}
