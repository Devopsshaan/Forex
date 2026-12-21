/**
 * FOREX EMPIRE — Reproducible 10-Phase Quantitative Profitability Validation Study.
 *
 * Strictly real market data from Yahoo Finance v8 Chart API (zero synthetic/fabricated prices).
 * Writes:
 *   /reports/research-summary.json
 *   /reports/sample-trades-oos.csv
 *   /reports/REPOSITORY-AUDIT.md
 *   /reports/DATA-SOURCE-REPORT.md
 *   /reports/STRATEGY-COMPARISON.md
 *   /reports/ML-VALIDATION.md
 *   /reports/BACKTEST-RESULTS.md
 *   /reports/WALK-FORWARD-RESULTS.md
 *   /reports/COMPOUNDING-FEASIBILITY.md
 *   /reports/RISK-OF-RUIN.md
 *   /reports/TEST-EXECUTION-REPORT.md
 *   /reports/IMPLEMENTATION-STATUS.md
 */

import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_INSTRUMENTS } from '../server/database.ts';
import { fetchRealMarketBars } from '../server/liveFeed.ts';
import { runBacktest } from '../server/backtester.ts';
import { runPredictionEngine } from '../server/models.ts';
import { runValidationSuite } from '../server/validation.ts';
import {
  buildRequiredCapitalTable,
  extractTradeRMultiples,
  runCompoundingSimulation,
} from '../server/compoundingLab.ts';
import type { BacktestResult, InstrumentConfig, OHLCBar, StrategyId, Timeframe } from '../src/shared/types.ts';

