# FOREX EMPIRE 3.1 — Real Tick Data & Provenance Report

**Generated:** 2026-12-21T17:00:49.759Z
**Audited Base Commit:** `244e2055dd44486afbd4dbe0d086ccf867622a68`
**Active Validation Grade:** **EXPLORATORY_CANDLE_BASED**
**Imported Broker Tick Datasets in SQLite:** **0**

## 1. Real External Data Availability Probes
| Source | Target | Result | Notes |
| :--- | :--- | :--- | :--- |
| `datafeed.dukascopy.com` `.bi5` | 2024–2026 bid/ask ticks | **TIMEOUT (AbortError)** | Host unreachable from cloud container |
| `jetta.dukascopy.com` | Mirror feed | **HTTP 403** | Blocked |
| `histdata.com` | Free M1 archives | **HTML Page (HTTP 200)** | Interactive form token required; no direct API |
| Yahoo `XAUUSD=X` | Spot XAUUSD | **HTTP 404** | Spot gold unavailable on Yahoo |
| Yahoo `GC=F` `5m 60d` / `1h 730d` | COMEX Gold Futures | **HTTP 200** | **Instrument proxy ONLY — NOT spot XAUUSD** |
| Yahoo `EURUSD=X`, `GBPUSD=X`, `USDJPY=X` | Public FX OHLC | **HTTP 200** | No bid/ask spread, 0 OTC volume, 60d M5 / 7d M1 cap |

## 2. Ingested Real Public OHLC Datasets (Exploratory Only)
| Symbol | TF | Provider Ticker | Bars | Range (UTC) | Non-Zero Vol | Gaps | Classification |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: | :--- |
| EURUSD | M1 | `EURUSD=X` | 9,474 | 2026-12-11 00:00 → 2026-12-21 17:00 | 0/9474 | 7 | PUBLIC_FX_OHLC |
| EURUSD | M5 | `EURUSD=X` | 16,962 | 2026-09-28 23:00 → 2026-12-21 16:59 | 0/16962 | 7 | PUBLIC_FX_OHLC |
| EURUSD | H1 | `EURUSD=X` | 17,195 | 2024-03-05 00:00 → 2026-12-21 17:00 | 0/17195 | 66 | PUBLIC_FX_OHLC |
| GBPUSD | M1 | `GBPUSD=X` | 9,474 | 2026-12-11 00:00 → 2026-12-21 17:00 | 0/9474 | 7 | PUBLIC_FX_OHLC |
| GBPUSD | M5 | `GBPUSD=X` | 16,965 | 2026-09-28 23:00 → 2026-12-21 17:00 | 0/16965 | 22 | PUBLIC_FX_OHLC |
| GBPUSD | H1 | `GBPUSD=X` | 17,198 | 2024-03-05 00:00 → 2026-12-21 17:00 | 0/17198 | 45 | PUBLIC_FX_OHLC |
| USDJPY | M1 | `USDJPY=X` | 9,414 | 2026-12-11 00:00 → 2026-12-21 17:00 | 0/9414 | 7 | PUBLIC_FX_OHLC |
| USDJPY | M5 | `USDJPY=X` | 16,895 | 2026-09-28 23:00 → 2026-12-21 17:00 | 0/16895 | 5 | PUBLIC_FX_OHLC |
| USDJPY | H1 | `USDJPY=X` | 17,099 | 2024-03-05 00:00 → 2026-12-21 17:00 | 0/17099 | 24 | PUBLIC_FX_OHLC |
| XAUUSD | M1 | `GC=F` | 7,588 | 2026-12-14 05:00 → 2026-12-21 16:50 | 7580/7588 | 14 | COMEX_FUTURES_PROXY (NOT SPOT XAUUSD) |
| XAUUSD | M5 | `GC=F` | 13,474 | 2026-10-12 04:00 → 2026-12-21 16:50 | 13430/13474 | 481 | COMEX_FUTURES_PROXY (NOT SPOT XAUUSD) |
| XAUUSD | H1 | `GC=F` | 13,678 | 2024-07-31 04:00 → 2026-12-21 16:50 | 13181/13678 | 525 | COMEX_FUTURES_PROXY (NOT SPOT XAUUSD) |

## 3. Broker Tick Ingestion Pipeline Built in 3.1
- Module: `server/tickData.ts` + UI: **Data Management → Broker Bid/Ask Tick Ingestion** + CLI: `npx tsx scripts/import-dukascopy-or-mt5.ts`.
- Supports **MetaTrader 5** tick CSV/TSV exports, **Dukascopy** tick CSV, decompressed **Dukascopy `.bi5`** binary decoder (20 bytes/tick big-endian), and generic licensed bid/ask CSVs.
- Enforces UTC timestamp normalization, broker suffix mapping (`XAUUSD.m`, `EURUSD.r`, `GOLD`, separating `GC=F` futures proxy from spot `XAUUSD`), duplicate removal, `ask >= bid` spread validation, spike outlier detection, weekend-aware gap detection, contract specifications, and SHA-256 checksums.
- **No execution-grade claim is made** because zero ≥12-month real broker bid/ask tick datasets are loaded in this container.
