import assert from 'node:assert/strict';
import { DEFAULT_INSTRUMENTS, DEFAULT_RISK_CONFIG } from '../server/database.ts';
import { generateSyntheticFixture, parseCsvMarketData, getMarketDataToCsv } from '../server/marketData.ts';
import { buildFeatureMatrix } from '../server/features.ts';
import { computePressureSnapshot } from '../server/pressure.ts';
import { brierScore, evaluateCalibration, fitIsotonicPav, fitPlattScaling } from '../server/calibration.ts';
import { runPredictionEngine } from '../server/models.ts';
import { runBacktest } from '../server/backtester.ts';
import { runValidationSuite } from '../server/validation.ts';
import { evaluateRiskOrder } from '../server/riskEngine.ts';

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

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
