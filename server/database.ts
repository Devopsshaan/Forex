import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BacktestResult,
  DatasetMeta,
  InstrumentConfig,
  OHLCBar,
  PaperAccount,
  PaperPosition,
  PaperTradeHistoryItem,
  PredictionLogEntry,
  RiskConfig,
  AuditReport,
} from '../src/shared/types.ts';
import type { NormalizedTick, TickQualityReport } from './tickData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'forex_empire.sqlite');
const BACKUP_DIR = path.resolve(DATA_DIR, 'backups');

export const DEFAULT_INSTRUMENTS: InstrumentConfig[] = [
  {
    symbol: 'EURUSD',
    displayName: 'EUR / USD',
    assetClass: 'FOREX',
    baseCurrency: 'EUR',
    quoteCurrency: 'USD',
    pipSize: 0.0001,
    digits: 5,
    contractSize: 100000,
    typicalSpreadPips: 0.8,
    commissionPerLot: 7.0,
    swapLongPerLot: -6.2,
    swapShortPerLot: 1.8,
    enabled: true,
    correlationGroup: 'USD_QUOTE',
  },
  {
    symbol: 'GBPUSD',
    displayName: 'GBP / USD',
    assetClass: 'FOREX',
    baseCurrency: 'GBP',
    quoteCurrency: 'USD',
    pipSize: 0.0001,
    digits: 5,
    contractSize: 100000,
    typicalSpreadPips: 1.1,
    commissionPerLot: 7.0,
    swapLongPerLot: -3.5,
    swapShortPerLot: -1.1,
    enabled: true,
    correlationGroup: 'USD_QUOTE',
  },
  {
    symbol: 'USDJPY',
    displayName: 'USD / JPY',
    assetClass: 'FOREX',
    baseCurrency: 'USD',
    quoteCurrency: 'JPY',
    pipSize: 0.01,
    digits: 3,
    contractSize: 100000,
    typicalSpreadPips: 0.9,
    commissionPerLot: 7.0,
    swapLongPerLot: 8.4,
    swapShortPerLot: -15.2,
    enabled: true,
    correlationGroup: 'USD_BASE',
  },
  {
    symbol: 'AUDUSD',
    displayName: 'AUD / USD',
    assetClass: 'FOREX',
    baseCurrency: 'AUD',
    quoteCurrency: 'USD',
    pipSize: 0.0001,
    digits: 5,
    contractSize: 100000,
    typicalSpreadPips: 1.2,
    commissionPerLot: 7.0,
    swapLongPerLot: -2.1,
    swapShortPerLot: -0.9,
    enabled: true,
    correlationGroup: 'USD_QUOTE',
  },
  {
    symbol: 'USDCAD',
    displayName: 'USD / CAD',
    assetClass: 'FOREX',
    baseCurrency: 'USD',
    quoteCurrency: 'CAD',
    pipSize: 0.0001,
    digits: 5,
    contractSize: 100000,
    typicalSpreadPips: 1.3,
    commissionPerLot: 7.0,
    swapLongPerLot: 1.5,
    swapShortPerLot: -5.4,
    enabled: true,
    correlationGroup: 'USD_BASE',
  },
  {
    symbol: 'USDCHF',
    displayName: 'USD / CHF',
    assetClass: 'FOREX',
    baseCurrency: 'USD',
    quoteCurrency: 'CHF',
    pipSize: 0.0001,
    digits: 5,
    contractSize: 100000,
    typicalSpreadPips: 1.2,
    commissionPerLot: 7.0,
    swapLongPerLot: 5.8,
    swapShortPerLot: -10.6,
    enabled: true,
    correlationGroup: 'USD_BASE',
  },
  {
    symbol: 'NZDUSD',
    displayName: 'NZD / USD',
    assetClass: 'FOREX',
    baseCurrency: 'NZD',
    quoteCurrency: 'USD',
    pipSize: 0.0001,
    digits: 5,
    contractSize: 100000,
    typicalSpreadPips: 1.5,
    commissionPerLot: 7.0,
    swapLongPerLot: -0.8,
    swapShortPerLot: -2.6,
    enabled: true,
    correlationGroup: 'USD_QUOTE',
  },
  {
    symbol: 'XAUUSD',
    displayName: 'XAU / USD (Gold)',
    assetClass: 'METAL',
    baseCurrency: 'XAU',
    quoteCurrency: 'USD',
    pipSize: 0.1,
    digits: 2,
    contractSize: 100,
    typicalSpreadPips: 2.2,
    commissionPerLot: 7.0,
    swapLongPerLot: -18.5,
    swapShortPerLot: 4.2,
    enabled: true,
    correlationGroup: 'GOLD_USD',
  },
];

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  riskPerTradePct: 1.0,
  maxDailyLossPct: 3.0,
  maxTotalDrawdownPct: 10.0,
  maxExposureLots: 5.0,
  maxCorrelatedPositions: 2,
  maxLeverage: 30,
  maxSpreadPipsForex: 3.0,
  maxSpreadPipsGold: 6.0,
  newsBlackoutEnabled: false,
  newsBlackoutWindowsUtc: [],
  staleDataMaxAgeSec: 300,
  emergencyShutdown: false,
  prohibitMartingale: true,
  prohibitUnboundedGrid: true,
  prohibitLotDoublingAfterLoss: true,
};

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  dbInstance = db;
  return db;
}

export function getDbPath(): string {
  return DB_PATH;
}

