# FOREX EMPIRE 3.4 — MT5 Broker Data Acquisition & Evidence Report

**Generated (UTC):** 2026-12-21T17:42:30Z  
**Scope:** Broker data acquisition workflow only. No strategies added, no dashboard redesign, no profitability claims.  
**Real-Money Execution Enabled:** `false` (hard-disabled)

## Deliverables Created / Updated

| Path | Role |
| :--- | :--- |
| `tools/mt5-exporter/export_mt5_ticks.py` | Read-only Python MetaTrader 5 demo tick exporter (zero order/trading calls; refuses non-DEMO accounts by default; auto-detects broker symbols & contract specs; monthly UTC batches; `state_<SYMBOL>.json` resumable checkpointing & boundary dedupe; `--server-utc-offset-hours` & `--dry-run`; SHA-256 provenance JSON). |
| `tools/mt5-exporter/requirements.txt` | `MetaTrader5>=5.0.45` |
| `tools/mt5-exporter/export_mt5_windows.bat` | One-click 4-step Windows launcher (install dependency -> export MT5 ticks -> import with `--meta` -> run gated validation). |
| `tools/mt5-exporter/README-WINDOWS-MT5.md` | Windows quick-start guide, server-time offset guidance, and alternative MT5 GUI / Dukascopy import steps. |
| `server/tickData.ts` | Added optional `contractSpecOverride?: Partial<InstrumentContractSpec>`, `distinctMonthsCount`, `monthsWithData`, `brokerServer`, and `sourceFileSha256` on `TickQualityReport`. Requires `activeTradingDays >= 250 && distinctMonthsCount >= 12` for `EXECUTION_GRADE_TICK`. |
| `scripts/import-dukascopy-or-mt5.ts` | Added `--meta <provenance.json>` (enforces raw file SHA-256 checksum match & applies broker-reported contract specs), `--validate-only` (validates without writing to SQLite), actual coverage & spread summary printout, and `meets36StrategyRerunGate` evaluation. |
| `scripts/run-broker-tick-validation.ts` | Strictly gates the 36-strategy rerun on spot OTC instrument, `EXECUTION_GRADE_TICK`, `>= 250` active days, `>= 12` distinct months, `>= 500,000` ticks, `spreadMedianPips > 0`, and inverted spread ratio `< 0.1%`. Always emits `reports/BROKER-DATA-QUALITY-3.4.md` and `reports/BROKER-TICK-VALIDATION-RESULTS.md`. |
| `tests/run-all.ts` | Added deterministic v3.4 unit test for MT5 exporter TSV format, `contractSpecOverride`, `distinctMonthsCount`, `monthsWithData`, dedupe, inverted-spread rejection, and deterministic SHA-256. |

## Executed Test & Verification Evidence

| Command / Check | Actual Result |
| :--- | :--- |
| `python3 -m py_compile tools/mt5-exporter/export_mt5_ticks.py` | **PASS** (`PY_COMPILE_OK`, exit code `0`). |
| `python3 tools/mt5-exporter/export_mt5_ticks.py --dry-run` | **Expected exit code `2` on Linux:** `[ERROR] The 'MetaTrader5' Python package is not available on this OS/environment. This exporter requires 64-bit Windows Python with the MetaTrader 5 desktop terminal installed.` |
| `scripts/import-dukascopy-or-mt5.ts --validate-only` (matching SHA-256 + MT5 provenance JSON) | **PASS** (`VALID_EXIT=0`): `mode="VALIDATE_ONLY"`, `provenanceFileSha256Verified=true`, `contractSpec.maxLot=25`, `contractSpec.defaultLeverage=100`, `distinctMonthsCount=2`, `monthsEmpty=["2025-10"]`, `duplicatesRemoved=1`, `invertedSpreadSkipped=1`, `invertedSpreadRatioPct=9.0909`, `meets36StrategyRerunGate=false`, `liveBrokerExecutionEnabled=false`. |
| `scripts/import-dukascopy-or-mt5.ts --validate-only` (tampered SHA-256) | **PASS** (`TAMPERED_EXIT=2`): Aborted loudly with SHA-256 mismatch error (`0000...` vs `7a8f41bfcb85...`). Temp fixtures deleted immediately. |
| `npx tsx scripts/run-broker-tick-validation.ts` | **Clean gate block (exit `0`):** `0` eligible real broker spot tick datasets in SQLite; 36-strategy rerun **skipped**; wrote `reports/BROKER-DATA-QUALITY-3.4.md` and `reports/BROKER-TICK-VALIDATION-RESULTS.md`. |
| `npx tsx tests/run-all.ts` | **36 passed, 0 failed** (Node v22 emits harmless `ExperimentalWarning: SQLite`). |

## Honest Environment Limitation

This build environment runs **Linux** without a **64-bit Windows MetaTrader 5 desktop terminal**. Because the official `MetaTrader5` Python package is Windows-only and communicates via IPC with a locally running MT5 terminal, live tick export from the user's MT5 demo account cannot execute inside this container. Zero synthetic ticks, assumed spreads, or Yahoo Finance OHLC substitutes were loaded.

## Alternative Legitimate Broker-Data Import Procedures

1. **Windows MT5 Demo Terminal (recommended):** Run `tools\mt5-exporter\export_mt5_windows.bat` while logged into your MT5 demo account.
2. **MT5 Desktop GUI (no Python required):** Press `Ctrl+U` -> select `XAUUSD` / `EURUSD` -> **Ticks** tab -> choose UTC date range -> **Request** -> **Export Ticks** (`.csv`/`.tsv`) -> run:
   ```bash
   npx tsx scripts/import-dukascopy-or-mt5.ts --file ./XAUUSD_ticks.tsv --symbol XAUUSD.m --broker "YourBroker" --tf M5
   ```
3. **Dukascopy Historical Tick CSV:** Download authentic UTC bid/ask tick CSV (`Gmt time,Ask,Bid,AskVolume,BidVolume`) from Dukascopy JForex/portal -> run:
   ```bash
   npx tsx scripts/import-dukascopy-or-mt5.ts --file ./EURUSD_dukascopy.csv --symbol EURUSD --broker "Dukascopy" --tf M5
   ```
4. Once `>= 250` active trading days, `>= 12` distinct UTC months, and `>= 500,000` valid spot ticks are imported for each symbol, rerun:
   ```bash
   npx tsx scripts/run-broker-tick-validation.ts
   ```
