/**
 * FOREX EMPIRE 3.1 — Real Broker Tick & M1 Market Data Ingestion, Quality & Provenance Engine.
 *
 * Supports:
 * - MetaTrader 5 (MT5) historical bid/ask tick exports (<DATE>\t<TIME>\t<BID>\t<ASK>\t<LAST>\t<VOLUME>)
 * - Dukascopy historical bid/ask tick CSV exports (Gmt time,Ask,Bid,AskVolume,BidVolume)
 * - Dukascopy raw decompressed .bi5 binary tick records (20 bytes/tick big-endian)
 * - Third-party licensed historical bid/ask tick CSVs
 * - Broker-exported M1/OHLC CSVs with optional variable spread column
 *
 * ZERO fabrication: never synthesizes missing ticks, spreads, or volumes.
 * Clearly distinguishes SPOT XAUUSD from COMEX GC=F futures proxy.
 */

import crypto from 'node:crypto';
import type { OHLCBar, Timeframe } from '../src/shared/types.ts';
import { TIMEFRAME_SECONDS, computeBarsSha256 } from './marketData.ts';

export type TickSourceFormat = 'MT5_TICK_CSV' | 'DUKASCOPY_TICK_CSV' | 'GENERIC_TICK_CSV' | 'DUKASCOPY_BI5_BIN';
export type ValidationGrade =
  | 'EXECUTION_GRADE_TICK' // Real bid/ask ticks >= 12 months (>= 250 active trading days)
  | 'SHORT_WINDOW_TICK' // Real bid/ask ticks < 12 months
  | 'BROKER_M1_OHLC' // Imported broker M1/OHLC CSV (candle-based)
  | 'EXPLORATORY_CANDLE_BASED'; // Public OHLC (e.g. Yahoo Finance)

export interface InstrumentContractSpec {
  canonicalSymbol: string;
  instrumentType: 'SPOT_FX' | 'SPOT_METAL' | 'COMEX_FUTURES_PROXY' | 'OTHER';
  baseCurrency: string;
  quoteCurrency: string;
  contractSize: number; // e.g., 100,000 FX, 100 oz XAUUSD spot / GC=F
  pipSize: number; // 0.0001 FX, 0.01 JPY, 0.10 Gold
  tickSize: number; // 0.00001 FX, 0.001 JPY, 0.01 Gold
  digits: number;
  minLot: number;
  lotStep: number;
  maxLot: number;
  defaultLeverage: number;
  maxSpreadSanityPips: number;
  provenanceNote: string;
}

export const BROKER_CONTRACT_SPECS: Record<string, InstrumentContractSpec> = {
  EURUSD: {
    canonicalSymbol: 'EURUSD',
    instrumentType: 'SPOT_FX',
    baseCurrency: 'EUR',
    quoteCurrency: 'USD',
    contractSize: 100_000,
    pipSize: 0.0001,
    tickSize: 0.00001,
    digits: 5,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 100,
    defaultLeverage: 30,
    maxSpreadSanityPips: 30,
    provenanceNote: 'Standard OTC Spot FX contract (100,000 EUR/lot, 1 pip = $10/lot).',
  },
  GBPUSD: {
    canonicalSymbol: 'GBPUSD',
    instrumentType: 'SPOT_FX',
    baseCurrency: 'GBP',
    quoteCurrency: 'USD',
    contractSize: 100_000,
    pipSize: 0.0001,
    tickSize: 0.00001,
    digits: 5,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 100,
    defaultLeverage: 30,
    maxSpreadSanityPips: 35,
    provenanceNote: 'Standard OTC Spot FX contract (100,000 GBP/lot, 1 pip = $10/lot).',
  },
  USDJPY: {
    canonicalSymbol: 'USDJPY',
    instrumentType: 'SPOT_FX',
    baseCurrency: 'USD',
    quoteCurrency: 'JPY',
    contractSize: 100_000,
    pipSize: 0.01,
    tickSize: 0.001,
    digits: 3,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 100,
    defaultLeverage: 30,
    maxSpreadSanityPips: 35,
    provenanceNote: 'Standard OTC Spot FX contract (100,000 USD/lot, 1 pip = 1,000 JPY / USDJPY).',
  },
  XAUUSD: {
    canonicalSymbol: 'XAUUSD',
    instrumentType: 'SPOT_METAL',
    baseCurrency: 'XAU',
    quoteCurrency: 'USD',
    contractSize: 100,
    pipSize: 0.1,
    tickSize: 0.01,
    digits: 2,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 50,
    defaultLeverage: 20,
    maxSpreadSanityPips: 80,
    provenanceNote: 'Broker OTC Spot Gold XAU/USD (100 troy oz/lot, $10/lot per $0.10 pip). Do NOT confuse with COMEX GC=F futures.',
  },
  'GC=F': {
    canonicalSymbol: 'XAUUSD',
    instrumentType: 'COMEX_FUTURES_PROXY',
    baseCurrency: 'XAU',
    quoteCurrency: 'USD',
    contractSize: 100,
    pipSize: 0.1,
    tickSize: 0.1,
    digits: 2,
    minLot: 1,
    lotStep: 1,
    maxLot: 100,
    defaultLeverage: 20,
    maxSpreadSanityPips: 100,
    provenanceNote: 'COMEX Gold Futures (GC=F) — exchange-traded futures contract (100 oz, daily maintenance break). NOT broker OTC spot XAUUSD.',
  },
};

