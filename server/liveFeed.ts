import type { DataSourceStatus, DatasetMeta, InstrumentConfig, OHLCBar, Timeframe } from '../src/shared/types.ts';
import { computeBarsSha256, TIMEFRAME_SECONDS } from './marketData.ts';

/**
 * Real Public Market Data Adapter (Yahoo Finance Chart API v8).
 * Strict SSRF-safe allowlist: ONLY connects to query1.finance.yahoo.com with mapped ticker symbols.
 * ZERO synthetic/fake fallback: if a live fetch fails, it throws an explicit error.
 */

const YAHOO_HOST = 'https://query1.finance.yahoo.com/v8/finance/chart/';

const TICKER_MAP: Record<string, { yahooTicker: string; exchangeLabel: string; note: string }> = {
  EURUSD: {
    yahooTicker: 'EURUSD=X',
    exchangeLabel: 'CCY (Yahoo Finance Spot FX)',
    note: 'Real EUR/USD FX OHLC bars. Bid/ask spread and consolidated OTC FX volume are not published by Yahoo chart API.',
  },
  GBPUSD: {
    yahooTicker: 'GBPUSD=X',
    exchangeLabel: 'CCY (Yahoo Finance Spot FX)',
    note: 'Real GBP/USD FX OHLC bars. Bid/ask spread and consolidated OTC FX volume are not published by Yahoo chart API.',
  },
  USDJPY: {
    yahooTicker: 'USDJPY=X',
    exchangeLabel: 'CCY (Yahoo Finance Spot FX)',
    note: 'Real USD/JPY FX OHLC bars. Bid/ask spread and consolidated OTC FX volume are not published by Yahoo chart API.',
  },
  AUDUSD: {
    yahooTicker: 'AUDUSD=X',
    exchangeLabel: 'CCY (Yahoo Finance Spot FX)',
    note: 'Real AUD/USD FX OHLC bars. Bid/ask spread and consolidated OTC FX volume are not published by Yahoo chart API.',
  },
  USDCAD: {
    yahooTicker: 'USDCAD=X',
    exchangeLabel: 'CCY (Yahoo Finance Spot FX)',
    note: 'Real USD/CAD FX OHLC bars. Bid/ask spread and consolidated OTC FX volume are not published by Yahoo chart API.',
  },
  USDCHF: {
    yahooTicker: 'USDCHF=X',
    exchangeLabel: 'CCY (Yahoo Finance Spot FX)',
    note: 'Real USD/CHF FX OHLC bars. Bid/ask spread and consolidated OTC FX volume are not published by Yahoo chart API.',
  },
  NZDUSD: {
    yahooTicker: 'NZDUSD=X',
    exchangeLabel: 'CCY (Yahoo Finance Spot FX)',
    note: 'Real NZD/USD FX OHLC bars. Bid/ask spread and consolidated OTC FX volume are not published by Yahoo chart API.',
  },
  XAUUSD: {
    yahooTicker: 'GC=F',
    exchangeLabel: 'COMEX Gold Futures (GC=F)',
    note: 'Real COMEX Gold Futures (GC=F) OHLCV bars used as exchange-traded proxy for XAU/USD (spot XAUUSD=X unavailable on Yahoo). Exchange futures volume is included where reported.',
  },
};

const INTERVAL_CONFIG: Record<Timeframe, { interval: string; range: string }> = {
  M1: { interval: '1m', range: '2d' },
  M5: { interval: '5m', range: '5d' },
  M15: { interval: '15m', range: '15d' },
  M30: { interval: '30m', range: '1mo' },
  H1: { interval: '1h', range: '3mo' },
};

const fetchCooldown = new Map<string, number>();

export function getMappedTicker(instrument: InstrumentConfig): { yahooTicker: string; exchangeLabel: string; note: string } {
  const mapped = TICKER_MAP[instrument.symbol.toUpperCase()];
  if (mapped) return mapped;
  // Support custom user-added 6-letter FX pairs safely (validated alphanumeric only)
  const clean = instrument.symbol.toUpperCase().replace(/[^A-Z]/g, '');
  if (instrument.assetClass === 'FOREX' && clean.length === 6) {
    return {
      yahooTicker: `${clean}=X`,
      exchangeLabel: 'CCY (Yahoo Finance Spot FX)',
      note: `Real ${clean} FX OHLC bars from Yahoo Finance. Bid/ask spread and OTC volume unavailable.`,
    };
  }
  throw new Error(`No real public feed mapping configured for ${instrument.symbol}. Import broker CSV data instead.`);
}

