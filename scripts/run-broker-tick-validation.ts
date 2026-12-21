/**
 * FOREX EMPIRE 3.3 — Genuine Broker Bid/Ask Tick Validation Runner (All 36 Strategies).
 *
 * Strictly enforces the real-data gate:
 * - Reads ONLY genuine imported broker bid/ask tick datasets stored in SQLite (`tick_datasets`).
 * - NEVER falls back to Yahoo Finance mid/last OHLC or fabricated data.
 * - Requires EXECUTION_GRADE_TICK (>= 250 active trading days of real bid/ask ticks)
 *   unless explicitly invoked with `--allow-short-window` (still honestly graded!).
 * - When genuine broker ticks are missing, prints exact missing inputs, contract specs,
 *   and import commands and exits cleanly with a written status report.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_INSTRUMENTS, getTickDatasetTicks, listTickDatasets } from '../server/database.ts';
import { BROKER_CONTRACT_SPECS, aggregateTicksToBars } from '../server/tickData.ts';
import {
  SCALPING_STRATEGIES,
  applyMultipleTestingCorrections,
  buildExecutionConfig,
  runScalpingBacktest,
  type ScalpingBacktestResult,
} from '../server/scalpingEngine.ts';

const REPORTS_DIR = path.resolve(process.cwd(), 'reports');
const ALLOW_SHORT = process.argv.includes('--allow-short-window');
const PRIORITY = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD'] as const;

async function main() {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const datasets = listTickDatasets();
  const eligible = datasets.filter(
    (d) =>
      PRIORITY.includes(d.canonicalSymbol as (typeof PRIORITY)[number]) &&
      !d.instrumentType.includes('FUTURES') &&
      (d.validationGrade === 'EXECUTION_GRADE_TICK' || (ALLOW_SHORT && d.tickCount >= 5000))
  );

  const generatedAt = new Date().toISOString();

  if (eligible.length === 0) {
    const out = [
      '# FOREX EMPIRE 3.3 — Genuine Broker Tick Validation Status',
      '',
      `**Generated:** ${generatedAt}`,
      `**Status:** **BLOCKED — NO GENUINE BROKER BID/ASK TICK DATA LOADED**`,
      `**Imported Tick Datasets in SQLite:** ${datasets.length}`,
      `**Eligible Execution-Grade Spot Datasets (≥250 active days):** 0`,
      '',
      '## Required Action Before Execution-Grade 36-Strategy Rerun',
      'No synthetic or Yahoo OHLC fallback was substituted. Export genuine broker bid/ask tick CSV/TSV files (MetaTrader 5 History Center or Dukascopy JForex/CSV) covering **≥12 months**, then import and rerun:',
      '',
      '```bash',
      'npx tsx scripts/import-dukascopy-or-mt5.ts --file ./XAUUSD_ticks.csv --symbol XAUUSD.m --broker "YourBroker" --tf M1',
      'npx tsx scripts/import-dukascopy-or-mt5.ts --file ./EURUSD_ticks.csv --symbol EURUSD --broker "YourBroker" --tf M1',
      'npx tsx scripts/import-dukascopy-or-mt5.ts --file ./GBPUSD_ticks.csv --symbol GBPUSD --broker "YourBroker" --tf M1',
      'npx tsx scripts/import-dukascopy-or-mt5.ts --file ./USDJPY_ticks.csv --symbol USDJPY --broker "YourBroker" --tf M1',
      '',
      '# After importing genuine ticks, run the exact 36-strategy tick-derived validation:',
      'npx tsx scripts/run-broker-tick-validation.ts',
      '```',
      '',
      '## Expected Broker Contract Specification Template (Verify Against Your Broker)',
      '| Symbol | Type | Contract Size | Digits | Pip Size | Tick Size | Min Lot | Lot Step | Max Lot |',
      '| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...PRIORITY.map((s) => {
        const c = BROKER_CONTRACT_SPECS[s];
        return `| ${c.canonicalSymbol} | ${c.instrumentType} | ${c.contractSize} | ${c.digits} | ${c.pipSize} | ${c.tickSize} | ${c.minLot} | ${c.lotStep} | ${c.maxLot} |`;
      }),
      '',
    ].join('\n');
    fs.writeFileSync(path.resolve(REPORTS_DIR, 'BROKER-TICK-VALIDATION-RESULTS.md'), out);
    console.log('[BROKER TICK VALIDATION] BLOCKED: 0 eligible real broker spot tick datasets in SQLite. Wrote reports/BROKER-TICK-VALIDATION-RESULTS.md');
    return;
  }

  // Run all 9 strategies per loaded genuine broker dataset using TRUE observed variable mean spreads
  const allPess: ScalpingBacktestResult[] = [];
  const metaRows: Array<{ symbol: string; broker: string; grade: string; res: ScalpingBacktestResult }> = [];

  for (const ds of eligible) {
    const ticks = getTickDatasetTicks(ds.datasetId, 2_000_000);
    const bars = aggregateTicksToBars(ticks, 'M5', ds.contractSpec.digits);
    const inst = DEFAULT_INSTRUMENTS.find((i) => i.symbol === ds.canonicalSymbol)!;
    const holdStart = Math.max(0, Math.floor(bars.length * 0.8) + 18 - 210);
    const holdBars = bars.slice(holdStart);

    for (const strat of SCALPING_STRATEGIES) {
      // Use REAL median observed broker spread as baseSpreadPips (never fabricated)
      const cfg = buildExecutionConfig(inst, 'pessimistic', {
        baseSpreadPips: Math.max(0.1, ds.spreadMedianPips),
      });
      const r = runScalpingBacktest(holdBars, inst, 'M5', strat.id, cfg);
      allPess.push(r);
      metaRows.push({ symbol: ds.canonicalSymbol, broker: ds.brokerName, grade: ds.validationGrade, res: r });
    }
  }

  applyMultipleTestingCorrections(allPess);
  const rows = metaRows.map(({ symbol, broker, grade, res: r }) =>
    `| ${symbol} | ${broker} | ${grade} | \`${r.strategyId}\` | ${r.totalTrades} | ${r.returnPct >= 0 ? '+' : ''}${r.returnPct.toFixed(2)}% | ${r.netExpectancyR.toFixed(3)}R | ${r.profitFactor ?? 'N/A'} | ${r.maxEquityDrawdownPct.toFixed(2)}% | ${r.bhAdjustedQValue.toFixed(4)} | ${r.deflatedSharpeProb.toFixed(1)}% |`
  );
  const out = [
    '# FOREX EMPIRE 3.3 — Genuine Broker Tick Validation Results',
    '',
    `**Generated:** ${generatedAt}`,
    `**Eligible Broker Tick Datasets Run:** ${eligible.length}`,
    '',
    '| Symbol | Broker | Grade | Strategy | Trades | Holdout Pess Ret | ExpR | PF | Max DD | BH-FDR q | DSR |',
    '| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows,
    '',
  ].join('\n');
  fs.writeFileSync(path.resolve(REPORTS_DIR, 'BROKER-TICK-VALIDATION-RESULTS.md'), out);
  console.log(`[BROKER TICK VALIDATION] Complete across ${eligible.length} broker tick dataset(s).`);
}

main().catch((err) => {
  console.error('[BROKER TICK VALIDATION] FATAL:', err);
  process.exit(1);
});
