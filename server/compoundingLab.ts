/**
 * FOREX EMPIRE — Quantitative Compounding & Risk-of-Ruin Laboratory.
 *
 * Strictly driven by REAL historical closed-trade R-multiples from the chronological backtester.
 * Zero fabricated returns: if fewer than 5 trades exist, emits explicit INSUFFICIENT_DATA.
 */

import type { BacktestTrade } from '../src/shared/types.ts';

export interface CompoundingScenarioConfig {
  startingCapital: number;
  riskPerTradePct: number; // e.g. 0.5, 1.0, 2.0, 5.0
  monthlyDeposit: number;
  monthlyWithdrawal: number;
  horizonMonths: number;
  tradesPerMonth: number;
  ruinThresholdPct: number; // e.g. 50 means ruin if balance drops <= 50% of start
  iterations: number;
  seed?: number;
}

export interface CompoundingScenarioResult {
  config: CompoundingScenarioConfig;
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
}

export interface RequiredCapitalRow {
  targetMonthlyIncomeUsd: number;
  assumedMonthlyReturnPct: number;
  requiredCapitalUsd: number;
  requiredReturnOn500PctPerMonth: number;
  requiredReturnOn1000PctPerMonth: number;
  annualizedCompoundedPct: number;
  feasibilityNote: string;
}

/** Deterministic PRNG (mulberry32) so simulations are 100% reproducible. */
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

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

/**
 * Extracts per-trade R-multiples using the actual balance-at-risk per trade.
 * Approximates riskUsd = runningBalance * (riskPct / 100), clamped to avoid division spikes.
 */
export function extractTradeRMultiples(
  trades: BacktestTrade[],
  initialBalance: number,
  riskPerTradePct: number
): number[] {
  if (trades.length === 0) return [];
  let running = Math.max(1, initialBalance);
  const riskFrac = Math.max(0.001, Math.min(0.05, riskPerTradePct / 100));
  const rs: number[] = [];
  for (const t of trades) {
    const riskUsd = Math.max(0.01, running * riskFrac);
    const rawR = t.netPnl / riskUsd;
    // Clamp extreme outlier gaps for bootstrap stability while preserving real fat tails up to ±10R
    const r = Math.max(-10, Math.min(10, rawR));
    rs.push(r);
    running = Math.max(1, running + t.netPnl);
  }
  return rs;
}

export function buildRequiredCapitalTable(
  targets: number[] = [5000, 10000],
  monthlyReturnsPct: number[] = [1, 2, 3, 5, 10, 20, 50]
): RequiredCapitalRow[] {
  const rows: RequiredCapitalRow[] = [];
  for (const target of targets) {
    for (const rPct of monthlyReturnsPct) {
      const requiredCapital = target / (rPct / 100);
      const ann = (Math.pow(1 + rPct / 100, 12) - 1) * 100;
      let feasibilityNote = 'Institutional benchmark range (1–2%/mo net).';
      if (rPct >= 50) feasibilityNote = 'Extreme outlier territory; historically unsustainable without severe ruin risk.';
      else if (rPct >= 20) feasibilityNote = 'High-risk aggressive return; extreme drawdown probability.';
      else if (rPct >= 10) feasibilityNote = 'Exceptional top-decile target; unverified at multi-year scale.';
      else if (rPct >= 3) feasibilityNote = 'Strong professional target; requires verified positive expectancy.';
      rows.push({
        targetMonthlyIncomeUsd: target,
        assumedMonthlyReturnPct: rPct,
        requiredCapitalUsd: Number(requiredCapital.toFixed(2)),
        requiredReturnOn500PctPerMonth: Number(((target / 500) * 100).toFixed(1)),
        requiredReturnOn1000PctPerMonth: Number(((target / 1000) * 100).toFixed(1)),
        annualizedCompoundedPct: Number(Math.min(1e9, ann).toFixed(1)),
        feasibilityNote,
      });
    }
  }
  return rows;
}

