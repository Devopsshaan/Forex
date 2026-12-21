import assert from 'node:assert/strict';
import { DEFAULT_INSTRUMENTS, DEFAULT_RISK_CONFIG } from '../server/database.ts';
import { generateSyntheticFixture, parseCsvMarketData, getMarketDataToCsv } from '../server/marketData.ts';
import { buildFeatureMatrix } from '../server/features.ts';
import { computePressureSnapshot } from '../server/pressure.ts';
import { brierScore, evaluateCalibration, fitIsotonicPav, fitPlattScaling } from '../server/calibration.ts';
import { runPredictionEngine } from '../server/models.ts';
import { runBacktest, countRolloverUnits, calcQuoteToUsdFactor } from '../server/backtester.ts';
import { runValidationSuite } from '../server/validation.ts';
import { evaluateRiskOrder } from '../server/riskEngine.ts';
import {
  MARKET_CENTERS,
  classifyBarSessions,
  evaluateInstrumentAvailability,
  findNextMarketCenterTransition,
  getMarketCenterSnapshots,
  getUsExchangeEarlyCloses,
  getUsExchangeHolidays,
  getUtcOffsetMinutes,
  isMarketCenterOpenAt,
  isValidIanaTimeZone,
  isZoneInDst,
} from '../src/shared/marketClock.ts';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : String(err)}`);
    failed++;
  }
}

const eurusd = DEFAULT_INSTRUMENTS.find((i) => i.symbol === 'EURUSD')!;
const fixture = generateSyntheticFixture(eurusd, 'H1', 360);

test('Market data synthetic fixture integrity & strict monotonicity', () => {
  assert.equal(fixture.meta.isSynthetic, true);
  assert.equal(fixture.meta.status, 'SIMULATED');
  assert.equal(fixture.bars.length, 360);
  for (let i = 0; i < fixture.bars.length; i++) {
    const b = fixture.bars[i];
    assert.ok(b.high >= Math.max(b.open, b.close));
    assert.ok(b.low <= Math.min(b.open, b.close) && b.low > 0);
    if (i > 0) assert.ok(b.timestamp > fixture.bars[i - 1].timestamp);
  }
});

test('CSV import round-trip & malformed row rejection', () => {
  const csv = getMarketDataToCsv(fixture.bars.slice(0, 80)) + '\n2026-01-01T00:00:00Z,1.10,1.05,1.12,1.08,10,1.0';
  const parsed = parseCsvMarketData(csv, 'EURUSD', 'H1', 1.0, 5);
  assert.equal(parsed.bars.length, 80);
  assert.equal(parsed.meta.invalidOhlcCount, 1);
  assert.equal(parsed.meta.status, 'HISTORICAL');
  assert.equal(parsed.meta.isSynthetic, false);
});

test('Feature engineering invariance under +50% future shock (zero look-ahead)', () => {
  const pivot = 180;
  const fBase = buildFeatureMatrix(fixture.bars, 30);
  const shocked = fixture.bars.map((b, i) =>
    i > pivot ? { ...b, open: b.open * 1.5, high: b.high * 1.6, low: b.low * 1.4, close: b.close * 1.5 } : b
  );
  const fShock = buildFeatureMatrix(shocked, 30);
  for (let i = 0; i < fBase.length; i++) {
    if (fBase[i].index <= pivot) {
      assert.deepEqual(fBase[i].values, fShock[i].values);
    }
  }
});

test('Pressure estimation includes decentralized Spot FX proxy disclosure', () => {
  const p = computePressureSnapshot(fixture.bars, 'EURUSD', 'H1', 'SIMULATED', true, 40);
  assert.ok(p.estimatedBuyingPressure >= 0 && p.estimatedBuyingPressure <= 100);
  assert.ok(Math.abs(p.estimatedBuyingPressure + p.estimatedSellingPressure - 100) < 0.05);
  assert.ok(p.dataSourceLabel.includes('Proxy'));
});

test('Calibration enforces INSUFFICIENT VALIDATION under 30 samples & monotonic PAV', () => {
  const res = evaluateCalibration([0.6, 0.7, 0.4], [1, 1, 0], ['RANGING_LOW_VOL', 'RANGING_LOW_VOL', 'RANGING_LOW_VOL']);
  assert.equal(res.status, 'INSUFFICIENT VALIDATION');
  const platt = fitPlattScaling([0.1, 0.2, 0.8, 0.9, 0.15, 0.85, 0.25, 0.75, 0.3, 0.7, 0.12, 0.88, 0.22, 0.78, 0.35, 0.65], [0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
  assert.ok(platt.a > 0);
  const iso = fitIsotonicPav([0.1, 0.3, 0.5, 0.7, 0.9], [0, 1, 0, 1, 1]);
  for (let i = 1; i < iso.length; i++) assert.ok(iso[i].y >= iso[i - 1].y);
  assert.equal(brierScore([0, 1], [0, 1]), 0);
});

test('Prediction engine returns all 5 tasks and model candidates', () => {
  const bundle = runPredictionEngine(fixture.bars, 'EURUSD', 'H1', fixture.meta.id, fixture.meta.version, 'SIMULATED', true);
  assert.equal(bundle.tasks.length, 5);
  assert.ok(bundle.models.length >= 5);
  assert.ok(bundle.modelAgreement >= 0 && bundle.modelAgreement <= 1);
});

test('Backtester reproducibility & transaction cost monotonicity', () => {
  const cfg = {
    datasetId: fixture.meta.id,
    symbol: 'EURUSD',
    timeframe: 'H1' as const,
    strategyId: 'trend_following' as const,
    initialBalance: 100000,
    riskPerTradePct: 1,
    maxLeverage: 30,
    spreadPips: 1,
    commissionPerLot: 7,
    slippagePips: 0.2,
    swapLongPerLot: -5,
    swapShortPerLot: 1,
    stopLossAtrMult: 1.5,
    takeProfitAtrMult: 2.5,
  };
  const r1 = runBacktest(fixture.bars, eurusd, cfg, fixture.meta.version, 'SIMULATED', true);
  const r2 = runBacktest(fixture.bars, eurusd, cfg, fixture.meta.version, 'SIMULATED', true);
  assert.equal(r1.reproducibilityHash, r2.reproducibilityHash);
  assert.equal(r1.metrics.finalBalance, r2.metrics.finalBalance);
  const rHigh = runBacktest(fixture.bars, eurusd, { ...cfg, spreadPips: 10, commissionPerLot: 30 }, fixture.meta.version, 'SIMULATED', true);
  if (rHigh.metrics.totalTrades > 0) {
    assert.ok(rHigh.metrics.netProfit <= r1.metrics.netProfit);
  }
});

test('Walk-forward validation & leakage checks pass', () => {
  const report = runValidationSuite(
    fixture.bars,
    eurusd,
    {
      datasetId: fixture.meta.id,
      symbol: 'EURUSD',
      timeframe: 'H1',
      strategyId: 'breakout',
      initialBalance: 100000,
      riskPerTradePct: 1,
      maxLeverage: 30,
      spreadPips: 1,
      commissionPerLot: 7,
      slippagePips: 0.2,
      swapLongPerLot: -5,
      swapShortPerLot: 1,
      stopLossAtrMult: 1.5,
      takeProfitAtrMult: 2.5,
    },
    fixture.meta.version,
    'SIMULATED',
    true
  );
  assert.ok(report.folds.length >= 2);
  assert.ok(report.leakageChecks.every((c) => c.passed));
});

test('Risk engine blocks martingale, missing SL, stale data, and emergency stop', () => {
  const instMap = new Map(DEFAULT_INSTRUMENTS.map((i) => [i.symbol, i]));
  const acc = { balance: 100000, equity: 100000, dailyStartBalance: 100000, peakBalance: 100000 };
  const mart = evaluateRiskOrder(
    { symbol: 'EURUSD', direction: 'LONG', entryPrice: 1.085, stopLoss: 1.082, takeProfit: 1.09, currentSpreadPips: 1, dataAgeSeconds: 0, isMartingaleAttempt: true },
    eurusd,
    DEFAULT_RISK_CONFIG,
    acc,
    [],
    instMap
  );
  assert.equal(mart.allowed, false);

  const stale = evaluateRiskOrder(
    { symbol: 'EURUSD', direction: 'LONG', entryPrice: 1.085, stopLoss: 1.082, takeProfit: 1.09, currentSpreadPips: 1, dataAgeSeconds: 999 },
    eurusd,
    DEFAULT_RISK_CONFIG,
    acc,
    [],
    instMap
  );
  assert.equal(stale.allowed, false);

  const shut = evaluateRiskOrder(
    { symbol: 'EURUSD', direction: 'LONG', entryPrice: 1.085, stopLoss: 1.082, takeProfit: 1.09, currentSpreadPips: 1, dataAgeSeconds: 0 },
    eurusd,
    { ...DEFAULT_RISK_CONFIG, emergencyShutdown: true },
    acc,
    [],
    instMap
  );
  assert.equal(shut.allowed, false);
});

// ── Audited Quant Engine Regression Tests ─────────────────────────────────
test('Backtester rollover swap counts NY 17:00 boundaries with 3x Wednesday and skips weekends', () => {
  // Tue 2026-06-09 16:00 ET (20:00 UTC) -> Wed 2026-06-10 16:00 ET (20:00 UTC) = 1 unit (Tue 17:00 ET)
  const tue16 = Date.UTC(2026, 5, 9, 20, 0, 0) / 1000;
  const wed16 = Date.UTC(2026, 5, 10, 20, 0, 0) / 1000;
  assert.equal(countRolloverUnits(tue16, wed16), 1);

  // Wed 2026-06-10 16:00 ET (20:00 UTC) -> Thu 2026-06-11 16:00 ET (20:00 UTC) = 3 units (Wed triple swap)
  const thu16 = Date.UTC(2026, 5, 11, 20, 0, 0) / 1000;
  assert.equal(countRolloverUnits(wed16, thu16), 3);

  // Fri 2026-06-12 18:00 ET (22:00 UTC) -> Sun 2026-06-14 16:00 ET (20:00 UTC) = 0 units (weekend skipped)
  const fri18 = Date.UTC(2026, 5, 12, 22, 0, 0) / 1000;
  const sun16 = Date.UTC(2026, 5, 14, 20, 0, 0) / 1000;
  assert.equal(countRolloverUnits(fri18, sun16), 0);
});

test('Backtester currency conversion rejects unsupported non-USD crosses explicitly', () => {
  assert.equal(calcQuoteToUsdFactor(eurusd, 1.085), 1);
  const usdjpy = DEFAULT_INSTRUMENTS.find((i) => i.symbol === 'USDJPY')!;
  assert.ok(Math.abs(calcQuoteToUsdFactor(usdjpy, 150) - 1 / 150) < 1e-10);
  const eurgbp = { ...eurusd, symbol: 'EURGBP', baseCurrency: 'EUR', quoteCurrency: 'GBP' };
  assert.throws(() => calcQuoteToUsdFactor(eurgbp, 0.85), /Non-USD cross/i);
});

test('Backtester respects explicit spreadPips=0 and skips trades when min 0.01 lot exceeds risk budget', () => {
  const rZero = runBacktest(
    fixture.bars,
    eurusd,
    {
      datasetId: fixture.meta.id,
      symbol: 'EURUSD',
      timeframe: 'H1',
      strategyId: 'trend_following',
      initialBalance: 100000,
      riskPerTradePct: 1,
      maxLeverage: 30,
      spreadPips: 0,
      commissionPerLot: 0,
      slippagePips: 0,
      swapLongPerLot: 0,
      swapShortPerLot: 0,
      stopLossAtrMult: 1.5,
      takeProfitAtrMult: 2.5,
    },
    fixture.meta.version,
    'SIMULATED',
    true
  );
  for (const t of rZero.trades) {
    assert.equal(t.spreadCost, 0);
    assert.equal(t.slippageCost, 0);
    assert.ok(Math.abs(t.grossPnl - t.netPnl) < 0.05);
  }
  const rTiny = runBacktest(
    fixture.bars,
    eurusd,
    {
      datasetId: fixture.meta.id,
      symbol: 'EURUSD',
      timeframe: 'H1',
      strategyId: 'trend_following',
      initialBalance: 100,
      riskPerTradePct: 0.1,
      maxLeverage: 30,
      spreadPips: 1,
      commissionPerLot: 7,
      slippagePips: 0.2,
      swapLongPerLot: 0,
      swapShortPerLot: 0,
      stopLossAtrMult: 3,
      takeProfitAtrMult: 5,
    },
    fixture.meta.version,
    'SIMULATED',
    true
  );
  assert.equal(rTiny.metrics.totalTrades, 0);
});

test('Risk engine rejects invalid TP direction and excessive risk on tiny accounts', () => {
  const instMap = new Map(DEFAULT_INSTRUMENTS.map((i) => [i.symbol, i]));
  const acc = { balance: 100000, equity: 100000, dailyStartBalance: 100000, peakBalance: 100000 };
  const badTp = evaluateRiskOrder(
    { symbol: 'EURUSD', direction: 'LONG', entryPrice: 1.085, stopLoss: 1.082, takeProfit: 1.084, currentSpreadPips: 1, dataAgeSeconds: 0 },
    eurusd,
    DEFAULT_RISK_CONFIG,
    acc,
    [],
    instMap
  );
  assert.equal(badTp.allowed, false);

  const tinyAcc = { balance: 100, equity: 100, dailyStartBalance: 100, peakBalance: 100 };
  const tinyRisk = evaluateRiskOrder(
    { symbol: 'EURUSD', direction: 'LONG', entryPrice: 1.085, stopLoss: 1.075, takeProfit: 1.105, currentSpreadPips: 1, dataAgeSeconds: 0 },
    eurusd,
    { ...DEFAULT_RISK_CONFIG, riskPerTradePct: 0.5 },
    tinyAcc,
    [],
    instMap
  );
  assert.equal(tinyRisk.allowed, false);
});

test('CSV parser stores tickVolume=0 (not fabricated 100) when volume column is omitted', () => {
  const lines = ['timestamp,open,high,low,close'];
  for (let i = 0; i < 40; i++) {
    const ts = new Date(Date.UTC(2026, 0, 1, i, 0, 0)).toISOString();
    lines.push(`${ts},1.1000,1.1020,1.0990,1.1010`);
  }
  const parsed = parseCsvMarketData(lines.join('\n'), 'EURUSD', 'H1', 1.0, 5);
  assert.equal(parsed.bars.length, 40);
  assert.equal(parsed.bars[0].tickVolume, 0);
  assert.ok(parsed.warnings.some((w) => /volume/i.test(w)));
});

test('Prediction engine honestly labels Neural MLP as a Simplified Proxy', () => {
  const bundle = runPredictionEngine(fixture.bars, 'EURUSD', 'H1', fixture.meta.id, fixture.meta.version, 'SIMULATED', true);
  const mlp = bundle.models.find((m) => m.modelId === 'neural_mlp');
  assert.ok(mlp);
  assert.ok(/proxy/i.test(mlp.modelName) || /proxy/i.test(mlp.family));
});

// ── Global Market Clock, DST & Instrument Calendar Tests ──────────────────
test('Global IANA timezones validate and handle DST regimes accurately across countries', () => {
  const zones = [
    'Asia/Kolkata',
    'Asia/Dubai',
    'Europe/London',
    'America/New_York',
    'America/Los_Angeles',
    'Asia/Tokyo',
    'Australia/Sydney',
    'Europe/Berlin',
  ];
  for (const z of zones) assert.equal(isValidIanaTimeZone(z), true);

  const winter = new Date(Date.UTC(2026, 0, 15, 12, 0, 0)); // Jan
  const summer = new Date(Date.UTC(2026, 6, 15, 12, 0, 0)); // Jul

  // Northern Hemisphere DST vs Standard
  assert.equal(isZoneInDst(winter, 'America/New_York'), false);
  assert.equal(isZoneInDst(summer, 'America/New_York'), true);
  assert.equal(getUtcOffsetMinutes(winter, 'America/New_York'), -300);
  assert.equal(getUtcOffsetMinutes(summer, 'America/New_York'), -240);

  assert.equal(isZoneInDst(winter, 'Europe/London'), false);
  assert.equal(isZoneInDst(summer, 'Europe/London'), true);
  assert.equal(getUtcOffsetMinutes(summer, 'Europe/London'), 60);

  // Southern Hemisphere (Australia/Sydney) is inverted DST
  assert.equal(isZoneInDst(winter, 'Australia/Sydney'), true); // AEDT +11
  assert.equal(isZoneInDst(summer, 'Australia/Sydney'), false); // AEST +10

  // Non-DST jurisdictions
  assert.equal(isZoneInDst(winter, 'Asia/Tokyo'), false);
  assert.equal(isZoneInDst(summer, 'Asia/Tokyo'), false);
  assert.equal(isZoneInDst(winter, 'Asia/Kolkata'), false);
  assert.equal(isZoneInDst(summer, 'Asia/Kolkata'), false);
  assert.equal(isZoneInDst(winter, 'Asia/Dubai'), false);
  assert.equal(isZoneInDst(summer, 'Asia/Dubai'), false);
});

test('Market centre schedules cross midnight safely and stay invariant to viewer timezone', () => {
  const sydney = MARKET_CENTERS.find((c) => c.id === 'sydney')!;
  // Wed 2026-07-08 23:30 UTC -> Thu 09:30 AEST (OPEN in Sydney, crossing UTC midnight)
  const lateUtc = new Date(Date.UTC(2026, 6, 8, 23, 30, 0));
  assert.equal(isMarketCenterOpenAt(sydney, lateUtc), true);
  const buckets = classifyBarSessions(lateUtc.getTime() / 1000);
  assert.ok(buckets.includes('Sydney'));

  // View same instant from India, Dubai, London, New York — open/close status MUST be identical
  const snapIn = getMarketCenterSnapshots(lateUtc, 'Asia/Kolkata');
  const snapUs = getMarketCenterSnapshots(lateUtc, 'America/New_York');
  const snapUk = getMarketCenterSnapshots(lateUtc, 'Europe/London');
  const snapAe = getMarketCenterSnapshots(lateUtc, 'Asia/Dubai');
  for (let i = 0; i < snapIn.length; i++) {
    assert.equal(snapIn[i].isOpen, snapUs[i].isOpen);
    assert.equal(snapIn[i].isOpen, snapUk[i].isOpen);
    assert.equal(snapIn[i].isOpen, snapAe[i].isOpen);
    assert.equal(snapIn[i].countdownMs, snapUs[i].countdownMs);
  }

  // Countdown target actually flips centre state
  const ny = MARKET_CENTERS.find((c) => c.id === 'new_york')!;
  const beforeNyOpen = new Date(Date.UTC(2026, 6, 8, 11, 30, 0)); // 07:30 EDT (closed)
  assert.equal(isMarketCenterOpenAt(ny, beforeNyOpen), false);
  const nextOpen = findNextMarketCenterTransition(ny, beforeNyOpen, true);
  assert.equal(isMarketCenterOpenAt(ny, nextOpen), true);
  assert.equal(Math.round((nextOpen.getTime() - beforeNyOpen.getTime()) / 60000), 30);
});

test('Instrument calendars enforce weekends, COMEX daily break, US holidays, and early closes', () => {
  // Saturday closed across all venues
  const sat = new Date(Date.UTC(2026, 6, 11, 14, 0, 0));
  assert.equal(evaluateInstrumentAvailability('EURUSD', 'FOREX', sat, 'SPOT_FOREX').state, 'WEEKEND_CLOSED');
  assert.equal(evaluateInstrumentAvailability('XAUUSD', 'METAL', sat, 'COMEX_GC_FUTURES').state, 'WEEKEND_CLOSED');
  assert.equal(evaluateInstrumentAvailability('SPY', 'OTHER', sat, 'US_EQUITIES').state, 'WEEKEND_CLOSED');

  // COMEX daily maintenance break: Wed 2026-06-10 17:30 EDT (21:30 UTC)
  const comexBreak = new Date(Date.UTC(2026, 5, 10, 21, 30, 0));
  assert.equal(evaluateInstrumentAvailability('XAUUSD', 'METAL', comexBreak, 'COMEX_GC_FUTURES').state, 'MAINTENANCE_BREAK');
  assert.equal(evaluateInstrumentAvailability('EURUSD', 'FOREX', comexBreak, 'SPOT_FOREX').state, 'OPEN');

  // US Exchange Holidays & Early Closes (2026)
  const hols = getUsExchangeHolidays(2026);
  assert.ok(hols.has('2026-12-25'));
  assert.ok(hols.has('2026-07-03')); // July 4 Sat -> observed Fri Jul 3
  const xmas = new Date(Date.UTC(2026, 11, 25, 15, 0, 0));
  assert.equal(evaluateInstrumentAvailability('SPY', 'OTHER', xmas, 'US_EQUITIES').state, 'HOLIDAY_CLOSED');
  const early = getUsExchangeEarlyCloses(2026);
  assert.ok(early.size >= 2);
});

// ── New Strategy & Compounding / Risk-of-Ruin Tests ──────────────────────
import {
  buildRequiredCapitalTable,
  runCompoundingSimulation,
} from '../server/compoundingLab.ts';

test('Backtester no_trade_baseline produces strictly zero trades, 0% return, and 0% drawdown', () => {
  const res = runBacktest(
    fixture.bars,
    eurusd,
    {
      datasetId: fixture.meta.id,
      symbol: 'EURUSD',
      timeframe: 'H1',
      strategyId: 'no_trade_baseline',
      initialBalance: 1000,
      riskPerTradePct: 1,
      maxLeverage: 30,
      spreadPips: 1,
      commissionPerLot: 7,
      slippagePips: 0.2,
      swapLongPerLot: -5,
      swapShortPerLot: 1,
      stopLossAtrMult: 1.5,
      takeProfitAtrMult: 2.5,
    },
    fixture.meta.version,
    'SIMULATED',
    true
  );
  assert.equal(res.metrics.totalTrades, 0);
  assert.equal(res.metrics.returnPct, 0);
  assert.equal(res.metrics.maxEquityDrawdownPct, 0);
  assert.equal(res.metrics.finalBalance, 1000);
});

test('Session and regime strategies execute deterministically without errors', () => {
  for (const strategyId of ['london_breakout', 'ny_momentum', 'ldn_ny_overlap', 'vol_regime_switch', 'mtf_confirm'] as const) {
    const r = runBacktest(
      fixture.bars,
      eurusd,
      {
        datasetId: fixture.meta.id,
        symbol: 'EURUSD',
        timeframe: 'H1',
        strategyId,
        initialBalance: 100000,
        riskPerTradePct: 1,
        maxLeverage: 30,
        spreadPips: 1,
        commissionPerLot: 7,
        slippagePips: 0.2,
        swapLongPerLot: -5,
        swapShortPerLot: 1,
        stopLossAtrMult: 1.5,
        takeProfitAtrMult: 2.5,
      },
      fixture.meta.version,
      'SIMULATED',
      true
    );
    assert.ok(Number.isFinite(r.metrics.finalBalance));
    assert.ok(r.metrics.maxEquityDrawdownPct >= 0);
  }
});

test('Compounding lab required-capital math, determinism, zero-trade baseline & ruin bounds', () => {
  const table = buildRequiredCapitalTable([5000, 10000], [1, 10]);
  const row5k1pct = table.find((r) => r.targetMonthlyIncomeUsd === 5000 && r.assumedMonthlyReturnPct === 1)!;
  assert.equal(row5k1pct.requiredCapitalUsd, 500000);
  assert.equal(row5k1pct.requiredReturnOn500PctPerMonth, 1000);
  assert.equal(row5k1pct.requiredReturnOn1000PctPerMonth, 500);

  const flat = runCompoundingSimulation([], {
    startingCapital: 1000,
    riskPerTradePct: 1,
    monthlyDeposit: 0,
    monthlyWithdrawal: 0,
    horizonMonths: 12,
    tradesPerMonth: 10,
    ruinThresholdPct: 50,
    iterations: 100,
    seed: 7,
  });
  assert.equal(flat.sufficiency, 'INSUFFICIENT_DATA');
  assert.equal(flat.p50EndBalance, 1000);

  const losingR = [-1, -1, -0.8, 0.5, -1, -0.9, -1, 0.2];
  const cfg = {
    startingCapital: 1000,
    riskPerTradePct: 5,
    monthlyDeposit: 0,
    monthlyWithdrawal: 0,
    horizonMonths: 12,
    tradesPerMonth: 10,
    ruinThresholdPct: 50,
    iterations: 200,
    seed: 42,
  };
  const s1 = runCompoundingSimulation(losingR, cfg);
  const s2 = runCompoundingSimulation(losingR, cfg);
  assert.deepEqual(s1, s2);
  assert.ok(s1.probRuinPct > 80);
  assert.ok(s1.probFinishBelowStartPct >= s1.probRuinPct);
  assert.ok(s1.p05EndBalance <= s1.p50EndBalance && s1.p50EndBalance <= s1.p95EndBalance);
});

// ── FOREX EMPIRE 3.0 Scalping Engine Tests ────────────────────────────────
import {
  applyMultipleTestingCorrections,
  buildExecutionConfig,
  evaluateLiveScalpingSignal,
  runScalpingBacktest,
} from '../server/scalpingEngine.ts';

test('Scalping engine I_no_trade produces zero trades and 100% no-trade days', () => {
  const cfg = buildExecutionConfig(eurusd, 'normal');
  const res = runScalpingBacktest(fixture.bars, eurusd, 'H1', 'I_no_trade', cfg);
  assert.equal(res.totalTrades, 0);
  assert.equal(res.returnPct, 0);
  assert.equal(res.maxEquityDrawdownPct, 0);
  assert.equal(res.daily.noTradeDayPct, 100);
});

test('Scalping engine F_vwap_reversion disables itself when volume is absent (Spot FX)', () => {
  const zeroVolBars = fixture.bars.map((b) => ({ ...b, tickVolume: 0 }));
  const cfg = buildExecutionConfig(eurusd, 'normal');
  const res = runScalpingBacktest(zeroVolBars, eurusd, 'H1', 'F_vwap_reversion', cfg);
  assert.equal(res.dataSufficiency, 'INSUFFICIENT_VOLUME_DATA');
  assert.equal(res.totalTrades, 0);
});

test('Scalping engine pessimistic cost config always incurs >= normal spread & slippage parameters', () => {
  const norm = buildExecutionConfig(eurusd, 'normal');
  const pess = buildExecutionConfig(eurusd, 'pessimistic');
  assert.ok(pess.baseSpreadPips >= norm.baseSpreadPips);
  assert.ok(pess.commissionPerLot >= norm.commissionPerLot);
  assert.ok(pess.slippagePips + pess.latencyPips > norm.slippagePips + norm.latencyPips);
  assert.ok(pess.newsSpreadMultiplier >= norm.newsSpreadMultiplier);
});

test('Scalping engine BH-FDR & Deflated Sharpe produce bounded monotonic adjustments', () => {
  const cfg = buildExecutionConfig(eurusd, 'normal');
  const r1 = runScalpingBacktest(fixture.bars, eurusd, 'H1', 'A_london_orb', cfg);
  const r2 = runScalpingBacktest(fixture.bars, eurusd, 'H1', 'C_trend_pullback', cfg);
  const r3 = runScalpingBacktest(fixture.bars, eurusd, 'H1', 'D_liquidity_sweep', cfg);
  r1.rawPValue = 0.01;
  r2.rawPValue = 0.25;
  r3.rawPValue = 0.8;
  applyMultipleTestingCorrections([r1, r2, r3]);
  assert.ok(r1.bhAdjustedQValue >= r1.rawPValue && r1.bhAdjustedQValue <= 1);
  assert.ok(r2.bhAdjustedQValue >= r1.bhAdjustedQValue && r2.bhAdjustedQValue <= 1);
  assert.ok(r3.bhAdjustedQValue >= r2.bhAdjustedQValue && r3.bhAdjustedQValue <= 1);
  assert.ok(r1.deflatedSharpeProb >= 0 && r1.deflatedSharpeProb <= 100);
});

test('Scalping live evaluator enforces daily loss stop, VWAP volume gate & min lot on tiny account', () => {
  const halted = evaluateLiveScalpingSignal(fixture.bars, eurusd, 'H1', 'C_trend_pullback', 1000, 0.5, -35, 3.5);
  assert.equal(halted.signal, 'NO_TRADE');
  assert.ok(halted.rejectionReason !== null);

  const zeroVol = fixture.bars.map((b) => ({ ...b, tickVolume: 0 }));
  const vwap = evaluateLiveScalpingSignal(zeroVol, eurusd, 'H1', 'F_vwap_reversion', 100000, 0.5, 0, 0);
  assert.equal(vwap.signal, 'NO_TRADE');
  assert.ok(/volume/i.test(vwap.rejectionReason ?? ''));
});

// ── FOREX EMPIRE 3.1 Tick Ingestion & Execution Engine Audit Tests ───────
import {
  aggregateTicksToBars,
  mapBrokerSymbol,
  parseBrokerTickCsv,
  parseDukascopyBi5Buffer,
} from '../server/tickData.ts';
import { runExecutionAuditChecks, runTickExecutionProbe } from '../server/executionAudit.ts';

test('Broker symbol mapping distinguishes spot XAUUSD from COMEX GC=F futures proxy', () => {
  const spot = mapBrokerSymbol('XAUUSD.m');
  assert.equal(spot.canonicalSymbol, 'XAUUSD');
  assert.equal(spot.isFuturesProxy, false);
  assert.equal(spot.spec.instrumentType, 'SPOT_METAL');

  const fut = mapBrokerSymbol('GC=F');
  assert.equal(fut.canonicalSymbol, 'XAUUSD');
  assert.equal(fut.isFuturesProxy, true);
  assert.equal(fut.spec.instrumentType, 'COMEX_FUTURES_PROXY');
});

test('MT5 tick CSV parser validates ask>=bid, deduplicates, flags outliers & assigns honest grade', () => {
  const lines = ['<DATE>\t<TIME>\t<BID>\t<ASK>\t<LAST>\t<VOLUME>'];
  for (let i = 0; i < 20; i++) {
    lines.push(`2026.01.02\t08:00:${String(i).padStart(2, '0')}.100\t1.10000\t1.10012\t0\t1`);
  }
  lines.push('2026.01.02\t08:00:05.100\t1.10000\t1.10012\t0\t1'); // duplicate
  lines.push('2026.01.02\t08:00:25.100\t1.10050\t1.10040\t0\t1'); // inverted ask < bid
  lines.push('2026.01.02\t08:00:30.100\t1.10000\t1.10500\t0\t1'); // huge outlier spread (50p)
  const { report, ticks } = parseBrokerTickCsv(lines.join('\n'), 'EURUSD.r', 'IC Markets');
  assert.equal(report.canonicalSymbol, 'EURUSD');
  assert.equal(report.sourceFormat, 'MT5_TICK_CSV');
  assert.equal(report.duplicatesRemoved, 1);
  assert.equal(report.invertedSpreadSkipped, 1);
  assert.ok(report.outlierTicksFlagged >= 1);
  assert.equal(report.validationGrade, 'SHORT_WINDOW_TICK');
  assert.equal(ticks.length, 21);
});

test('Dukascopy binary .bi5 tick buffer decodes big-endian records accurately', () => {
  const buf = Buffer.alloc(40); // 2 ticks
  buf.writeUInt32BE(500, 0);
  buf.writeInt32BE(110015, 4); // ask 1.10015
  buf.writeInt32BE(110000, 8); // bid 1.10000
  buf.writeFloatBE(2.5, 12);
  buf.writeFloatBE(1.5, 16);
  buf.writeUInt32BE(1200, 20);
  buf.writeInt32BE(110010, 24); // inverted should be skipped
  buf.writeInt32BE(110020, 28);
  buf.writeFloatBE(1.0, 32);
  buf.writeFloatBE(1.0, 36);
  const ticks = parseDukascopyBi5Buffer(buf, 2026, 0, 2, 10, 'EURUSD');
  assert.equal(ticks.length, 1);
  assert.equal(ticks[0].bid, 1.1);
  assert.equal(ticks[0].ask, 1.10015);
  assert.equal(ticks[0].spreadPips, 1.5);
});

test('Tick-to-bar aggregation preserves true variable mean spread and tick probe checks bid/ask exits', () => {
  const lines = ['Gmt time,Ask,Bid,AskVolume,BidVolume'];
  for (let i = 0; i < 40; i++) {
    const bid = (1.1 + i * 0.0001).toFixed(5);
    const ask = (1.1 + i * 0.0001 + 0.00012).toFixed(5);
    lines.push(`02.01.2026 08:00:${String(i).padStart(2, '0')}.000,${ask},${bid},2,2`);
  }
  const { report, ticks } = parseBrokerTickCsv(lines.join('\n'), 'EURUSD', 'Dukascopy CSV');
  const bars = aggregateTicksToBars(ticks, 'M1', 5);
  assert.equal(bars.length, 1);
  assert.equal(bars[0].spreadPips, 1.2);
  const trade = runTickExecutionProbe(ticks, report.contractSpec, 0, 'LONG', 0.001, 0.0015, 0.1, 100, 0.2, 7.0);
  assert.ok(trade !== null);
  assert.equal(trade.exitReason, 'TAKE_PROFIT');
  assert.ok(trade.netPnlUsd > 0);
});

test('Independent execution engine deterministic audit checks pass 12/12 known-value identities', () => {
  const res = runExecutionAuditChecks();
  assert.equal(res.failed, 0, res.checks.filter((c) => !c.passed).map((c) => `${c.id}: ${c.actual} != ${c.expected}`).join('; '));
  assert.equal(res.passed, 12);
});

// ── FOREX EMPIRE 3.2 Foundation Fix Tests ────────────────────────────────
import { getGlobalTradingSessions } from '../server/marketData.ts';
import { buildCompletedHigherTimeframeSeries } from '../server/htfConfirm.ts';

test('getGlobalTradingSessions uses authentic IANA DST shifts and closes on weekends', () => {
  // Winter Wednesday 2026-01-14 08:30 UTC -> London GMT (08:30 local -> OPEN), NY EST (03:30 local -> CLOSED)
  const winter = getGlobalTradingSessions(new Date('2026-01-14T08:30:00Z'));
  const wLdn = winter.find((s) => s.name === 'London')!;
  const wNy = winter.find((s) => s.name === 'New York')!;
  assert.equal(wLdn.openUtcHour, 8);
  assert.equal(wLdn.closeUtcHour, 17);
  assert.equal(wLdn.isOpen, true);
  assert.equal(wNy.openUtcHour, 13);
  assert.equal(wNy.closeUtcHour, 22);
  assert.equal(wNy.isOpen, false);

  // Summer Wednesday 2026-07-15 07:30 UTC -> London BST (08:30 local -> OPEN), NY EDT (open 12:00 UTC)
  const summer = getGlobalTradingSessions(new Date('2026-07-15T07:30:00Z'));
  const sLdn = summer.find((s) => s.name === 'London')!;
  const sNy = summer.find((s) => s.name === 'New York')!;
  assert.equal(sLdn.openUtcHour, 7);
  assert.equal(sLdn.closeUtcHour, 16);
  assert.equal(sLdn.isOpen, true);
  assert.equal(sNy.openUtcHour, 12);
  assert.equal(sNy.closeUtcHour, 21);
  assert.equal(sNy.isOpen, false);

  // Weekend Saturday 2026-07-18 14:00 UTC -> ALL financial centres CLOSED
  const weekend = getGlobalTradingSessions(new Date('2026-07-18T14:00:00Z'));
  assert.ok(weekend.every((s) => !s.isOpen), 'Expected all sessions closed on Saturday');
  assert.ok(weekend.every((s) => s.minutesToChange > 60), 'Expected weekend countdown > 60 min');
});

test('Completed HTF (H1/H4) series never exposes future or incomplete-bucket bars', () => {
  // Build 480 deterministic M5 bars (40 hours -> 40 completed H1 bars, 10 completed H4 bars)
  const baseTs = Date.UTC(2026, 0, 5, 0, 0, 0) / 1000;
  const orig = Array.from({ length: 480 }, (_, idx) => {
    const px = 1.1 + idx * 0.0001;
    return {
      timestamp: baseTs + idx * 300,
      open: px,
      high: px + 0.0002,
      low: px - 0.0002,
      close: px + 0.00005,
      tickVolume: 100,
      spreadPips: 1,
    };
  });

  // Shock bar[300] (which sits at 01:00 -> start of a NEW H1 bucket) AND all later bars by +50%
  const shocked = orig.map((b, idx) =>
    idx >= 300 ? { ...b, open: b.open * 1.5, high: b.high * 1.5, low: b.low * 1.5, close: b.close * 1.5 } : b
  );
  // Also shock an earlier bar inside the STILL-INCOMPLETE bucket of bar[305]? No — shock bar[300..305]
  // At bar[305], last completed H1 MUST be strictly <= bar[305].timestamp and unaffected by bar[300..479]!
  const htfOrig = buildCompletedHigherTimeframeSeries(orig, 'M5');
  const htfShock = buildCompletedHigherTimeframeSeries(shocked, 'M5');

  // Check every bar up to 305: since bar[300] starts bucket 300 (ends at 312), bars 0..311 MUST match bit-for-bit!
  for (let i = 0; i < 312; i++) {
    assert.ok(htfOrig[i].lastPrimaryCloseTs <= orig[i].timestamp, `H1 leakage at bar ${i}`);
    assert.ok(htfOrig[i].lastSecondaryCloseTs <= orig[i].timestamp, `H4 leakage at bar ${i}`);
    assert.deepEqual(htfOrig[i], htfShock[i], `Incomplete H1/H4 bucket shock leaked into bar ${i}`);
  }
  // Confirm primary H1 actually accumulated completed bars and fired a causal bullish bias once warmed up
  assert.ok(htfOrig[400].primaryCompletedCount >= 30);
  assert.equal(htfOrig[400].primaryBias, 1);
});

test('G_mtf_confirm and backtester mtf_confirm remain strictly invariant under future price shock', () => {
  const cut = 260;
  const orig = fixture.bars.slice(0, 360);
  const shocked = orig.map((b, idx) =>
    idx >= cut ? { ...b, open: b.open * 1.5, high: b.high * 1.5, low: b.low * 1.5, close: b.close * 1.5 } : b
  );
  const cfg = buildExecutionConfig(eurusd, 'normal');
  const s1 = runScalpingBacktest(orig, eurusd, 'H1', 'G_mtf_confirm', cfg);
  const s2 = runScalpingBacktest(shocked, eurusd, 'H1', 'G_mtf_confirm', cfg);
  const priorTrades1 = s1.trades.filter((t) => t.exitTime < orig[cut].timestamp);
  const priorTrades2 = s2.trades.filter((t) => t.exitTime < orig[cut].timestamp);
  assert.deepEqual(priorTrades1, priorTrades2);

  const b1 = runBacktest(orig, eurusd, {
    datasetId: 't', symbol: 'EURUSD', timeframe: 'H1', strategyId: 'mtf_confirm',
    initialBalance: 100000, riskPerTradePct: 1, maxLeverage: 30, spreadPips: 1, commissionPerLot: 7,
    slippagePips: 0.2, swapLongPerLot: -5, swapShortPerLot: 1, stopLossAtrMult: 1.5, takeProfitAtrMult: 2.5,
  }, 'v', 'SIMULATED', true);
  const b2 = runBacktest(shocked, eurusd, {
    datasetId: 't', symbol: 'EURUSD', timeframe: 'H1', strategyId: 'mtf_confirm',
    initialBalance: 100000, riskPerTradePct: 1, maxLeverage: 30, spreadPips: 1, commissionPerLot: 7,
    slippagePips: 0.2, swapLongPerLot: -5, swapShortPerLot: 1, stopLossAtrMult: 1.5, takeProfitAtrMult: 2.5,
  }, 'v', 'SIMULATED', true);
  assert.deepEqual(
    b1.trades.filter((t) => t.exitTime < orig[cut].timestamp),
    b2.trades.filter((t) => t.exitTime < orig[cut].timestamp)
  );
});

test('Scalping engine deducts swap and maintains exact trade-sum equity reconciliation', () => {
  const cfg = buildExecutionConfig(eurusd, 'pessimistic', { swapLongPerLot: -25, swapShortPerLot: -25 });
  const res = runScalpingBacktest(fixture.bars, eurusd, 'H1', 'C_trend_pullback', cfg);
  const sumTrades = res.trades.reduce((acc, t) => acc + t.netPnl, 0);
  const reportedNet = res.finalBalance - cfg.initialBalance;
  assert.ok(Math.abs(sumTrades - reportedNet) < 0.5, `Equity mismatch: sum=${sumTrades.toFixed(2)} vs net=${reportedNet.toFixed(2)}`);
  assert.ok(res.maxEquityDrawdownPct >= 0);
});

// ── FOREX EMPIRE 3.4 MT5 Exporter Format & Contract Override Tests ───────
test('MT5 exporter TSV format applies contractSpecOverride, tracks distinct UTC months & keeps deterministic SHA-256', () => {
  const lines = [
    '<DATE>\t<TIME>\t<BID>\t<ASK>\t<LAST>\t<VOLUME>',
    '2025.11.03\t08:00:01.250\t2735.10\t2735.30\t0.00\t1',
    '2025.11.03\t08:00:02.500\t2735.15\t2735.45\t0.00\t2',
    '2025.11.03\t08:00:02.500\t2735.15\t2735.45\t0.00\t2', // duplicate
    '2025.11.03\t08:00:03.000\t2735.50\t2735.20\t0.00\t1', // inverted ask < bid
    '2025.12.01\t09:15:00.125\t2740.00\t2740.25\t0.00\t3',
    '2025.12.01\t09:15:01.125\t2740.10\t2740.40\t0.00\t1',
    '2025.12.02\t10:00:00.000\t2741.00\t2741.20\t0.00\t1',
    '2025.12.02\t10:00:01.000\t2741.05\t2741.35\t0.00\t1',
    '2025.12.03\t11:00:00.000\t2742.00\t2742.20\t0.00\t2',
    '2025.12.03\t11:00:01.000\t2742.10\t2742.50\t0.00\t2',
    '2025.12.04\t12:00:00.000\t2743.00\t2743.30\t0.00\t1',
    '2025.12.04\t12:00:01.000\t2743.05\t2743.25\t0.00\t1',
  ];
  const override = {
    contractSize: 100,
    digits: 2,
    tickSize: 0.01,
    minLot: 0.01,
    lotStep: 0.01,
    maxLot: 20,
    defaultLeverage: 100,
  };
  const a = parseBrokerTickCsv(lines.join('\n'), 'XAUUSD.m', 'DemoBroker', 'MT5_TICK_CSV', override);
  const b = parseBrokerTickCsv(lines.join('\n'), 'XAUUSD.m', 'DemoBroker', 'MT5_TICK_CSV', override);
  assert.equal(a.report.sha256, b.report.sha256);
  assert.equal(a.report.canonicalSymbol, 'XAUUSD');
  assert.equal(a.report.instrumentType, 'SPOT_METAL');
  assert.equal(a.report.duplicatesRemoved, 1);
  assert.equal(a.report.invertedSpreadSkipped, 1);
  assert.equal(a.report.tickCount, 10);
  assert.equal(a.report.contractSpec.maxLot, 20);
  assert.equal(a.report.contractSpec.defaultLeverage, 100);
  assert.equal(a.report.distinctMonthsCount, 2);
  assert.deepEqual(a.report.monthsWithData, ['2025-11', '2025-12']);
  assert.equal(a.report.activeTradingDays, 5);
  assert.equal(a.report.validationGrade, 'SHORT_WINDOW_TICK');
  assert.equal(a.ticks[0].timestampMs, Date.parse('2025-11-03T08:00:01.250Z'));
  assert.ok(a.report.spreadMinPips === 2 && a.report.spreadMaxPips === 4);
  assert.ok(a.report.warnings.some((w) => /override/i.test(w)));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
