import type { DataSourceStatus, DatasetMeta, InstrumentConfig, OHLCBar, StrategyId } from '../src/shared/types.ts';
import { classifyBarSessions } from '../src/shared/marketClock.ts';
import { computeAtr } from './features.ts';
import { runBacktest } from './backtester.ts';

export type SessionBucketName = 'Sydney' | 'Tokyo' | 'London' | 'New York' | 'London/NY Overlap';

const ALL_BUCKETS: SessionBucketName[] = ['Sydney', 'Tokyo', 'London', 'New York', 'London/NY Overlap'];

export interface SessionAnalyticsRow {
  session: SessionBucketName;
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

/** 95% Wilson score confidence interval for a binomial proportion (returned in 0..100%). */
function wilsonCi95(wins: number, n: number): { low: number; high: number } {
  if (n <= 0) return { low: 0, high: 0 };
  const z = 1.959963984540054;
  const p = wins / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / denom;
  return {
    low: Math.max(0, Number(((center - margin) * 100).toFixed(1))),
    high: Math.min(100, Number(((center + margin) * 100).toFixed(1))),
  };
}

function barsPerYearForTimeframe(tf: string): number {
  switch (tf) {
    case 'M1': return 252 * 24 * 60;
    case 'M5': return 252 * 24 * 12;
    case 'M15': return 252 * 24 * 4;
    case 'M30': return 252 * 24 * 2;
    case 'H1':
    default: return 252 * 24;
  }
}

export function computeSessionAnalytics(
  bars: OHLCBar[],
  instrument: InstrumentConfig,
  meta: DatasetMeta,
  strategyId: StrategyId = 'trend_following'
): SessionAnalyticsReport {
  const spreadValues = bars.map((b) => b.spreadPips);
  const spreadMeanAll = spreadValues.length > 0 ? spreadValues.reduce((a, b) => a + b, 0) / spreadValues.length : 0;
  const spreadVarAll =
    spreadValues.length > 1
      ? spreadValues.reduce((a, v) => a + (v - spreadMeanAll) ** 2, 0) / (spreadValues.length - 1)
      : 0;
  const hasZeroSpreadVariance = spreadVarAll < 1e-10;

  const atrSeries = bars.length >= 15 ? computeAtr(bars, 14) : bars.map(() => 0);
  const annualFactor = Math.sqrt(barsPerYearForTimeframe(meta.timeframe));

  // Pre-compute log returns per bar
  const logReturns = bars.map((b, i) => {
    if (i === 0 || bars[i - 1].close <= 0 || b.close <= 0) return null;
    return Math.log(b.close / bars[i - 1].close);
  });

  // Bucket bar indices by authentic DST-aware IANA session classification
  const barBuckets = new Map<SessionBucketName, number[]>();
  for (const name of ALL_BUCKETS) barBuckets.set(name, []);
  for (let i = 0; i < bars.length; i++) {
    const active = classifyBarSessions(bars[i].timestamp);
    for (const s of active) {
      barBuckets.get(s)!.push(i);
    }
  }

  // Run one deterministic baseline backtest across the full real bar series (strictly chronological)
  const initialBalance = 100000;
  let totalTrades = 0;
  const tradesBySession = new Map<SessionBucketName, Array<{ netPnl: number; entryTime: number }>>();
  for (const name of ALL_BUCKETS) tradesBySession.set(name, []);

  if (bars.length >= 60) {
    try {
      const bt = runBacktest(
        bars,
        instrument,
        {
          datasetId: meta.id,
          symbol: instrument.symbol,
          timeframe: meta.timeframe,
          strategyId,
          initialBalance,
          riskPerTradePct: 1.0,
          maxLeverage: 30,
          spreadPips: instrument.typicalSpreadPips,
          commissionPerLot: instrument.commissionPerLot,
          slippagePips: 0.2,
          swapLongPerLot: instrument.swapLongPerLot,
          swapShortPerLot: instrument.swapShortPerLot,
          stopLossAtrMult: 1.5,
          takeProfitAtrMult: 2.5,
        },
        meta.version,
        meta.status,
        meta.isSynthetic
      );
      totalTrades = bt.trades.length;
      for (const tr of bt.trades) {
        const active = classifyBarSessions(tr.entryTime);
        for (const s of active) {
          tradesBySession.get(s)!.push({ netPnl: tr.netPnl, entryTime: tr.entryTime });
        }
      }
    } catch {
      // Leave trades empty if backtester rejects unsupported instrument conversion
    }
  }

  const rows: SessionAnalyticsRow[] = ALL_BUCKETS.map((session) => {
    const idxs = barBuckets.get(session)!;
    const sampleBars = idxs.length;
    const trades = tradesBySession.get(session)!;
    const tradeCount = trades.length;

    if (sampleBars < 20) {
      return {
        session,
        sampleBars,
        sufficiency: 'INSUFFICIENT_DATA',
        avgAtr: null,
        avgAtrPips: null,
        avgRealizedVolPctPerBar: null,
        avgRealizedVolAnnualizedPct: null,
        avgRangePrice: null,
        avgRangePips: null,
        avgSpreadPips: null,
        spreadIsFixedAssumption: hasZeroSpreadVariance,
        tradeCount,
        tradeFrequencyPer100Bars: null,
        winRatePct: null,
        winRateCiLowPct: null,
        winRateCiHighPct: null,
        netExpectancyUsd: null,
        maxDrawdownUsd: null,
        maxDrawdownPct: null,
        totalNetPnlUsd: 0,
        activityRank: null,
        note: `Insufficient real history (${sampleBars} bars; minimum 20 required).`,
      };
    }

    const atrVals = idxs.map((i) => atrSeries[i]).filter((v) => Number.isFinite(v) && v > 0);
    const avgAtr = atrVals.length > 0 ? atrVals.reduce((a, b) => a + b, 0) / atrVals.length : null;
    const avgAtrPips = avgAtr !== null ? avgAtr / instrument.pipSize : null;

    const rets = idxs.map((i) => logReturns[i]).filter((v): v is number => v !== null && Number.isFinite(v));
    let avgRealizedVolPctPerBar: number | null = null;
    let avgRealizedVolAnnualizedPct: number | null = null;
    if (rets.length >= 2) {
      const meanR = rets.reduce((a, b) => a + b, 0) / rets.length;
      const variance = rets.reduce((a, r) => a + (r - meanR) ** 2, 0) / (rets.length - 1);
      const sd = Math.sqrt(Math.max(0, variance));
      avgRealizedVolPctPerBar = Number((sd * 100).toFixed(4));
      avgRealizedVolAnnualizedPct = Number((sd * annualFactor * 100).toFixed(2));
    }

    const ranges = idxs.map((i) => Math.max(0, bars[i].high - bars[i].low));
    const avgRangePrice = ranges.reduce((a, b) => a + b, 0) / sampleBars;
    const avgRangePips = avgRangePrice / instrument.pipSize;

    const spreads = idxs.map((i) => bars[i].spreadPips);
    const avgSpreadPips = spreads.reduce((a, b) => a + b, 0) / sampleBars;

    // Strategy statistics strictly from attributed real-bar closed trades
    const sortedTrades = [...trades].sort((a, b) => a.entryTime - b.entryTime);
    let winRatePct: number | null = null;
    let winRateCiLowPct: number | null = null;
    let winRateCiHighPct: number | null = null;
    let netExpectancyUsd: number | null = null;
    let maxDrawdownUsd: number | null = null;
    let maxDrawdownPct: number | null = null;
    let totalNetPnlUsd = 0;

    if (sortedTrades.length > 0) {
      const wins = sortedTrades.filter((t) => t.netPnl > 0).length;
      totalNetPnlUsd = Number(sortedTrades.reduce((a, t) => a + t.netPnl, 0).toFixed(2));
      winRatePct = Number(((wins / sortedTrades.length) * 100).toFixed(1));
      const ci = wilsonCi95(wins, sortedTrades.length);
      winRateCiLowPct = ci.low;
      winRateCiHighPct = ci.high;
      netExpectancyUsd = Number((totalNetPnlUsd / sortedTrades.length).toFixed(2));

      let eq = initialBalance;
      let peak = initialBalance;
      let maxDd = 0;
      let maxDdPct = 0;
      for (const t of sortedTrades) {
        eq += t.netPnl;
        if (eq > peak) peak = eq;
        const dd = peak - eq;
        const ddPct = peak > 0 ? (dd / peak) * 100 : 0;
        if (dd > maxDd) maxDd = dd;
        if (ddPct > maxDdPct) maxDdPct = ddPct;
      }
      maxDrawdownUsd = Number(maxDd.toFixed(2));
      maxDrawdownPct = Number(maxDdPct.toFixed(2));
    }

    return {
      session,
      sampleBars,
      sufficiency: 'SUFFICIENT',
      avgAtr: avgAtr !== null ? Number(avgAtr.toFixed(instrument.digits)) : null,
      avgAtrPips: avgAtrPips !== null ? Number(avgAtrPips.toFixed(2)) : null,
      avgRealizedVolPctPerBar,
      avgRealizedVolAnnualizedPct,
      avgRangePrice: Number(avgRangePrice.toFixed(instrument.digits)),
      avgRangePips: Number(avgRangePips.toFixed(2)),
      avgSpreadPips: Number(avgSpreadPips.toFixed(2)),
      spreadIsFixedAssumption: hasZeroSpreadVariance,
      tradeCount,
      tradeFrequencyPer100Bars: Number(((tradeCount / sampleBars) * 100).toFixed(2)),
      winRatePct,
      winRateCiLowPct,
      winRateCiHighPct,
      netExpectancyUsd,
      maxDrawdownUsd,
      maxDrawdownPct,
      totalNetPnlUsd,
      activityRank: null,
      note:
        tradeCount < 10
          ? `Small trade sample (n=${tradeCount}); treat strategy win rate/expectancy as noisy.`
          : hasZeroSpreadVariance
          ? 'Spread reflects configured fixed assumption (live bid/ask unavailable on chart API).'
          : 'Computed from observed historical OHLC & spread records.',
    };
  });

  // Rank historically active sessions strictly by observed average range in pips
  const ranked = rows
    .filter((r) => r.avgRangePips !== null)
    .sort((a, b) => (b.avgRangePips ?? 0) - (a.avgRangePips ?? 0));
  ranked.forEach((r, idx) => {
    r.activityRank = idx + 1;
  });

  return {
    symbol: instrument.symbol,
    timeframe: meta.timeframe,
    datasetId: meta.id,
    datasetVersion: meta.version,
    sourceType: meta.sourceType,
    dataStatus: meta.status,
    isSynthetic: meta.isSynthetic,
    strategyId,
    totalBars: bars.length,
    totalTrades,
    rangeStartSec: bars.length > 0 ? bars[0].timestamp : null,
    rangeEndSec: bars.length > 0 ? bars[bars.length - 1].timestamp : null,
    hasZeroSpreadVariance,
    sessions: rows,
    disclaimer:
      'Historical observations computed strictly from persisted real market bars using DST-aware IANA session boundaries. Past session volatility or expectancy does NOT guarantee future profitability. Sessions overlap; individual bars may belong to multiple buckets.',
    generatedAtUtc: new Date().toISOString(),
  };
}