export function runCompoundingSimulation(
  rMultiples: number[],
  config: CompoundingScenarioConfig
): CompoundingScenarioResult {
  const seed = config.seed ?? 42;
  const startCap = Math.max(1, config.startingCapital);
  const ruinLevel = startCap * (1 - Math.max(0.05, Math.min(0.99, config.ruinThresholdPct / 100)));
  const riskFrac = Math.max(0.001, Math.min(0.25, config.riskPerTradePct / 100));
  const iterations = Math.max(50, Math.min(5000, Math.round(config.iterations)));
  const months = Math.max(1, Math.min(120, Math.round(config.horizonMonths)));
  const tradesPerMonth = Math.max(0, Math.min(200, Math.round(config.tradesPerMonth)));

  if (rMultiples.length < 5) {
    return {
      config,
      sourceTradesCount: rMultiples.length,
      sufficiency: 'INSUFFICIENT_DATA',
      meanR: 0,
      stdR: 0,
      winRatePct: 0,
      expectancyPctPerTrade: 0,
      probRuinPct: 0,
      probFinishBelowStartPct: 0,
      probReach5kPct: 0,
      probReach10kPct: 0,
      probSustainWithdrawalPct: config.monthlyWithdrawal > 0 ? 0 : 100,
      p05EndBalance: startCap,
      p25EndBalance: startCap,
      p50EndBalance: startCap,
      p75EndBalance: startCap,
      p95EndBalance: startCap,
      p50MaxDrawdownPct: 0,
      p95MaxDrawdownPct: 0,
      medianMonthlyReturnPct: 0,
      note:
        rMultiples.length === 0
          ? 'Zero trades executed (e.g. no-trade baseline or strict min-lot risk skip). Flat equity retained.'
          : `Only ${rMultiples.length} closed trades (< 5 minimum). Insufficient sample for Monte Carlo compounding.`,
    };
  }

  const meanR = rMultiples.reduce((a, b) => a + b, 0) / rMultiples.length;
  const variance =
    rMultiples.length > 1
      ? rMultiples.reduce((a, b) => a + (b - meanR) ** 2, 0) / (rMultiples.length - 1)
      : 0;
  const stdR = Math.sqrt(Math.max(0, variance));
  const wins = rMultiples.filter((r) => r > 0).length;
  const winRatePct = (wins / rMultiples.length) * 100;

  const rng = mulberry32(seed);
  const endBalances: number[] = [];
  const maxDrawdowns: number[] = [];
  let ruinCount = 0;
  let belowStartCount = 0;
  let reach5kCount = 0;
  let reach10kCount = 0;
  let sustainedWdCount = 0;

  for (let it = 0; it < iterations; it++) {
    let bal = startCap;
    let peak = startCap;
    let maxDd = 0;
    let hitRuin = false;
    let failedWd = false;

    for (let m = 0; m < months; m++) {
      if (config.monthlyDeposit > 0 && !hitRuin) {
        bal += config.monthlyDeposit;
        if (bal > peak) peak = bal;
      }

      if (!hitRuin) {
        for (let t = 0; t < tradesPerMonth; t++) {
          const r = rMultiples[Math.floor(rng() * rMultiples.length)];
          const pnl = bal * riskFrac * r;
          bal += pnl;
          if (bal < 0) bal = 0;
          if (bal > peak) peak = bal;
          const dd = peak > 0 ? ((peak - bal) / peak) * 100 : 100;
          if (dd > maxDd) maxDd = dd;
          if (bal <= ruinLevel) {
            hitRuin = true;
            break;
          }
        }
      }

      if (config.monthlyWithdrawal > 0) {
        if (bal >= config.monthlyWithdrawal && !hitRuin) {
          bal -= config.monthlyWithdrawal;
        } else {
          failedWd = true;
          hitRuin = true;
          bal = 0;
        }
      }
    }

    if (hitRuin) ruinCount++;
    if (bal < startCap) belowStartCount++;
    if (bal >= 5000) reach5kCount++;
    if (bal >= 10000) reach10kCount++;
    if (!failedWd && !hitRuin) sustainedWdCount++;

    endBalances.push(bal);
    maxDrawdowns.push(maxDd);
  }

  endBalances.sort((a, b) => a - b);
  maxDrawdowns.sort((a, b) => a - b);

  const p50End = percentile(endBalances, 0.5);
  const netDep = config.monthlyDeposit * months;
  const medianMonthlyReturnPct =
    p50End > 0 && startCap + netDep > 0 && config.monthlyWithdrawal === 0
      ? (Math.pow(p50End / Math.max(1, startCap + netDep), 1 / months) - 1) * 100
      : 0;

  return {
    config: { ...config, iterations, horizonMonths: months, tradesPerMonth, seed },
    sourceTradesCount: rMultiples.length,
    sufficiency: 'SUFFICIENT',
    meanR: Number(meanR.toFixed(4)),
    stdR: Number(stdR.toFixed(4)),
    winRatePct: Number(winRatePct.toFixed(2)),
    expectancyPctPerTrade: Number((meanR * config.riskPerTradePct).toFixed(4)),
    probRuinPct: Number(((ruinCount / iterations) * 100).toFixed(2)),
    probFinishBelowStartPct: Number(((belowStartCount / iterations) * 100).toFixed(2)),
    probReach5kPct: Number(((reach5kCount / iterations) * 100).toFixed(2)),
    probReach10kPct: Number(((reach10kCount / iterations) * 100).toFixed(2)),
    probSustainWithdrawalPct: Number(((sustainedWdCount / iterations) * 100).toFixed(2)),
    p05EndBalance: Number(percentile(endBalances, 0.05).toFixed(2)),
    p25EndBalance: Number(percentile(endBalances, 0.25).toFixed(2)),
    p50EndBalance: Number(p50End.toFixed(2)),
    p75EndBalance: Number(percentile(endBalances, 0.75).toFixed(2)),
    p95EndBalance: Number(percentile(endBalances, 0.95).toFixed(2)),
    p50MaxDrawdownPct: Number(percentile(maxDrawdowns, 0.5).toFixed(2)),
    p95MaxDrawdownPct: Number(percentile(maxDrawdowns, 0.95).toFixed(2)),
    medianMonthlyReturnPct: Number(medianMonthlyReturnPct.toFixed(2)),
    note:
      'IID bootstrap over realized historical trade R-multiples. Ignores serial correlation clusters and broker margin gaps — true ruin risk can be HIGHER than simulated.',
  };
}
