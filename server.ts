import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import {
  checkDatabaseIntegrity,
  createDatabaseBackup,
  deleteDataset,
  getDataset,
  getDatasetBars,
  getDb,
  getRiskConfig,
  insertForwardSignalFill,
  insertPredictionLog,
  insertScalpingSignal,
  listAuditReports,
  listBacktestRuns,
  listDatasets,
  listForwardSignalFills,
  listInstruments,
  listPaperTradeHistory,
  listPredictionLogs,
  listScalpingSignals,
  listTickDatasets,
  resetPaperAccount,
  resolvePredictionOutcome,
  saveBacktestRun,
  saveDataset,
  saveRiskConfig,
  saveTickDataset,
  upsertInstrument,
} from './server/database.ts';
import crypto from 'node:crypto';
import {
  evaluateLiveScalpingSignal,
  SCALPING_STRATEGIES,
  type ScalpingStrategyId,
} from './server/scalpingEngine.ts';
import {
  BROKER_CONTRACT_SPECS,
  aggregateTicksToBars,
  computeBarProvenanceDigest,
  mapBrokerSymbol,
  parseBrokerTickCsv,
} from './server/tickData.ts';
import { runExecutionAuditChecks } from './server/executionAudit.ts';
import {
  getGlobalTradingSessions,
  getMarketDataToCsv,
  parseCsvMarketData,
  TIMEFRAME_SECONDS,
} from './server/marketData.ts';
import { fetchRealMarketBars } from './server/liveFeed.ts';
import { computePressureSnapshot } from './server/pressure.ts';
import { runPredictionEngine } from './server/models.ts';
import { runBacktest } from './server/backtester.ts';
import { runValidationSuite } from './server/validation.ts';
import { closePaperPosition, getPaperAccountSnapshot, placePaperOrder } from './server/paperTrading.ts';
import { executeIndependentAudit } from './server/audit.ts';
import { buildProjectZipBuffer } from './server/zipExporter.ts';
import { computeSessionAnalytics } from './server/sessionAnalytics.ts';
import {
  buildRequiredCapitalTable,
  extractTradeRMultiples,
  runCompoundingSimulation,
} from './server/compoundingLab.ts';
import { evaluateInstrumentAvailability } from './src/shared/marketClock.ts';
import type { DatasetMeta, StrategyId, Timeframe } from './src/shared/types.ts';

const TIMEFRAMES: Timeframe[] = ['M1', 'M5', 'M15', 'M30', 'H1'];
const STRATEGIES: StrategyId[] = [
  'trend_following',
  'breakout',
  'mean_reversion',
  'momentum',
  'london_breakout',
  'ny_momentum',
  'ldn_ny_overlap',
  'vol_regime_switch',
  'mtf_confirm',
  'neural_prediction',
  'adaptive_ensemble',
  'no_trade_baseline',
];

function purgeSyntheticDatasets(): number {
  const db = getDb();
  const res = db.prepare('DELETE FROM datasets WHERE is_synthetic = 1 OR id LIKE ?').run('synth_%');
  return Number(res.changes);
}

/**
 * Automatically resolve PENDING logged predictions whenever real market bars
 * close at or past input_bar_timestamp + horizon * tfSec.
 */
function resolvePendingPredictionsFromRealBars(symbol: string, timeframe: Timeframe): number {
  const ds = getBestRealDataset(symbol, timeframe);
  if (!ds || ds.isSynthetic) return 0;
  const bars = getDatasetBars(ds.id);
  if (bars.length === 0) return 0;
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  const pending = listPredictionLogs(500).filter(
    (l) => !l.isSynthetic && l.symbol === symbol && l.timeframe === timeframe && l.eventualOutcome === 'PENDING'
  );
  let resolved = 0;
  for (const log of pending) {
    const targetTs = log.inputBarTimestamp + log.horizonBars * tfSec;
    const baseBar = bars.find((b) => b.timestamp === log.inputBarTimestamp);
    const futureBar = bars.find((b) => b.timestamp >= targetTs);
    if (baseBar && futureBar && futureBar.timestamp > baseBar.timestamp) {
      const outcome: 'UP' | 'DOWN' | 'FLAT' =
        futureBar.close > baseBar.close ? 'UP' : futureBar.close < baseBar.close ? 'DOWN' : 'FLAT';
      const y = outcome === 'UP' ? 1 : 0;
      const brier = Number(((log.bullishProb - y) ** 2).toFixed(4));
      const err = Number(Math.abs(y - log.bullishProb).toFixed(4));
      try {
        resolvePredictionOutcome(log.id, futureBar.close, outcome, err, brier);
        resolved++;
      } catch {
        // Trigger protects immutable fields; ignore if already resolved
      }
    }
  }
  return resolved;
}

function getBestRealDataset(symbol: string, timeframe: Timeframe): DatasetMeta | null {
  const all = listDatasets().filter((d) => !d.isSynthetic && d.symbol === symbol.toUpperCase());
  // Prefer user-imported broker CSV if newer/matching? Prefer exact timeframe Yahoo live/delayed or CSV
  const exactCsv = all.find((d) => d.timeframe === timeframe && d.sourceType === 'CSV_IMPORT');
  const exactYahoo = all.find((d) => d.timeframe === timeframe && d.sourceType === 'YAHOO_FINANCE');
  if (exactYahoo) return exactYahoo;
  if (exactCsv) return exactCsv;
  return all.find((d) => d.timeframe === timeframe) ?? null;
}

async function ensureRealDataset(symbol: string, timeframe: Timeframe, forceRefresh = false): Promise<DatasetMeta> {
  const upper = symbol.toUpperCase();
  const inst = listInstruments().find((i) => i.symbol === upper);
  if (!inst) throw new Error(`Unknown instrument: ${upper}`);

  const existing = getBestRealDataset(upper, timeframe);
  const ageMs = existing ? Date.now() - Date.parse(existing.importedAt) : Infinity;

  // Refresh if missing, forced, or older than 60s for live Yahoo feeds
  if (!existing || forceRefresh || (existing.sourceType === 'YAHOO_FINANCE' && ageMs > 60_000)) {
    try {
      const live = await fetchRealMarketBars(inst, timeframe, forceRefresh);
      saveDataset(live.meta, live.bars);
      resolvePendingPredictionsFromRealBars(upper, timeframe);
      return live.meta;
    } catch (err) {
      if (existing) return existing;
      throw err;
    }
  }
  return existing;
}