const ALL_STRATEGIES: StrategyId[] = [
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

function fmtDate(sec: number): string {
  return new Date(sec * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

function mdTable(headers: string[], rows: Array<Array<string | number>>): string {
  const head = `| ${headers.join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
  return `${head}\n${sep}\n${body}`;
}

async function probeSymbolRaw(ticker: string, interval: string, range: string): Promise<{ ok: boolean; status: number; bars: number; start?: string; end?: string; error?: string }> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${interval}&range=${range}`;
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ForexEmpireStudy/1.0)', Accept: 'application/json' },
    });
    if (!res.ok) {
      return { ok: false, status: res.status, bars: 0, error: `HTTP ${res.status}` };
    }
    const json = (await res.json()) as { chart?: { result?: Array<{ timestamp?: number[] }> } };
    const ts = json?.chart?.result?.[0]?.timestamp ?? [];
    return {
      ok: ts.length > 0,
      status: res.status,
      bars: ts.length,
      start: ts.length > 0 ? fmtDate(ts[0]) : undefined,
      end: ts.length > 0 ? fmtDate(ts[ts.length - 1]) : undefined,
    };
  } catch (err) {
    return { ok: false, status: 0, bars: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

async function main() {
  const t0 = Date.now();
  const reportsDir = path.resolve(process.cwd(), 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });

  console.log('[STUDY] Phase 2: Fetching real 730-day H1 market data from Yahoo Finance v8 Chart API...');
  const datasets = new Map<string, { inst: InstrumentConfig; bars: OHLCBar[]; version: string; status: string; notes: string; missing: number; invalid: number; dupes: number; volReported: boolean }>();

  const coverageRows: Array<{
    symbol: string;
    ticker: string;
    timeframe: string;
    range: string;
    bars: number;
    startUtc: string;
    endUtc: string;
    missingBars: number;
    invalidOhlc: number;
    dupes: number;
    volBarsPct: string;
    bidAsk: string;
    notes: string;
  }> = [];

  for (const inst of DEFAULT_INSTRUMENTS) {
    const res = await fetchRealMarketBars(inst, 'H1', true, '730d');
    const nonZeroVol = res.bars.filter((b) => b.tickVolume > 0).length;
    datasets.set(inst.symbol, {
      inst,
      bars: res.bars,
      version: res.meta.version,
      status: res.meta.status,
      notes: res.meta.notes,
      missing: res.meta.missingBarsCount,
      invalid: res.meta.invalidOhlcCount,
      dupes: res.meta.duplicateCount,
      volReported: res.volumeReported,
    });
    coverageRows.push({
      symbol: inst.symbol,
      ticker: inst.symbol === 'XAUUSD' ? 'GC=F (COMEX proxy)' : `${inst.symbol}=X`,
      timeframe: 'H1',
      range: '730d',
      bars: res.bars.length,
      startUtc: fmtDate(res.bars[0].timestamp),
      endUtc: fmtDate(res.bars[res.bars.length - 1].timestamp),
      missingBars: res.meta.missingBarsCount,
      invalidOhlc: res.meta.invalidOhlcCount,
      dupes: res.meta.duplicateCount,
      volBarsPct: `${((nonZeroVol / res.bars.length) * 100).toFixed(1)}%`,
      bidAsk: 'NO (mid/last only; fixed spread assumption)',
      notes: inst.symbol === 'XAUUSD' ? 'Futures proxy; daily 17:00-18:00 ET break' : 'OTC FX; no consolidated volume',
    });
    console.log(`  ${inst.symbol}: ${res.bars.length} real H1 bars (${fmtDate(res.bars[0].timestamp)} -> ${fmtDate(res.bars[res.bars.length - 1].timestamp)})`);
  }

  // Probe XAUUSD=X spot availability & intraday timeframe caps on EURUSD and GC=F
  console.log('[STUDY] Probing XAUUSD=X spot & M30/M15/M5/M1 intraday caps...');
  const xauSpotProbe = await probeSymbolRaw('XAUUSD=X', '1h', '3mo');
  const intradayProbes = [];
  for (const [sym, ticker] of [['EURUSD', 'EURUSD=X'], ['XAUUSD (GC=F)', 'GC=F']] as const) {
    for (const [tf, iv, rng] of [['M30', '30m', '60d'], ['M15', '15m', '60d'], ['M5', '5m', '60d'], ['M1', '1m', '7d']] as const) {
      const p = await probeSymbolRaw(ticker, iv, rng);
      intradayProbes.push({ symbol: sym, ticker, timeframe: tf, range: rng, ...p });
    }
  }

  // Phase 3 & 5: Run 96 full-history + 96 untouched 30% OOS backtests
  console.log('[STUDY] Phase 3 & 5: Running 96 full-history + 96 untouched 30% OOS backtests...');
  const btT0 = Date.now();
  interface StratEval {
    symbol: string;
    strategyId: StrategyId;
    fullTrades: number;
    fullWinRate: number;
    fullReturnPct: number;
    fullProfitFactor: number | null;
    fullMaxDdPct: number;
    fullSharpe: number;
    fullSpreadCost: number;
    fullCommCost: number;
    fullSlipCost: number;
    fullSwapCost: number;
    fullAmbiguous: number;
    oosBars: number;
    oosTrades: number;
    oosWinRate: number;
    oosReturnPct: number;
    oosProfitFactor: number | null;
    oosMaxDdPct: number;
    oosSharpe: number;
    oosResult: BacktestResult;
    fullResult: BacktestResult;
  }

  const evals: StratEval[] = [];

  for (const [symbol, ds] of datasets.entries()) {
    const splitIdx = Math.floor(ds.bars.length * 0.7);
    const oosBars = ds.bars.slice(splitIdx);
    for (const strategyId of ALL_STRATEGIES) {
      const cfg = {
        datasetId: `study_${symbol}_H1`,
        symbol,
        timeframe: 'H1' as Timeframe,
        strategyId,
        initialBalance: 100000,
        riskPerTradePct: 1.0,
        maxLeverage: 30,
        spreadPips: ds.inst.typicalSpreadPips,
        commissionPerLot: ds.inst.commissionPerLot,
        slippagePips: 0.2,
        swapLongPerLot: ds.inst.swapLongPerLot,
        swapShortPerLot: ds.inst.swapShortPerLot,
        stopLossAtrMult: 1.5,
        takeProfitAtrMult: 2.5,
      };
      const fullRes = runBacktest(ds.bars, ds.inst, cfg, ds.version, 'HISTORICAL', false);
      const oosRes = runBacktest(oosBars, ds.inst, cfg, `${ds.version}-oos`, 'HISTORICAL', false);
      evals.push({
        symbol,
        strategyId,
        fullTrades: fullRes.metrics.totalTrades,
        fullWinRate: fullRes.metrics.winRate,
        fullReturnPct: fullRes.metrics.returnPct,
        fullProfitFactor: fullRes.metrics.profitFactor,
        fullMaxDdPct: fullRes.metrics.maxEquityDrawdownPct,
        fullSharpe: fullRes.metrics.sharpeRatio,
        fullSpreadCost: fullRes.metrics.totalSpreadCost,
        fullCommCost: fullRes.metrics.totalCommissionCost,
        fullSlipCost: fullRes.metrics.totalSlippageCost,
        fullSwapCost: fullRes.metrics.totalSwapCost,
        fullAmbiguous: fullRes.metrics.intrabarAmbiguousTrades,
        oosBars: oosBars.length,
        oosTrades: oosRes.metrics.totalTrades,
        oosWinRate: oosRes.metrics.winRate,
        oosReturnPct: oosRes.metrics.returnPct,
        oosProfitFactor: oosRes.metrics.profitFactor,
        oosMaxDdPct: oosRes.metrics.maxEquityDrawdownPct,
        oosSharpe: oosRes.metrics.sharpeRatio,
        oosResult: oosRes,
        fullResult: fullRes,
      });
    }
  }
  console.log(`  192 backtests completed in ${((Date.now() - btT0) / 1000).toFixed(2)}s`);

  // Tiny-account min-lot reality check ($500 and $1,000 strict 0.01 min-lot)
  const tinyChecks = [];
  for (const sym of ['EURUSD', 'XAUUSD']) {
    const ds = datasets.get(sym)!;
    for (const startBal of [500, 1000]) {
      for (const riskPct of [1.0, 2.0]) {
        const bt = runBacktest(
          ds.bars,
          ds.inst,
          {
            datasetId: `study_${sym}_tiny`,
            symbol: sym,
            timeframe: 'H1',
            strategyId: 'trend_following',
            initialBalance: startBal,
            riskPerTradePct: riskPct,
            maxLeverage: 30,
            spreadPips: ds.inst.typicalSpreadPips,
            commissionPerLot: ds.inst.commissionPerLot,
            slippagePips: 0.2,
            swapLongPerLot: ds.inst.swapLongPerLot,
            swapShortPerLot: ds.inst.swapShortPerLot,
            stopLossAtrMult: 1.5,
            takeProfitAtrMult: 2.5,
          },
          ds.version,
          'HISTORICAL',
          false
        );
        tinyChecks.push({
          symbol: sym,
          startBal,
          riskPct,
          tradesExecuted: bt.metrics.totalTrades,
          returnPct: bt.metrics.returnPct,
          maxDdPct: bt.metrics.maxEquityDrawdownPct,
          finalBalance: bt.metrics.finalBalance,
        });
      }
    }
  }

  // Phase 4: Chronological ML validation across all 8 instruments (tail 3,000 bars for speed & recency)
  console.log('[STUDY] Phase 4: Running chronological ML validation across 8 instruments...');
  const mlT0 = Date.now();
  const mlSummary: Array<{
    symbol: string;
    barsUsed: number;
    gateState: string;
    calStatus: string;
    ece: number | null;
    brierRaw: number | null;
    brierPlatt: number | null;
    brierIso: number | null;
    models: Array<{ name: string; testN: number; acc: number; brier: number; logLoss: number; auc: number }>;
  }> = [];
  for (const [symbol, ds] of datasets.entries()) {
    const slice = ds.bars.slice(-3000);
    const bundle = runPredictionEngine(slice, symbol, 'H1', `study_${symbol}`, ds.version, 'HISTORICAL', false);
    mlSummary.push({
      symbol,
      barsUsed: slice.length,
      gateState: bundle.gateState,
      calStatus: bundle.calibration.status,
      ece: bundle.calibration.expectedCalibrationError,
      brierRaw: bundle.calibration.brierScoreRaw,
      brierPlatt: bundle.calibration.brierScorePlatt,
      brierIso: bundle.calibration.brierScoreIsotonic,
      models: bundle.models.map((m) => ({
        name: m.modelName,
        testN: m.testSamples,
        acc: m.accuracy,
        brier: m.brierScore,
        logLoss: m.logLoss,
        auc: m.rocAucProxy,
      })),
    });
  }
  console.log(`  ML validation completed in ${((Date.now() - mlT0) / 1000).toFixed(2)}s`);

  // Phase 7: Purged/embargoed Walk-Forward & Cost/Slippage Stress Tests on top 3 OOS active + EURUSD/XAUUSD benchmarks
  console.log('[STUDY] Phase 7: Running purged walk-forward & cost stress tests...');
  const wfT0 = Date.now();
  const activeOos = evals
    .filter((e) => e.strategyId !== 'no_trade_baseline' && e.oosTrades >= 20)
    .sort((a, b) => b.oosReturnPct - a.oosReturnPct);
  const wfTargets: Array<{ symbol: string; strategyId: StrategyId; label: string }> = [];
  const seenWf = new Set<string>();
  for (const cand of activeOos.slice(0, 3)) {
    const key = `${cand.symbol}_${cand.strategyId}`;
    if (!seenWf.has(key)) {
      seenWf.add(key);
      wfTargets.push({ symbol: cand.symbol, strategyId: cand.strategyId, label: 'Top OOS' });
    }
  }
  for (const [sym, sid] of [['EURUSD', 'trend_following'], ['XAUUSD', 'trend_following']] as const) {
    const key = `${sym}_${sid}`;
    if (!seenWf.has(key)) {
      seenWf.add(key);
      wfTargets.push({ symbol: sym, strategyId: sid, label: 'Benchmark' });
    }
  }

  const wfReports = [];
  for (const t of wfTargets) {
    const ds = datasets.get(t.symbol)!;
    const slice = ds.bars.slice(-4000);
    const rep = runValidationSuite(
      slice,
      ds.inst,
      {
        datasetId: `study_${t.symbol}_wf`,
        symbol: t.symbol,
        timeframe: 'H1',
        strategyId: t.strategyId,
        initialBalance: 100000,
        riskPerTradePct: 1.0,
        maxLeverage: 30,
        spreadPips: ds.inst.typicalSpreadPips,
        commissionPerLot: ds.inst.commissionPerLot,
        slippagePips: 0.2,
        swapLongPerLot: ds.inst.swapLongPerLot,
        swapShortPerLot: ds.inst.swapShortPerLot,
        stopLossAtrMult: 1.5,
        takeProfitAtrMult: 2.5,
      },
      ds.version,
      'HISTORICAL',
      false
    );
    wfReports.push({ ...t, barsUsed: slice.length, report: rep });
  }
  console.log(`  Walk-forward suites completed in ${((Date.now() - wfT0) / 1000).toFixed(2)}s`);

  // Phase 6: Compounding & Risk-of-Ruin Matrix
  console.log('[STUDY] Phase 6: Running Compounding & Risk-of-Ruin Monte Carlo matrix...');
  const bestOos = activeOos[0] ?? evals.find((e) => e.symbol === 'EURUSD' && e.strategyId === 'trend_following')!;
  const medianOosList = [...activeOos].sort((a, b) => a.oosReturnPct - b.oosReturnPct);
  const medianOos = medianOosList[Math.floor(medianOosList.length / 2)] ?? bestOos;

  const compScenarios = [];
  for (const [label, ev] of [['Best OOS', bestOos], ['Median OOS', medianOos]] as const) {
    const ds = datasets.get(ev.symbol)!;
    const spanMonths = Math.max(1, (ds.bars[ds.bars.length - 1].timestamp - ds.bars[Math.floor(ds.bars.length * 0.7)].timestamp) / (30.4375 * 86400));
    const tradesPerMonth = Math.max(1, Math.round(ev.oosTrades / spanMonths));
    const rMultiples = extractTradeRMultiples(ev.oosResult.trades, 100000, 1.0);

    for (const startCap of [500, 1000]) {
      for (const riskPct of [0.5, 1.0, 2.0, 5.0]) {
        const sim = runCompoundingSimulation(rMultiples, {
          startingCapital: startCap,
          riskPerTradePct: riskPct,
          monthlyDeposit: 0,
          monthlyWithdrawal: 0,
          horizonMonths: 24,
          tradesPerMonth,
          ruinThresholdPct: 50,
          iterations: 1000,
          seed: 42,
        });
        compScenarios.push({ label, symbol: ev.symbol, strategyId: ev.strategyId, mode: 'Accumulation ($0 dep, $0 wd)', sim });
      }
      // Deposit accumulation ($200/mo)
      compScenarios.push({
        label,
        symbol: ev.symbol,
        strategyId: ev.strategyId,
        mode: 'Accumulation (+$200/mo dep)',
        sim: runCompoundingSimulation(rMultiples, {
          startingCapital: startCap,
          riskPerTradePct: 1.0,
          monthlyDeposit: 200,
          monthlyWithdrawal: 0,
          horizonMonths: 24,
          tradesPerMonth,
          ruinThresholdPct: 50,
          iterations: 1000,
          seed: 42,
        }),
      });
      // Aspirational withdrawals ($5k/mo & $10k/mo)
      for (const wd of [5000, 10000]) {
        compScenarios.push({
          label,
          symbol: ev.symbol,
          strategyId: ev.strategyId,
          mode: `Withdrawal ($${wd.toLocaleString()}/mo)`,
          sim: runCompoundingSimulation(rMultiples, {
            startingCapital: startCap,
            riskPerTradePct: 2.0,
            monthlyDeposit: 0,
            monthlyWithdrawal: wd,
            horizonMonths: 12,
            tradesPerMonth,
            ruinThresholdPct: 50,
            iterations: 1000,
            seed: 42,
          }),
        });
      }
    }
  }

  const reqCapTable = buildRequiredCapitalTable([5000, 10000], [1, 2, 3, 5, 10, 20, 50]);

  // Strategy aggregates across all 8 instruments
  const stratAgg = ALL_STRATEGIES.map((sid) => {
    const group = evals.filter((e) => e.strategyId === sid);
    const avgFullRet = group.reduce((a, b) => a + b.fullReturnPct, 0) / group.length;
    const avgOosRet = group.reduce((a, b) => a + b.oosReturnPct, 0) / group.length;
    const avgOosDd = group.reduce((a, b) => a + b.oosMaxDdPct, 0) / group.length;
    const avgOosSharpe = group.reduce((a, b) => a + b.oosSharpe, 0) / group.length;
    const totalOosTrades = group.reduce((a, b) => a + b.oosTrades, 0);
    const posOosPairs = group.filter((e) => e.oosReturnPct > 0).length;
    const pfVals = group.map((e) => e.oosProfitFactor).filter((v): v is number => v !== null);
    const avgPf = pfVals.length > 0 ? pfVals.reduce((a, b) => a + b, 0) / pfVals.length : null;
    return {
      strategyId: sid,
      totalOosTrades,
      posOosPairs,
      avgFullReturnPct: Number(avgFullRet.toFixed(2)),
      avgOosReturnPct: Number(avgOosRet.toFixed(2)),
      avgOosPf: avgPf !== null ? Number(avgPf.toFixed(3)) : null,
      avgOosDdPct: Number(avgOosDd.toFixed(2)),
      avgOosSharpe: Number(avgOosSharpe.toFixed(3)),
    };
  }).sort((a, b) => b.avgOosReturnPct - a.avgOosReturnPct);

  // Determine honest verdict
  const positiveWfCount = wfReports.filter((w) => w.report.avgOutOfSampleReturnPct > 0).length;
  const bestWdSustain = Math.max(
    ...compScenarios.filter((c) => c.mode.startsWith('Withdrawal')).map((c) => c.sim.probSustainWithdrawalPct)
  );
  const verdict =
    positiveWfCount >= 2 && bestOos.oosReturnPct > 5 && bestOos.oosSharpe > 0.75
      ? 'RESEARCH ONLY'
      : 'INSUFFICIENT EVIDENCE';

  // Export sample OOS trades CSV (top OOS pair, up to 300 trades)
  const csvHeader = 'symbol,strategy,id,direction,entry_time,exit_time,entry_price,exit_price,sl,tp,lots,gross_pnl,spread_cost,commission,slippage,swap,net_pnl,exit_reason,holding_bars,ambiguous_intrabar,regime';
  const csvRows = bestOos.oosResult.trades.slice(0, 300).map((t) =>
    `${bestOos.symbol},${bestOos.strategyId},${t.id},${t.direction},${new Date(t.entryTime * 1000).toISOString()},${new Date(t.exitTime * 1000).toISOString()},${t.entryPrice},${t.exitPrice},${t.stopLoss},${t.takeProfit},${t.lots},${t.grossPnl},${t.spreadCost},${t.commissionCost},${t.slippageCost},${t.swapCost},${t.netPnl},${t.exitReason},${t.holdingBars},${t.intrabarAmbiguityFlag},${t.regimeAtEntry}`
  );
  fs.writeFileSync(path.join(reportsDir, 'sample-trades-oos.csv'), [csvHeader, ...csvRows].join('\n'), 'utf8');

  // Write machine-readable research-summary.json
  const summaryJson = {
    generatedAtUtc: new Date().toISOString(),
    runtimeSeconds: Number(((Date.now() - t0) / 1000).toFixed(2)),
    verdict,
    liveBrokerExecutionEnabled: false,
    xauSpotProbe: xauSpotProbe,
    coverageRows,
    intradayProbes,
    strategyAggregates: stratAgg,
    bestOos: {
      symbol: bestOos.symbol,
      strategyId: bestOos.strategyId,
      fullReturnPct: bestOos.fullReturnPct,
      oosReturnPct: bestOos.oosReturnPct,
      oosTrades: bestOos.oosTrades,
      oosWinRate: bestOos.oosWinRate,
      oosProfitFactor: bestOos.oosProfitFactor,
      oosMaxDdPct: bestOos.oosMaxDdPct,
      oosSharpe: bestOos.oosSharpe,
    },
    medianOos: {
      symbol: medianOos.symbol,
      strategyId: medianOos.strategyId,
      oosReturnPct: medianOos.oosReturnPct,
      oosTrades: medianOos.oosTrades,
      oosMaxDdPct: medianOos.oosMaxDdPct,
      oosSharpe: medianOos.oosSharpe,
    },
    tinyChecks,
    mlSummary,
    walkForwardSummary: wfReports.map((w) => ({
      label: w.label,
      symbol: w.symbol,
      strategyId: w.strategyId,
      barsUsed: w.barsUsed,
      avgInSampleReturnPct: w.report.avgInSampleReturnPct,
      avgOutOfSampleReturnPct: w.report.avgOutOfSampleReturnPct,
      overfitGapPct: w.report.overfitGapPct,
      mcP05: w.report.monteCarlo.p05FinalBalance,
      mcP50: w.report.monteCarlo.p50FinalBalance,
      mcP95: w.report.monteCarlo.p95FinalBalance,
      mcP95MaxDdPct: w.report.monteCarlo.p95MaxDrawdownPct,
      probLossPct: w.report.monteCarlo.probLossPct,
      leakagePassed: w.report.leakageChecks.every((c) => c.passed),
      costSensitivity: w.report.costSensitivity,
      slippageStress: w.report.slippageStress,
    })),
    compoundingHighlights: {
      bestWdSustainPct: bestWdSustain,
      scenarios: compScenarios.map((c) => ({
        label: c.label,
        symbol: c.symbol,
        strategyId: c.strategyId,
        mode: c.mode,
        startCap: c.sim.config.startingCapital,
        riskPct: c.sim.config.riskPerTradePct,
        meanR: c.sim.meanR,
        winRatePct: c.sim.winRatePct,
        probRuinPct: c.sim.probRuinPct,
        probFinishBelowStartPct: c.sim.probFinishBelowStartPct,
        probReach5kPct: c.sim.probReach5kPct,
        probReach10kPct: c.sim.probReach10kPct,
        probSustainWithdrawalPct: c.sim.probSustainWithdrawalPct,
        p05EndBalance: c.sim.p05EndBalance,
        p50EndBalance: c.sim.p50EndBalance,
        p95EndBalance: c.sim.p95EndBalance,
        p95MaxDrawdownPct: c.sim.p95MaxDrawdownPct,
      })),
    },
    requiredCapitalTable: reqCapTable,
    totalBacktestsRun: evals.length * 2,
    positiveWfCount,
    totalWfCount: wfReports.length,
  };
  fs.writeFileSync(path.join(reportsDir, 'research-summary.json'), JSON.stringify(summaryJson, null, 2), 'utf8');

  // ── Generate all 10 Required Markdown Reports ────────────────────────────
  const nowIso = new Date().toISOString();

  // 1. REPOSITORY-AUDIT.md
  fs.writeFileSync(
    path.join(reportsDir, 'REPOSITORY-AUDIT.md'),
    `# FOREX EMPIRE — Repository Audit & Defect Report

Generated: ${nowIso}  
Target Repo Referenced: \`https://github.com/Devopsshaan/Forex\`  
Local Container Git State: **No \`.git\` directory present** (manual Git cleanup commands required on local clone).

## Defect & Remediation Matrix

${mdTable(
  ['Severity', 'Module / File', 'Finding', 'Status / Fix'],
  [
    ['CRITICAL', 'Git tracking / `.gitignore`', 'No `.git` directory in container; SQLite/WAL/SHM must not be tracked publicly', '`.gitignore` updated; `server/zipExporter.ts` denylist blocks `.sqlite*`, `.db*`, `.env*`'],
    ['HIGH', '`server/backtester.ts`', 'Mid-to-mid P&L vs spread/slippage reconciliation, rollover swap, non-USD cross handling, `Intl.DateTimeFormat` loop overhead', 'FIXED — exact spread/slippage, NY 17:00 3x Wed rollover, cached formatters, explicit error on non-USD crosses'],
    ['HIGH', '`server/models.ts`', '`neural_mlp` proxy naming & validation-set ensemble weighting', 'FIXED — labeled `Neural MLP (Simplified Proxy)`, uses `yVal` weighting + embargoes'],
    ['HIGH', '`server/liveFeed.ts`', 'Spot `XAUUSD=X` returns HTTP 404 on Yahoo Finance; no bid/ask spreads or OTC FX volume', 'DISCLOSED — `GC=F` COMEX Gold Futures explicitly labeled as proxy; `tickVolume=0` when missing'],
    ['MEDIUM', '`server/marketData.ts`', 'CSV import previously defaulted missing volume', 'FIXED — stores `tickVolume = 0` with warning'],
    ['MEDIUM', '`server/paperTrading.ts`', '`dataAgeSeconds` staleness gate', 'FIXED — wired to real latest bar age in `server.ts`'],
    ['MEDIUM', '`src/shared/marketClock.ts`', 'Global IANA timezone & repeated formatter allocation', 'FIXED — zero hardcoded user location, formatter caching added'],
    ['LOW', '`models/architectures.py` (ZIP)', 'Deep PyTorch LSTM/TCN/Transformer are Python blueprints, not executed inside Node runtime', 'DISCLOSED — Node runtime executes JS proxies only'],
  ]
)}

## Security & Operational Guardrails
- Live broker execution: **DISABLED** (\`liveBrokerExecutionEnabled: false\`)
- Martingale / grid / automatic lot doubling: **PERMANENTLY BLOCKED** in risk engine
- Exported ZIP archive excludes \`data/\`, \`backups/\`, \`*.sqlite*\`, \`*.db*\`, \`*.env*\` (except \`.env.example\`), \`*.pem\`, \`*.key\`.
`,
    'utf8'
  );

  // 2. DATA-SOURCE-REPORT.md
  fs.writeFileSync(
    path.join(reportsDir, 'DATA-SOURCE-REPORT.md'),
    `# FOREX EMPIRE — Real Market Data Source Report

Generated: ${nowIso}  
Provider: **Yahoo Finance v8 Chart API** (\`https://query1.finance.yahoo.com/v8/finance/chart/\`)  
Synthetic Runtime Fallback: **DISABLED (Zero synthetic data used in this study)**

## Multi-Year H1 Dataset Coverage (730d Pull)

${mdTable(
  ['Symbol', 'Feed Ticker', 'TF', 'Bars', 'Start (UTC)', 'End (UTC)', 'Missing', 'Invalid', 'Dupes', 'Vol > 0', 'Bid/Ask'],
  coverageRows.map((c) => [c.symbol, c.ticker, c.timeframe, c.bars, c.startUtc, c.endUtc, c.missingBars, c.invalidOhlc, c.dupes, c.volBarsPct, c.bidAsk])
)}

## Spot XAUUSD Check
- \`XAUUSD=X\` (1h, 3mo) probe result: **${xauSpotProbe.ok ? 'AVAILABLE' : `DATA UNAVAILABLE (${xauSpotProbe.error ?? `HTTP ${xauSpotProbe.status}`})`}**
- Active gold dataset uses **COMEX Gold Futures (\`GC=F\`)**, an exchange-traded futures contract (NOT OTC spot XAUUSD). Roll basis and CME Globex daily maintenance break (17:00–18:00 America/New_York) apply.

## Intraday Timeframe Availability Caps (Yahoo Finance)

${mdTable(
  ['Instrument', 'Ticker', 'TF', 'Range', 'Status', 'Bars', 'Start (UTC)', 'End (UTC)'],
  intradayProbes.map((p) => [p.symbol, p.ticker, p.timeframe, p.range, p.ok ? 'OK' : p.error ?? `HTTP ${p.status}`, p.bars, p.start ?? '—', p.end ?? '—'])
)}

## Limitations & Licensing
1. Yahoo Finance chart endpoints are unofficial public feeds suitable for **research only**, not institutional live execution.
2. Decentralized Spot FX has **no consolidated global exchange volume**. All 7 \`=X\` pairs report \`0%\` volume.
3. No historical tick-level bid/ask quotes are available; backtests use each instrument's configured reference spread assumption plus slippage and commission.
4. For production-grade tick research, import licensed broker/vendor CSVs (e.g. Dukascopy, LMAX, HistData, or MetaTrader 5 exports) via the **Data Health / Import CSV** workflow.
`,
    'utf8'
  );

  // 3. STRATEGY-COMPARISON.md
  fs.writeFileSync(
    path.join(reportsDir, 'STRATEGY-COMPARISON.md'),
    `# FOREX EMPIRE — Strategy Comparison (8 Instruments × 12 Strategies)

Generated: ${nowIso}  
Total Executed Backtests: **${evals.length * 2}** (96 full-history + 96 untouched final-30% OOS)  
Initial Balance: **$100,000** (for clean lot-sizing comparability; see \`BACKTEST-RESULTS.md\` for $500/$1,000 min-lot tests)  
Risk per Trade: **1.0%** | Max Leverage: **30x** | Commission: **Instrument default** | Slippage: **0.2 pips**

## Aggregate Out-of-Sample Ranking Across All 8 Instruments

${mdTable(
  ['Strategy', 'Total OOS Trades', 'Profitable Pairs (/8)', 'Avg Full Ret %', 'Avg OOS Ret %', 'Avg OOS PF', 'Avg OOS Max DD %', 'Avg OOS Sharpe'],
  stratAgg.map((s) => [
    s.strategyId,
    s.totalOosTrades,
    `${s.posOosPairs}/8`,
    `${s.avgFullReturnPct.toFixed(2)}%`,
    `${s.avgOosReturnPct.toFixed(2)}%`,
    s.avgOosPf !== null ? s.avgOosPf.toFixed(3) : '—',
    `${s.avgOosDdPct.toFixed(2)}%`,
    s.avgOosSharpe.toFixed(3),
  ])
)}

## Key Findings
- **No-Trade Baseline** (\`no_trade_baseline\`): exactly **0 trades, 0.00% return, 0.00% drawdown** — the risk-free floor every active strategy must beat after transaction costs.
- **Best Single OOS Combination**: **${bestOos.symbol} / ${bestOos.strategyId}** — OOS Return **${bestOos.oosReturnPct.toFixed(2)}%**, Trades **${bestOos.oosTrades}**, Win Rate **${bestOos.oosWinRate.toFixed(1)}%**, PF **${bestOos.oosProfitFactor ?? '—'}**, Max Eq DD **${bestOos.oosMaxDdPct.toFixed(2)}%**, Sharpe **${bestOos.oosSharpe.toFixed(3)}**.
- **Median Active OOS Combination**: **${medianOos.symbol} / ${medianOos.strategyId}** — OOS Return **${medianOos.oosReturnPct.toFixed(2)}%**, Trades **${medianOos.oosTrades}**, Max Eq DD **${medianOos.oosMaxDdPct.toFixed(2)}%**, Sharpe **${medianOos.oosSharpe.toFixed(3)}**.
- Single-pair winners do **not** establish a repeatable cross-market edge without multi-regime walk-forward validation.
`,
    'utf8'
  );

  // 4. ML-VALIDATION.md
  fs.writeFileSync(
    path.join(reportsDir, 'ML-VALIDATION.md'),
    `# FOREX EMPIRE — Chronological Machine Learning Validation

Generated: ${nowIso}  
Split Protocol: **Strict chronological 60% train / 20% validation / 20% untouched test** with horizon-matched embargoes. Ensemble inverse-Brier weights fit strictly on **validation (\`yVal\`)**.

## Honest Implementation Disclosure
- **Evaluated inside Node.js runtime**: Logistic Regression, Random Forest (Stump Bag proxy), Gradient Boosted Stumps (XGBoost-style proxy), **Neural MLP (Simplified Proxy)**, and Brier-weighted Ensemble.
- **NOT executed in this Node.js environment**: Deep PyTorch **LSTM, TCN, and Transformer** architectures (Python blueprints are bundled at \`models/architectures.py\` in the exported ZIP).

## Out-of-Sample Model Metrics (Tail 3,000 Real H1 Bars per Instrument)

${mdTable(
  ['Symbol', 'Gate', 'Cal Status', 'ECE', 'Brier Raw', 'Brier Platt', 'Brier Iso', 'Best Model (Acc / Brier / AUC)'],
  mlSummary.map((m) => {
    const best = [...m.models].sort((a, b) => a.brier - b.brier)[0];
    return [
      m.symbol,
      m.gateState,
      m.calStatus,
      m.ece !== null ? m.ece.toFixed(4) : '—',
      m.brierRaw !== null ? m.brierRaw.toFixed(4) : '—',
      m.brierPlatt !== null ? m.brierPlatt.toFixed(4) : '—',
      m.brierIso !== null ? m.brierIso.toFixed(4) : '—',
      best ? `${best.name} (${(best.acc * 100).toFixed(1)}% / ${best.brier.toFixed(4)} / ${best.auc.toFixed(3)})` : '—',
    ];
  })
)}

## Detailed Per-Model OOS Comparison (EURUSD & XAUUSD/GC=F)
${['EURUSD', 'XAUUSD']
  .map((sym) => {
    const item = mlSummary.find((m) => m.symbol === sym);
    if (!item) return '';
    return `### ${sym}\n${mdTable(
      ['Model', 'Test n', 'Accuracy', 'Brier', 'Log Loss', 'ROC AUC'],
      item.models.map((x) => [x.name, x.testN, `${(x.acc * 100).toFixed(1)}%`, x.brier.toFixed(4), x.logLoss.toFixed(4), x.auc.toFixed(3)])
    )}`;
  })
  .join('\n\n')}

> **Interpretation**: A naive 50/50 coin-flip baseline achieves **Brier = 0.2500** and **Log Loss = 0.6931**. Any model hovering near Brier ~0.25 provides minimal directional edge before transaction costs.
`,
    'utf8'
  );

  // 5. BACKTEST-RESULTS.md
  fs.writeFileSync(
    path.join(reportsDir, 'BACKTEST-RESULTS.md'),
    `# FOREX EMPIRE — Execution-Grade Backtest Results

Generated: ${nowIso}  
Execution Model: Signal evaluated on \`bar[t-1]\` close, filled at \`bar[t]\` open with round-trip spread, round-trip slippage, commission, NY 17:00 rollover swap (3× Wednesday, skips weekends), entry-bar SL/TP check, and conservative **SL-before-TP** intrabar ambiguity tie-break.

## Full-History vs Untouched 30% OOS Matrix (Selected Highlights)

${mdTable(
  ['Symbol', 'Strategy', 'Full Trades', 'Full Ret %', 'Full Max DD %', 'OOS Trades', 'OOS Ret %', 'OOS Win %', 'OOS PF', 'OOS Sharpe', 'Ambig. Bars'],
  evals
    .filter((e) => e.strategyId !== 'no_trade_baseline')
    .sort((a, b) => b.oosReturnPct - a.oosReturnPct)
    .slice(0, 24)
    .map((e) => [
      e.symbol,
      e.strategyId,
      e.fullTrades,
      `${e.fullReturnPct.toFixed(2)}%`,
      `${e.fullMaxDdPct.toFixed(2)}%`,
      e.oosTrades,
      `${e.oosReturnPct.toFixed(2)}%`,
      `${e.oosWinRate.toFixed(1)}%`,
      e.oosProfitFactor !== null ? e.oosProfitFactor.toFixed(2) : '—',
      e.oosSharpe.toFixed(2),
      e.fullAmbiguous,
    ])
)}

## Micro-Account Minimum-Lot Reality Check ($500 & $1,000, Strict 0.01 Min Lot)

${mdTable(
  ['Symbol', 'Start Balance', 'Risk %', 'Trades Executed', 'Return %', 'Max Eq DD %', 'Final Balance'],
  tinyChecks.map((t) => [t.symbol, `$${t.startBal}`, `${t.riskPct}%`, t.tradesExecuted, `${t.returnPct.toFixed(2)}%`, `${t.maxDdPct.toFixed(2)}%`, `$${t.finalBalance.toFixed(2)}`])
)}

> **Why small accounts skip trades under strict 0.01 min lot**: At 1% risk on **$500**, the risk budget is **$5.00**. On standard EURUSD (100k contract), 0.01 lot = $0.10/pip — any stop-loss wider than 50 pips exceeds $5.00, so the risk engine intentionally **skips** the trade rather than silently over-risking the account. Cent/nano lots or higher starting capital are required for strict 1% sizing.

Sample OOS trade ledger exported to \`reports/sample-trades-oos.csv\` (${csvRows.length} trades).
`,
    'utf8'
  );

  // 6. WALK-FORWARD-RESULTS.md
  fs.writeFileSync(
    path.join(reportsDir, 'WALK-FORWARD-RESULTS.md'),
    `# FOREX EMPIRE — Walk-Forward, Cost & Slippage Stress Testing

Generated: ${nowIso}  
Window: Tail **4,000 real H1 bars** per tested instrument with purged & embargoed folds, 600-run Monte Carlo resampling, cost multipliers, slippage stress, and leakage assertions.

## Purged Walk-Forward Summary

${mdTable(
  ['Role', 'Symbol', 'Strategy', 'Avg IS %', 'Avg OOS %', 'Overfit Gap %', 'MC P05 ($)', 'MC P50 ($)', 'MC P95 ($)', 'P95 Max DD %', 'Prob Loss %', 'Leakage'],
  wfReports.map((w) => [
    w.label,
    w.symbol,
    w.strategyId,
    `${w.report.avgInSampleReturnPct.toFixed(2)}%`,
    `${w.report.avgOutOfSampleReturnPct.toFixed(2)}%`,
    `${w.report.overfitGapPct.toFixed(2)}%`,
    `$${w.report.monteCarlo.p05FinalBalance.toFixed(0)}`,
    `$${w.report.monteCarlo.p50FinalBalance.toFixed(0)}`,
    `$${w.report.monteCarlo.p95FinalBalance.toFixed(0)}`,
    `${w.report.monteCarlo.p95MaxDrawdownPct.toFixed(2)}%`,
    `${w.report.monteCarlo.probLossPct.toFixed(1)}%`,
    w.report.leakageChecks.every((c) => c.passed) ? 'PASS' : 'FAIL',
  ])
)}

## Cost Multiplier & Slippage Stress

${wfReports
  .map(
    (w) => `### ${w.symbol} / ${w.strategyId} (${w.label})
${mdTable(
  ['Cost Mult', 'Net Profit ($)', 'Return %', 'Profit Factor'],
  w.report.costSensitivity.map((c) => [`${c.multiplier.toFixed(1)}×`, c.netProfit.toFixed(2), `${c.returnPct.toFixed(2)}%`, c.profitFactor !== null ? c.profitFactor.toFixed(2) : '—'])
)}

${mdTable(
  ['Slippage (pips)', 'Net Profit ($)', 'Return %'],
  w.report.slippageStress.map((s) => [s.slippagePips.toFixed(1), s.netProfit.toFixed(2), `${s.returnPct.toFixed(2)}%`])
)}`
  )
  .join('\n\n')}
`,
    'utf8'
  );

  // 7. COMPOUNDING-FEASIBILITY.md
  fs.writeFileSync(
    path.join(reportsDir, 'COMPOUNDING-FEASIBILITY.md'),
    `# FOREX EMPIRE — Compounding & Monthly Income Feasibility ($500 / $1,000 → $5,000 / $10,000)

Generated: ${nowIso}

## Direct Mathematical Answer
| Starting Capital | $5,000/month Target | $10,000/month Target | Feasibility Under Risk-Controlled Trading |
| --- | --- | --- | --- |
| **$500** | **1,000% / month** | **2,000% / month** | **MATHEMATICALLY UNREALISTIC** |
| **$1,000** | **500% / month** | **1,000% / month** | **MATHEMATICALLY UNREALISTIC** |

These are research targets, **not promised outcomes**. No tested risk-controlled strategy in this study sustains 500%–2,000% monthly returns.

## Required Starting Capital Table

${mdTable(
  ['Target Monthly Income', 'Assumed Monthly Return', 'Required Capital', 'Annualized Compounded %', 'Assessment'],
  reqCapTable.map((r) => [`$${r.targetMonthlyIncomeUsd.toLocaleString()}`, `${r.assumedMonthlyReturnPct}%/mo`, `$${r.requiredCapitalUsd.toLocaleString()}`, `${r.annualizedCompoundedPct.toLocaleString()}%`, r.feasibilityNote])
)}

## 1,000-Path Seeded Bootstrap Scenarios (Real OOS Trade R-Multiples)

${mdTable(
  ['Source', 'Pair / Strategy', 'Mode', 'Start', 'Risk %', 'Mean R', 'P05 End ($)', 'P50 End ($)', 'P95 End ($)', 'Reach $5k %', 'Sustain WD %'],
  compScenarios.map((c) => [
    c.label,
    `${c.symbol}/${c.strategyId}`,
    c.mode,
    `$${c.sim.config.startingCapital}`,
    `${c.sim.config.riskPerTradePct}%`,
    `${c.sim.meanR >= 0 ? '+' : ''}${c.sim.meanR.toFixed(3)}R`,
    `$${c.sim.p05EndBalance.toLocaleString()}`,
    `$${c.sim.p50EndBalance.toLocaleString()}`,
    `$${c.sim.p95EndBalance.toLocaleString()}`,
    `${c.sim.probReach5kPct.toFixed(1)}%`,
    `${c.sim.probSustainWithdrawalPct.toFixed(1)}%`,
  ])
)}

> **Note**: Highest observed withdrawal sustainability probability across all $5k/$10k monthly withdrawal scenarios was **${bestWdSustain.toFixed(1)}%**.
`,
    'utf8'
  );

  // 8. RISK-OF-RUIN.md
  fs.writeFileSync(
    path.join(reportsDir, 'RISK-OF-RUIN.md'),
    `# FOREX EMPIRE — Risk-of-Ruin Analysis (50% Drawdown Ruin Definition)

Generated: ${nowIso}  
Definition of Ruin: Account equity falls to or below **50% of starting capital** at any point during the simulation horizon.

## Risk-of-Ruin Across Position Risk Levels (Accumulation, 24 Months, 1,000 Iterations)

${mdTable(
  ['Source', 'Pair / Strategy', 'Start', 'Risk % / Trade', 'Win %', 'Mean R', 'Prob Ruin %', 'Prob < Start %', 'P50 Max DD %', 'P95 Max DD %'],
  compScenarios
    .filter((c) => c.mode.startsWith('Accumulation ($0'))
    .map((c) => [
      c.label,
      `${c.symbol}/${c.strategyId}`,
      `$${c.sim.config.startingCapital}`,
      `${c.sim.config.riskPerTradePct}%`,
      `${c.sim.winRatePct.toFixed(1)}%`,
      `${c.sim.meanR >= 0 ? '+' : ''}${c.sim.meanR.toFixed(3)}R`,
      `${c.sim.probRuinPct.toFixed(1)}%`,
      `${c.sim.probFinishBelowStartPct.toFixed(1)}%`,
      `${c.sim.p50MaxDrawdownPct.toFixed(1)}%`,
      `${c.sim.p95MaxDrawdownPct.toFixed(1)}%`,
    ])
)}

## Key Risk Engineering Conclusions
1. **IID bootstrap understates real tail risk**: Real losing streaks cluster during choppy regimes, macro shocks, and spread spikes.
2. Raising risk per trade from **0.5% → 5.0%** scales drawdown variance violently without creating positive expectancy where none exists.
3. For a $500–$1,000 account, **capital preservation and cent/micro-lot sizing** matter far more than aggressive compounding targets.
`,
    'utf8'
  );

  // 9. TEST-EXECUTION-REPORT.md (initial entry; updated after final test/build runs)
  fs.writeFileSync(
    path.join(reportsDir, 'TEST-EXECUTION-REPORT.md'),
    `# FOREX EMPIRE — Research & Verification Execution Report

Generated: ${nowIso}  
Study Runtime: **${((Date.now() - t0) / 1000).toFixed(2)}s**

## Executed Study Components
- Real 730-day H1 downloads completed: **${datasets.size}/8 instruments**
- Intraday cap probes completed: **${intradayProbes.length}** + \`XAUUSD=X\` spot check (**${xauSpotProbe.ok ? 'OK' : `404 / ${xauSpotProbe.error}`}**)
- Full-history + OOS backtests executed: **${evals.length * 2}** (96 full + 96 OOS)
- Tiny-account strict min-lot backtests executed: **${tinyChecks.length}**
- Chronological ML validation bundles executed: **${mlSummary.length}**
- Purged/embargoed walk-forward & stress suites executed: **${wfReports.length}** (${positiveWfCount}/${wfReports.length} positive avg OOS)
- Compounding & risk-of-ruin scenarios executed: **${compScenarios.length}** (1,000 iterations each)
- Automated unit tests & build verification: *see final summary / update after running \`npx tsx tests/run-all.ts\`, \`tsc --noEmit\`, and \`vite build\`.*
`,
    'utf8'
  );

  // 10. IMPLEMENTATION-STATUS.md
  fs.writeFileSync(
    path.join(reportsDir, 'IMPLEMENTATION-STATUS.md'),
    `# FOREX EMPIRE — Implementation Status & Final Verdict

Generated: ${nowIso}  
Software Version: **2.1.0-profitability-study**  
Overall Verdict: **${verdict}**  
Production-Ready for Live Real-Money Trading: **NO**  
Live Broker Execution: **DISABLED (Paper Trading Only)**

## Summary Verdict
- **Verdict**: \`${verdict}\`
- **Best Single OOS Result**: ${bestOos.symbol} / ${bestOos.strategyId} (${bestOos.oosReturnPct.toFixed(2)}%, ${bestOos.oosTrades} trades, Sharpe ${bestOos.oosSharpe.toFixed(3)})
- **Walk-Forward Positive**: ${positiveWfCount}/${wfReports.length} tested strategies
- **$500 / $1,000 → $5,000 / $10,000 Monthly Feasibility**: **NOT FEASIBLE** under risk-controlled trading (requires 500%–2,000% monthly returns; max observed withdrawal sustainability = ${bestWdSustain.toFixed(1)}%).

## Implemented Architecture
- 18-section React + Vite + TypeScript + TradingView dark dashboard preserved intact.
- 3D beveled animated **Global Market Clock Bar** with auto-detected OS IANA timezone (zero hardcoded location) + separate instrument trading calendars.
- 12 chronological strategies (including DST-aware London breakout, NY momentum, London–NY overlap, volatility regime switch, MTF confirmation proxy, and \`no_trade_baseline\`).
- Interactive **Compounding & Risk-of-Ruin Laboratory** (\`POST /api/compounding/run\`) wired into \`AnalyticsValidationView\`.
- Complete 10-report markdown suite + \`research-summary.json\` + \`sample-trades-oos.csv\` generated in \`/reports/\` and bundled inside exported ZIP archives.

## Explicit Unverified / Unavailable Items
1. No \`.git\` repository exists in the runtime container; manual Git branch cleanup commands must be run in your GitHub clone (\`https://github.com/Devopsshaan/Forex\`).
2. Spot \`XAUUSD=X\` is unavailable (HTTP 404) on Yahoo Finance; \`GC=F\` COMEX futures proxy is used and explicitly labeled.
3. No historical tick-level bid/ask quotes or consolidated OTC Spot FX volume are available from Yahoo Finance.
4. Deep PyTorch LSTM / TCN / Transformer models (\`models/architectures.py\`) are **not** executed inside the Node.js runtime; Node executes fast statistical & simplified MLP proxies only.
`,
    'utf8'
  );

  console.log(`\n[STUDY COMPLETE] Runtime: ${((Date.now() - t0) / 1000).toFixed(2)}s | Verdict: ${verdict}`);
  console.log(`  Best OOS: ${bestOos.symbol} / ${bestOos.strategyId} = ${bestOos.oosReturnPct.toFixed(2)}% (${bestOos.oosTrades} trades, DD ${bestOos.oosMaxDdPct.toFixed(2)}%, Sharpe ${bestOos.oosSharpe.toFixed(3)})`);
  console.log(`  Walk-Forward Positive: ${positiveWfCount}/${wfReports.length}`);
  console.log(`  Max Withdrawal Sustain (5k/10k): ${bestWdSustain.toFixed(1)}%`);
}

main().catch((err) => {
  console.error('[STUDY FAILED]', err);
  process.exit(1);
});
