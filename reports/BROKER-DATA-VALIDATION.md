# FOREX EMPIRE 3.2 — Broker Data Validation & Availability Gate

**Generated:** 2026-12-21T17:25:56.897Z
**Active Validation Grade:** **EXPLORATORY_CANDLE_BASED**
**Broker Bid/Ask Tick Datasets Loaded in SQLite:** **0**

## 1. Priority 2 Stop-Gate Decision
- **EXECUTION-GRADE PROFITABILITY VALIDATION IS HALTED.** Zero ≥12-month real broker bid/ask tick datasets are reachable from this cloud container. No synthetic ticks, spreads, or OTC volumes were fabricated.

## 2. Live External Provider Probes (Executed 2026-12-21)
| Source | Target | Live Result | Blocker |
| :--- | :--- | :--- | :--- |
| `datafeed.dukascopy.com` | 2024 EURUSD & XAUUSD `.bi5` ticks | **AbortError (Timeout)** | Host unreachable from container |
| `histdata.com` | ASCII tick quotes archive | **HTTP 200 (HTML form, 34 KB)** | Requires interactive browser session token; no direct download API |
| Yahoo `XAUUSD=X` | Spot gold OTC | **HTTP 404** | Spot gold unavailable on Yahoo |
| Yahoo `EURUSD=X` / `GBPUSD=X` / `USDJPY=X` | Public mid/last OHLC | **HTTP 200** | No bid/ask spread, 0 OTC volume, 60d M5 / 7d M1 cap |
| Yahoo `GC=F` | COMEX Gold Futures | **HTTP 200** | **Futures proxy ONLY — NOT spot XAUUSD** |

## 3. Exactly What Is Missing for Execution-Grade Validation
1. **XAUUSD Spot** (not `GC=F` COMEX futures): ≥12 months (preferably 2–5 years) of real broker bid/ask ticks with variable spread and UTC timestamps.
2. **EURUSD** (and ideally GBPUSD / USDJPY): ≥12 months of real broker bid/ask ticks (MetaTrader 5 History Center tick export or Dukascopy JForex/CSV export).
3. **Actual Broker Contract Specifications**: Account leverage, stop-out level, real commission/lot round-trip, actual rollover swap table (Wed 3×), and broker symbol suffix mapping.

## 4. Fixed, Checksum-Locked Exploratory Snapshot (3.2 Reproduction Only)
| Symbol | TF | Ticker | Bars | Non-Zero Vol | Gaps | Range (UTC) | SHA-256 (prefix) | Classification |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- | :--- | :--- |
| EURUSD | M5 | `EURUSD=X` | 16966 | 0/16966 | 2 | 2026-09-28 23:00 → 2026-12-21 17:19 | `101f51bb7f85` | PUBLIC_FX_OHLC |
| EURUSD | H1 | `EURUSD=X` | 17196 | 0/17196 | 11 | 2024-03-05 00:00 → 2026-12-21 17:19 | `578dc3326350` | PUBLIC_FX_OHLC |
| GBPUSD | M5 | `GBPUSD=X` | 16969 | 0/16969 | 3 | 2026-09-28 23:00 → 2026-12-21 17:19 | `79de8dd2ef1f` | PUBLIC_FX_OHLC |
| GBPUSD | H1 | `GBPUSD=X` | 17199 | 0/17199 | 10 | 2024-03-05 00:00 → 2026-12-21 17:19 | `ebab0575d414` | PUBLIC_FX_OHLC |
| USDJPY | M5 | `USDJPY=X` | 16899 | 0/16899 | 2 | 2026-09-28 23:00 → 2026-12-21 17:19 | `01e2a56768c9` | PUBLIC_FX_OHLC |
| USDJPY | H1 | `USDJPY=X` | 17100 | 0/17100 | 9 | 2024-03-05 00:00 → 2026-12-21 17:19 | `bc330f9a595a` | PUBLIC_FX_OHLC |
| XAUUSD | M5 | `GC=F` | 13477 | 13434/13477 | 43 | 2026-10-12 04:00 → 2026-12-21 17:09 | `d591ce735557` | COMEX_FUTURES_PROXY |
| XAUUSD | H1 | `GC=F` | 13679 | 13182/13679 | 28 | 2024-07-31 04:00 → 2026-12-21 17:09 | `943d128c3d21` | COMEX_FUTURES_PROXY |

## 5. Local Import Command (When Real Broker Ticks Are Available)
```bash
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./XAUUSD_ticks.csv --symbol XAUUSD.m --broker "YourBroker" --tf M1
npx tsx scripts/import-dukascopy-or-mt5.ts --file ./EURUSD_ticks.csv --symbol EURUSD --broker "YourBroker" --tf M1
```
