# FOREX EMPIRE 3.4 — Windows MetaTrader 5 Demo Tick Export Guide

**Read-only data acquisition only.** Zero order execution functions exist in `export_mt5_ticks.py`. Live real-money trading remains **disabled** (`liveBrokerExecutionEnabled: false`).

## Quick Start (Windows 10/11, 64-bit)
1. Open your **MetaTrader 5 desktop terminal** and log into your **DEMO** account.
2. Make sure `XAUUSD` (or broker equivalent like `XAUUSD.m` / `GOLD`) and `EURUSD` are enabled in *Market Watch*.
3. Install Python dependencies (one time):
   ```powershell
   python -m pip install -r tools\mt5-exporter\requirements.txt
   ```
4. **Optional availability check (fast, no download):**
   ```powershell
   python tools\mt5-exporter\export_mt5_ticks.py --symbols XAUUSD,EURUSD --months 18 --dry-run
   ```
5. **Run the full resumable export + import + gated 36-strategy rerun:**
   ```powershell
   tools\mt5-exporter\export_mt5_windows.bat 18
   ```
   *(If interrupted, rerun the exact same command — completed monthly chunks in `mt5_exports\state_<SYMBOL>.json` are resumed automatically without duplicates.)*

### Broker Server-Time vs UTC Offset
Some MT5 brokers stamp ticks in `UTC+2` (winter) / `UTC+3` (summer) rather than pure UTC. During startup, `export_mt5_ticks.py` prints the detected difference between `tick.time` and your system UTC clock. Pass `--server-utc-offset-hours 2` (or `3`) if needed, and verify the timestamps in `mt5_exports\<SYMBOL>_provenance.json`.

---

## Alternative Legitimate Broker Data Procedures (If Python MT5 Is Unavailable)

### Option A — MetaTrader 5 GUI Export (No Python Needed)
1. In MT5, press **Ctrl+U** (*Symbols*) → select `XAUUSD` / `EURUSD` → **Ticks** tab.
2. Pick date range (**≥12 months** if your broker provides it) → click **Request** → **Export Ticks** (CSV/TSV).
3. Import directly into FOREX EMPIRE:
   ```powershell
   npx tsx scripts\import-dukascopy-or-mt5.ts --file .\XAUUSD_ticks.csv --symbol XAUUSD.m --broker "YourBroker" --tf M5
   npx tsx scripts\import-dukascopy-or-mt5.ts --file .\EURUSD_ticks.csv --symbol EURUSD --broker "YourBroker" --tf M5
   npx tsx scripts\run-broker-tick-validation.ts
   ```

### Option B — Dukascopy Historical Bid/Ask Tick CSV
1. Export UTC bid/ask CSVs (`Gmt time,Ask,Bid,AskVolume,BidVolume`) from **Dukascopy JForex** or **Dukascopy Historical Data Export** for `XAUUSD` and `EURUSD`.
2. Import with the same CLI command above (format is auto-detected).

## Quality & Coverage Gates Before 36-Strategy Rerun
The validation runner (`scripts/run-broker-tick-validation.ts`) refuses to promote or run execution-grade backtests unless **all** gates pass:
- Spot instrument only (never COMEX `GC=F` futures proxy)
- `EXECUTION_GRADE_TICK` (**≥250 active trading days** and **≥12 distinct months**)
- **≥500,000** valid non-inverted bid/ask ticks
- Positive observed median spread (`spreadMedianPips > 0`)
- Valid checksum verification (when `--meta <provenance.json>` is supplied)
