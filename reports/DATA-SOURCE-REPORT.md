# FOREX EMPIRE — Real Market Data Source Report

Generated: 2026-12-21T15:58:55.974Z  
Provider: **Yahoo Finance v8 Chart API** (`https://query1.finance.yahoo.com/v8/finance/chart/`)  
Synthetic Runtime Fallback: **DISABLED (Zero synthetic data used in this study)**

## Multi-Year H1 Dataset Coverage (730d Pull)

| Symbol | Feed Ticker | TF | Bars | Start (UTC) | End (UTC) | Missing | Invalid | Dupes | Vol > 0 | Bid/Ask |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| EURUSD | EURUSD=X | H1 | 17288 | 2024-03-05 00:00 | 2026-12-21 15:58 | 64 | 225 | 0 | 0.0% | NO (mid/last only; fixed spread assumption) |
| GBPUSD | GBPUSD=X | H1 | 17290 | 2024-03-05 00:00 | 2026-12-21 15:58 | 44 | 223 | 0 | 0.0% | NO (mid/last only; fixed spread assumption) |
| USDJPY | USDJPY=X | H1 | 17175 | 2024-03-05 00:00 | 2026-12-21 15:58 | 20 | 338 | 0 | 0.0% | NO (mid/last only; fixed spread assumption) |
| AUDUSD | AUDUSD=X | H1 | 17359 | 2024-03-05 00:00 | 2026-12-21 15:58 | 8 | 154 | 0 | 0.0% | NO (mid/last only; fixed spread assumption) |
| USDCAD | USDCAD=X | H1 | 17367 | 2024-03-05 00:00 | 2026-12-21 15:58 | 6 | 146 | 0 | 0.0% | NO (mid/last only; fixed spread assumption) |
| USDCHF | USDCHF=X | H1 | 17219 | 2024-03-05 00:00 | 2026-12-21 15:58 | 42 | 294 | 0 | 0.0% | NO (mid/last only; fixed spread assumption) |
| NZDUSD | NZDUSD=X | H1 | 17360 | 2024-03-05 00:00 | 2026-12-21 15:58 | 10 | 153 | 0 | 0.0% | NO (mid/last only; fixed spread assumption) |
| XAUUSD | GC=F (COMEX proxy) | H1 | 13771 | 2024-07-31 04:00 | 2026-12-21 15:48 | 515 | 3624 | 0 | 96.4% | NO (mid/last only; fixed spread assumption) |

## Spot XAUUSD Check
- `XAUUSD=X` (1h, 3mo) probe result: **DATA UNAVAILABLE (HTTP 404)**
- Active gold dataset uses **COMEX Gold Futures (`GC=F`)**, an exchange-traded futures contract (NOT OTC spot XAUUSD). Roll basis and CME Globex daily maintenance break (17:00–18:00 America/New_York) apply.

## Intraday Timeframe Availability Caps (Yahoo Finance)

| Instrument | Ticker | TF | Range | Status | Bars | Start (UTC) | End (UTC) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EURUSD | EURUSD=X | M30 | 60d | OK | 2865 | 2026-09-28 23:00 | 2026-12-21 15:58 |
| EURUSD | EURUSD=X | M15 | 60d | OK | 5729 | 2026-09-28 23:00 | 2026-12-21 15:58 |
| EURUSD | EURUSD=X | M5 | 60d | OK | 17185 | 2026-09-28 23:00 | 2026-12-21 15:58 |
| EURUSD | EURUSD=X | M1 | 7d | OK | 9594 | 2026-12-11 00:00 | 2026-12-21 15:58 |
| XAUUSD (GC=F) | GC=F | M30 | 60d | OK | 2817 | 2026-10-12 04:00 | 2026-12-21 15:48 |
| XAUUSD (GC=F) | GC=F | M15 | 60d | OK | 5632 | 2026-10-12 04:00 | 2026-12-21 15:48 |
| XAUUSD (GC=F) | GC=F | M5 | 60d | OK | 16890 | 2026-10-12 04:00 | 2026-12-21 15:48 |
| XAUUSD (GC=F) | GC=F | M1 | 7d | OK | 9284 | 2026-12-14 05:00 | 2026-12-21 15:48 |

## Limitations & Licensing
1. Yahoo Finance chart endpoints are unofficial public feeds suitable for **research only**, not institutional live execution.
2. Decentralized Spot FX has **no consolidated global exchange volume**. All 7 `=X` pairs report `0%` volume.
3. No historical tick-level bid/ask quotes are available; backtests use each instrument's configured reference spread assumption plus slippage and commission.
4. For production-grade tick research, import licensed broker/vendor CSVs (e.g. Dukascopy, LMAX, HistData, or MetaTrader 5 exports) via the **Data Health / Import CSV** workflow.
