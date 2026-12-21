# FOREX EMPIRE 3.4 — Broker Bid/Ask Tick Data Quality Report

**Generated (UTC):** 2026-12-21T17:41:55.878Z
**Real-Money Execution Enabled:** `false` (hard-disabled)
**Imported Broker Tick Datasets in SQLite:** 0
**Datasets Passing Full 3.4 Coverage & Quality Gates:** 0
**36-Strategy Rerun Status:** SKIPPED — THRESHOLDS NOT MET

## Required Quality & Coverage Thresholds
| Gate | Threshold | Purpose |
| :--- | :--- | :--- |
| Spot Instrument | Not `COMEX_FUTURES_PROXY` | Distinguish broker OTC spot `XAUUSD` from COMEX `GC=F` |
| Active Trading Days | `>= 250` UTC days | Ensure full annual volatility & session coverage |
| Distinct Months | `>= 12` UTC months | Prevent single-regime seasonal bias |
| Tick Count | `>= 500,000` valid ticks | Ensure meaningful microstructure/spread sampling |
| Positive Spread | `spreadMedianPips > 0` | Reject mid-only or broken bid=ask exports |
| Inverted Quote Ratio | `< 0.10%` (`ask < bid`) | Reject corrupted quote streams |
| SHA-256 Checksum | Verified when `--meta` supplied | Guarantee byte-level provenance integrity |

## Actual Available Coverage in This Environment
- **0 real broker bid/ask tick datasets** are currently imported in SQLite (`tick_datasets` table is empty).
- **Container limitation:** This environment runs Linux without a 64-bit Windows MetaTrader 5 desktop terminal, so the Python `MetaTrader5` API cannot connect to a broker terminal directly here.
- **No fabrication:** Zero synthetic ticks, zero assumed spreads, and zero Yahoo Finance OHLC substitutes were loaded.

## Windows MetaTrader 5 Demo Export Workflow (Read-Only)
Run on your Windows PC while logged into an MT5 **demo** account:
```bat
tools\mt5-exporter\export_mt5_windows.bat
```
Or run step-by-step:
```powershell
pip install -r tools/mt5-exporter/requirements.txt
python tools/mt5-exporter/export_mt5_ticks.py --symbols XAUUSD,EURUSD --months 18 --out ./mt5_exports
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./mt5_exports/XAUUSD_mt5_ticks.tsv --symbol XAUUSD --meta ./mt5_exports/XAUUSD_provenance.json --tf M5
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./mt5_exports/EURUSD_mt5_ticks.tsv --symbol EURUSD --meta ./mt5_exports/EURUSD_provenance.json --tf M5
npx tsx scripts/run-broker-tick-validation.ts
```

## Alternative Legitimate Broker-Data Import Procedures
1. **MT5 Desktop GUI (no Python required):** Press `Ctrl+U` -> select `XAUUSD` / `EURUSD` -> **Ticks** tab -> choose UTC date range -> **Request** -> **Export Ticks** (`.csv`/`.tsv`) -> import with `scripts/import-dukascopy-or-mt5.ts`.
2. **Dukascopy Historical Tick CSV:** Download authentic UTC bid/ask tick CSV (`Gmt time,Ask,Bid,AskVolume,BidVolume`) from Dukascopy JForex/web portal -> import directly with `scripts/import-dukascopy-or-mt5.ts --symbol EURUSD --broker "Dukascopy" --tf M5`.
