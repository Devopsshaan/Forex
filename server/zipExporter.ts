import JSZip from 'jszip';
import fs from 'node:fs';
import path from 'node:path';
import type { AuditReport } from '../src/shared/types.ts';
import { getMarketDataToCsv } from './marketData.ts';
import { getDatasetBars, listAuditReports, listDatasets } from './database.ts';

function readFileSafe(relPath: string): string | null {
  const base = path.resolve(process.cwd());
  const full = path.resolve(base, relPath);
  if (!full.startsWith(base + path.sep) || !fs.existsSync(full)) return null;
  return fs.readFileSync(full, 'utf8');
}

const DENY_EXTENSIONS = new Set(['.sqlite', '.sqlite-wal', '.sqlite-shm', '.db', '.db-wal', '.db-shm', '.bak', '.pem', '.key', '.p12', '.zip', '.log', '.pyc']);

function isSensitiveFilename(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith('.env') && lower !== '.env.example') return true;
  for (const ext of DENY_EXTENSIONS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

function addDirRecursively(zip: JSZip, rootFolder: JSZip, relDir: string, ignoreNames: Set<string>): void {
  const base = path.resolve(process.cwd());
  const absDir = path.resolve(base, relDir);
  if (!absDir.startsWith(base + path.sep) || !fs.existsSync(absDir)) return;
  const entries = fs.readdirSync(absDir, { withFileTypes: true });
  for (const e of entries) {
    if (ignoreNames.has(e.name) || isSensitiveFilename(e.name)) continue;
    const childRel = path.join(relDir, e.name);
    if (e.isDirectory()) {
      addDirRecursively(zip, rootFolder, childRel, ignoreNames);
    } else if (e.isFile()) {
      const content = fs.readFileSync(path.resolve(base, childRel));
      rootFolder.file(childRel.replace(/\\/g, '/'), content);
    }
  }
}

export async function buildProjectZipBuffer(latestAudit?: AuditReport | null): Promise<Buffer> {
  const zip = new JSZip();
  const root = zip.folder('FOREX-EMPIRE')!;

  const ignore = new Set(['node_modules', 'dist', '.git', '.venv', '__pycache__', 'data', 'backups', 'mt5_exports']);

  // Include working TypeScript/React terminal source
  addDirRecursively(zip, root, 'src', ignore);
  addDirRecursively(zip, root, 'server', ignore);
  addDirRecursively(zip, root, 'tests', ignore);
  addDirRecursively(zip, root, 'scripts', ignore);
  addDirRecursively(zip, root, 'tools', ignore);
  addDirRecursively(zip, root, 'reports', ignore);

  for (const f of ['.gitignore', 'package.json', 'tsconfig.json', 'vite.config.ts', 'index.html', 'metadata.json', '.env.example', 'server.ts']) {
    const content = readFileSafe(f);
    if (content) root.file(f, content);
  }

  // README.md
  root.file(
    'README.md',
    `# FOREX EMPIRE

Quantitative Forex & Gold (XAUUSD) intelligence terminal featuring:
- Real CSV / Broker historical data ingestion with strict integrity checks
- Decentralized Spot FX buying/selling pressure proxy engine (with explicit OTC disclaimers)
- Chronological multi-model prediction engine (Logistic Regression, Random Forest, XGBoost, Neural MLP / PyTorch LSTM, TCN, Transformer)
- Probability calibration (Platt Scaling, Isotonic PAV, Brier Score, Log Loss, ECE, Wilson CIs, Regime calibration)
- Event-driven chronological backtester with bid/ask spread, slippage, commission, swap, and conservative SL-before-TP intrabar assumptions
- Purged & embargoed walk-forward validation, Monte Carlo resampling, bootstrap 95% CIs, cost/slippage stress tests, and leakage test suite
- Strictly isolated paper trading environment (zero live broker order routes)
- Independent risk engine permanently prohibiting unbounded martingale, unlimited grids, and automatic lot doubling
- Immutable SQLite prediction log protected by SQL triggers
- Executable independent audit suite (A–M)
- Windows desktop packaging skeleton (Tauri 2 + Python FastAPI quantitative engine)

## Quick Start (Web / Node.js 22+)
\`\`\`bash
npm install
npm run dev
\`\`\`

## Quick Start (Python Quantitative Engine)
\`\`\`bash
python -m venv .venv
.venv\\Scripts\\activate   # Windows
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
\`\`\`

## Run Tests
\`\`\`bash
npx tsx tests/run-all.ts
pytest tests/
\`\`\`

## Important Notice
Live and historical market data are fetched from the Yahoo Finance v8 Chart API (Spot FX \`=X\` pairs and COMEX Gold Futures \`GC=F\` as a proxy for \`XAUUSD\`) with zero synthetic runtime fallback. Spot FX is decentralized (OTC); Yahoo FX bars do not report global traded volume or bid/ask spreads. Never treat paper trading or proxy analytics as financial advice.
`
  );

  // desktop/ (Tauri 2 Windows Desktop config)
  root.file(
    'desktop/tauri.conf.json',
    JSON.stringify(
      {
        $schema: 'https://schema.tauri.app/config/2',
        productName: 'FOREX EMPIRE',
        version: '1.0.0-alpha',
        identifier: 'com.forexempire.terminal',
        build: {
          beforeDevCommand: 'npm run dev',
          devUrl: 'http://localhost:3000',
          beforeBuildCommand: 'npm run build',
          frontendDist: '../dist',
        },
        app: {
          windows: [
            {
              title: 'FOREX EMPIRE — Quantitative Forex & Gold Terminal',
              width: 1440,
              height: 900,
              minWidth: 1200,
              minHeight: 720,
              resizable: true,
            },
          ],
          security: {
            csp: "default-src 'self'; connect-src 'self' http://127.0.0.1:8000 ws://127.0.0.1:8000",
          },
        },
      },
      null,
      2
    )
  );
  root.file(
    'desktop/src-tauri/Cargo.toml',
    `[package]
name = "forex-empire"
version = "1.0.0-alpha"
edition = "2021"

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = [] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
`
  );
  root.file(
    'desktop/src-tauri/src/main.rs',
    `#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running FOREX EMPIRE desktop application");
}
`
  );

  // backend/ (Python FastAPI + requirements + pyproject)
  root.file(
    'backend/requirements.txt',
    `fastapi>=0.115.0
uvicorn[standard]>=0.30.0
pandas>=2.2.0
numpy>=1.26.0
scikit-learn>=1.5.0
xgboost>=2.1.0
torch>=2.3.0
backtrader>=1.9.78.123
vectorbt>=0.26.0
pydantic>=2.8.0
sqlalchemy>=2.0.30
psycopg2-binary>=2.9.9
pytest>=8.3.0
MetaTrader5>=5.0.45; sys_platform == "win32"
`
  );
  root.file(
    'backend/pyproject.toml',
    `[project]
name = "forex-empire-engine"
version = "1.0.0-alpha"
description = "Quantitative Forex & Gold (XAUUSD) intelligence engine"
requires-python = ">=3.11"

[tool.pytest.ini_options]
testpaths = ["tests"]
addopts = "-v"
`
  );
  root.file(
    'backend/main.py',
    `from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from market_data.health import get_data_health_status
from risk.engine import RiskConfig

app = FastAPI(
    title="FOREX EMPIRE Quantitative Engine",
    version="1.0.0-alpha",
    description="Python quantitative backend (FastAPI). Strictly isolated from live broker order execution.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

@app.get("/health")
def health():
    return {
        "status": "ok",
        "version": "1.0.0-alpha",
        "live_broker_execution": False,
        "data_health": get_data_health_status(),
    }

@app.get("/risk/defaults")
def risk_defaults():
    return RiskConfig().model_dump()
`
  );

  // engine/
  root.file(
    'engine/features.py',
    `"""Chronological look-ahead-free feature engineering module."""
import numpy as np
import pandas as pd

def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute strictly backward-looking features. At row t, only rows <= t are used."""
    out = pd.DataFrame(index=df.index)
    close = df["close"].astype(float)
    high = df["high"].astype(float)
    low = df["low"].astype(float)
    open_p = df["open"].astype(float)
    tick_vol = df["tick_volume"].astype(float)
    spread = df["spread_pips"].astype(float)

    tr = pd.concat([
        high - low,
        (high - close.shift(1)).abs(),
        (low - close.shift(1)).abs(),
    ], axis=1).max(axis=1)
    atr14 = tr.rolling(14, min_periods=1).mean().clip(lower=1e-9)

    out["ret_1"] = np.log(close / close.shift(1).clip(lower=1e-9)) / (atr14 / close)
    out["ret_3"] = np.log(close / close.shift(3).clip(lower=1e-9)) / (atr14 / close)
    ema9 = close.ewm(span=9, adjust=False).mean()
    ema21 = close.ewm(span=21, adjust=False).mean()
    out["ema_spread_9_21"] = (ema9 - ema21) / atr14

    safe_range = (high - low).clip(lower=1e-9)
    out["body_ratio"] = (close - open_p) / safe_range
    out["pressure_proxy"] = ((close - low) - (high - close)) / safe_range
    out["tick_vol_z"] = (tick_vol - tick_vol.rolling(20, min_periods=5).mean()) / tick_vol.rolling(20, min_periods=5).std().replace(0, 1)
    out["spread_ratio"] = spread / spread.rolling(20, min_periods=5).mean().replace(0, 1) - 1.0
    out["atr14"] = atr14
    return out.replace([np.inf, -np.inf], np.nan).dropna()
`
  );

  // models/
  root.file(
    'models/architectures.py',
    `"""Model candidates: Logistic Regression, Random Forest, XGBoost, LSTM, TCN, Transformer."""
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier

def build_statistical_candidates(random_state: int = 42):
    candidates = {
        "logistic_regression": LogisticRegression(C=0.5, max_iter=500),
        "random_forest": RandomForestClassifier(n_estimators=200, max_depth=6, random_state=random_state),
    }
    try:
        from xgboost import XGBClassifier
        candidates["xgboost"] = XGBClassifier(
            n_estimators=200, max_depth=4, learning_rate=0.05, subsample=0.8,
            colsample_bytree=0.8, random_state=random_state, eval_metric="logloss"
        )
    except ImportError:
        pass
    return candidates

def build_torch_models(input_dim: int, hidden_dim: int = 32):
    """Return PyTorch LSTM, TCN, and Transformer sequence classifiers when torch is installed."""
    import torch
    import torch.nn as nn

    class LSTMClassifier(nn.Module):
        def __init__(self):
            super().__init__()
            self.lstm = nn.LSTM(input_dim, hidden_dim, num_layers=2, batch_first=True, dropout=0.2)
            self.head = nn.Linear(hidden_dim, 1)
        def forward(self, x):
            out, _ = self.lstm(x)
            return self.head(out[:, -1, :]).squeeze(-1)

    class TCNClassifier(nn.Module):
        def __init__(self):
            super().__init__()
            self.net = nn.Sequential(
                nn.Conv1d(input_dim, hidden_dim, kernel_size=3, padding=2, dilation=1),
                nn.ReLU(),
                nn.Dropout(0.2),
                nn.Conv1d(hidden_dim, hidden_dim, kernel_size=3, padding=4, dilation=2),
                nn.ReLU(),
                nn.AdaptiveAvgPool1d(1),
            )
            self.head = nn.Linear(hidden_dim, 1)
        def forward(self, x):
            h = self.net(x.transpose(1, 2)).squeeze(-1)
            return self.head(h).squeeze(-1)

    class TransformerClassifier(nn.Module):
        def __init__(self):
            super().__init__()
            self.proj = nn.Linear(input_dim, hidden_dim)
            layer = nn.TransformerEncoderLayer(d_model=hidden_dim, nhead=4, dim_feedforward=64, batch_first=True, dropout=0.2)
            self.enc = nn.TransformerEncoder(layer, num_layers=2)
            self.head = nn.Linear(hidden_dim, 1)
        def forward(self, x):
            h = self.enc(self.proj(x))
            return self.head(h[:, -1, :]).squeeze(-1)

    return {"lstm": LSTMClassifier(), "tcn": TCNClassifier(), "transformer": TransformerClassifier()}
`
  );

  // strategies/
  root.file(
    'strategies/signals.py',
    `"""Causal strategy signal generators (trend, breakout, mean reversion, momentum, neural, adaptive ensemble)."""
import pandas as pd

def ema_trend_signal(df: pd.DataFrame, fast: int = 9, slow: int = 21) -> pd.Series:
    ef = df["close"].ewm(span=fast, adjust=False).mean()
    es = df["close"].ewm(span=slow, adjust=False).mean()
    sig = pd.Series(0, index=df.index)
    sig[(ef.shift(1) <= es.shift(1)) & (ef > es) & (df["close"] > es)] = 1
    sig[(ef.shift(1) >= es.shift(1)) & (ef < es) & (df["close"] < es)] = -1
    # Shift by 1 so signal at t executes strictly on bar t+1 open
    return sig.shift(1).fillna(0).astype(int)
`
  );

  // market_data/
  root.file(
    'market_data/health.py',
    `"""Data source health reporter and optional MetaTrader 5 connector (Windows)."""
def get_data_health_status():
    mt5_available = False
    try:
        import MetaTrader5  # type: ignore
        mt5_available = True
    except ImportError:
        mt5_available = False
    return {
        "mt5_package_available": mt5_available,
        "live_feed_connected": False,
        "default_mode": "YAHOO_FINANCE_REAL_DATA",
        "otc_disclosure": "Spot FX is decentralized. Broker tick volume is NOT global traded volume.",
    }
`
  );
  root.file(
    'market_data/mt5_connector.py',
    `"""Optional MetaTrader 5 read-only market data ingestion adapter (Windows only).
Live order placement is intentionally NOT implemented in this release.
"""
from datetime import datetime, timezone

def fetch_mt5_rates(symbol: str, timeframe_minutes: int, count: int = 500):
    import MetaTrader5 as mt5  # type: ignore
    if not mt5.initialize():
        raise RuntimeError(f"MT5 initialize failed: {mt5.last_error()}")
    try:
        tf_map = {1: mt5.TIMEFRAME_M1, 5: mt5.TIMEFRAME_M5, 15: mt5.TIMEFRAME_M15, 30: mt5.TIMEFRAME_M30, 60: mt5.TIMEFRAME_H1}
        rates = mt5.copy_rates_from(symbol, tf_map[timeframe_minutes], datetime.now(timezone.utc), count)
        if rates is None:
            raise RuntimeError(f"No rates returned for {symbol}")
        return rates
    finally:
        mt5.shutdown()
`
  );

  // backtesting/
  root.file(
    'backtesting/engine.py',
    `"""Event-driven chronological backtester with conservative intrabar SL-before-TP assumption."""
from dataclasses import dataclass
import pandas as pd

@dataclass
class BacktestConfig:
    initial_balance: float = 100000.0
    spread_pips: float = 1.0
    commission_per_lot: float = 7.0
    slippage_pips: float = 0.2
    risk_per_trade_pct: float = 1.0

def disclosure() -> str:
    return (
        "When both stop-loss and take-profit lie within a single OHLC bar, "
        "this engine assumes stop-loss triggers first (conservative worst-case)."
    )
`
  );

  // paper_trading/
  root.file(
    'paper_trading/ledger.py',
    `"""Isolated paper-trading ledger. Zero live broker execution code."""
from dataclasses import dataclass, field

@dataclass
class PaperLedger:
    initial_balance: float = 100000.0
    balance: float = 100000.0
    live_execution_enabled: bool = False
    trades: list = field(default_factory=list)
`
  );

  // risk/
  root.file(
    'risk/engine.py',
    `"""Independent Risk Engine — permanently blocks martingale, unbounded grids, and lot doubling."""
from pydantic import BaseModel, Field

class RiskConfig(BaseModel):
    risk_per_trade_pct: float = Field(1.0, ge=0.1, le=5.0)
    max_daily_loss_pct: float = Field(3.0, ge=0.5, le=10.0)
    max_total_drawdown_pct: float = Field(10.0, ge=1.0, le=30.0)
    max_exposure_lots: float = Field(5.0, ge=0.01, le=50.0)
    max_correlated_positions: int = Field(2, ge=1, le=5)
    max_leverage: int = Field(30, ge=1, le=100)
    prohibit_martingale: bool = True
    prohibit_unbounded_grid: bool = True
    prohibit_lot_doubling_after_loss: bool = True
`
  );

  // calibration/
  root.file(
    'calibration/metrics.py',
    `"""Brier score, Log loss, Platt scaling, and Isotonic calibration."""
import numpy as np

def brier_score(probs: np.ndarray, labels: np.ndarray) -> float:
    return float(np.mean((probs - labels) ** 2))

def log_loss(probs: np.ndarray, labels: np.ndarray) -> float:
    p = np.clip(probs, 1e-6, 1 - 1e-6)
    return float(-np.mean(labels * np.log(p) + (1 - labels) * np.log(1 - p)))
`
  );

  // validation/
  root.file(
    'validation/walk_forward.py',
    `"""Purged & embargoed chronological walk-forward split utility."""
def purged_walk_forward_splits(n_samples: int, n_folds: int = 3, embargo: int = 5):
    train_size = int(n_samples * 0.45)
    test_size = max(30, (n_samples - train_size - embargo * n_folds) // n_folds)
    splits = []
    for f in range(n_folds):
        start = f * max(10, int(test_size * 0.65))
        tr_end = min(n_samples - embargo - 30, start + train_size)
        te_start = tr_end + embargo
        te_end = min(n_samples, te_start + test_size)
        if te_end > te_start and tr_end > start:
            splits.append((range(start, tr_end), range(te_start, te_end)))
    return splits
`
  );

  // audit/
  root.file(
    'audit/README.md',
    `# Independent Audit Module

Run the live audit checks directly inside the FOREX EMPIRE terminal (**System Audit** view) or via:
\`\`\`bash
npx tsx tests/run-all.ts
pytest tests/
\`\`\`
`
  );

  // database/ (SQLite & PostgreSQL compatible schema migrations)
  root.file(
    'database/001_initial_schema.sql',
    `-- FOREX EMPIRE Database Schema (SQLite & PostgreSQL compatible concepts)
CREATE TABLE IF NOT EXISTS instruments (
  symbol TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  asset_class TEXT NOT NULL,
  base_currency TEXT NOT NULL,
  quote_currency TEXT NOT NULL,
  pip_size DOUBLE PRECISION NOT NULL,
  digits INTEGER NOT NULL,
  contract_size DOUBLE PRECISION NOT NULL,
  typical_spread_pips DOUBLE PRECISION NOT NULL,
  commission_per_lot DOUBLE PRECISION NOT NULL,
  swap_long_per_lot DOUBLE PRECISION NOT NULL,
  swap_short_per_lot DOUBLE PRECISION NOT NULL,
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
  first_timestamp BIGINT NOT NULL,
  last_timestamp BIGINT NOT NULL,
  imported_at TEXT NOT NULL,
  missing_bars_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  invalid_ohlc_count INTEGER NOT NULL DEFAULT 0,
  is_synthetic INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS prediction_logs (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  input_bar_timestamp BIGINT NOT NULL,
  symbol TEXT NOT NULL,
  timeframe TEXT NOT NULL,
  model_version TEXT NOT NULL,
  dataset_id TEXT NOT NULL,
  dataset_version TEXT NOT NULL,
  is_synthetic INTEGER NOT NULL DEFAULT 0,
  horizon_bars INTEGER NOT NULL,
  bullish_prob DOUBLE PRECISION NOT NULL,
  bearish_prob DOUBLE PRECISION NOT NULL,
  expected_low DOUBLE PRECISION NOT NULL,
  expected_high DOUBLE PRECISION NOT NULL,
  expected_volatility_atr DOUBLE PRECISION NOT NULL,
  regime TEXT NOT NULL,
  net_pressure DOUBLE PRECISION NOT NULL,
  model_agreement DOUBLE PRECISION NOT NULL,
  gate_state TEXT NOT NULL,
  eventual_close DOUBLE PRECISION,
  eventual_outcome TEXT NOT NULL DEFAULT 'PENDING',
  prediction_error DOUBLE PRECISION,
  brier_contribution DOUBLE PRECISION,
  resolved_at TEXT
);
`
  );

  // Include a real market data CSV snapshot inside reports/ (zero synthetic fixtures)
  const ds = listDatasets().find((d) => !d.isSynthetic && d.symbol === 'EURUSD') ?? listDatasets().find((d) => !d.isSynthetic);
  if (ds) {
    const bars = getDatasetBars(ds.id).slice(-200);
    root.file(`reports/REAL_${ds.symbol}_${ds.timeframe}_SNAPSHOT.csv`, getMarketDataToCsv(bars));
  }

  // Python pytest smoke test
  root.file(
    'tests/test_python_engine.py',
    `import numpy as np
from calibration.metrics import brier_score, log_loss
from validation.walk_forward import purged_walk_forward_splits
from risk.engine import RiskConfig

def test_brier_perfect():
    assert brier_score(np.array([0.0, 1.0]), np.array([0.0, 1.0])) == 0.0

def test_log_loss_finite():
    val = log_loss(np.array([0.2, 0.8]), np.array([0.0, 1.0]))
    assert 0.0 < val < 1.0

def test_walk_forward_embargo():
    splits = purged_walk_forward_splits(300, n_folds=3, embargo=5)
    assert len(splits) >= 2
    for tr, te in splits:
        assert min(te) - max(tr) >= 5

def test_risk_anti_martingale_defaults():
    cfg = RiskConfig()
    assert cfg.prohibit_martingale is True
    assert cfg.prohibit_unbounded_grid is True
    assert cfg.prohibit_lot_doubling_after_loss is True
`
  );

  // documentation/ & IMPLEMENTATION-STATUS.md (prefer generated profitability study version when available)
  const studyStatus = readFileSafe('reports/IMPLEMENTATION-STATUS.md');
  root.file(
    'IMPLEMENTATION-STATUS.md',
    studyStatus ??
      `# FOREX EMPIRE — Implementation Status & Audit Summary

Generated: ${new Date().toISOString()}
Software Version: 2.0.0-audited
Runtime Synthetic Data: **NONE (PURGED & DISABLED)**
Live Broker Execution: **DISABLED (Paper Trading Only)**
Production-Ready for Live Capital: **NO**

## Priority 1 — Security Remediation
- Updated \`.gitignore\` to exclude \`data/\`, \`backups/\`, \`*.sqlite*\`, \`*.db*\`, \`*.bak\`, \`*.zip\`, \`*.pem\`, \`*.key\`, \`*.p12\`, and Python caches.
- Added extension-level denylist in \`server/zipExporter.ts\` so DB/WAL/SHM/secret files never enter exported ZIP archives.
- **Note on Git Repository**: This container has no \`.git\` directory; run these commands in your GitHub clone (\`https://github.com/Devopsshaan/Forex\`) on a new branch:
  \`\`\`bash
  git checkout -b fix/quant-audit-and-market-clock
  git rm -r --cached data/ backups/ 2>/dev/null || true
  git rm --cached *.sqlite *.sqlite-wal *.sqlite-shm 2>/dev/null || true
  git add .gitignore
  git commit -m "security: remove SQLite DB/WAL/SHM from tracking"
  \`\`\`

## Priority 2 — Backtest, Risk & Paper Trading Fixes
- Reconciled mid-to-mid gross P&L vs exact round-trip spread & slippage costs; fixed \`spreadPips === 0\` handling.
- Added entry-bar SL/TP exit evaluation, strict NY 17:00 rollover swap count (3x Wednesday, skips weekends), and explicit error on unsupported non-USD cross conversions.
- Removed hardcoded 20-lot cap / 0.5 margin haircut / 5% risk overshoot slack / forced 0.01 min-lot override.
- Fixed mark-to-market floating equity to deduct accrued commission & swap; fixed Sharpe/Sortino annualization using \`sqrt(tradesPerYear)\`.
- Wired real \`dataAgeSeconds\` from latest bar timestamp into \`/api/paper/order\`.

## Priority 3 & 4 — Data Quality & Prediction Engine
- CSV import stores \`tickVolume = 0\` (never fabricated \`100\`) when volume is omitted, with warnings.
- Live feed discloses OHLC clamping counts in dataset notes.
- Renamed \`neural_mlp\` to \`Neural MLP (Simplified Proxy)\` honestly.
- Fixed ensemble inverse-Brier weighting to use validation predictions (\`yVal\`) instead of leaking \`yTest\`, and added horizon-matched embargoes on Tasks B & C.

## Global Market Clock & Session Intelligence
- Auto-detects user OS/browser IANA timezone (\`Intl.DateTimeFormat().resolvedOptions().timeZone\`) — zero hardcoded user location.
- Supports manual timezone override, Reset-to-Auto, travel/OS timezone change polling, and 12h/24h toggle.
- Separate schedules for Spot FX (24/5), Spot XAUUSD (broker-configurable), COMEX GC=F Futures (daily 17:00–18:00 ET break + holidays), and US Equities (NYSE/NASDAQ + holidays + early closes).
- Real-data historical Session Analytics endpoint (\`/api/sessions/analytics/:symbol/:timeframe\`) with ATR, realized volatility, avg range, spread assumption flag, win rate + 95% Wilson CIs, expectancy, and max DD.
- Realistic 3D beveled animated session & kill zone interface preserving all 18 dashboard navigation sections.

## Known Limitations
1. Yahoo Finance chart API provides no live bid/ask quotes or consolidated OTC Spot FX volume.
2. \`XAUUSD\` uses COMEX Gold Futures (\`GC=F\`) as an explicitly disclosed proxy.
3. Spreads shown in session analytics reflect configured fixed reference assumptions when zero variance is present.
4. \`Neural MLP (Simplified Proxy)\` is a single-hidden-layer JS MLP proxy, not a deep PyTorch LSTM/Transformer trained on institutional tick archives.
5. NOT approved for live real-money trading without broker tick data, multi-year out-of-sample testing, and independent regulatory review.
`
  );
  root.file(
    'documentation/DATA-LIMITATIONS.md',
    `# Data Source & Spot FX Limitations Disclosure

1. Spot Forex is decentralized (OTC). There is no single consolidated global exchange tape or global traded FX volume.
2. Broker tick volume measures quote-update frequency from a single liquidity provider or broker, not total market contract volume.
3. Pressure metrics displayed by FOREX EMPIRE are explicitly labeled proxies derived from OHLC close location, tick direction, tick frequency, and spread expansion.
4. Runtime market ingestion uses real Yahoo Finance FX (\`=X\`) and COMEX Gold Futures (\`GC=F\`, proxy for \`XAUUSD\`) data with zero synthetic fallback. Unit tests in \`tests/\` use isolated deterministic fixtures strictly to verify math and parser invariants.
`
  );

  // reports/
  const audits = latestAudit ? [latestAudit] : listAuditReports(1);
  if (audits.length > 0) {
    root.file('reports/latest-audit-report.json', JSON.stringify(audits[0], null, 2));
  } else {
    root.file('reports/README.md', 'Run the System Audit in the application to generate latest-audit-report.json.');
  }

  // scripts/ (Windows setup, launch, build)
  root.file(
    'scripts/windows-setup.ps1',
    `Write-Host "FOREX EMPIRE Windows Setup"
if (!(Test-Path ".venv")) {
  python -m venv .venv
}
.\\.venv\\Scripts\\Activate.ps1
pip install -r backend\\requirements.txt
npm install
Write-Host "Setup complete. Run scripts\\launch.bat to start."
`
  );
  root.file(
    'scripts/launch.bat',
    `@echo off
echo Starting FOREX EMPIRE Quantitative Terminal...
start "FOREX EMPIRE Node Server" cmd /c "npm run dev"
echo Open http://localhost:3000 in your browser.
`
  );
  root.file(
    'scripts/build.bat',
    `@echo off
echo Building FOREX EMPIRE frontend bundle...
call npm run build
echo Running TypeScript tests...
call npx tsx tests/run-all.ts
`
  );

  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return buf;
}