function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS instruments (
      symbol TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      asset_class TEXT NOT NULL,
      base_currency TEXT NOT NULL,
      quote_currency TEXT NOT NULL,
      pip_size REAL NOT NULL,
      digits INTEGER NOT NULL,
      contract_size REAL NOT NULL,
      typical_spread_pips REAL NOT NULL,
      commission_per_lot REAL NOT NULL,
      swap_long_per_lot REAL NOT NULL,
      swap_short_per_lot REAL NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      correlation_group TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS datasets (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      source_type TEXT NOT NULL,
      status TEXT NOT NULL,
      version TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      first_timestamp INTEGER NOT NULL,
      last_timestamp INTEGER NOT NULL,
      imported_at TEXT NOT NULL,
      missing_bars_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      invalid_ohlc_count INTEGER NOT NULL DEFAULT 0,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      sha256 TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS market_bars (
      dataset_id TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      tick_volume REAL NOT NULL,
      spread_pips REAL NOT NULL,
      PRIMARY KEY (dataset_id, timestamp),
      FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS prediction_logs (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      input_bar_timestamp INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      model_version TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      dataset_version TEXT NOT NULL,
      is_synthetic INTEGER NOT NULL DEFAULT 0,
      horizon_bars INTEGER NOT NULL,
      bullish_prob REAL NOT NULL,
      bearish_prob REAL NOT NULL,
      expected_low REAL NOT NULL,
      expected_high REAL NOT NULL,
      expected_volatility_atr REAL NOT NULL,
      regime TEXT NOT NULL,
      net_pressure REAL NOT NULL,
      model_agreement REAL NOT NULL,
      gate_state TEXT NOT NULL,
      eventual_close REAL,
      eventual_outcome TEXT NOT NULL DEFAULT 'PENDING',
      prediction_error REAL,
      brier_contribution REAL,
      resolved_at TEXT
    );

    -- Enforce immutability of recorded prediction probabilities and inputs
    CREATE TRIGGER IF NOT EXISTS prevent_prediction_prob_overwrite
    BEFORE UPDATE ON prediction_logs
    WHEN OLD.bullish_prob != NEW.bullish_prob
      OR OLD.bearish_prob != NEW.bearish_prob
      OR OLD.model_version != NEW.model_version
      OR OLD.input_bar_timestamp != NEW.input_bar_timestamp
      OR OLD.dataset_version != NEW.dataset_version
    BEGIN
      SELECT RAISE(ABORT, 'Prediction log inputs and probabilities are immutable once recorded');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_prediction_delete
    BEFORE DELETE ON prediction_logs
    BEGIN
      SELECT RAISE(ABORT, 'Historical prediction logs cannot be deleted');
    END;

    CREATE TABLE IF NOT EXISTS backtest_runs (
      run_id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      strategy_id TEXT NOT NULL,
      dataset_id TEXT NOT NULL,
      is_synthetic INTEGER NOT NULL,
      reproducibility_hash TEXT NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS risk_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      config_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paper_account (
      id TEXT PRIMARY KEY,
      initial_balance REAL NOT NULL,
      balance REAL NOT NULL,
      equity REAL NOT NULL,
      daily_start_balance REAL NOT NULL,
      peak_balance REAL NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paper_positions (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      direction TEXT NOT NULL,
      lots REAL NOT NULL,
      entry_price REAL NOT NULL,
      current_price REAL NOT NULL,
      stop_loss REAL NOT NULL,
      take_profit REAL NOT NULL,
      strategy_id TEXT NOT NULL,
      opened_at TEXT NOT NULL,
      floating_pnl REAL NOT NULL,
      spread_cost REAL NOT NULL,
      commission_cost REAL NOT NULL,
      slippage_cost REAL NOT NULL,
      is_synthetic_price INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS paper_trade_history (
      id TEXT PRIMARY KEY,
      symbol TEXT NOT NULL,
      direction TEXT NOT NULL,
      lots REAL NOT NULL,
      entry_price REAL NOT NULL,
      exit_price REAL NOT NULL,
      stop_loss REAL NOT NULL,
      take_profit REAL NOT NULL,
      strategy_id TEXT NOT NULL,
      opened_at TEXT NOT NULL,
      closed_at TEXT NOT NULL,
      gross_pnl REAL NOT NULL,
      spread_cost REAL NOT NULL,
      commission_cost REAL NOT NULL,
      slippage_cost REAL NOT NULL,
      net_pnl REAL NOT NULL,
      exit_reason TEXT NOT NULL,
      is_synthetic_price INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS audit_reports (
      run_id TEXT PRIMARY KEY,
      executed_at TEXT NOT NULL,
      passed_checks INTEGER NOT NULL,
      failed_checks INTEGER NOT NULL,
      payload_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scalping_signals (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      bar_timestamp INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      timeframe TEXT NOT NULL,
      strategy_id TEXT NOT NULL,
      data_status TEXT NOT NULL,
      session_bucket TEXT NOT NULL,
      regime TEXT NOT NULL,
      signal TEXT NOT NULL,
      entry_price REAL NOT NULL,
      stop_loss REAL,
      take_profit REAL,
      estimated_spread_pips REAL NOT NULL,
      estimated_cost_usd REAL NOT NULL,
      model_confidence REAL,
      model_calibration_status TEXT NOT NULL,
      risk_amount_usd REAL NOT NULL,
      computed_lots REAL NOT NULL,
      rejection_reason TEXT,
      daily_pnl_at_signal REAL NOT NULL,
      drawdown_pct_at_signal REAL NOT NULL,
      no_trade_status INTEGER NOT NULL,
      live_execution_enabled INTEGER NOT NULL DEFAULT 0
    );

    CREATE TRIGGER IF NOT EXISTS prevent_scalping_signal_update
    BEFORE UPDATE ON scalping_signals
    BEGIN
      SELECT RAISE(ABORT, 'Logged scalping signals are immutable once recorded');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_scalping_signal_delete
    BEFORE DELETE ON scalping_signals
    BEGIN
      SELECT RAISE(ABORT, 'Logged scalping signals cannot be deleted');
    END;

    CREATE TABLE IF NOT EXISTS tick_datasets (
      dataset_id TEXT PRIMARY KEY,
      raw_symbol TEXT NOT NULL,
      canonical_symbol TEXT NOT NULL,
      broker_name TEXT NOT NULL,
      source_format TEXT NOT NULL,
      instrument_type TEXT NOT NULL,
      validation_grade TEXT NOT NULL,
      tick_count INTEGER NOT NULL,
      first_timestamp_ms INTEGER NOT NULL,
      last_timestamp_ms INTEGER NOT NULL,
      active_trading_days INTEGER NOT NULL,
      span_days REAL NOT NULL,
      duplicates_removed INTEGER NOT NULL,
      invalid_quotes_skipped INTEGER NOT NULL,
      inverted_spread_skipped INTEGER NOT NULL,
      outlier_ticks_flagged INTEGER NOT NULL,
      weekend_gaps_skipped INTEGER NOT NULL,
      suspicious_intraday_gaps INTEGER NOT NULL,
      spread_min_pips REAL NOT NULL,
      spread_median_pips REAL NOT NULL,
      spread_mean_pips REAL NOT NULL,
      spread_p95_pips REAL NOT NULL,
      spread_max_pips REAL NOT NULL,
      has_real_volume INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      imported_at TEXT NOT NULL,
      report_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tick_records (
      dataset_id TEXT NOT NULL,
      timestamp_ms INTEGER NOT NULL,
      bid REAL NOT NULL,
      ask REAL NOT NULL,
      bid_volume REAL NOT NULL,
      ask_volume REAL NOT NULL,
      spread_pips REAL NOT NULL,
      FOREIGN KEY (dataset_id) REFERENCES tick_datasets(dataset_id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_tick_records_ds_ts ON tick_records(dataset_id, timestamp_ms);

    CREATE TABLE IF NOT EXISTS forward_signal_fills (
      id TEXT PRIMARY KEY,
      signal_id TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      broker_source TEXT NOT NULL,
      symbol TEXT NOT NULL,
      direction TEXT NOT NULL,
      signal_timestamp_ms INTEGER NOT NULL,
      fill_timestamp_ms INTEGER NOT NULL,
      latency_ms INTEGER NOT NULL,
      signal_price REAL NOT NULL,
      fill_price REAL NOT NULL,
      slippage_pips REAL NOT NULL,
      actual_spread_pips REAL NOT NULL,
      requested_lots REAL NOT NULL,
      filled_lots REAL NOT NULL,
      fill_status TEXT NOT NULL,
      rejection_reason TEXT,
      realized_pnl_usd REAL,
      live_execution_enabled INTEGER NOT NULL DEFAULT 0
    );

    CREATE TRIGGER IF NOT EXISTS prevent_forward_fill_update
    BEFORE UPDATE ON forward_signal_fills
    BEGIN
      SELECT RAISE(ABORT, 'Forward signal-vs-fill audit records are immutable');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_forward_fill_delete
    BEFORE DELETE ON forward_signal_fills
    BEGIN
      SELECT RAISE(ABORT, 'Forward signal-vs-fill audit records cannot be deleted');
    END;
  `);

  // Record migration v1
  const existing = db.prepare('SELECT version FROM schema_migrations WHERE version = 1').get();
  if (!existing) {
    db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
      1,
      'initial_institutional_schema',
      new Date().toISOString()
    );
  }

  // Seed default instruments if empty
  const instCount = db.prepare('SELECT COUNT(*) as cnt FROM instruments').get() as { cnt: number };
  if (instCount.cnt === 0) {
    const insertInst = db.prepare(`
      INSERT INTO instruments (
        symbol, display_name, asset_class, base_currency, quote_currency,
        pip_size, digits, contract_size, typical_spread_pips,
        commission_per_lot, swap_long_per_lot, swap_short_per_lot, enabled, correlation_group
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const inst of DEFAULT_INSTRUMENTS) {
      insertInst.run(
        inst.symbol,
        inst.displayName,
        inst.assetClass,
        inst.baseCurrency,
        inst.quoteCurrency,
        inst.pipSize,
        inst.digits,
        inst.contractSize,
        inst.typicalSpreadPips,
        inst.commissionPerLot,
        inst.swapLongPerLot,
        inst.swapShortPerLot,
        inst.enabled ? 1 : 0,
        inst.correlationGroup
      );
    }
  }

  // Seed default risk config if missing
  const riskRow = db.prepare('SELECT id FROM risk_config WHERE id = 1').get();
  if (!riskRow) {
    db.prepare('INSERT INTO risk_config (id, config_json, updated_at) VALUES (1, ?, ?)').run(
      JSON.stringify(DEFAULT_RISK_CONFIG),
      new Date().toISOString()
    );
  }

  // Seed default paper account if missing
  const paperRow = db.prepare('SELECT id FROM paper_account WHERE id = ?').get('paper-default');
  if (!paperRow) {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO paper_account (id, initial_balance, balance, equity, daily_start_balance, peak_balance, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('paper-default', 100000, 100000, 100000, 100000, 100000, now);
  }
}

export function listInstruments(): InstrumentConfig[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM instruments ORDER BY asset_class DESC, symbol ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    symbol: String(r.symbol),
    displayName: String(r.display_name),
    assetClass: r.asset_class as InstrumentConfig['assetClass'],
    baseCurrency: String(r.base_currency),
    quoteCurrency: String(r.quote_currency),
    pipSize: Number(r.pip_size),
    digits: Number(r.digits),
    contractSize: Number(r.contract_size),
    typicalSpreadPips: Number(r.typical_spread_pips),
    commissionPerLot: Number(r.commission_per_lot),
    swapLongPerLot: Number(r.swap_long_per_lot),
    swapShortPerLot: Number(r.swap_short_per_lot),
    enabled: Boolean(r.enabled),
    correlationGroup: String(r.correlation_group),
  }));
}

export function upsertInstrument(inst: InstrumentConfig): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO instruments (
      symbol, display_name, asset_class, base_currency, quote_currency,
      pip_size, digits, contract_size, typical_spread_pips,
      commission_per_lot, swap_long_per_lot, swap_short_per_lot, enabled, correlation_group
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(symbol) DO UPDATE SET
      display_name = excluded.display_name,
      asset_class = excluded.asset_class,
      pip_size = excluded.pip_size,
      digits = excluded.digits,
      contract_size = excluded.contract_size,
      typical_spread_pips = excluded.typical_spread_pips,
      commission_per_lot = excluded.commission_per_lot,
      swap_long_per_lot = excluded.swap_long_per_lot,
      swap_short_per_lot = excluded.swap_short_per_lot,
      enabled = excluded.enabled,
      correlation_group = excluded.correlation_group
  `).run(
    inst.symbol.toUpperCase(),
    inst.displayName,
    inst.assetClass,
    inst.baseCurrency.toUpperCase(),
    inst.quoteCurrency.toUpperCase(),
    inst.pipSize,
    inst.digits,
    inst.contractSize,
    inst.typicalSpreadPips,
    inst.commissionPerLot,
    inst.swapLongPerLot,
    inst.swapShortPerLot,
    inst.enabled ? 1 : 0,
    inst.correlationGroup
  );
}

export function saveDataset(meta: DatasetMeta, bars: OHLCBar[]): void {
  const db = getDb();
  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare(`
      INSERT OR REPLACE INTO datasets (
        id, symbol, timeframe, source_type, status, version, row_count,
        first_timestamp, last_timestamp, imported_at, missing_bars_count,
        duplicate_count, invalid_ohlc_count, is_synthetic, sha256, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      meta.id,
      meta.symbol,
      meta.timeframe,
      meta.sourceType,
      meta.status,
      meta.version,
      meta.rowCount,
      meta.firstTimestamp,
      meta.lastTimestamp,
      meta.importedAt,
      meta.missingBarsCount,
      meta.duplicateCount,
      meta.invalidOhlcCount,
      meta.isSynthetic ? 1 : 0,
      meta.sha256,
      meta.notes
    );

    db.prepare('DELETE FROM market_bars WHERE dataset_id = ?').run(meta.id);
    const insertBar = db.prepare(`
      INSERT INTO market_bars (dataset_id, timestamp, open, high, low, close, tick_volume, spread_pips)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const bar of bars) {
      insertBar.run(meta.id, bar.timestamp, bar.open, bar.high, bar.low, bar.close, bar.tickVolume, bar.spreadPips);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listDatasets(): DatasetMeta[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM datasets ORDER BY is_synthetic ASC, imported_at DESC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    symbol: String(r.symbol),
    timeframe: r.timeframe as DatasetMeta['timeframe'],
    sourceType: r.source_type as DatasetMeta['sourceType'],
    status: r.status as DatasetMeta['status'],
    version: String(r.version),
    rowCount: Number(r.row_count),
    firstTimestamp: Number(r.first_timestamp),
    lastTimestamp: Number(r.last_timestamp),
    importedAt: String(r.imported_at),
    missingBarsCount: Number(r.missing_bars_count),
    duplicateCount: Number(r.duplicate_count),
    invalidOhlcCount: Number(r.invalid_ohlc_count),
    isSynthetic: Boolean(r.is_synthetic),
    sha256: String(r.sha256),
    notes: String(r.notes),
  }));
}

export function getDataset(id: string): DatasetMeta | null {
  const db = getDb();
  const r = db.prepare('SELECT * FROM datasets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!r) return null;
  return {
    id: String(r.id),
    symbol: String(r.symbol),
    timeframe: r.timeframe as DatasetMeta['timeframe'],
    sourceType: r.source_type as DatasetMeta['sourceType'],
    status: r.status as DatasetMeta['status'],
    version: String(r.version),
    rowCount: Number(r.row_count),
    firstTimestamp: Number(r.first_timestamp),
    lastTimestamp: Number(r.last_timestamp),
    importedAt: String(r.imported_at),
    missingBarsCount: Number(r.missing_bars_count),
    duplicateCount: Number(r.duplicate_count),
    invalidOhlcCount: Number(r.invalid_ohlc_count),
    isSynthetic: Boolean(r.is_synthetic),
    sha256: String(r.sha256),
    notes: String(r.notes),
  };
}

export function getDatasetBars(datasetId: string, startTimestamp?: number, endTimestamp?: number): OHLCBar[] {
  const db = getDb();
  let query = 'SELECT timestamp, open, high, low, close, tick_volume, spread_pips FROM market_bars WHERE dataset_id = ?';
  const params: Array<string | number> = [datasetId];
  if (typeof startTimestamp === 'number' && Number.isFinite(startTimestamp)) {
    query += ' AND timestamp >= ?';
    params.push(startTimestamp);
  }
  if (typeof endTimestamp === 'number' && Number.isFinite(endTimestamp)) {
    query += ' AND timestamp <= ?';
    params.push(endTimestamp);
  }
  query += ' ORDER BY timestamp ASC';
  const rows = db.prepare(query).all(...params) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    timestamp: Number(r.timestamp),
    open: Number(r.open),
    high: Number(r.high),
    low: Number(r.low),
    close: Number(r.close),
    tickVolume: Number(r.tick_volume),
    spreadPips: Number(r.spread_pips),
  }));
}

export function deleteDataset(datasetId: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM datasets WHERE id = ?').run(datasetId);
  return Number(res.changes) > 0;
}

export function insertPredictionLog(entry: PredictionLogEntry): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO prediction_logs (
      id, created_at, input_bar_timestamp, symbol, timeframe, model_version,
      dataset_id, dataset_version, is_synthetic, horizon_bars, bullish_prob,
      bearish_prob, expected_low, expected_high, expected_volatility_atr,
      regime, net_pressure, model_agreement, gate_state, eventual_close,
      eventual_outcome, prediction_error, brier_contribution, resolved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.id,
    entry.createdAt,
    entry.inputBarTimestamp,
    entry.symbol,
    entry.timeframe,
    entry.modelVersion,
    entry.datasetId,
    entry.datasetVersion,
    entry.isSynthetic ? 1 : 0,
    entry.horizonBars,
    entry.bullishProb,
    entry.bearishProb,
    entry.expectedLow,
    entry.expectedHigh,
    entry.expectedVolatilityAtr,
    entry.regime,
    entry.netPressure,
    entry.modelAgreement,
    entry.gateState,
    entry.eventualClose,
    entry.eventualOutcome,
    entry.predictionError,
    entry.brierContribution,
    entry.resolvedAt
  );
}

export function resolvePredictionOutcome(
  id: string,
  eventualClose: number,
  eventualOutcome: 'UP' | 'DOWN' | 'FLAT',
  predictionError: number,
  brierContribution: number
): void {
  const db = getDb();
  db.prepare(`
    UPDATE prediction_logs
    SET eventual_close = ?, eventual_outcome = ?, prediction_error = ?, brier_contribution = ?, resolved_at = ?
    WHERE id = ? AND eventual_outcome = 'PENDING'
  `).run(eventualClose, eventualOutcome, predictionError, brierContribution, new Date().toISOString(), id);
}

export function listPredictionLogs(limit = 200): PredictionLogEntry[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM prediction_logs ORDER BY created_at DESC LIMIT ?').all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    createdAt: String(r.created_at),
    inputBarTimestamp: Number(r.input_bar_timestamp),
    symbol: String(r.symbol),
    timeframe: r.timeframe as PredictionLogEntry['timeframe'],
    modelVersion: String(r.model_version),
    datasetId: String(r.dataset_id),
    datasetVersion: String(r.dataset_version),
    isSynthetic: Boolean(r.is_synthetic),
    horizonBars: Number(r.horizon_bars),
    bullishProb: Number(r.bullish_prob),
    bearishProb: Number(r.bearish_prob),
    expectedLow: Number(r.expected_low),
    expectedHigh: Number(r.expected_high),
    expectedVolatilityAtr: Number(r.expected_volatility_atr),
    regime: r.regime as PredictionLogEntry['regime'],
    netPressure: Number(r.net_pressure),
    modelAgreement: Number(r.model_agreement),
    gateState: r.gate_state as PredictionLogEntry['gateState'],
    eventualClose: r.eventual_close === null ? null : Number(r.eventual_close),
    eventualOutcome: r.eventual_outcome as PredictionLogEntry['eventualOutcome'],
    predictionError: r.prediction_error === null ? null : Number(r.prediction_error),
    brierContribution: r.brier_contribution === null ? null : Number(r.brier_contribution),
    resolvedAt: r.resolved_at === null ? null : String(r.resolved_at),
  }));
}

export function saveBacktestRun(result: BacktestResult): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO backtest_runs (run_id, created_at, symbol, timeframe, strategy_id, dataset_id, is_synthetic, reproducibility_hash, payload_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    result.runId,
    result.createdAt,
    result.config.symbol,
    result.config.timeframe,
    result.config.strategyId,
    result.config.datasetId,
    result.isSynthetic ? 1 : 0,
    result.reproducibilityHash,
    JSON.stringify(result)
  );
}

export function listBacktestRuns(limit = 50): BacktestResult[] {
  const db = getDb();
  const rows = db.prepare('SELECT payload_json FROM backtest_runs ORDER BY created_at DESC LIMIT ?').all(limit) as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(r.payload_json) as BacktestResult);
}

export function getRiskConfig(): RiskConfig {
  const db = getDb();
  const r = db.prepare('SELECT config_json FROM risk_config WHERE id = 1').get() as { config_json: string } | undefined;
  if (!r) return DEFAULT_RISK_CONFIG;
  const parsed = JSON.parse(r.config_json) as RiskConfig;
  return {
    ...DEFAULT_RISK_CONFIG,
    ...parsed,
    // Hard invariants cannot be disabled via DB manipulation
    prohibitMartingale: true,
    prohibitUnboundedGrid: true,
    prohibitLotDoublingAfterLoss: true,
  };
}

export function saveRiskConfig(cfg: RiskConfig): RiskConfig {
  const enforced: RiskConfig = {
    ...cfg,
    prohibitMartingale: true,
    prohibitUnboundedGrid: true,
    prohibitLotDoublingAfterLoss: true,
  };
  const db = getDb();
  db.prepare('UPDATE risk_config SET config_json = ?, updated_at = ? WHERE id = 1').run(
    JSON.stringify(enforced),
    new Date().toISOString()
  );
  return enforced;
}

export function getPaperAccountRaw(): {
  id: string;
  initialBalance: number;
  balance: number;
  equity: number;
  dailyStartBalance: number;
  peakBalance: number;
  updatedAt: string;
} {
  const db = getDb();
  const r = db.prepare('SELECT * FROM paper_account WHERE id = ?').get('paper-default') as Record<string, unknown>;
  return {
    id: String(r.id),
    initialBalance: Number(r.initial_balance),
    balance: Number(r.balance),
    equity: Number(r.equity),
    dailyStartBalance: Number(r.daily_start_balance),
    peakBalance: Number(r.peak_balance),
    updatedAt: String(r.updated_at),
  };
}

export function updatePaperAccount(balance: number, equity: number, peakBalance: number): void {
  const db = getDb();
  db.prepare('UPDATE paper_account SET balance = ?, equity = ?, peak_balance = ?, updated_at = ? WHERE id = ?').run(
    balance,
    equity,
    peakBalance,
    new Date().toISOString(),
    'paper-default'
  );
}

export function resetPaperAccount(initialBalance: number): PaperAccount {
  const db = getDb();
  const now = new Date().toISOString();
  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare('DELETE FROM paper_positions').run();
    db.prepare('DELETE FROM paper_trade_history').run();
    db.prepare(`
      UPDATE paper_account
      SET initial_balance = ?, balance = ?, equity = ?, daily_start_balance = ?, peak_balance = ?, updated_at = ?
      WHERE id = ?
    `).run(initialBalance, initialBalance, initialBalance, initialBalance, initialBalance, now, 'paper-default');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return {
    id: 'paper-default',
    initialBalance,
    balance: initialBalance,
    equity: initialBalance,
    dailyStartBalance: initialBalance,
    dailyPnl: 0,
    peakBalance: initialBalance,
    totalDrawdownPct: 0,
    usedMargin: 0,
    freeMargin: initialBalance,
    updatedAt: now,
    isolationNotice: 'ISOLATED PAPER ENVIRONMENT — No live broker execution routes exist in this release.',
  };
}

export function listPaperPositions(): PaperPosition[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM paper_positions ORDER BY opened_at DESC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    symbol: String(r.symbol),
    direction: r.direction as 'LONG' | 'SHORT',
    lots: Number(r.lots),
    entryPrice: Number(r.entry_price),
    currentPrice: Number(r.current_price),
    stopLoss: Number(r.stop_loss),
    takeProfit: Number(r.take_profit),
    strategyId: r.strategy_id as PaperPosition['strategyId'],
    openedAt: String(r.opened_at),
    floatingPnl: Number(r.floating_pnl),
    spreadCost: Number(r.spread_cost),
    commissionCost: Number(r.commission_cost),
    slippageCost: Number(r.slippage_cost),
    isSyntheticPrice: Boolean(r.is_synthetic_price),
  }));
}

export function insertPaperPosition(pos: PaperPosition): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO paper_positions (
      id, symbol, direction, lots, entry_price, current_price, stop_loss, take_profit,
      strategy_id, opened_at, floating_pnl, spread_cost, commission_cost, slippage_cost, is_synthetic_price
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    pos.id,
    pos.symbol,
    pos.direction,
    pos.lots,
    pos.entryPrice,
    pos.currentPrice,
    pos.stopLoss,
    pos.takeProfit,
    pos.strategyId,
    pos.openedAt,
    pos.floatingPnl,
    pos.spreadCost,
    pos.commissionCost,
    pos.slippageCost,
    pos.isSyntheticPrice ? 1 : 0
  );
}

export function deletePaperPosition(id: string): void {
  const db = getDb();
  db.prepare('DELETE FROM paper_positions WHERE id = ?').run(id);
}

export function insertPaperTradeHistory(item: PaperTradeHistoryItem): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO paper_trade_history (
      id, symbol, direction, lots, entry_price, exit_price, stop_loss, take_profit,
      strategy_id, opened_at, closed_at, gross_pnl, spread_cost, commission_cost, slippage_cost,
      net_pnl, exit_reason, is_synthetic_price
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    item.id,
    item.symbol,
    item.direction,
    item.lots,
    item.entryPrice,
    item.exitPrice,
    item.stopLoss,
    item.takeProfit,
    item.strategyId,
    item.openedAt,
    item.closedAt,
    item.grossPnl,
    item.spreadCost,
    item.commissionCost,
    item.slippageCost,
    item.netPnl,
    item.exitReason,
    item.isSyntheticPrice ? 1 : 0
  );
}

export function listPaperTradeHistory(limit = 200): PaperTradeHistoryItem[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM paper_trade_history ORDER BY closed_at DESC LIMIT ?').all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    symbol: String(r.symbol),
    direction: r.direction as 'LONG' | 'SHORT',
    lots: Number(r.lots),
    entryPrice: Number(r.entry_price),
    exitPrice: Number(r.exit_price),
    stopLoss: Number(r.stop_loss),
    takeProfit: Number(r.take_profit),
    strategyId: r.strategy_id as PaperTradeHistoryItem['strategyId'],
    openedAt: String(r.opened_at),
    closedAt: String(r.closed_at),
    grossPnl: Number(r.gross_pnl),
    spreadCost: Number(r.spread_cost),
    commissionCost: Number(r.commission_cost),
    slippageCost: Number(r.slippage_cost),
    netPnl: Number(r.net_pnl),
    exitReason: String(r.exit_reason),
    isSyntheticPrice: Boolean(r.is_synthetic_price),
  }));
}

export function saveAuditReport(report: AuditReport): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_reports (run_id, executed_at, passed_checks, failed_checks, payload_json)
    VALUES (?, ?, ?, ?, ?)
  `).run(report.runId, report.executedAt, report.passedChecks, report.failedChecks, JSON.stringify(report));
}

export function listAuditReports(limit = 20): AuditReport[] {
  const db = getDb();
  const rows = db.prepare('SELECT payload_json FROM audit_reports ORDER BY executed_at DESC LIMIT ?').all(limit) as Array<{ payload_json: string }>;
  return rows.map((r) => JSON.parse(r.payload_json) as AuditReport);
}

export function createDatabaseBackup(): { backupFile: string; bytes: number; createdAt: string } {
  getDb();
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupName = `forex_empire_backup_${stamp}.sqlite`;
  const targetPath = path.resolve(BACKUP_DIR, backupName);
  if (!targetPath.startsWith(BACKUP_DIR + path.sep)) {
    throw new Error('Invalid backup target path');
  }
  fs.copyFileSync(DB_PATH, targetPath);
  const stat = fs.statSync(targetPath);
  return {
    backupFile: backupName,
    bytes: stat.size,
    createdAt: new Date().toISOString(),
  };
}

export interface ScalpingSignalRecord {
  id: string;
  createdAt: string;
  barTimestamp: number;
  symbol: string;
  timeframe: string;
  strategyId: string;
  dataStatus: string;
  sessionBucket: string;
  regime: string;
  signal: 'LONG' | 'SHORT' | 'NO_TRADE';
  entryPrice: number;
  stopLoss: number | null;
  takeProfit: number | null;
  estimatedSpreadPips: number;
  estimatedCostUsd: number;
  modelConfidence: number | null;
  modelCalibrationStatus: string;
  riskAmountUsd: number;
  computedLots: number;
  rejectionReason: string | null;
  dailyPnlAtSignal: number;
  drawdownPctAtSignal: number;
  noTradeStatus: boolean;
  liveExecutionEnabled: false;
}

export function insertScalpingSignal(rec: ScalpingSignalRecord): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO scalping_signals (
      id, created_at, bar_timestamp, symbol, timeframe, strategy_id, data_status,
      session_bucket, regime, signal, entry_price, stop_loss, take_profit,
      estimated_spread_pips, estimated_cost_usd, model_confidence, model_calibration_status,
      risk_amount_usd, computed_lots, rejection_reason, daily_pnl_at_signal,
      drawdown_pct_at_signal, no_trade_status, live_execution_enabled
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    rec.id,
    rec.createdAt,
    rec.barTimestamp,
    rec.symbol,
    rec.timeframe,
    rec.strategyId,
    rec.dataStatus,
    rec.sessionBucket,
    rec.regime,
    rec.signal,
    rec.entryPrice,
    rec.stopLoss,
    rec.takeProfit,
    rec.estimatedSpreadPips,
    rec.estimatedCostUsd,
    rec.modelConfidence,
    rec.modelCalibrationStatus,
    rec.riskAmountUsd,
    rec.computedLots,
    rec.rejectionReason,
    rec.dailyPnlAtSignal,
    rec.drawdownPctAtSignal,
    rec.noTradeStatus ? 1 : 0,
    0
  );
}

export function listScalpingSignals(limit = 50): ScalpingSignalRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM scalping_signals ORDER BY created_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    createdAt: String(r.created_at),
    barTimestamp: Number(r.bar_timestamp),
    symbol: String(r.symbol),
    timeframe: String(r.timeframe),
    strategyId: String(r.strategy_id),
    dataStatus: String(r.data_status),
    sessionBucket: String(r.session_bucket),
    regime: String(r.regime),
    signal: r.signal as ScalpingSignalRecord['signal'],
    entryPrice: Number(r.entry_price),
    stopLoss: r.stop_loss === null ? null : Number(r.stop_loss),
    takeProfit: r.take_profit === null ? null : Number(r.take_profit),
    estimatedSpreadPips: Number(r.estimated_spread_pips),
    estimatedCostUsd: Number(r.estimated_cost_usd),
    modelConfidence: r.model_confidence === null ? null : Number(r.model_confidence),
    modelCalibrationStatus: String(r.model_calibration_status),
    riskAmountUsd: Number(r.risk_amount_usd),
    computedLots: Number(r.computed_lots),
    rejectionReason: r.rejection_reason === null ? null : String(r.rejection_reason),
    dailyPnlAtSignal: Number(r.daily_pnl_at_signal),
    drawdownPctAtSignal: Number(r.drawdown_pct_at_signal),
    noTradeStatus: Boolean(r.no_trade_status),
    liveExecutionEnabled: false,
  }));
}

export function saveTickDataset(report: TickQualityReport, ticks: NormalizedTick[]): void {
  const db = getDb();
  db.exec('BEGIN TRANSACTION');
  try {
    db.prepare(`
      INSERT OR REPLACE INTO tick_datasets (
        dataset_id, raw_symbol, canonical_symbol, broker_name, source_format, instrument_type,
        validation_grade, tick_count, first_timestamp_ms, last_timestamp_ms, active_trading_days,
        span_days, duplicates_removed, invalid_quotes_skipped, inverted_spread_skipped,
        outlier_ticks_flagged, weekend_gaps_skipped, suspicious_intraday_gaps,
        spread_min_pips, spread_median_pips, spread_mean_pips, spread_p95_pips, spread_max_pips,
        has_real_volume, sha256, imported_at, report_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      report.datasetId,
      report.rawSymbol,
      report.canonicalSymbol,
      report.brokerName,
      report.sourceFormat,
      report.instrumentType,
      report.validationGrade,
      report.tickCount,
      report.firstTimestampMs,
      report.lastTimestampMs,
      report.activeTradingDays,
      report.spanDays,
      report.duplicatesRemoved,
      report.invalidQuotesSkipped,
      report.invertedSpreadSkipped,
      report.outlierTicksFlagged,
      report.weekendGapsSkipped,
      report.suspiciousIntradayGaps,
      report.spreadMinPips,
      report.spreadMedianPips,
      report.spreadMeanPips,
      report.spreadP95Pips,
      report.spreadMaxPips,
      report.hasRealVolume ? 1 : 0,
      report.sha256,
      report.importedAt,
      JSON.stringify(report)
    );

    db.prepare('DELETE FROM tick_records WHERE dataset_id = ?').run(report.datasetId);
    const ins = db.prepare(`
      INSERT INTO tick_records (dataset_id, timestamp_ms, bid, ask, bid_volume, ask_volume, spread_pips)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const t of ticks) {
      ins.run(report.datasetId, t.timestampMs, t.bid, t.ask, t.bidVolume, t.askVolume, t.spreadPips);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listTickDatasets(): TickQualityReport[] {
  const db = getDb();
  const rows = db.prepare('SELECT report_json FROM tick_datasets ORDER BY imported_at DESC').all() as Array<{ report_json: string }>;
  return rows.map((r) => JSON.parse(r.report_json) as TickQualityReport);
}

export function getTickDatasetTicks(datasetId: string, limit = 100000): NormalizedTick[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT timestamp_ms, bid, ask, bid_volume, ask_volume, spread_pips FROM tick_records WHERE dataset_id = ? ORDER BY timestamp_ms ASC LIMIT ?')
    .all(datasetId, limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    timestampMs: Number(r.timestamp_ms),
    bid: Number(r.bid),
    ask: Number(r.ask),
    bidVolume: Number(r.bid_volume),
    askVolume: Number(r.ask_volume),
    spreadPips: Number(r.spread_pips),
  }));
}

export interface ForwardSignalFillRecord {
  id: string;
  signalId: string;
  recordedAt: string;
  brokerSource: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  signalTimestampMs: number;
  fillTimestampMs: number;
  latencyMs: number;
  signalPrice: number;
  fillPrice: number;
  slippagePips: number;
  actualSpreadPips: number;
  requestedLots: number;
  filledLots: number;
  fillStatus: 'FILLED' | 'PARTIAL' | 'REJECTED';
  rejectionReason: string | null;
  realizedPnlUsd: number | null;
  liveExecutionEnabled: false;
}

export function insertForwardSignalFill(rec: ForwardSignalFillRecord): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO forward_signal_fills (
      id, signal_id, recorded_at, broker_source, symbol, direction,
      signal_timestamp_ms, fill_timestamp_ms, latency_ms, signal_price, fill_price,
      slippage_pips, actual_spread_pips, requested_lots, filled_lots, fill_status,
      rejection_reason, realized_pnl_usd, live_execution_enabled
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    rec.id,
    rec.signalId,
    rec.recordedAt,
    rec.brokerSource,
    rec.symbol,
    rec.direction,
    rec.signalTimestampMs,
    rec.fillTimestampMs,
    rec.latencyMs,
    rec.signalPrice,
    rec.fillPrice,
    rec.slippagePips,
    rec.actualSpreadPips,
    rec.requestedLots,
    rec.filledLots,
    rec.fillStatus,
    rec.rejectionReason,
    rec.realizedPnlUsd,
    0
  );
}

export function listForwardSignalFills(limit = 50): ForwardSignalFillRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM forward_signal_fills ORDER BY recorded_at DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    signalId: String(r.signal_id),
    recordedAt: String(r.recorded_at),
    brokerSource: String(r.broker_source),
    symbol: String(r.symbol),
    direction: r.direction as 'LONG' | 'SHORT',
    signalTimestampMs: Number(r.signal_timestamp_ms),
    fillTimestampMs: Number(r.fill_timestamp_ms),
    latencyMs: Number(r.latency_ms),
    signalPrice: Number(r.signal_price),
    fillPrice: Number(r.fill_price),
    slippagePips: Number(r.slippage_pips),
    actualSpreadPips: Number(r.actual_spread_pips),
    requestedLots: Number(r.requested_lots),
    filledLots: Number(r.filled_lots),
    fillStatus: r.fill_status as ForwardSignalFillRecord['fillStatus'],
    rejectionReason: r.rejection_reason === null ? null : String(r.rejection_reason),
    realizedPnlUsd: r.realized_pnl_usd === null ? null : Number(r.realized_pnl_usd),
    liveExecutionEnabled: false,
  }));
}

export function checkDatabaseIntegrity(): { ok: boolean; detail: string; migrationsApplied: number; sizeBytes: number } {
  const db = getDb();
  const integrity = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
  const mig = db.prepare('SELECT COUNT(*) as cnt FROM schema_migrations').get() as { cnt: number };
  const sizeBytes = fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0;
  return {
    ok: integrity.integrity_check === 'ok',
    detail: integrity.integrity_check,
    migrationsApplied: mig.cnt,
    sizeBytes,
  };
}
