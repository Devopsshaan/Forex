/**
 * FOREX EMPIRE 3.1 — Local CLI Importer for Real Broker Ticks (MT5 / Dukascopy / Licensed CSV)
 *
 * Usage (run locally on a machine with MT5 exports or Dukascopy access):
 *   npx tsx scripts/import-dukascopy-or-mt5.ts --file ./XAUUSD_ticks.csv --symbol XAUUSD.m --broker "IC Markets" --tf M1
 */

import fs from 'node:fs';
import path from 'node:path';
import { getDb, saveDataset, saveTickDataset } from '../server/database.ts';
import { aggregateTicksToBars, computeBarProvenanceDigest, parseBrokerTickCsv } from '../server/tickData.ts';
import type { Timeframe } from '../src/shared/types.ts';

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function main() {
  const filePath = getArg('file');
  const symbol = getArg('symbol') ?? 'EURUSD';
  const broker = getArg('broker') ?? 'Local Broker Export';
  const tf = ((getArg('tf') ?? 'M1').toUpperCase() === 'M5' ? 'M5' : 'M1') as Timeframe;

  if (!filePath || !fs.existsSync(filePath)) {
    console.log('Usage: npx tsx scripts/import-dukascopy-or-mt5.ts --file <path.csv> --symbol <EURUSD|GBPUSD|USDJPY|XAUUSD.m> --broker "<Broker Name>" [--tf M1|M5]');
    console.log('\nSupported formats:');
    console.log('  1. MetaTrader 5 tick CSV/TSV: <DATE>\\t<TIME>\\t<BID>\\t<ASK>\\t<LAST>\\t<VOLUME>');
    console.log('  2. Dukascopy tick CSV:        Gmt time,Ask,Bid,AskVolume,BidVolume');
    console.log('  3. Generic licensed CSV:      timestamp,bid,ask,volume');
    process.exit(filePath ? 1 : 0);
  }

  getDb();
  const raw = fs.readFileSync(path.resolve(filePath), 'utf8');
  const { report, ticks } = parseBrokerTickCsv(raw, symbol, broker);
  saveTickDataset(report, ticks);

  const aggBars = aggregateTicksToBars(ticks, tf, report.contractSpec.digits);
  if (aggBars.length >= 30) {
    const digest = computeBarProvenanceDigest(aggBars);
    saveDataset(
      {
        id: `tickbar_${report.canonicalSymbol}_${tf}_${digest.slice(0, 8)}`,
        symbol: report.canonicalSymbol,
        timeframe: tf,
        sourceType: 'CSV_IMPORT',
        status: 'HISTORICAL',
        version: `ticks-${digest.slice(0, 8)}`,
        rowCount: aggBars.length,
        firstTimestamp: aggBars[0].timestamp,
        lastTimestamp: aggBars[aggBars.length - 1].timestamp,
        importedAt: new Date().toISOString(),
        missingBarsCount: report.suspiciousIntradayGaps,
        duplicateCount: report.duplicatesRemoved,
        invalidOhlcCount: report.invalidQuotesSkipped + report.invertedSpreadSkipped,
        isSynthetic: false,
        sha256: digest,
        notes: `Aggregated from ${report.tickCount} REAL ${report.sourceFormat} ticks (${report.brokerName}). Variable mean spread: ${report.spreadMeanPips}p. Grade: ${report.validationGrade}.`,
      },
      aggBars
    );
  }

  console.log('[FOREX EMPIRE 3.1] Tick import complete:');
  console.log(JSON.stringify({ ...report, aggregatedBarsCount: aggBars.length, aggregatedTimeframe: tf }, null, 2));
}

main();
