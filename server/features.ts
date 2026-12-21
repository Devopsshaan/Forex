import type { MarketRegime, OHLCBar } from '../src/shared/types.ts';

export interface FeatureVector {
  index: number;
  timestamp: number;
  close: number;
  atr: number;
  regime: MarketRegime;
  values: number[]; // standardized online/chronological features strictly using bars <= index
}

export const FEATURE_NAMES = [
  'ret_1',
  'ret_3',
  'ret_6',
  'ema_spread_9_21',
  'rsi_14_centered',
  'atr_ratio',
  'body_ratio',
  'upper_wick_ratio',
  'lower_wick_ratio',
  'tick_vol_z',
  'spread_ratio',
  'range_pos_20',
  'pressure_proxy',
  'vol_z_20',
] as const;

export function computeEma(series: number[], period: number): number[] {
  const out = new Array<number>(series.length).fill(0);
  if (series.length === 0) return out;
  const k = 2 / (period + 1);
  out[0] = series[0];
  for (let i = 1; i < series.length; i++) {
    out[i] = series[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

export function computeAtr(bars: OHLCBar[], period = 14): number[] {
  const out = new Array<number>(bars.length).fill(0);
  if (bars.length === 0) return out;
  const trs: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    if (i === 0) {
      trs.push(Math.max(1e-8, bars[i].high - bars[i].low));
    } else {
      const prevC = bars[i - 1].close;
      const tr = Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - prevC),
        Math.abs(bars[i].low - prevC)
      );
      trs.push(Math.max(1e-8, tr));
    }
  }
  let sum = 0;
  for (let i = 0; i < trs.length; i++) {
    if (i < period) {
      sum += trs[i];
      out[i] = sum / (i + 1);
    } else {
      out[i] = (out[i - 1] * (period - 1) + trs[i]) / period;
    }
  }
  return out;
}

export function computeRsi(closes: number[], period = 14): number[] {
  const out = new Array<number>(closes.length).fill(50);
  if (closes.length < period + 1) return out;
  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function classifyRegime(
  emaFast: number,
  emaSlow: number,
  atrCurrent: number,
  atrBaseline: number,
  close: number
): MarketRegime {
  const volRatio = atrBaseline > 0 ? atrCurrent / atrBaseline : 1;
  const trendStrength = atrCurrent > 0 ? Math.abs(emaFast - emaSlow) / atrCurrent : 0;
  if (volRatio > 1.35 && trendStrength < 0.7) return 'HIGH_VOL_CHOP';
  if (emaFast > emaSlow && trendStrength >= 0.45 && close >= emaSlow) return 'TRENDING_UP';
  if (emaFast < emaSlow && trendStrength >= 0.45 && close <= emaSlow) return 'TRENDING_DOWN';
  return 'RANGING_LOW_VOL';
}

/**
 * Strictly chronological feature extraction.
 * At index i, ONLY bars[0..i] are inspected. Zero look-ahead bias guaranteed.
 */
export function buildFeatureMatrix(bars: OHLCBar[], warmup = 30): FeatureVector[] {
  const closes = bars.map((b) => b.close);
  const ema9 = computeEma(closes, 9);
  const ema21 = computeEma(closes, 21);
  const ema50 = computeEma(closes, 50);
  const atr14 = computeAtr(bars, 14);
  const rsi14 = computeRsi(closes, 14);

  const vectors: FeatureVector[] = [];

  for (let i = warmup; i < bars.length; i++) {
    const b = bars[i];
    const c = b.close;
    const safeRange = Math.max(1e-9, b.high - b.low);
    const atr = Math.max(1e-9, atr14[i]);

    // Trailing 20-bar stats (strictly i-20 .. i)
    const winStart = Math.max(0, i - 19);
    let volSum = 0;
    let volSqSum = 0;
    let spreadSum = 0;
    let atrSum = 0;
    let maxHigh = -Infinity;
    let minLow = Infinity;
    const count = i - winStart + 1;
    for (let j = winStart; j <= i; j++) {
      volSum += bars[j].tickVolume;
      spreadSum += bars[j].spreadPips;
      atrSum += atr14[j];
      if (bars[j].high > maxHigh) maxHigh = bars[j].high;
      if (bars[j].low < minLow) minLow = bars[j].low;
    }
    const volMean = volSum / count;
    const spreadMean = spreadSum / count;
    const atrMean = atrSum / count;
    for (let j = winStart; j <= i; j++) {
      volSqSum += (bars[j].tickVolume - volMean) ** 2;
    }
    const volStd = Math.sqrt(volSqSum / count) || 1;

    const ret1 = Math.log(c / Math.max(1e-9, bars[i - 1].close)) / (atr / c);
    const ret3 = Math.log(c / Math.max(1e-9, bars[i - 3].close)) / (atr / c);
    const ret6 = Math.log(c / Math.max(1e-9, bars[i - 6].close)) / (atr / c);
    const emaSpread = (ema9[i] - ema21[i]) / atr;
    const rsiCentered = (rsi14[i] - 50) / 25;
    const atrRatio = atrMean > 0 ? atr / atrMean - 1 : 0;
    const bodyRatio = (b.close - b.open) / safeRange;
    const upperWick = (b.high - Math.max(b.open, b.close)) / safeRange;
    const lowerWick = (Math.min(b.open, b.close) - b.low) / safeRange;
    const tickVolZ = (b.tickVolume - volMean) / volStd;
    const spreadRatio = spreadMean > 0 ? b.spreadPips / spreadMean - 1 : 0;
    const rangeSpan = Math.max(1e-9, maxHigh - minLow);
    const rangePos20 = ((c - minLow) / rangeSpan) * 2 - 1;
    const pressureProxy = ((b.close - b.low) - (b.high - b.close)) / safeRange;
    const volZ20 = (atr - atrMean) / Math.max(1e-9, atrMean * 0.25);

    const clamp = (v: number, lim = 4) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);

    const values = [
      clamp(ret1),
      clamp(ret3),
      clamp(ret6),
      clamp(emaSpread),
      clamp(rsiCentered),
      clamp(atrRatio),
      clamp(bodyRatio, 1),
      clamp(upperWick, 1),
      clamp(lowerWick, 1),
      clamp(tickVolZ),
      clamp(spreadRatio),
      clamp(rangePos20, 1),
      clamp(pressureProxy, 1),
      clamp(volZ20),
    ];

    const regime = classifyRegime(ema9[i], ema50[i], atr, atrMean, c);
    vectors.push({ index: i, timestamp: b.timestamp, close: c, atr, regime, values });
  }

  return vectors;
}