async function syncAllCoreInstruments(): Promise<{ synced: string[]; failed: Array<{ symbol: string; error: string }> }> {
  const instruments = listInstruments().filter((i) => i.enabled);
  const synced: string[] = [];
  const failed: Array<{ symbol: string; error: string }> = [];
  await Promise.all(
    instruments.map(async (inst) => {
      try {
        const live = await fetchRealMarketBars(inst, 'H1', true);
        saveDataset(live.meta, live.bars);
        resolvePendingPredictionsFromRealBars(inst.symbol, 'H1');
        synced.push(inst.symbol);
      } catch (err) {
        failed.push({ symbol: inst.symbol, error: err instanceof Error ? err.message : 'Sync failed' });
      }
    })
  );
  return { synced, failed };
}

const InstrumentSchema = z.object({
  symbol: z.string().min(3).max(12).regex(/^[A-Za-z0-9._-]+$/),
  displayName: z.string().min(2).max(40),
  assetClass: z.enum(['FOREX', 'METAL', 'OTHER']),
  baseCurrency: z.string().min(2).max(6),
  quoteCurrency: z.string().min(2).max(6),
  pipSize: z.number().positive().max(10),
  digits: z.number().int().min(0).max(6),
  contractSize: z.number().positive(),
  typicalSpreadPips: z.number().min(0).max(50),
  commissionPerLot: z.number().min(0).max(100),
  swapLongPerLot: z.number().min(-200).max(200),
  swapShortPerLot: z.number().min(-200).max(200),
  enabled: z.boolean(),
  correlationGroup: z.string().min(1).max(32),
});

const CsvImportSchema = z.object({
  symbol: z.string().min(3).max(12).regex(/^[A-Za-z0-9._-]+$/),
  timeframe: z.enum(['M1', 'M5', 'M15', 'M30', 'H1']),
  csvText: z.string().min(50).max(8_000_000),
});

const BacktestSchema = z.object({
  datasetId: z.string().max(120).optional(),
  symbol: z.string().min(3).max(12),
  timeframe: z.enum(['M1', 'M5', 'M15', 'M30', 'H1']),
  strategyId: z.enum([
    'trend_following',
    'breakout',
    'mean_reversion',
    'momentum',
    'london_breakout',
    'ny_momentum',
    'ldn_ny_overlap',
    'vol_regime_switch',
    'mtf_confirm',
    'neural_prediction',
    'adaptive_ensemble',
    'no_trade_baseline',
  ]),
  initialBalance: z.number().min(500).max(10_000_000),
  riskPerTradePct: z.number().min(0.1).max(5.0),
  maxLeverage: z.number().min(1).max(100),
  spreadPips: z.number().min(0).max(30),
  commissionPerLot: z.number().min(0).max(100),
  slippagePips: z.number().min(0).max(20),
  swapLongPerLot: z.number().min(-200).max(200),
  swapShortPerLot: z.number().min(-200).max(200),
  stopLossAtrMult: z.number().min(0.3).max(8),
  takeProfitAtrMult: z.number().min(0.3).max(12),
  startTimestamp: z.number().optional(),
  endTimestamp: z.number().optional(),
  strategyParams: z.record(z.string(), z.number()).optional(),
});

const RiskUpdateSchema = z.object({
  riskPerTradePct: z.number().min(0.1).max(5.0),
  maxDailyLossPct: z.number().min(0.5).max(15.0),
  maxTotalDrawdownPct: z.number().min(1.0).max(35.0),
  maxExposureLots: z.number().min(0.01).max(50.0),
  maxCorrelatedPositions: z.number().int().min(1).max(6),
  maxLeverage: z.number().int().min(1).max(100),
  maxSpreadPipsForex: z.number().min(0.2).max(20.0),
  maxSpreadPipsGold: z.number().min(0.5).max(40.0),
  newsBlackoutEnabled: z.boolean(),
  newsBlackoutWindowsUtc: z.array(
    z.object({ label: z.string().min(1).max(60), startIso: z.string(), endIso: z.string() })
  ),
  staleDataMaxAgeSec: z.number().int().min(10).max(86400),
  emergencyShutdown: z.boolean(),
});

const PaperOrderSchema = z.object({
  symbol: z.string().min(3).max(12),
  direction: z.enum(['LONG', 'SHORT']),
  stopLoss: z.number().positive(),
  takeProfit: z.number().positive(),
  requestedLots: z.number().positive().max(20).optional(),
  strategyId: z.enum([
    'trend_following',
    'breakout',
    'mean_reversion',
    'momentum',
    'london_breakout',
    'ny_momentum',
    'ldn_ny_overlap',
    'vol_regime_switch',
    'mtf_confirm',
    'neural_prediction',
    'adaptive_ensemble',
    'no_trade_baseline',
  ]).default('trend_following'),
  slippagePips: z.number().min(0).max(10).default(0.2),
  isMartingaleAttempt: z.boolean().optional(),
  acknowledgeHistorical: z.boolean().optional(),
});

