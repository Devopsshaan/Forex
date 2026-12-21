# FOREX EMPIRE 3.1 — Forward Paper Trading & Signal-vs-Fill Plan

**Generated:** 2026-12-21T17:00:49.759Z
**Live Real-Money Execution:** **DISABLED (`false`)**

## 1. Architecture Delivered
- **Immutable Signal Ledger:** SQLite `scalping_signals` table protected by `BEFORE UPDATE` / `BEFORE DELETE` triggers.
- **Immutable Fill Comparison Ledger:** SQLite `forward_signal_fills` table protected by `BEFORE UPDATE` / `BEFORE DELETE` triggers (`POST /api/scalping/fills/record`, `GET /api/scalping/forward-stats`).
- **Demo Data Adapters (`GET /api/adapters/demo-status`):**
  1. MetaTrader 5 Historical / Demo CSV Bridge (ready for upload in Data Management)
  2. Dukascopy Local Tick CLI (`scripts/import-dukascopy-or-mt5.ts`)
  3. Yahoo Finance Public OHLC Poll (exploratory only)
- **UI Monitor:** Embedded directly inside **Paper Trading** preserving all 18 dashboard sections.

## 2. Local Commands to Upgrade to Execution-Grade Tick Validation
```bash
# 1. Import >= 12 months of real MT5 or Dukascopy bid/ask ticks locally
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./XAUUSD_ticks.csv --symbol XAUUSD.m --broker "YourBroker" --tf M1

# 2. Re-run reproducible 3.1 validation suite
npx tsx scripts/run-validation-3.1.ts

# 3. Create development branch & push (since AI Studio container has no .git directory)
git checkout -b feat/validation-3.1
git add .
git commit -m "feat: FOREX EMPIRE 3.1 tick ingestion, execution audit & forward fill ledger"
git push -u origin feat/validation-3.1
```

## 3. Promotion Gates Before Ever Considering Live Capital
1. ≥12 months of real broker bid/ask tick data imported with zero unresolved gaps.
2. Strategy achieves positive **pessimistic** OOS expectancy with **BH-FDR `q < 0.05`** and **DSR ≥ 50%**.
3. ≥200 immutable forward **broker demo** signal-vs-fill comparisons showing realized slippage & spread within modeled pessimistic assumptions.
4. Keep **live execution disabled** until all three gates pass simultaneously.
