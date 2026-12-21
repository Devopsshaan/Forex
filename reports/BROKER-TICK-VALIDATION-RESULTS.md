# FOREX EMPIRE 3.3 — Genuine Broker Tick Validation Status

**Generated:** 2026-12-21T17:33:30.095Z
**Status:** **BLOCKED — NO GENUINE BROKER BID/ASK TICK DATA LOADED**
**Imported Tick Datasets in SQLite:** 0
**Eligible Execution-Grade Spot Datasets (≥250 active days):** 0

## Required Action Before Execution-Grade 36-Strategy Rerun
No synthetic or Yahoo OHLC fallback was substituted. Export genuine broker bid/ask tick CSV/TSV files (MetaTrader 5 History Center or Dukascopy JForex/CSV) covering **≥12 months**, then import and rerun:

```bash
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./XAUUSD_ticks.csv --symbol XAUUSD.m --broker "YourBroker" --tf M1
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./EURUSD_ticks.csv --symbol EURUSD --broker "YourBroker" --tf M1
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./GBPUSD_ticks.csv --symbol GBPUSD --broker "YourBroker" --tf M1
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./USDJPY_ticks.csv --symbol USDJPY --broker "YourBroker" --tf M1

# After importing genuine ticks, run the exact 36-strategy tick-derived validation:
npx tsx scripts/run-broker-tick-validation.ts
```

## Expected Broker Contract Specification Template (Verify Against Your Broker)
| Symbol | Type | Contract Size | Digits | Pip Size | Tick Size | Min Lot | Lot Step | Max Lot |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| EURUSD | SPOT_FX | 100000 | 5 | 0.0001 | 0.00001 | 0.01 | 0.01 | 100 |
| GBPUSD | SPOT_FX | 100000 | 5 | 0.0001 | 0.00001 | 0.01 | 0.01 | 100 |
| USDJPY | SPOT_FX | 100000 | 3 | 0.01 | 0.001 | 0.01 | 0.01 | 100 |
| XAUUSD | SPOT_METAL | 100 | 2 | 0.1 | 0.01 | 0.01 | 0.01 | 50 |