async function startServer() {
  getDb();
  const purged = purgeSyntheticDatasets();
  if (purged > 0) {
    console.log(`[FOREX EMPIRE] Purged ${purged} legacy synthetic dataset(s) from SQLite.`);
  }

  // Initial sync of REAL FX & COMEX Gold Futures (GC=F) data on boot (non-blocking if slow)
  syncAllCoreInstruments()
    .then((res) => {
      console.log(`[FOREX EMPIRE] Real market sync complete: ${res.synced.length} synced, ${res.failed.length} failed.`);
    })
    .catch((err) => {
      console.warn('[FOREX EMPIRE] Initial real market sync warning:', err instanceof Error ? err.message : err);
    });

  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // ── Health & Overview ──────────────────────────────────────────────────
  app.get('/api/health', (_req, res) => {
    const dbCheck = checkDatabaseIntegrity();
    const datasets = listDatasets().filter((d) => !d.isSynthetic);
    const hasLive = datasets.some((d) => d.status === 'LIVE');
    const hasDelayed = datasets.some((d) => d.status === 'DELAYED');
    const overallStatus = hasLive ? 'LIVE' : hasDelayed ? 'DELAYED' : datasets.length > 0 ? 'HISTORICAL' : 'DISCONNECTED';

    res.json({
      ok: dbCheck.ok,
      softwareVersion: '1.0.0-real-data',
      liveFeedConnected: hasLive || hasDelayed,
      liveBrokerExecutionEnabled: false,
      overallDataStatus: overallStatus,
      database: dbCheck,
      datasetCount: datasets.length,
      realDatasetCount: datasets.length,
      syntheticDatasetCount: 0,
      serverTimeUtc: new Date().toISOString(),
    });
  });

  app.get('/api/overview', async (_req, res) => {
    const instruments = listInstruments();
    let datasets = listDatasets().filter((d) => !d.isSynthetic);
    if (datasets.length === 0) {
      await syncAllCoreInstruments();
      datasets = listDatasets().filter((d) => !d.isSynthetic);
    }
    const sessions = getGlobalTradingSessions();
    const risk = getRiskConfig();
    const paper = getPaperAccountSnapshot();

    const watchlist = instruments.map((inst) => {
      const ds =
        datasets.find((d) => d.symbol === inst.symbol && d.timeframe === 'H1' && d.sourceType === 'YAHOO_FINANCE') ??
        datasets.find((d) => d.symbol === inst.symbol && d.timeframe === 'H1') ??
        datasets.find((d) => d.symbol === inst.symbol);
      if (!ds) {
        return {
          instrument: inst,
          status: 'DISCONNECTED' as const,
          isSynthetic: false,
          lastClose: null,
          prevClose: null,
          changePct: null,
          spreadPips: inst.typicalSpreadPips,
          lastTimestamp: null,
          netPressure: 0,
          atr: null,
          tickActivity: 0,
          rowCount: 0,
          datasetVersion: null,
        };
      }
      const bars = getDatasetBars(ds.id);
      const last = bars[bars.length - 1];
      const prev24 = bars[Math.max(0, bars.length - 25)];
      const press = computePressureSnapshot(bars.slice(-60), inst.symbol, ds.timeframe, ds.status, false, 30);
      return {
        instrument: inst,
        status: ds.status,
        isSynthetic: false,
        lastClose: last?.close ?? null,
        prevClose: prev24?.close ?? null,
        changePct: last && prev24 && prev24.close > 0 ? Number((((last.close - prev24.close) / prev24.close) * 100).toFixed(3)) : null,
        spreadPips: last?.spreadPips ?? inst.typicalSpreadPips,
        lastTimestamp: last?.timestamp ?? null,
        netPressure: press.netPressure,
        atr: Number(press.volatilityAtr.toFixed(inst.digits)),
        tickActivity: press.tickActivityRatio,
        rowCount: ds.rowCount,
        datasetVersion: ds.version,
      };
    });

    const hasLive = datasets.some((d) => d.status === 'LIVE');
    const hasDelayed = datasets.some((d) => d.status === 'DELAYED');
    const overallStatus = hasLive ? 'LIVE' : hasDelayed ? 'DELAYED' : datasets.length > 0 ? 'HISTORICAL' : 'DISCONNECTED';

    res.json({
      overallStatus,
      statusExplanation:
        datasets.length > 0
          ? 'Real market data from Yahoo Finance (Spot FX =X pairs & COMEX Gold Futures GC=F proxy for XAUUSD) and/or imported broker CSVs. Zero synthetic prices.'
          : 'No real market data loaded yet. Check connectivity or import a broker CSV.',
      sessions,
      watchlist,
      riskEmergencyShutdown: risk.emergencyShutdown,
      paperEquity: paper.account.equity,
      paperPositionsCount: paper.positions.length,
      serverTimeUtc: new Date().toISOString(),
    });
  });

  // ── Real Market Feed Sync ──────────────────────────────────────────────
  app.post('/api/market-data/sync', async (req, res) => {
    const schema = z.object({
      symbol: z.string().min(3).max(12),
      timeframe: z.enum(['M1', 'M5', 'M15', 'M30', 'H1']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid sync request' });
    try {
      const ds = await ensureRealDataset(parsed.data.symbol, parsed.data.timeframe, true);
      res.json({ ok: true, dataset: ds });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Real market feed unavailable' });
    }
  });

  app.post('/api/market-data/sync-all', async (_req, res) => {
    const result = await syncAllCoreInstruments();
    res.json({ ok: result.synced.length > 0, ...result });
  });

  // ── Instruments & Config ───────────────────────────────────────────────
  app.get('/api/instruments', (_req, res) => {
    res.json(listInstruments());
  });

  app.post('/api/instruments', (req, res) => {
    const parsed = InstrumentSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid instrument configuration', details: parsed.error.issues });
    upsertInstrument(parsed.data);
    res.json({ ok: true, instruments: listInstruments() });
  });

  // ── Datasets & Market Data ─────────────────────────────────────────────
  app.get('/api/datasets', (_req, res) => {
    res.json(listDatasets().filter((d) => !d.isSynthetic));
  });

  app.post('/api/datasets/import-csv', (req, res) => {
    const parsed = CsvImportSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid CSV import payload', details: parsed.error.issues });
    const inst = listInstruments().find((i) => i.symbol === parsed.data.symbol.toUpperCase());
    if (!inst) return res.status(404).json({ error: `Instrument ${parsed.data.symbol} not configured.` });

    try {
      const result = parseCsvMarketData(parsed.data.csvText, inst.symbol, parsed.data.timeframe, inst.typicalSpreadPips, inst.digits);
      saveDataset(result.meta, result.bars);
      res.json({ ok: true, dataset: result.meta, warnings: result.warnings });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to parse CSV' });
    }
  });

  app.delete('/api/datasets/:id', (req, res) => {
    const ok = deleteDataset(String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Dataset not found' });
    res.json({ ok: true });
  });

  app.get('/api/market-data/:symbol/:timeframe', async (req, res) => {
    const symbol = String(req.params.symbol).toUpperCase();
    const timeframe = String(req.params.timeframe).toUpperCase() as Timeframe;
    if (!TIMEFRAMES.includes(timeframe)) return res.status(400).json({ error: 'Unsupported timeframe' });
    try {
      const ds = await ensureRealDataset(symbol, timeframe, false);
      const limit = Math.min(2000, Math.max(30, Number(req.query.limit ?? 300) || 300));
      const bars = getDatasetBars(ds.id).slice(-limit);
      const pressure = computePressureSnapshot(bars, symbol, timeframe, ds.status, false, 60);
      res.json({ dataset: ds, bars, pressure });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : `Real market data unavailable for ${symbol} ${timeframe}` });
    }
  });

  app.get('/api/market-data/:symbol/:timeframe/export-csv', async (req, res) => {
    const symbol = String(req.params.symbol).toUpperCase();
    const timeframe = String(req.params.timeframe).toUpperCase() as Timeframe;
    if (!TIMEFRAMES.includes(timeframe)) return res.status(400).json({ error: 'Unsupported timeframe' });
    try {
      const ds = await ensureRealDataset(symbol, timeframe, false);
      const bars = getDatasetBars(ds.id);
      const csv = getMarketDataToCsv(bars);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="REAL_${symbol}_${timeframe}.csv"`);
      res.send(csv);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Dataset not found' });
    }
  });

  // ── Multi-Timeframe Analysis ───────────────────────────────────────────
  app.get('/api/mtf/:symbol', async (req, res) => {
    const symbol = String(req.params.symbol).toUpperCase();
    const inst = listInstruments().find((i) => i.symbol === symbol);
    if (!inst) return res.status(404).json({ error: 'Unknown instrument' });
    const summary = await Promise.all(
      TIMEFRAMES.map(async (tf) => {
        try {
          const ds = await ensureRealDataset(symbol, tf, false);
          const bars = getDatasetBars(ds.id).slice(-500);
          const pred = runPredictionEngine(bars, symbol, tf, ds.id, ds.version, ds.status, false);
          const taskA = pred.tasks.find((t) => t.taskId === 'TASK_A');
          return {
            timeframe: tf,
            status: ds.status,
            isSynthetic: false,
            regime: pred.regime,
            bullishProb: taskA?.bullishProb ?? null,
            bearishProb: taskA?.bearishProb ?? null,
            modelAgreement: pred.modelAgreement,
            gateState: pred.gateState,
            netPressure: pred.pressureSnapshot.netPressure,
            atr: pred.expectedVolatilityAtr,
            brierScore: pred.calibration.brierScorePlatt ?? pred.calibration.brierScoreRaw,
          };
        } catch {
          return { timeframe: tf, status: 'DISCONNECTED' as const, isSynthetic: false, gateState: 'DATA UNAVAILABLE' };
        }
      })
    );
    res.json({ symbol, timeframes: summary });
  });

  // ── Neural Prediction Engine & Immutable Logging ───────────────────────
  app.post('/api/predictions/run', async (req, res) => {
    const schema = z.object({
      symbol: z.string().min(3).max(12),
      timeframe: z.enum(['M1', 'M5', 'M15', 'M30', 'H1']),
      logToHistory: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid prediction request', details: parsed.error.issues });

    const symbol = parsed.data.symbol.toUpperCase();
    const timeframe = parsed.data.timeframe;
    try {
      const ds = await ensureRealDataset(symbol, timeframe, false);
      const bars = getDatasetBars(ds.id);
      const bundle = runPredictionEngine(bars, symbol, timeframe, ds.id, ds.version, ds.status, false);

      if (parsed.data.logToHistory && bundle.tasks.length > 0) {
        const taskA = bundle.tasks.find((t) => t.taskId === 'TASK_A');
        const taskD = bundle.tasks.find((t) => t.taskId === 'TASK_D');
        if (taskA && taskA.bullishProb !== null && taskA.bearishProb !== null) {
          insertPredictionLog({
            id: bundle.id,
            createdAt: new Date().toISOString(),
            inputBarTimestamp: bundle.inputBarTimestamp,
            symbol: bundle.symbol,
            timeframe: bundle.timeframe,
            modelVersion: bundle.ensembleVersion,
            datasetId: bundle.datasetId,
            datasetVersion: bundle.datasetVersion,
            isSynthetic: false,
            horizonBars: 1,
            bullishProb: taskA.bullishProb,
            bearishProb: taskA.bearishProb,
            expectedLow: taskD?.expectedLow ?? bars[bars.length - 1].close,
            expectedHigh: taskD?.expectedHigh ?? bars[bars.length - 1].close,
            expectedVolatilityAtr: bundle.expectedVolatilityAtr,
            regime: bundle.regime,
            netPressure: bundle.pressureSnapshot.netPressure,
            modelAgreement: bundle.modelAgreement,
            gateState: bundle.gateState,
            eventualClose: null,
            eventualOutcome: 'PENDING',
            predictionError: null,
            brierContribution: null,
            resolvedAt: null,
          });
        }
      }
      res.json(bundle);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Real market data unavailable' });
    }
  });

  app.get('/api/predictions/history', (req, res) => {
    const limit = Math.min(500, Math.max(10, Number(req.query.limit ?? 200) || 200));
    res.json(listPredictionLogs(limit).filter((l) => !l.isSynthetic));
  });

  // ── Backtesting Laboratory ─────────────────────────────────────────────
  app.post('/api/backtests/run', async (req, res) => {
    const parsed = BacktestSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid backtest configuration', details: parsed.error.issues });

    const cfg = parsed.data;
    const inst = listInstruments().find((i) => i.symbol === cfg.symbol.toUpperCase());
    if (!inst) return res.status(404).json({ error: `Unknown instrument: ${cfg.symbol}` });

    try {
      const ds = cfg.datasetId ? getDataset(cfg.datasetId) : await ensureRealDataset(inst.symbol, cfg.timeframe, false);
      if (!ds || ds.isSynthetic) return res.status(404).json({ error: 'No real dataset available. Sync live feed or import broker CSV.' });

      const bars = getDatasetBars(ds.id, cfg.startTimestamp, cfg.endTimestamp);
      const result = runBacktest(bars, inst, { ...cfg, datasetId: ds.id, symbol: inst.symbol }, ds.version, ds.status, false);
      saveBacktestRun(result);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Backtest failed' });
    }
  });

  app.get('/api/backtests/history', (_req, res) => {
    res.json(listBacktestRuns(30).filter((r) => !r.isSynthetic));
  });

  app.post('/api/backtests/compare', async (req, res) => {
    const schema = z.object({
      symbol: z.string().min(3).max(12),
      timeframe: z.enum(['M1', 'M5', 'M15', 'M30', 'H1']),
      initialBalance: z.number().min(500).max(10_000_000).default(100000),
      riskPerTradePct: z.number().min(0.1).max(5).default(1.0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid comparison payload' });
    const inst = listInstruments().find((i) => i.symbol === parsed.data.symbol.toUpperCase());
    if (!inst) return res.status(404).json({ error: 'Unknown instrument' });
    try {
      const ds = await ensureRealDataset(inst.symbol, parsed.data.timeframe, false);
      const bars = getDatasetBars(ds.id);

      const results = STRATEGIES.map((strategyId) => {
        const r = runBacktest(
          bars,
          inst,
          {
            datasetId: ds.id,
            symbol: inst.symbol,
            timeframe: parsed.data.timeframe,
            strategyId,
            initialBalance: parsed.data.initialBalance,
            riskPerTradePct: parsed.data.riskPerTradePct,
            maxLeverage: 30,
            spreadPips: inst.typicalSpreadPips,
            commissionPerLot: inst.commissionPerLot,
            slippagePips: 0.2,
            swapLongPerLot: inst.swapLongPerLot,
            swapShortPerLot: inst.swapShortPerLot,
            stopLossAtrMult: 1.5,
            takeProfitAtrMult: 2.5,
          },
          ds.version,
          ds.status,
          false
        );
        return {
          strategyId,
          reproducibilityHash: r.reproducibilityHash,
          isSynthetic: false,
          dataStatus: r.dataStatus,
          metrics: r.metrics,
        };
      });
      res.json({ symbol: inst.symbol, timeframe: parsed.data.timeframe, datasetVersion: ds.version, isSynthetic: false, results });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Real market data unavailable' });
    }
  });

  // ── Out-of-Sample Walk-Forward Validation ──────────────────────────────
  app.post('/api/validation/run', async (req, res) => {
    const parsed = BacktestSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid validation config', details: parsed.error.issues });
    const cfg = parsed.data;
    const inst = listInstruments().find((i) => i.symbol === cfg.symbol.toUpperCase());
    if (!inst) return res.status(404).json({ error: 'Unknown instrument' });
    try {
      const ds = cfg.datasetId ? getDataset(cfg.datasetId) : await ensureRealDataset(inst.symbol, cfg.timeframe, false);
      if (!ds || ds.isSynthetic) return res.status(404).json({ error: 'No real dataset available.' });
      const bars = getDatasetBars(ds.id, cfg.startTimestamp, cfg.endTimestamp);
      const report = runValidationSuite(bars, inst, { ...cfg, datasetId: ds.id, symbol: inst.symbol }, ds.version, ds.status, false);
      res.json(report);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Validation failed' });
    }
  });

  // ── Compounding & Risk-of-Ruin Laboratory ($500 / $1,000 Feasibility) ──
  app.post('/api/compounding/run', async (req, res) => {
    const schema = z.object({
      symbol: z.string().min(3).max(12),
      timeframe: z.enum(['M1', 'M5', 'M15', 'M30', 'H1']),
      strategyId: z.enum([
        'trend_following',
        'breakout',
        'mean_reversion',
        'momentum',
        'london_breakout',
        'ny_momentum',
        'ldn_ny_overlap',
        'vol_regime_switch',
        'mtf_confirm',
        'neural_prediction',
        'adaptive_ensemble',
        'no_trade_baseline',
      ]),
      startingCapital: z.number().min(100).max(1_000_000).default(1000),
      riskPerTradePct: z.number().min(0.1).max(5).default(1.0),
      monthlyDeposit: z.number().min(0).max(100_000).default(0),
      monthlyWithdrawal: z.number().min(0).max(100_000).default(0),
      horizonMonths: z.number().int().min(1).max(120).default(24),
      ruinThresholdPct: z.number().min(10).max(95).default(50),
      iterations: z.number().int().min(100).max(3000).default(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid compounding request', details: parsed.error.issues });

    const p = parsed.data;
    const inst = listInstruments().find((i) => i.symbol === p.symbol.toUpperCase());
    if (!inst) return res.status(404).json({ error: `Unknown instrument: ${p.symbol}` });

    try {
      const ds = await ensureRealDataset(inst.symbol, p.timeframe, false);
      if (ds.isSynthetic) return res.status(422).json({ error: 'Synthetic datasets are disallowed in compounding analysis.' });
      const bars = getDatasetBars(ds.id);
      const bt = runBacktest(
        bars,
        inst,
        {
          datasetId: ds.id,
          symbol: inst.symbol,
          timeframe: p.timeframe,
          strategyId: p.strategyId,
          initialBalance: 100000,
          riskPerTradePct: 1.0,
          maxLeverage: 30,
          spreadPips: inst.typicalSpreadPips,
          commissionPerLot: inst.commissionPerLot,
          slippagePips: 0.2,
          swapLongPerLot: inst.swapLongPerLot,
          swapShortPerLot: inst.swapShortPerLot,
          stopLossAtrMult: 1.5,
          takeProfitAtrMult: 2.5,
        },
        ds.version,
        ds.status,
        false
      );
      const spanMonths = Math.max(0.5, (bars[bars.length - 1].timestamp - bars[0].timestamp) / (30.4375 * 86400));
      const tradesPerMonth = Math.max(1, Math.round(bt.trades.length / spanMonths));
      const rMultiples = extractTradeRMultiples(bt.trades, 100000, 1.0);
      const simulation = runCompoundingSimulation(rMultiples, {
        startingCapital: p.startingCapital,
        riskPerTradePct: p.riskPerTradePct,
        monthlyDeposit: p.monthlyDeposit,
        monthlyWithdrawal: p.monthlyWithdrawal,
        horizonMonths: p.horizonMonths,
        tradesPerMonth,
        ruinThresholdPct: p.ruinThresholdPct,
        iterations: p.iterations,
        seed: 42,
      });
      res.json({
        symbol: inst.symbol,
        timeframe: p.timeframe,
        strategyId: p.strategyId,
        datasetVersion: ds.version,
        dataStatus: ds.status,
        sourceBars: bars.length,
        sourceTrades: bt.trades.length,
        sourceReturnPct: bt.metrics.returnPct,
        sourceProfitFactor: bt.metrics.profitFactor,
        sourceMaxDdPct: bt.metrics.maxEquityDrawdownPct,
        tradesPerMonthObserved: tradesPerMonth,
        simulation,
        requiredCapitalTable: buildRequiredCapitalTable([5000, 10000], [1, 2, 3, 5, 10, 20, 50]),
        disclaimer:
          'Bootstrap resampling over real historical closed-trade R-multiples only. Past historical trades do NOT guarantee future returns. Aspirational income targets ($5,000/$10,000/mo) are NOT promised outcomes.',
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Compounding analysis failed' });
    }
  });

  // ── Paper Trading (Strictly Isolated — Real Prices, Zero Live Orders) ──
  app.get('/api/paper/state', (_req, res) => {
    const snap = getPaperAccountSnapshot();
    const history = listPaperTradeHistory(100);
    res.json({ ...snap, history });
  });

  app.post('/api/paper/order', async (req, res) => {
    const parsed = PaperOrderSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid paper order', details: parsed.error.issues });
    const symbol = parsed.data.symbol.toUpperCase();
    try {
      const ds = await ensureRealDataset(symbol, 'H1', false);
      const bars = getDatasetBars(ds.id);
      const latest = bars[bars.length - 1];
      if (!latest) return res.status(404).json({ error: 'No real market bars available for paper execution.' });
      const dataAgeSeconds = Math.max(0, Math.floor(Date.now() / 1000) - latest.timestamp);
      const outcome = placePaperOrder({
        symbol,
        direction: parsed.data.direction,
        referencePrice: latest.close,
        spreadPips: latest.spreadPips,
        slippagePips: parsed.data.slippagePips,
        stopLoss: parsed.data.stopLoss,
        takeProfit: parsed.data.takeProfit,
        requestedLots: parsed.data.requestedLots,
        strategyId: parsed.data.strategyId,
        isSyntheticPrice: false,
        dataAgeSeconds,
        isMartingaleAttempt: parsed.data.isMartingaleAttempt,
      });
      res.status(outcome.ok ? 200 : 422).json({ ...outcome, dataAgeSeconds, dataStatus: ds.status });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Paper order failed' });
    }
  });

  // ── Session Analytics & Instrument Trading Calendars ───────────────────
  app.get('/api/sessions/calendars', (_req, res) => {
    const now = new Date();
    const instruments = listInstruments().filter((i) => i.enabled);
    const items = instruments.map((inst) => evaluateInstrumentAvailability(inst.symbol, inst.assetClass, now));
    // Include reference schedules clearly separated from Spot FX
    const reference = [
      evaluateInstrumentAvailability('XAUUSD_SPOT_REF', 'METAL', now, 'SPOT_XAUUSD_BROKER'),
      evaluateInstrumentAvailability('US_EQUITIES_REF', 'OTHER', now, 'US_EQUITIES'),
    ];
    res.json({ generatedAtUtc: now.toISOString(), instruments: items, reference });
  });

  app.get('/api/sessions/analytics/:symbol/:timeframe', async (req, res) => {
    const sym = String(req.params.symbol).toUpperCase();
    const tf = String(req.params.timeframe).toUpperCase() as Timeframe;
    if (!TIMEFRAMES.includes(tf)) return res.status(400).json({ error: 'Invalid timeframe' });
    const inst = listInstruments().find((i) => i.symbol === sym);
    if (!inst) return res.status(404).json({ error: `Unknown instrument: ${sym}` });
    const strategyParam = String(req.query.strategyId ?? 'trend_following') as StrategyId;
    const strategyId = STRATEGIES.includes(strategyParam) ? strategyParam : 'trend_following';
    try {
      const ds = await ensureRealDataset(sym, tf, false);
      if (ds.isSynthetic) return res.status(422).json({ error: 'Synthetic datasets are disallowed in session analytics.' });
      const bars = getDatasetBars(ds.id);
      const report = computeSessionAnalytics(bars, inst, ds, strategyId);
      res.json(report);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Session analytics failed' });
    }
  });

  app.post('/api/paper/close/:id', async (req, res) => {
    const id = String(req.params.id);
    const snap = getPaperAccountSnapshot();
    const pos = snap.positions.find((p) => p.id === id);
    if (!pos) return res.status(404).json({ error: 'Position not found' });
    try {
      const ds = await ensureRealDataset(pos.symbol, 'H1', false);
      const latest = getDatasetBars(ds.id).slice(-1)[0];
      const closed = closePaperPosition(id, latest?.close ?? pos.currentPrice, latest?.spreadPips ?? 1.0, 0.2, 'MANUAL_CLOSE');
      res.json({ ok: true, closed });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to close position' });
    }
  });

  app.post('/api/paper/reset', (req, res) => {
    const bal = Math.min(10_000_000, Math.max(1000, Number(req.body?.initialBalance ?? 100000) || 100000));
    const account = resetPaperAccount(bal);
    res.json({ ok: true, account });
  });

  // ── Phase 9: Immutable Scalping Forward Signal Engine (Paper Only) ─────
  app.get('/api/scalping/signals', (req, res) => {
    const limit = Math.min(200, Math.max(5, Number(req.query.limit ?? 50) || 50));
    res.json({
      liveBrokerExecutionEnabled: false,
      strategies: SCALPING_STRATEGIES.map((s) => ({
        id: s.id,
        name: s.name,
        requiresRealVolume: s.requiresRealVolume,
        summary: s.summary,
      })),
      signals: listScalpingSignals(limit),
    });
  });

  app.post('/api/scalping/signals/evaluate', async (req, res) => {
    const schema = z.object({
      symbol: z.string().min(3).max(12),
      timeframe: z.enum(['M1', 'M5', 'M15', 'M30', 'H1']).default('M5'),
      strategyId: z.enum([
        'A_london_orb',
        'B_ny_momentum',
        'C_trend_pullback',
        'D_liquidity_sweep',
        'E_vol_contraction',
        'F_vwap_reversion',
        'G_mtf_confirm',
        'H_session_adaptive',
        'I_no_trade',
      ]).default('H_session_adaptive'),
      riskPerTradePct: z.number().min(0.1).max(2.0).default(0.5),
      logSignal: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid scalping signal request', details: parsed.error.issues });

    const symbol = parsed.data.symbol.toUpperCase();
    const timeframe = parsed.data.timeframe;
    const strategyId = parsed.data.strategyId as ScalpingStrategyId;
    const inst = listInstruments().find((i) => i.symbol === symbol);
    if (!inst) return res.status(404).json({ error: `Unknown instrument: ${symbol}` });

    try {
      const ds = await ensureRealDataset(symbol, timeframe, false);
      if (ds.isSynthetic) return res.status(422).json({ error: 'Synthetic datasets are disallowed in scalping signal engine.' });
      const bars = getDatasetBars(ds.id);
      if (bars.length < 30) return res.status(422).json({ error: 'Insufficient real bars returned for signal evaluation.' });

      const paper = getPaperAccountSnapshot();
      const risk = getRiskConfig();
      const effRiskPct = Math.min(risk.riskPerTradePct, parsed.data.riskPerTradePct);
      const evalRes = evaluateLiveScalpingSignal(
        bars,
        inst,
        timeframe,
        strategyId,
        paper.account.balance,
        effRiskPct,
        paper.account.dailyPnl,
        paper.account.totalDrawdownPct
      );

      let modelConfidence: number | null = null;
      let modelCalibrationStatus = 'UNAVAILABLE';
      try {
        const pred = runPredictionEngine(bars.slice(-500), symbol, timeframe, ds.id, ds.version, ds.status, false);
        const taskA = pred.tasks.find((t) => t.taskId === 'TASK_A');
        modelConfidence =
          taskA && taskA.bullishProb !== null && taskA.bearishProb !== null
            ? Number((Math.max(taskA.bullishProb, taskA.bearishProb) * 100).toFixed(1))
            : null;
        modelCalibrationStatus = pred.calibration.status;
      } catch {
        modelCalibrationStatus = 'INSUFFICIENT VALIDATION';
      }

      const record = {
        id: `sig_${crypto.randomBytes(6).toString('hex')}`,
        createdAt: new Date().toISOString(),
        barTimestamp: evalRes.barTimestamp,
        symbol,
        timeframe,
        strategyId,
        dataStatus: ds.status,
        sessionBucket: evalRes.sessionBucket,
        regime: evalRes.regime,
        signal: evalRes.signal,
        entryPrice: evalRes.entryPrice,
        stopLoss: evalRes.stopLoss,
        takeProfit: evalRes.takeProfit,
        estimatedSpreadPips: evalRes.estimatedSpreadPips,
        estimatedCostUsd: evalRes.estimatedCostUsd,
        modelConfidence,
        modelCalibrationStatus,
        riskAmountUsd: evalRes.riskAmountUsd,
        computedLots: evalRes.computedLots,
        rejectionReason: evalRes.rejectionReason,
        dailyPnlAtSignal: Number(paper.account.dailyPnl.toFixed(2)),
        drawdownPctAtSignal: Number(paper.account.totalDrawdownPct.toFixed(2)),
        noTradeStatus: evalRes.signal === 'NO_TRADE',
        liveExecutionEnabled: false as const,
      };

      if (parsed.data.logSignal) {
        insertScalpingSignal(record);
      }

      res.json({
        ok: true,
        signal: record,
        dataNotice:
          'Exploratory candle-based signal using real Yahoo/CSV OHLC bars (not broker bid/ask tick execution). Live broker execution is disabled.',
      });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to evaluate scalping signal' });
    }
  });

  // ── FOREX EMPIRE 3.1: Broker Tick Provenance, Execution Audit & Demo Fills ─
  app.get('/api/data/provenance', (_req, res) => {
    const tickDatasets = listTickDatasets();
    const ohlcDatasets = listDatasets().filter((d) => !d.isSynthetic).map((d) => ({
      ...d,
      validationGrade: d.sourceType === 'CSV_IMPORT' ? 'BROKER_M1_OHLC' : 'EXPLORATORY_CANDLE_BASED',
      isFuturesProxy: d.symbol === 'XAUUSD' && d.notes.includes('GC=F'),
    }));
    res.json({
      tickDatasets,
      ohlcDatasets,
      contractSpecs: BROKER_CONTRACT_SPECS,
      liveBrokerExecutionEnabled: false,
    });
  });

  app.post('/api/data/import-ticks', (req, res) => {
    const schema = z.object({
      symbol: z.string().min(3).max(20),
      brokerName: z.string().min(1).max(60).default('Imported Broker'),
      sourceFormat: z.enum(['MT5_TICK_CSV', 'DUKASCOPY_TICK_CSV', 'GENERIC_TICK_CSV']).optional(),
      csvText: z.string().min(30).max(20_000_000),
      aggregateTimeframe: z.enum(['M1', 'M5']).default('M1'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid tick CSV payload', details: parsed.error.issues });
    try {
      const { report, ticks } = parseBrokerTickCsv(
        parsed.data.csvText,
        parsed.data.symbol,
        parsed.data.brokerName,
        parsed.data.sourceFormat
      );
      saveTickDataset(report, ticks);

      // Also aggregate into real variable-spread OHLC bars when enough ticks exist
      let aggregatedDataset: DatasetMeta | null = null;
      const tf = parsed.data.aggregateTimeframe;
      const aggBars = aggregateTicksToBars(ticks, tf, report.contractSpec.digits);
      if (aggBars.length >= 30) {
        const digest = computeBarProvenanceDigest(aggBars);
        aggregatedDataset = {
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
          notes: `Aggregated from ${report.tickCount} REAL ${report.sourceFormat} ticks (${report.brokerName}). Variable observed mean spread: ${report.spreadMeanPips}p (p95: ${report.spreadP95Pips}p). Validation grade: ${report.validationGrade}.`,
        };
        saveDataset(aggregatedDataset, aggBars);
      }
      res.json({ ok: true, report, aggregatedDataset, aggregatedBarsCount: aggBars.length });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Tick CSV import failed' });
    }
  });

  app.post('/api/execution/verify', (_req, res) => {
    const audit = runExecutionAuditChecks();
    res.json({ ok: audit.failed === 0, executedAtUtc: new Date().toISOString(), ...audit });
  });

  app.get('/api/adapters/demo-status', (_req, res) => {
    res.json({
      liveBrokerExecutionEnabled: false,
      adapters: [
        {
          id: 'mt5_tick_csv',
          name: 'MetaTrader 5 Historical / Demo CSV Bridge',
          mode: 'READ_ONLY_IMPORT',
          status: 'READY_FOR_FILE_IMPORT',
          note: 'Export ticks from MT5 Symbols -> Ticks -> Export Ticks (.csv/.tsv) and upload in Data Management.',
        },
        {
          id: 'dukascopy_bi5_local',
          name: 'Dukascopy Historical Tick CLI (scripts/import-dukascopy-or-mt5.ts)',
          mode: 'LOCAL_CLI',
          status: 'EXTERNAL_HOST_TIMEOUT_IN_CONTAINER',
          note: 'datafeed.dukascopy.com timed out from this cloud container; run locally to import >=12m bid/ask ticks.',
        },
        {
          id: 'yahoo_public_ohlc',
          name: 'Yahoo Finance Public OHLC Feed',
          mode: 'READ_ONLY_LIVE_POLL',
          status: 'CONNECTED_EXPLORATORY',
          note: 'Real FX =X & COMEX GC=F OHLC only (no bid/ask spread or Spot XAUUSD). NOT execution-grade.',
        },
      ],
    });
  });

  app.get('/api/scalping/forward-stats', (_req, res) => {
    const signals = listScalpingSignals(200);
    const fills = listForwardSignalFills(200);
    const paper = getPaperAccountSnapshot();
    const rejections: Record<string, number> = {};
    for (const s of signals) {
      if (s.rejectionReason) {
        const key = s.rejectionReason.slice(0, 60);
        rejections[key] = (rejections[key] ?? 0) + 1;
      }
    }
    const filledOnly = fills.filter((f) => f.fillStatus !== 'REJECTED');
    const avgLatencyMs = filledOnly.length > 0 ? Number((filledOnly.reduce((a, b) => a + b.latencyMs, 0) / filledOnly.length).toFixed(1)) : 0;
    const avgSlippagePips = filledOnly.length > 0 ? Number((filledOnly.reduce((a, b) => a + b.slippagePips, 0) / filledOnly.length).toFixed(3)) : 0;
    const avgSpreadPips = filledOnly.length > 0 ? Number((filledOnly.reduce((a, b) => a + b.actualSpreadPips, 0) / filledOnly.length).toFixed(3)) : 0;
    const totalRealizedPnlUsd = Number(fills.reduce((a, b) => a + (b.realizedPnlUsd ?? 0), 0).toFixed(2));
    res.json({
      liveBrokerExecutionEnabled: false,
      totalSignalsLogged: signals.length,
      activeSignalsCount: signals.filter((s) => s.signal !== 'NO_TRADE').length,
      noTradeSignalsCount: signals.filter((s) => s.signal === 'NO_TRADE').length,
      totalFillsRecorded: fills.length,
      avgLatencyMs,
      avgSlippagePips,
      avgSpreadPips,
      totalRealizedPnlUsd,
      dailyPnlUsd: Number(paper.account.dailyPnl.toFixed(2)),
      totalDrawdownPct: Number(paper.account.totalDrawdownPct.toFixed(2)),
      rejections,
      recentFills: fills.slice(0, 30),
    });
  });

  app.post('/api/scalping/fills/record', (req, res) => {
    const schema = z.object({
      signalId: z.string().min(3).max(60),
      brokerSource: z.string().min(2).max(60).default('MT5 Demo Manual Log'),
      symbol: z.string().min(3).max(20),
      direction: z.enum(['LONG', 'SHORT']),
      signalPrice: z.number().positive(),
      fillPrice: z.number().positive(),
      actualSpreadPips: z.number().min(0).max(100),
      latencyMs: z.number().int().min(0).max(60000).default(150),
      requestedLots: z.number().positive().max(100),
      filledLots: z.number().min(0).max(100),
      fillStatus: z.enum(['FILLED', 'PARTIAL', 'REJECTED']).default('FILLED'),
      rejectionReason: z.string().max(120).nullable().optional(),
      realizedPnlUsd: z.number().nullable().optional(),
      signalTimestampMs: z.number().int().positive().optional(),
      fillTimestampMs: z.number().int().positive().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid forward fill payload', details: parsed.error.issues });

    const p = parsed.data;
    const mapped = mapBrokerSymbol(p.symbol);
    const dirSign = p.direction === 'LONG' ? 1 : -1;
    const slippagePips = Number((((p.fillPrice - p.signalPrice) * dirSign) / mapped.spec.pipSize).toFixed(3));
    const sigTs = p.signalTimestampMs ?? Date.now() - p.latencyMs;
    const fillTs = p.fillTimestampMs ?? Date.now();
    const record = {
      id: `fill_${crypto.randomBytes(6).toString('hex')}`,
      signalId: p.signalId,
      recordedAt: new Date().toISOString(),
      brokerSource: p.brokerSource,
      symbol: mapped.canonicalSymbol,
      direction: p.direction,
      signalTimestampMs: sigTs,
      fillTimestampMs: fillTs,
      latencyMs: Math.max(0, fillTs - sigTs),
      signalPrice: p.signalPrice,
      fillPrice: p.fillPrice,
      slippagePips,
      actualSpreadPips: p.actualSpreadPips,
      requestedLots: p.requestedLots,
      filledLots: p.filledLots,
      fillStatus: p.fillStatus,
      rejectionReason: p.rejectionReason ?? null,
      realizedPnlUsd: p.realizedPnlUsd ?? null,
      liveExecutionEnabled: false as const,
    };
    insertForwardSignalFill(record);
    res.json({ ok: true, fill: record });
  });

  // ── Risk Management ────────────────────────────────────────────────────
  app.get('/api/risk', (_req, res) => {
    res.json(getRiskConfig());
  });

  app.put('/api/risk', (req, res) => {
    const parsed = RiskUpdateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid risk settings', details: parsed.error.issues });
    const saved = saveRiskConfig({
      ...parsed.data,
      prohibitMartingale: true,
      prohibitUnboundedGrid: true,
      prohibitLotDoublingAfterLoss: true,
    });
    res.json({ ok: true, risk: saved });
  });

  // ── Independent Audit System ───────────────────────────────────────────
  app.post('/api/audit/run', (_req, res) => {
    const report = executeIndependentAudit();
    res.json(report);
  });

  app.get('/api/audit/reports', (_req, res) => {
    res.json(listAuditReports(20));
  });

  // ── Database Backup ────────────────────────────────────────────────────
  app.post('/api/database/backup', (_req, res) => {
    try {
      const info = createDatabaseBackup();
      res.json({ ok: true, ...info });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Backup failed' });
    }
  });

  // ── Export Complete ZIP Archive (FOREX-EMPIRE-COMPLETE.zip) ────────────
  app.get('/api/export/zip', async (_req, res) => {
    try {
      const audits = listAuditReports(1);
      const latest = audits[0] ?? executeIndependentAudit();
      const buf = await buildProjectZipBuffer(latest);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="FOREX-EMPIRE-COMPLETE.zip"');
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'ZIP export failed' });
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[FOREX EMPIRE] Server error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`[FOREX EMPIRE] Real-data terminal server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
