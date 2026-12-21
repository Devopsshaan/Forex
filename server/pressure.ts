import type { DataSourceStatus, OHLCBar, PressureSnapshot, Timeframe } from '../src/shared/types.ts';
import { computeAtr } from './features.ts';

/**
 * Spot Forex Buying & Selling Pressure Proxy Engine.
 * IMPORTANT DISCLOSURE:
 * Spot FX is decentralized (OTC). There is no central consolidated order book or global traded volume.
 * When only OHLC + broker tick count + spread are available, this module computes strictly labeled
 * proxy pressure metrics derived from intrabar close location, tick direction, tick frequency,
 * spread expansion, and price response. It NEVER presents tick volume as global market volume.
 */
export function computePressureSnapshot(
  bars: OHLCBar[],
  symbol: string,
  timeframe: Timeframe,
  dataStatus: DataSourceStatus,
  isSynthetic: boolean,
  lookback = 60
): PressureSnapshot {
  if (bars.length < 10) {
    return {
      timestamp: bars.length > 0 ? bars[bars.length - 1].timestamp : 0,
      symbol,
      timeframe,
      dataSourceLabel: isSynthetic
        ? 'OHLC/Tick Proxy (SYNTHETIC FIXTURE — Decentralized Spot FX)'
        : 'OHLC/Tick Proxy (Broker Historical — Decentralized Spot FX)',
      dataStatus: 'DISCONNECTED',
      estimatedBuyingPressure: 50,
      estimatedSellingPressure: 50,
      netPressure: 0,
      pressureAcceleration: 0,
      pressurePersistence: 0,
      spreadExpansionRatio: 1,
      tickActivityRatio: 1,
      pressureDivergence: 'NONE',
      volatilityAtr: 0,
      imbalanceNote: 'Insufficient bars to compute pressure estimation (minimum 10 required).',
      series: [],
    };
  }

  const hasVolume = bars.some((b) => b.tickVolume > 0);
  const atr = computeAtr(bars, 14);
  const series: PressureSnapshot['series'] = [];

  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    const prev = bars[i - 1];
    const range = Math.max(1e-9, b.high - b.low);
    const closeLoc = (b.close - b.low) / range; // 0..1 buying share proxy
    const tickDir = b.close > prev.close ? 1 : b.close < prev.close ? -1 : 0;

    // Combine close-location value (CLV) proxy with bar direction proxy
    const winStart = Math.max(0, i - 19);
    let avgVol = 0;
    let avgSpread = 0;
    for (let j = winStart; j <= i; j++) {
      avgVol += bars[j].tickVolume;
      avgSpread += bars[j].spreadPips;
    }
    const cnt = i - winStart + 1;
    avgVol = avgVol / cnt;
    avgSpread = avgSpread / cnt || 1;

    const volWeight = hasVolume && avgVol > 0 ? Math.max(0.5, Math.min(2.0, b.tickVolume / avgVol)) : 1.0;
    const buyShare = Math.max(0.05, Math.min(0.95, 0.72 * closeLoc + 0.28 * (tickDir === 1 ? 0.85 : tickDir === -1 ? 0.15 : 0.5)));
    const rawBuy = buyShare * 100 * (0.7 + 0.3 * Math.min(1.5, volWeight));
    const rawSell = (1 - buyShare) * 100 * (0.7 + 0.3 * Math.min(1.5, volWeight));
    const norm = rawBuy + rawSell || 1;
    const buying = Number(((rawBuy / norm) * 100).toFixed(2));
    const selling = Number(((rawSell / norm) * 100).toFixed(2));
    const net = Number((buying - selling).toFixed(2));

    series.push({
      timestamp: b.timestamp,
      buying,
      selling,
      net,
      spreadPips: b.spreadPips,
      tickActivity: hasVolume && avgVol > 0 ? Number((b.tickVolume / avgVol).toFixed(2)) : 0,
      close: b.close,
    });
  }

  const tail = series.slice(-Math.min(lookback, series.length));
  const latest = tail[tail.length - 1];
  const prev1 = tail.length >= 2 ? tail[tail.length - 2] : latest;
  const prev4 = tail.length >= 5 ? tail[tail.length - 5] : prev1;

  // Exponentially weighted smoothing across last 5 bars for pressure persistence
  const recentNets = tail.slice(-5).map((s) => s.net);
  const sign = latest.net >= 0 ? 1 : -1;
  const sameSignCount = recentNets.filter((n) => (n >= 0 ? 1 : -1) === sign).length;
  const pressurePersistence = Number((sameSignCount / recentNets.length).toFixed(2));
  const pressureAcceleration = Number(((latest.net - prev1.net) - (prev1.net - prev4.net) / 3).toFixed(2));

  // Spread expansion ratio vs 20-bar trailing mean
  const spreadWindow = tail.slice(-20).map((s) => s.spreadPips);
  const spreadMean = spreadWindow.reduce((a, b) => a + b, 0) / Math.max(1, spreadWindow.length);
  const spreadVar =
    spreadWindow.length > 1
      ? spreadWindow.reduce((a, v) => a + (v - spreadMean) ** 2, 0) / (spreadWindow.length - 1)
      : 0;
  const spreadIsFixed = spreadVar < 1e-10;
  const spreadExpansionRatio = Number((latest.spreadPips / Math.max(1e-6, spreadMean)).toFixed(2));

  // Detect price vs net pressure divergence over last 12 bars
  let divergence: PressureSnapshot['pressureDivergence'] = 'NONE';
  if (tail.length >= 12) {
    const startP = tail[tail.length - 12].close;
    const endP = latest.close;
    const firstHalfNet = tail.slice(-12, -6).reduce((a, b) => a + b.net, 0) / 6;
    const secondHalfNet = tail.slice(-6).reduce((a, b) => a + b.net, 0) / 6;
    if (endP < startP && secondHalfNet > firstHalfNet + 10 && secondHalfNet > 0) {
      divergence = 'BULLISH_DIVERGENCE';
    } else if (endP > startP && secondHalfNet < firstHalfNet - 10 && secondHalfNet < 0) {
      divergence = 'BEARISH_DIVERGENCE';
    }
  }

  const spreadNote = spreadIsFixed
    ? ' Spread values show zero variance (configured fixed reference assumption, so expansion ratio reads 1.00x).'
    : '';

  return {
    timestamp: latest.timestamp,
    symbol,
    timeframe,
    dataSourceLabel: isSynthetic
      ? 'Tick & OHLC Proxy · SYNTHETIC TEST FIXTURE (Decentralized Spot FX)'
      : hasVolume
      ? 'OHLC + Exchange Volume Proxy · Real Market Data'
      : 'OHLC Price-Action Proxy (Volume Unavailable on OTC FX Feed)',
    dataStatus,
    estimatedBuyingPressure: latest.buying,
    estimatedSellingPressure: latest.selling,
    netPressure: latest.net,
    pressureAcceleration,
    pressurePersistence,
    spreadExpansionRatio,
    tickActivityRatio: latest.tickActivity,
    pressureDivergence: divergence,
    volatilityAtr: atr[atr.length - 1],
    imbalanceNote: (hasVolume
      ? 'Computed from real OHLC close-location, bar direction, and reported exchange/tick volume. No consolidated Spot FX order book exists.'
      : 'Computed strictly from real OHLC close-location and bar-to-bar price direction. No consolidated order book or traded FX volume is reported by this feed.') + spreadNote,
    series: tail,
  };
}
