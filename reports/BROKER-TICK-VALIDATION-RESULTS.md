# FOREX EMPIRE 3.4 — Genuine Broker Tick Validation Status

**Generated:** 2026-12-21T17:41:55.878Z
**Status:** **BLOCKED — NO ELIGIBLE GENUINE BROKER BID/ASK TICK DATA**
**Real-Money Execution Enabled:** `false`
**Imported Tick Datasets in SQLite:** 0
**Eligible Execution-Grade Spot Datasets (≥250 days, ≥12 months, ≥500k ticks):** 0

See `reports/BROKER-DATA-QUALITY-3.4.md` for full coverage, gate thresholds, and the Windows MT5 demo exporter workflow.

## Required Action Before Execution-Grade 36-Strategy Rerun
No synthetic or Yahoo OHLC fallback was substituted. Export genuine broker bid/ask tick files using the read-only Windows MT5 exporter (or MT5 GUI / Dukascopy CSV), import them, and rerun:

```bash
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./mt5_exports/XAUUSD_mt5_ticks.tsv --symbol XAUUSD --meta ./mt5_exports/XAUUSD_provenance.json --tf M5
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./mt5_exports/EURUSD_mt5_ticks.tsv --symbol EURUSD --meta ./mt5_exports/EURUSD_provenance.json --tf M5
npx tsx scripts/run-broker-tick-validation.ts
```

## Expected Broker Contract Specification Template (Verify Against Your Broker)
| Symbol | Type | Contract Size | Digits | Pip Size | Tick Size | Min Lot | Lot Step | Max Lot |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| EURUSD | SPOT_FX | 100000 | 5 | 0.0001 | 0.00001 | 0.01 | 0.01 | 100 |
| GBPUSD | SPOT_FX | 100000 | 5 | 0.0001 | 0.00001 | 0.01 | 0.01 | 100 |
| USDJPY | SPOT_FX | 100000 | 3 | 0.01 | 0.001 | 0.01 | 0.01 | 100 |
| XAUUSD | SPOT_METAL | 100 | 2 | 0.1 | 0.01 | 0.01 | 0.01 | 50 |