const SYMBOL_ALIAS_MAP: Record<string, string> = {
  EURUSD: 'EURUSD',
  'EURUSD.M': 'EURUSD',
  'EURUSD.R': 'EURUSD',
  EURUSDM: 'EURUSD',
  EURUSDPRO: 'EURUSD',
  'EURUSD_I': 'EURUSD',
  'EURUSD=X': 'EURUSD',
  'EUR/USD': 'EURUSD',
  GBPUSD: 'GBPUSD',
  'GBPUSD.M': 'GBPUSD',
  'GBPUSD.R': 'GBPUSD',
  GBPUSDM: 'GBPUSD',
  GBPUSDPRO: 'GBPUSD',
  'GBPUSD_I': 'GBPUSD',
  'GBPUSD=X': 'GBPUSD',
  'GBP/USD': 'GBPUSD',
  USDJPY: 'USDJPY',
  'USDJPY.M': 'USDJPY',
  'USDJPY.R': 'USDJPY',
  USDJPYM: 'USDJPY',
  USDJPYPRO: 'USDJPY',
  'USDJPY_I': 'USDJPY',
  'USDJPY=X': 'USDJPY',
  'USD/JPY': 'USDJPY',
  XAUUSD: 'XAUUSD',
  'XAUUSD.M': 'XAUUSD',
  'XAUUSD.R': 'XAUUSD',
  XAUUSDM: 'XAUUSD',
  XAUUSDPRO: 'XAUUSD',
  'XAUUSD_I': 'XAUUSD',
  'XAU/USD': 'XAUUSD',
  GOLD: 'XAUUSD',
  'GOLD.M': 'XAUUSD',
  'GC=F': 'GC=F',
};

export function mapBrokerSymbol(rawSymbol: string): {
  rawSymbol: string;
  canonicalSymbol: string;
  isFuturesProxy: boolean;
  spec: InstrumentContractSpec;
} {
  const clean = rawSymbol.trim().toUpperCase();
  const mappedKey = SYMBOL_ALIAS_MAP[clean] ?? clean.replace(/[^A-Z0-9=]/g, '').slice(0, 6);
  const spec = BROKER_CONTRACT_SPECS[mappedKey] ?? {
    canonicalSymbol: mappedKey,
    instrumentType: 'OTHER' as const,
    baseCurrency: mappedKey.slice(0, 3) || 'BASE',
    quoteCurrency: mappedKey.slice(3, 6) || 'USD',
    contractSize: 100_000,
    pipSize: mappedKey.includes('JPY') ? 0.01 : 0.0001,
    tickSize: mappedKey.includes('JPY') ? 0.001 : 0.00001,
    digits: mappedKey.includes('JPY') ? 3 : 5,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 100,
    defaultLeverage: 30,
    maxSpreadSanityPips: 50,
    provenanceNote: `Unmapped custom broker symbol ${clean}; verify contract specs before backtesting.`,
  };
  return {
    rawSymbol: clean,
    canonicalSymbol: spec.canonicalSymbol,
    isFuturesProxy: spec.instrumentType === 'COMEX_FUTURES_PROXY',
    spec,
  };
}

export interface NormalizedTick {
  timestampMs: number;
  bid: number;
  ask: number;
  bidVolume: number;
  askVolume: number;
  spreadPips: number;
}