export async function fetchRealMarketBars(
  instrument: InstrumentConfig,
  timeframe: Timeframe,
  forceRefresh = false,
  overrideRange?: string
): Promise<{ meta: DatasetMeta; bars: OHLCBar[]; ageSeconds: number; regularMarketPrice: number | null; volumeReported: boolean }> {
  const iv = INTERVAL_CONFIG[timeframe];
  const range = overrideRange ?? iv.range;
  const cacheKey = `${instrument.symbol}_${timeframe}_${range}`;
  const nowMs = Date.now();
  const lastFetched = fetchCooldown.get(cacheKey) ?? 0;
  if (!forceRefresh && nowMs - lastFetched < 15_000) {
    throw new Error('COOLDOWN_ACTIVE');
  }

  const mapping = getMappedTicker(instrument);
  const url = `${YAHOO_HOST}${encodeURIComponent(mapping.yahooTicker)}?interval=${iv.interval}&range=${encodeURIComponent(range)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  let json: {
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketTime?: number;
          regularMarketPrice?: number;
          exchangeName?: string;
        };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
      error?: { description?: string } | null;
    };
  };

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ForexEmpireTerminal/1.0)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`Real market feed returned HTTP ${res.status} for ${mapping.yahooTicker}`);
    }
    json = (await res.json()) as typeof json;
  } finally {
    clearTimeout(timer);
  }

  const result = json?.chart?.result?.[0];
  if (!result || !Array.isArray(result.timestamp) || !result.indicators?.quote?.[0]) {
    const errMsg = json?.chart?.error?.description ?? 'Empty payload from market data provider';
    throw new Error(`No real bars returned for ${mapping.yahooTicker}: ${errMsg}`);
  }

  const timestamps = result.timestamp;
  const quote = result.indicators.quote[0];
  const opens = quote.open ?? [];
  const highs = quote.high ?? [];
  const lows = quote.low ?? [];
  const closes = quote.close ?? [];
  const vols = quote.volume ?? [];

  const seenTs = new Set<number>();
  let duplicateCount = 0;
  let invalidOhlcCount = 0;
  let clampedOhlcCount = 0;
  let nonZeroVolBars = 0;
  const bars: OHLCBar[] = [];

  const round = (v: number) => Number(v.toFixed(instrument.digits));

  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const o = opens[i];
    const h = highs[i];
    const l = lows[i];
    const c = closes[i];
    const v = vols[i];

    if (
      typeof ts !== 'number' ||
      typeof o !== 'number' ||
      typeof h !== 'number' ||
      typeof l !== 'number' ||
      typeof c !== 'number' ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c) ||
      l <= 0
    ) {
      invalidOhlcCount++;
      continue;
    }

    // Track and disclose floating-point OHLC boundary clamps from upstream provider
    const fixedHigh = Math.max(h, o, c);
    const fixedLow = Math.min(l, o, c);
    if (fixedHigh !== h || fixedLow !== l) clampedOhlcCount++;
    if (seenTs.has(ts)) {
      duplicateCount++;
      continue;
    }
    seenTs.add(ts);

    const realVol = typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
    if (realVol > 0) nonZeroVolBars++;

    // Spread is NOT provided by Yahoo chart API; store configured reference assumption clearly documented in meta.notes
    bars.push({
      timestamp: ts,
      open: round(o),
      high: round(fixedHigh),
      low: round(fixedLow),
      close: round(c),
      tickVolume: realVol, // 0 when feed does not report volume (never fabricated!)
      spreadPips: instrument.typicalSpreadPips,
    });
  }

  bars.sort((a, b) => a.timestamp - b.timestamp);
  if (bars.length < 30) {
    throw new Error(`Insufficient valid real bars returned for ${mapping.yahooTicker} (${bars.length} < 30).`);
  }

  const tfSec = TIMEFRAME_SECONDS[timeframe];
  let missingBarsCount = 0;
  for (let i = 1; i < bars.length; i++) {
    const gap = bars[i].timestamp - bars[i - 1].timestamp;
    if (gap > tfSec * 1.5 && gap < tfSec * 20) {
      missingBarsCount += Math.floor(gap / tfSec) - 1;
    }
  }

  const regTime = result.meta?.regularMarketTime ?? bars[bars.length - 1].timestamp;
  const nowSec = Math.floor(Date.now() / 1000);
  const ageSeconds = Math.max(0, nowSec - regTime);

  const status: DataSourceStatus =
    ageSeconds <= 180 ? 'LIVE' : ageSeconds <= 7200 ? 'DELAYED' : 'HISTORICAL';

  const digest = computeBarsSha256(bars);
  const volumeReported = nonZeroVolBars > 0;
  const id = `real_${instrument.symbol}_${timeframe}`;

  const meta: DatasetMeta = {
    id,
    symbol: instrument.symbol,
    timeframe,
    sourceType: 'YAHOO_FINANCE',
    status,
    version: `yahoo-${mapping.yahooTicker}-${digest.slice(0, 8)}`,
    rowCount: bars.length,
    firstTimestamp: bars[0].timestamp,
    lastTimestamp: bars[bars.length - 1].timestamp,
    importedAt: new Date().toISOString(),
    missingBarsCount,
    duplicateCount,
    invalidOhlcCount,
    isSynthetic: false,
    sha256: digest,
    notes: `${mapping.exchangeLabel} · ${mapping.note} Volume reported on ${nonZeroVolBars}/${bars.length} bars. Clamped OHLC bounds: ${clampedOhlcCount}. Spread uses configured assumption (${instrument.typicalSpreadPips} pips). Feed age: ${ageSeconds}s.`,
  };

  fetchCooldown.set(cacheKey, nowMs);
  return {
    meta,
    bars,
    ageSeconds,
    regularMarketPrice: typeof result.meta?.regularMarketPrice === 'number' ? round(result.meta.regularMarketPrice) : null,
    volumeReported,
  };
}
