/**
 * FOREX EMPIRE 3.4 — Local CLI Importer for Real Broker Ticks (MT5 / Dukascopy / Licensed CSV)
 *
 * Usage:
 *   npx tsx scripts/import-dukascopy-or-mt5.ts --file ./mt5_exports/XAUUSD_mt5_ticks.tsv --symbol XAUUSD.m --meta ./mt5_exports/XAUUSD_provenance.json --tf M5
 *   npx tsx scripts/import-dukascopy-or-mt5.ts --file ./XAUUSD_ticks.csv --symbol XAUUSD.m --broker "IC Markets" --tf M5 --validate-only
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, saveDataset, saveTickDataset } from '../server/database.ts';
import {
  aggregateTicksToBars,
  computeBarProvenanceDigest,
  parseBrokerTickCsv,
  type InstrumentContractSpec,
  type TickSourceFormat,
} from '../server/tickData.ts';
import type { Timeframe } from '../src/shared/types.ts';

interface ProvenanceMetadata {
  schemaVersion?: string;
  canonicalSymbol?: string;
  brokerSymbol?: string;
  brokerName?: string;
  brokerServer?: string;
  sourceFormat?: TickSourceFormat;
  fileSha256?: string;
  requestedMonths?: number;
  monthsWithData?: string[];
  monthsEmpty?: string[];
  readOnlyExport?: boolean;
  liveBrokerExecutionEnabled?: boolean;
  contractSpec?: {
    brokerSymbol?: string;
    digits?: number;
    pipSize?: number;
    tickSize?: number;
    contractSize?: number;
    minLot?: number;
    lotStep?: number;
    maxLot?: number;
    accountLeverage?: number;
    defaultLeverage?: number;
    brokerCompany?: string;
    brokerServer?: string;
    currencyBase?: string;
    currencyProfit?: string;
    description?: string;
  };
}

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : undefined;
}

function positiveNum(v: unknown): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function mapContractSpecOverride(meta: ProvenanceMetadata): Partial<InstrumentContractSpec> | undefined {
  const cs = meta.contractSpec;
  if (!cs) return undefined;
  const digits = Number.isInteger(cs.digits) && (cs.digits as number) >= 0 && (cs.digits as number) <= 8 ? cs.digits : undefined;
  const override: Partial<InstrumentContractSpec> = {
    baseCurrency: cs.currencyBase || undefined,
    quoteCurrency: cs.currencyProfit || undefined,
    contractSize: positiveNum(cs.contractSize),
    pipSize: positiveNum(cs.pipSize),
    tickSize: positiveNum(cs.tickSize),
    digits,
    minLot: positiveNum(cs.minLot),
    lotStep: positiveNum(cs.lotStep),
    maxLot: positiveNum(cs.maxLot),
    defaultLeverage: positiveNum(cs.accountLeverage ?? cs.defaultLeverage),
    provenanceNote: `MT5 broker-reported contract spec (${cs.brokerCompany ?? meta.brokerName ?? 'Unknown'} / ${cs.brokerServer ?? meta.brokerServer ?? 'Unknown'}${cs.brokerSymbol ? ` / ${cs.brokerSymbol}` : ''}).`,
  };
  return override;
}

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function main() {
  const filePath = getArg('file');
  const metaPath = getArg('meta');
  const validateOnly = process.argv.includes('--validate-only');
  const cliSymbol = getArg('symbol');
  const cliBroker = getArg('broker');
  const tf = ((getArg('tf') ?? 'M1').toUpperCase() === 'M5' ? 'M5' : 'M1') as Timeframe;

  if (!filePath || !fs.existsSync(filePath)) {
    console.log(
      'Usage: npx tsx scripts/import-dukascopy-or-mt5.ts --file <path.csv|tsv> --symbol <EURUSD|GBPUSD|USDJPY|XAUUSD.m> [--broker "<Broker Name>"] [--meta <provenance.json>] [--tf M1|M5] [--validate-only]'
    );
    console.log('\nSupported formats:');
    console.log('  1. MetaTrader 5 tick CSV/TSV: <DATE>\\t<TIME>\\t<BID>\\t<ASK>\\t<LAST>\\t<VOLUME>');
    console.log('  2. Dukascopy tick CSV:        Gmt time,Ask,Bid,AskVolume,BidVolume');
    console.log('  3. Generic licensed CSV:      timestamp,bid,ask,volume');
    process.exit(filePath ? 1 : 0);
  }

  const resolvedFile = path.resolve(filePath);
  const rawBuf = fs.readFileSync(resolvedFile);
  const actualFileSha256 = sha256Buffer(rawBuf);
  const rawText = rawBuf.toString('utf8');

  let meta: ProvenanceMetadata | undefined;
  if (metaPath) {
    const resolvedMeta = path.resolve(metaPath);
    if (!fs.existsSync(resolvedMeta)) {
      console.error(`[ERROR] Provenance metadata file not found: ${resolvedMeta}`);
      process.exit(1);
    }
    meta = JSON.parse(fs.readFileSync(resolvedMeta, 'utf8')) as ProvenanceMetadata;
    if (meta.fileSha256 && meta.fileSha256.toLowerCase() !== actualFileSha256.toLowerCase()) {
      console.error(
        `[ERROR] SHA-256 checksum mismatch for ${resolvedFile}\n` +
          `  Expected (provenance): ${meta.fileSha256}\n` +
          `  Actual (file bytes):   ${actualFileSha256}\n` +
          `Aborting import to preserve provenance integrity.`
      );
      process.exit(2);
    }
  }

  const symbol = cliSymbol ?? meta?.brokerSymbol ?? meta?.canonicalSymbol ?? 'EURUSD';
  const broker = cliBroker ?? meta?.brokerName ?? meta?.contractSpec?.brokerCompany ?? 'Local Broker Export';
  const requestedFormat = meta?.sourceFormat;
  const specOverride = meta ? mapContractSpecOverride(meta) : undefined;

  const { report, ticks } = parseBrokerTickCsv(rawText, symbol, broker, requestedFormat, specOverride);
  report.sourceFileSha256 = actualFileSha256;
  if (meta?.brokerServer ?? meta?.contractSpec?.brokerServer) {
    report.brokerServer = meta?.brokerServer ?? meta?.contractSpec?.brokerServer;
  }
  if (meta?.fileSha256) {
    report.warnings.push(`Provenance file SHA-256 verified (${actualFileSha256.slice(0, 12)}...).`);
  }
  if (meta?.monthsEmpty && meta.monthsEmpty.length > 0) {
    report.warnings.push(
      `Exporter reported ${meta.monthsEmpty.length} empty month(s) with no broker ticks: ${meta.monthsEmpty.join(', ')}.`
    );
  }

  const aggBars = aggregateTicksToBars(ticks, tf, report.contractSpec.digits);
  const invertedRatioPct =
    report.tickCount + report.invertedSpreadSkipped > 0
      ? Number(((report.invertedSpreadSkipped / (report.tickCount + report.invertedSpreadSkipped)) * 100).toFixed(4))
      : 0;
  const meetsCoverageGate =
    !report.instrumentType.includes('FUTURES') &&
    report.validationGrade === 'EXECUTION_GRADE_TICK' &&
    report.activeTradingDays >= 250 &&
    (report.distinctMonthsCount ?? 0) >= 12 &&
    report.tickCount >= 500_000 &&
    report.spreadMedianPips > 0 &&
    invertedRatioPct < 0.1;

  if (!validateOnly) {
    getDb();
    saveTickDataset(report, ticks);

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
  }

  const summary = {
    mode: validateOnly ? 'VALIDATE_ONLY' : 'IMPORTED_TO_SQLITE',
    liveBrokerExecutionEnabled: false,
    actualCoverage: {
      firstUtc: new Date(report.firstTimestampMs).toISOString(),
      lastUtc: new Date(report.lastTimestampMs).toISOString(),
      activeTradingDays: report.activeTradingDays,
      spanDays: report.spanDays,
      distinctMonthsCount: report.distinctMonthsCount ?? 0,
      monthsWithData: report.monthsWithData ?? [],
      requestedMonths: meta?.requestedMonths ?? null,
      monthsEmpty: meta?.monthsEmpty ?? [],
    },
    spreadStatsPips: {
      min: report.spreadMinPips,
      median: report.spreadMedianPips,
      mean: report.spreadMeanPips,
      p95: report.spreadP95Pips,
      max: report.spreadMaxPips,
    },
    checksums: {
      sourceFileSha256: actualFileSha256,
      provenanceFileSha256Verified: Boolean(meta?.fileSha256),
      normalizedTicksSha256: report.sha256,
    },
    invertedSpreadRatioPct: invertedRatioPct,
    meets36StrategyRerunGate: meetsCoverageGate,
    aggregatedBarsCount: aggBars.length,
    aggregatedTimeframe: tf,
    report,
  };

  console.log(`[FOREX EMPIRE 3.4] ${validateOnly ? 'Validation' : 'Tick import'} complete:`);
  console.log(JSON.stringify(summary, null, 2));
}

main();
