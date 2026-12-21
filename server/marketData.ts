import crypto from 'node:crypto';
import type { DatasetMeta, InstrumentConfig, OHLCBar, SessionInfo, Timeframe } from '../src/shared/types.ts';

export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
};

/**
 * Seeded PRNG (Mulberry32) used STRICTLY for deterministic synthetic software test fixtures.
 * Synthetic data is NEVER presented as real market history or live broker quotes.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function boxMuller(rand: () => number): number {
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

const REFERENCE_ANCHORS: Record<string, { price: number; volPerBarH1: number; seed: number }> = {
  EURUSD: { price: 1.0845, volPerBarH1: 0.0014, seed: 1011 },
  GBPUSD: { price: 1.2675, volPerBarH1: 0.0018, seed: 2023 },
  USDJPY: { price: 151.45, volPerBarH1: 0.22, seed: 3037 },
  AUDUSD: { price: 0.658, volPerBarH1: 0.0012, seed: 4049 },
  USDCAD: { price: 1.3685, volPerBarH1: 0.0013, seed: 5059 },
  USDCHF: { price: 0.892, volPerBarH1: 0.0011, seed: 6073 },
  NZDUSD: { price: 0.6065, volPerBarH1: 0.0012, seed: 7079 },
  XAUUSD: { price: 2385.5, volPerBarH1: 6.4, seed: 8089 },
};

export function generateSyntheticFixture(
  instrument: InstrumentConfig,
  timeframe: Timeframe,
  barCount = 720
): { meta: DatasetMeta; bars: OHLCBar[] } {
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  const anchor = REFERENCE_ANCHORS[instrument.symbol] ?? {
    price: instrument.assetClass === 'METAL' ? 2000 : 1.0,
    volPerBarH1: instrument.assetClass === 'METAL' ? 5.0 : 0.0015,
    seed: 9973,
  };
  const scale = Math.sqrt(tfSec / 3600);
  const baseVol = anchor.volPerBarH1 * scale;
  const rand = createSeededRandom(anchor.seed + tfSec);

  // Start on a deterministic UTC grid ending slightly in the past so age reflects fixture nature
  const endTs = Math.floor(Date.UTC(2026, 5, 1, 16, 0, 0) / 1000);
  const startTs = endTs - barCount * tfSec;

  const bars: OHLCBar[] = [];
  let price = anchor.price;
  let drift = 0;
  let regimeVolMult = 1.0;

  for (let i = 0; i < barCount; i++) {
    const ts = startTs + i * tfSec;
    const hour = new Date(ts * 1000).getUTCHours();

    // Gentle regime switching for test fixture diversity (trending vs ranging vs high-vol)
    if (i % 90 === 0) {
      const r = rand();
      drift = (r - 0.5) * baseVol * 0.35;
      regimeVolMult = r > 0.72 ? 1.45 : r < 0.25 ? 0.75 : 1.0;
    }

    // Session-based activity factor (higher during London/NY overlap 12-16 UTC)
    const sessionMult = hour >= 12 && hour <= 16 ? 1.35 : hour >= 7 && hour <= 19 ? 1.05 : 0.65;
    const barVol = baseVol * regimeVolMult * sessionMult;
    const open = price;
    const delta = drift + boxMuller(rand) * barVol;
    const close = Math.max(instrument.pipSize * 10, open + delta);
    const wickUp = Math.abs(boxMuller(rand)) * barVol * 0.55;
    const wickDown = Math.abs(boxMuller(rand)) * barVol * 0.55;
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(instrument.pipSize * 5, Math.min(open, close) - wickDown);

    const spreadFactor = sessionMult < 0.8 ? 1.45 : regimeVolMult > 1.3 ? 1.25 : 1.0;
    const spreadPips = Number((instrument.typicalSpreadPips * spreadFactor * (0.9 + rand() * 0.25)).toFixed(2));
    const tickVolume = Math.max(12, Math.round(120 * sessionMult * regimeVolMult * (0.65 + rand() * 0.85) + Math.abs(delta / barVol) * 45));

    const round = (v: number) => Number(v.toFixed(instrument.digits));
    bars.push({
      timestamp: ts,
      open: round(open),
      high: round(high),
      low: round(low),
      close: round(close),
      tickVolume,
      spreadPips,
    });
    price = close;
  }

  const digest = computeBarsSha256(bars);
  const id = `synth_${instrument.symbol}_${timeframe}`;
  const meta: DatasetMeta = {
    id,
    symbol: instrument.symbol,
    timeframe,
    sourceType: 'SYNTHETIC_TEST_FIXTURE',
    status: 'SIMULATED',
    version: `fixture-v1-${digest.slice(0, 8)}`,
    rowCount: bars.length,
    firstTimestamp: bars[0].timestamp,
    lastTimestamp: bars[bars.length - 1].timestamp,
    importedAt: new Date().toISOString(),
    missingBarsCount: 0,
    duplicateCount: 0,
    invalidOhlcCount: 0,
    isSynthetic: true,
    sha256: digest,
    notes: 'SYNTHETIC TEST FIXTURE ONLY — Deterministically generated for software verification. Not real broker data or live market prices.',
  };

  return { meta, bars };
}

export function computeBarsSha256(bars: OHLCBar[]): string {
  const hash = crypto.createHash('sha256');
  for (const b of bars) {
    hash.update(`${b.timestamp},${b.open},${b.high},${b.low},${b.close},${b.tickVolume},${b.spreadPips}\n`);
  }
  return hash.digest('hex');
}

export function parseCsvMarketData(
  csvText: string,
  symbol: string,
  timeframe: Timeframe,
  defaultSpreadPips: number,
  digits: number
): { meta: DatasetMeta; bars: OHLCBar[]; warnings: string[] } {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 30) {
    throw new Error('CSV must contain at least 30 data rows (plus optional header) for statistical analysis.');
  }

  const warnings: string[] = [];
  const firstCols = lines[0].split(/[,\t;]/).map((c) => c.trim().toLowerCase().replace(/["'<>]/g, ''));
  const hasHeader = firstCols.some((c) =>
    ['time', 'timestamp', 'date', 'open', 'high', 'low', 'close'].includes(c)
  );

  let idxTime = 0;
  let idxDate = -1;
  let idxOpen = 1;
  let idxHigh = 2;
  let idxLow = 3;
  let idxClose = 4;
  let idxVol = 5;
  let idxSpread = 6;
  let startRow = 0;

  if (hasHeader) {
    startRow = 1;
    const findCol = (names: string[]) => firstCols.findIndex((c) => names.some((n) => c === n || c.includes(n)));
    const tCol = findCol(['timestamp', 'datetime', 'time']);
    const dCol = findCol(['date']);
    if (dCol >= 0 && tCol >= 0 && dCol !== tCol) {
      idxDate = dCol;
      idxTime = tCol;
    } else if (tCol >= 0) {
      idxTime = tCol;
    } else if (dCol >= 0) {
      idxTime = dCol;
    }
    const oCol = findCol(['open']);
    const hCol = findCol(['high']);
    const lCol = findCol(['low']);
    const cCol = findCol(['close']);
    const vCol = findCol(['tickvol', 'tick_vol', 'tick_volume', 'vol', 'volume']);
    const sCol = findCol(['spread']);
    if (oCol < 0 || hCol < 0 || lCol < 0 || cCol < 0) {
      throw new Error('CSV header must include open, high, low, and close columns.');
    }
    idxOpen = oCol;
    idxHigh = hCol;
    idxLow = lCol;
    idxClose = cCol;
    idxVol = vCol;
    idxSpread = sCol;
  }

  const seenTs = new Set<number>();
  let duplicateCount = 0;
  let invalidOhlcCount = 0;
  let missingVolCount = 0;
  let missingSpreadCount = 0;
  const rawBars: OHLCBar[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const cols = lines[i].split(/[,\t;]/).map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length < 5) continue;

    let ts: number;
    if (idxDate >= 0) {
      const combined = `${cols[idxDate].replace(/\./g, '-')}T${cols[idxTime]}Z`;
      const ms = Date.parse(combined);
      ts = Number.isFinite(ms) ? Math.floor(ms / 1000) : NaN;
    } else {
      const rawTime = cols[idxTime];
      if (/^\d{9,13}$/.test(rawTime)) {
        const num = Number(rawTime);
        ts = rawTime.length > 10 ? Math.floor(num / 1000) : num;
      } else {
        const normalized = rawTime
          .replace(/^(\d{4})\.(\d{2})\.(\d{2})/, '$1-$2-$3')
          .replace(' ', 'T');
        const withTz = normalized.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(normalized) ? normalized : `${normalized}Z`;
        const ms = Date.parse(withTz);
        ts = Number.isFinite(ms) ? Math.floor(ms / 1000) : NaN;
      }
    }

    const open = Number(cols[idxOpen]);
    const high = Number(cols[idxHigh]);
    const low = Number(cols[idxLow]);
    const close = Number(cols[idxClose]);
    const rawVol = idxVol >= 0 && cols[idxVol] !== undefined && cols[idxVol] !== '' ? Number(cols[idxVol]) : NaN;
    const tickVolume = Number.isFinite(rawVol) && rawVol >= 0 ? rawVol : 0; // NEVER fabricate volume when missing!
    if (!Number.isFinite(rawVol) || rawVol < 0) missingVolCount++;
    const rawSpread = idxSpread >= 0 && cols[idxSpread] !== undefined && cols[idxSpread] !== '' ? Number(cols[idxSpread]) : NaN;
    const spreadPips = Number.isFinite(rawSpread) && rawSpread >= 0 ? rawSpread : defaultSpreadPips;
    if (!Number.isFinite(rawSpread) || rawSpread < 0) missingSpreadCount++;

    if (!Number.isFinite(ts) || !Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) {
      invalidOhlcCount++;
      continue;
    }
    if (high < Math.max(open, close) || low > Math.min(open, close) || low <= 0 || high < low) {
      invalidOhlcCount++;
      continue;
    }
    if (seenTs.has(ts)) {
      duplicateCount++;
      continue;
    }
    seenTs.add(ts);
    rawBars.push({
      timestamp: ts,
      open: Number(open.toFixed(digits)),
      high: Number(high.toFixed(digits)),
      low: Number(low.toFixed(digits)),
      close: Number(close.toFixed(digits)),
      tickVolume,
      spreadPips,
    });
  }

  rawBars.sort((a, b) => a.timestamp - b.timestamp);

  if (rawBars.length < 30) {
    throw new Error(`Only ${rawBars.length} valid OHLC rows parsed (invalid: ${invalidOhlcCount}). Minimum 30 required.`);
  }

  const tfSec = TIMEFRAME_SECONDS[timeframe];
  let missingBarsCount = 0;
  for (let i = 1; i < rawBars.length; i++) {
    const gap = rawBars[i].timestamp - rawBars[i - 1].timestamp;
    if (gap > tfSec * 1.5 && gap < tfSec * 200) {
      missingBarsCount += Math.floor(gap / tfSec) - 1;
    }
  }

  if (duplicateCount > 0) warnings.push(`Removed ${duplicateCount} duplicate timestamps.`);
  if (invalidOhlcCount > 0) warnings.push(`Skipped ${invalidOhlcCount} malformed OHLC rows.`);
  if (missingBarsCount > 0) warnings.push(`Detected ${missingBarsCount} potential gap bars relative to ${timeframe} spacing.`);
  if (missingVolCount > 0) warnings.push(`Volume unreported on ${missingVolCount}/${rawBars.length + missingVolCount} rows (stored as 0, never fabricated).`);
  if (missingSpreadCount > 0) warnings.push(`Spread missing on ${missingSpreadCount} rows (configured assumption ${defaultSpreadPips} pips used for cost modeling).`);

  const digest = computeBarsSha256(rawBars);
  const id = `csv_${symbol.toUpperCase()}_${timeframe}_${digest.slice(0, 8)}`;
  const meta: DatasetMeta = {
    id,
    symbol: symbol.toUpperCase(),
    timeframe,
    sourceType: 'CSV_IMPORT',
    status: 'HISTORICAL',
    version: `csv-${digest.slice(0, 10)}`,
    rowCount: rawBars.length,
    firstTimestamp: rawBars[0].timestamp,
    lastTimestamp: rawBars[rawBars.length - 1].timestamp,
    importedAt: new Date().toISOString(),
    missingBarsCount,
    duplicateCount,
    invalidOhlcCount,
    isSynthetic: false,
    sha256: digest,
    notes: warnings.length > 0 ? warnings.join(' ') : 'User-imported historical CSV dataset. Not live broker stream.',
  };

  return { meta, bars: rawBars, warnings };
}

export function getGlobalTradingSessions(now = new Date()): SessionInfo[] {
  const utcMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const defs: Array<{
    name: SessionInfo['name'];
    sessionGroup: SessionInfo['sessionGroup'];
    regionLabel: SessionInfo['regionLabel'];
    currencies: string[];
    openH: number;
    closeH: number;
    note: string;
  }> = [
    {
      name: 'Sydney',
      sessionGroup: 'ASIAN',
      regionLabel: 'SYDNEY',
      currencies: ['AUD', 'NZD', 'JPY'],
      openH: 21,
      closeH: 6,
      note: 'Opens the Asian trading block; primary flow in AUD & NZD crosses',
    },
    {
      name: 'Tokyo',
      sessionGroup: 'ASIAN',
      regionLabel: 'TOKYO',
      currencies: ['AUD', 'NZD', 'JPY'],
      openH: 0,
      closeH: 9,
      note: 'Core Asian liquidity window; drives JPY, AUD & NZD pairs (overlaps Sydney 00–06 UTC)',
    },
    {
      name: 'London',
      sessionGroup: 'LONDON',
      regionLabel: 'EUROPEAN',
      currencies: ['EUR', 'GBP', 'CHF'],
      openH: 7,
      closeH: 16,
      note: 'European session; deepest global liquidity in EUR, GBP, CHF & XAUUSD',
    },
    {
      name: 'New York',
      sessionGroup: 'NEW YORK',
      regionLabel: 'NORTH AMERICA',
      currencies: ['USD', 'CAD'],
      openH: 12,
      closeH: 21,
      note: 'North America session; peak USD, CAD & Gold volatility during London overlap (12–16 UTC)',
    },
  ];

  return defs.map((d) => {
    const openM = d.openH * 60;
    const closeM = d.closeH * 60;
    const isOpen =
      openM < closeM ? utcMinutes >= openM && utcMinutes < closeM : utcMinutes >= openM || utcMinutes < closeM;
    let minutesToChange = 0;
    if (isOpen) {
      minutesToChange = closeM >= utcMinutes ? closeM - utcMinutes : 1440 - utcMinutes + closeM;
    } else {
      minutesToChange = openM >= utcMinutes ? openM - utcMinutes : 1440 - utcMinutes + openM;
    }
    return {
      name: d.name,
      sessionGroup: d.sessionGroup,
      regionLabel: d.regionLabel,
      currencies: d.currencies,
      openUtcHour: d.openH,
      closeUtcHour: d.closeH,
      isOpen,
      minutesToChange,
      liquidityNote: d.note,
    };
  });
}

export function getMarketDataToCsv(bars: OHLCBar[]): string {
  const header = 'timestamp,open,high,low,close,tick_volume,spread_pips';
  const rows = bars.map(
    (b) => `${new Date(b.timestamp * 1000).toISOString()},${b.open},${b.high},${b.low},${b.close},${b.tickVolume},${b.spreadPips}`
  );
  return [header, ...rows].join('\n');
}