export interface TickQualityReport {
  datasetId: string;
  rawSymbol: string;
  canonicalSymbol: string;
  brokerName: string;
  sourceFormat: TickSourceFormat;
  instrumentType: InstrumentContractSpec['instrumentType'];
  validationGrade: ValidationGrade;
  tickCount: number;
  firstTimestampMs: number;
  lastTimestampMs: number;
  activeTradingDays: number;
  spanDays: number;
  distinctMonthsCount?: number;
  monthsWithData?: string[];
  brokerServer?: string;
  sourceFileSha256?: string;
  duplicatesRemoved: number;
  invalidQuotesSkipped: number;
  invertedSpreadSkipped: number;
  outlierTicksFlagged: number;
  weekendGapsSkipped: number;
  suspiciousIntradayGaps: number;
  spreadMinPips: number;
  spreadMedianPips: number;
  spreadMeanPips: number;
  spreadP95Pips: number;
  spreadMaxPips: number;
  hasRealVolume: boolean;
  sha256: string;
  importedAt: string;
  warnings: string[];
  contractSpec: InstrumentContractSpec;
}

function parseFlexibleUtcMs(raw: string): number {
  const s = raw.trim().replace(/^["']|["']$/g, '');
  if (!s) return NaN;

  // Unix timestamp (seconds, ms, or microseconds)
  if (/^\d{10,16}$/.test(s)) {
    const num = Number(s);
    if (s.length <= 10) return num * 1000;
    if (s.length <= 13) return num;
    return Math.floor(num / 1000);
  }

  // Dukascopy DD.MM.YYYY HH:MM:SS.mmm
  const duka = s.match(/^(\d{2})\.(\d{2})\.(\d{4})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)/);
  if (duka) {
    const ms = Date.parse(`${duka[3]}-${duka[2]}-${duka[1]}T${duka[4]}Z`);
    return Number.isFinite(ms) ? ms : NaN;
  }

  // MT5 YYYY.MM.DD HH:MM:SS.mmm
  const mt5 = s.match(/^(\d{4})\.(\d{2})\.(\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)/);
  if (mt5) {
    const ms = Date.parse(`${mt5[1]}-${mt5[2]}-${mt5[3]}T${mt5[4]}Z`);
    return Number.isFinite(ms) ? ms : NaN;
  }

  // ISO-like
  const normalized = s.replace(' ', 'T');
  const withTz = normalized.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(normalized) ? normalized : `${normalized}Z`;
  const ms = Date.parse(withTz);
  return Number.isFinite(ms) ? ms : NaN;
}

function isWeekendUtc(ms: number): boolean {
  const d = new Date(ms);
  const dow = d.getUTCDay();
  const hr = d.getUTCHours();
  return (dow === 5 && hr >= 22) || dow === 6 || (dow === 0 && hr < 21);
}

export function computeTicksSha256(ticks: NormalizedTick[]): string {
  const hash = crypto.createHash('sha256');
  for (const t of ticks) {
    hash.update(`${t.timestampMs},${t.bid},${t.ask},${t.bidVolume},${t.askVolume}\n`);
  }
  return hash.digest('hex');
}

function medianOf(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function parseBrokerTickCsv(
  csvText: string,
  rawSymbol: string,
  brokerName = 'Unknown Broker',
  requestedFormat?: TickSourceFormat,
  contractSpecOverride?: Partial<InstrumentContractSpec>
): { report: TickQualityReport; ticks: NormalizedTick[] } {
  const mapping = mapBrokerSymbol(rawSymbol);
  const spec: InstrumentContractSpec = {
    ...mapping.spec,
    ...(contractSpecOverride
      ? Object.fromEntries(
          Object.entries(contractSpecOverride).filter(([, v]) => v !== undefined && v !== null)
        )
      : {}),
  };

  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error('Tick CSV must contain at least 2 rows.');
  }

  const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const headerCols = lines[0].split(sep).map((c) => c.trim().toLowerCase().replace(/["'<>]/g, ''));

  const isMt5 = headerCols.includes('bid') && headerCols.includes('ask') && headerCols.includes('date') && headerCols.includes('time');
  const isDuka = headerCols.some((c) => c.includes('gmt')) && headerCols.includes('ask') && headerCols.includes('bid');
  const hasHeader = headerCols.some((c) => ['bid', 'ask', 'time', 'timestamp', 'date', 'gmt time'].includes(c));

  const format: TickSourceFormat = requestedFormat ?? (isMt5 ? 'MT5_TICK_CSV' : isDuka ? 'DUKASCOPY_TICK_CSV' : 'GENERIC_TICK_CSV');

  let idxDate = -1;
  let idxTime = 0;
  let idxBid = 1;
  let idxAsk = 2;
  let idxBidVol = -1;
  let idxAskVol = -1;
  let startRow = 0;

  if (hasHeader) {
    startRow = 1;
    const find = (names: string[]) => headerCols.findIndex((c) => names.some((n) => c === n || c.includes(n)));
    idxDate = find(['date']);
    const tCol = find(['gmt', 'timestamp', 'datetime', 'time']);
    if (tCol >= 0) idxTime = tCol;
    if (idxDate >= 0 && idxDate === idxTime) idxDate = -1;
    idxBid = find(['bid']);
    idxAsk = find(['ask']);
    idxBidVol = find(['bidvolume', 'bid_vol', 'bidvol', 'volume', 'vol']);
    idxAskVol = find(['askvolume', 'ask_vol', 'askvol']);
    if (idxBid < 0 || idxAsk < 0) {
      throw new Error('Tick CSV header must contain both Bid and Ask columns for execution-grade validation.');
    }
  }

  let duplicatesRemoved = 0;
  let invalidQuotesSkipped = 0;
  let invertedSpreadSkipped = 0;
  let nonZeroVolCount = 0;
  const seenKey = new Set<string>();
  const rawTicks: NormalizedTick[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const cols = lines[i].split(sep).map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length < 3) {
      invalidQuotesSkipped++;
      continue;
    }
    const tsStr = idxDate >= 0 ? `${cols[idxDate]} ${cols[idxTime]}` : cols[idxTime];
    const timestampMs = parseFlexibleUtcMs(tsStr);
    const bid = Number(cols[idxBid]);
    const ask = Number(cols[idxAsk]);
    if (!Number.isFinite(timestampMs) || !Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) {
      invalidQuotesSkipped++;
      continue;
    }
    if (ask < bid) {
      invertedSpreadSkipped++;
      continue;
    }
    const dupKey = `${timestampMs}:${bid}:${ask}`;
    if (seenKey.has(dupKey)) {
      duplicatesRemoved++;
      continue;
    }
    seenKey.add(dupKey);

    const bVol = idxBidVol >= 0 && cols[idxBidVol] !== '' ? Number(cols[idxBidVol]) : 0;
    const aVol = idxAskVol >= 0 && cols[idxAskVol] !== '' ? Number(cols[idxAskVol]) : 0;
    const bidVolume = Number.isFinite(bVol) && bVol >= 0 ? bVol : 0;
    const askVolume = Number.isFinite(aVol) && aVol >= 0 ? aVol : 0;
    if (bidVolume > 0 || askVolume > 0) nonZeroVolCount++;

    const spreadPips = Number(((ask - bid) / spec.pipSize).toFixed(3));
    rawTicks.push({
      timestampMs,
      bid: Number(bid.toFixed(spec.digits)),
      ask: Number(ask.toFixed(spec.digits)),
      bidVolume,
      askVolume,
      spreadPips,
    });
  }

  rawTicks.sort((a, b) => a.timestampMs - b.timestampMs);
  if (rawTicks.length < 10) {
    throw new Error(`Only ${rawTicks.length} valid bid/ask ticks parsed (invalid: ${invalidQuotesSkipped}, inverted: ${invertedSpreadSkipped}).`);
  }

  // Outlier / spike detection (> 25x median non-zero tick jump or spread > maxSpreadSanityPips)
  const jumps: number[] = [];
  for (let i = 1; i < Math.min(rawTicks.length, 5000); i++) {
    const j = Math.abs((rawTicks[i].bid + rawTicks[i].ask) / 2 - (rawTicks[i - 1].bid + rawTicks[i - 1].ask) / 2);
    if (j > 0) jumps.push(j);
  }
  jumps.sort((a, b) => a - b);
  const medJump = Math.max(spec.tickSize, medianOf(jumps));
  let outlierTicksFlagged = 0;
  let weekendGapsSkipped = 0;
  let suspiciousIntradayGaps = 0;

  for (let i = 0; i < rawTicks.length; i++) {
    const t = rawTicks[i];
    if (t.spreadPips > spec.maxSpreadSanityPips) {
      outlierTicksFlagged++;
    }
    if (i > 0) {
      const prev = rawTicks[i - 1];
      const gapMs = t.timestampMs - prev.timestampMs;
      const midJump = Math.abs((t.bid + t.ask) / 2 - (prev.bid + prev.ask) / 2);
      if (gapMs > 15 * 60_000) {
        if (isWeekendUtc(prev.timestampMs) || isWeekendUtc(t.timestampMs) || gapMs > 36 * 3600_000) {
          weekendGapsSkipped++;
        } else {
          suspiciousIntradayGaps++;
        }
      } else if (midJump > medJump * 25) {
        outlierTicksFlagged++;
      }
    }
  }

  const spreads = rawTicks.map((t) => t.spreadPips).sort((a, b) => a - b);
  const spreadMinPips = spreads[0] ?? 0;
  const spreadMaxPips = spreads[spreads.length - 1] ?? 0;
  const spreadMedianPips = Number(medianOf(spreads).toFixed(3));
  const spreadMeanPips = Number((spreads.reduce((a, b) => a + b, 0) / spreads.length).toFixed(3));
  const spreadP95Pips = Number((spreads[Math.floor(spreads.length * 0.95)] ?? spreadMaxPips).toFixed(3));

  const daySet = new Set(rawTicks.map((t) => new Date(t.timestampMs).toISOString().slice(0, 10)));
  const monthSet = new Set(rawTicks.map((t) => new Date(t.timestampMs).toISOString().slice(0, 7)));
  const monthsWithData = Array.from(monthSet).sort();
  const distinctMonthsCount = monthsWithData.length;
  const activeTradingDays = daySet.size;
  const spanDays = Number(((rawTicks[rawTicks.length - 1].timestampMs - rawTicks[0].timestampMs) / 86_400_000).toFixed(2));
  const validationGrade: ValidationGrade =
    activeTradingDays >= 250 && distinctMonthsCount >= 12 ? 'EXECUTION_GRADE_TICK' : 'SHORT_WINDOW_TICK';

  const warnings: string[] = [];
  if (mapping.isFuturesProxy) {
    warnings.push('INSTRUMENT NOTICE: GC=F COMEX futures proxy is NOT broker OTC spot XAUUSD.');
  }
  if (validationGrade === 'SHORT_WINDOW_TICK') {
    warnings.push(
      `Only ${activeTradingDays} trading day(s) across ${distinctMonthsCount} month(s) of real ticks imported (>= 250 days and >= 12 months required for execution-grade validation).`
    );
  }
  if (contractSpecOverride) {
    warnings.push('Applied broker-reported contract specification override from provenance metadata.');
  }
  if (duplicatesRemoved > 0) warnings.push(`Removed ${duplicatesRemoved} duplicate ticks.`);
  if (invertedSpreadSkipped > 0) warnings.push(`Skipped ${invertedSpreadSkipped} inverted quotes (ask < bid).`);
  if (outlierTicksFlagged > 0) warnings.push(`Flagged ${outlierTicksFlagged} potential spike/wide-spread outlier ticks.`);
  if (suspiciousIntradayGaps > 0) warnings.push(`Detected ${suspiciousIntradayGaps} non-weekend intraday gaps > 15 min.`);
  if (nonZeroVolCount === 0) warnings.push('No tick volume reported in source file (stored as 0, never fabricated).');

  const sha256 = computeTicksSha256(rawTicks);
  const datasetId = `tick_${mapping.canonicalSymbol}_${sha256.slice(0, 8)}`;

  return {
    report: {
      datasetId,
      rawSymbol: mapping.rawSymbol,
      canonicalSymbol: mapping.canonicalSymbol,
      brokerName: brokerName.trim() || 'Unknown Broker',
      sourceFormat: format,
      instrumentType: spec.instrumentType,
      validationGrade,
      tickCount: rawTicks.length,
      firstTimestampMs: rawTicks[0].timestampMs,
      lastTimestampMs: rawTicks[rawTicks.length - 1].timestampMs,
      activeTradingDays,
      spanDays,
      distinctMonthsCount,
      monthsWithData,
      duplicatesRemoved,
      invalidQuotesSkipped,
      invertedSpreadSkipped,
      outlierTicksFlagged,
      weekendGapsSkipped,
      suspiciousIntradayGaps,
      spreadMinPips,
      spreadMedianPips,
      spreadMeanPips,
      spreadP95Pips,
      spreadMaxPips,
      hasRealVolume: nonZeroVolCount > 0,
      sha256,
      importedAt: new Date().toISOString(),
      warnings,
      contractSpec: spec,
    },
    ticks: rawTicks,
  };
}

/**
 * Decodes an ALREADY-DECOMPRESSED Dukascopy .bi5 binary tick buffer (20 bytes/tick, big-endian).
 * Record format: uint32 timeOffsetMs | int32 askInt | int32 bidInt | float32 askVol | float32 bidVol
 */
export function parseDukascopyBi5Buffer(
  decompressed: Buffer,
  year: number,
  month0: number,
  day: number,
  hour: number,
  symbol: string
): NormalizedTick[] {
  const mapping = mapBrokerSymbol(symbol);
  const spec = mapping.spec;
  const pointDivisor = spec.canonicalSymbol === 'USDJPY' ? 1000 : spec.canonicalSymbol === 'XAUUSD' ? 1000 : 100_000;
  const hourStartMs = Date.UTC(year, month0, day, hour, 0, 0, 0);
  const ticks: NormalizedTick[] = [];

  const count = Math.floor(decompressed.length / 20);
  for (let i = 0; i < count; i++) {
    const off = i * 20;
    const msOffset = decompressed.readUInt32BE(off);
    const askInt = decompressed.readInt32BE(off + 4);
    const bidInt = decompressed.readInt32BE(off + 8);
    const askVol = decompressed.readFloatBE(off + 12);
    const bidVol = decompressed.readFloatBE(off + 16);
    const ask = askInt / pointDivisor;
    const bid = bidInt / pointDivisor;
    if (bid <= 0 || ask < bid) continue;
    ticks.push({
      timestampMs: hourStartMs + msOffset,
      bid: Number(bid.toFixed(spec.digits)),
      ask: Number(ask.toFixed(spec.digits)),
      bidVolume: Number.isFinite(bidVol) && bidVol >= 0 ? Number(bidVol.toFixed(4)) : 0,
      askVolume: Number.isFinite(askVol) && askVol >= 0 ? Number(askVol.toFixed(4)) : 0,
      spreadPips: Number(((ask - bid) / spec.pipSize).toFixed(3)),
    });
  }
  return ticks;
}

/**
 * Aggregates real bid/ask ticks into mid-price OHLCV bars while preserving
 * TRUE observed mean spread per bar (never fixed assumed spreads).
 */
export function aggregateTicksToBars(
  ticks: NormalizedTick[],
  timeframe: Timeframe,
  digits: number
): OHLCBar[] {
  const tfMs = TIMEFRAME_SECONDS[timeframe] * 1000;
  const buckets = new Map<
    number,
    { open: number; high: number; low: number; close: number; vol: number; spreadSum: number; count: number }
  >();

  for (const t of ticks) {
    const bucketTs = Math.floor(t.timestampMs / tfMs) * TIMEFRAME_SECONDS[timeframe];
    const mid = (t.bid + t.ask) / 2;
    const cur = buckets.get(bucketTs);
    if (!cur) {
      buckets.set(bucketTs, {
        open: mid,
        high: mid,
        low: mid,
        close: mid,
        vol: t.bidVolume + t.askVolume,
        spreadSum: t.spreadPips,
        count: 1,
      });
    } else {
      if (mid > cur.high) cur.high = mid;
      if (mid < cur.low) cur.low = mid;
      cur.close = mid;
      cur.vol += t.bidVolume + t.askVolume;
      cur.spreadSum += t.spreadPips;
      cur.count++;
    }
  }

  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([timestamp, v]) => ({
      timestamp,
      open: Number(v.open.toFixed(digits)),
      high: Number(v.high.toFixed(digits)),
      low: Number(v.low.toFixed(digits)),
      close: Number(v.close.toFixed(digits)),
      tickVolume: v.vol > 0 ? Number(v.vol.toFixed(2)) : v.count,
      spreadPips: Number((v.spreadSum / v.count).toFixed(3)),
    }));
}

export function computeBarProvenanceDigest(bars: OHLCBar[]): string {
  return computeBarsSha256(bars);
}
