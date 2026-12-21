# FOREX EMPIRE 3.0 — Scalping Data Audit

**Generated:** 2026-12-21T16:28:40.753Z
**Classification:** **EXPLORATORY CANDLE-BASED** (NOT execution-grade broker bid/ask tick validation)

## 1. Real Provider Availability Probes
| Provider / Endpoint | Target | Result | Implications |
| :--- | :--- | :--- | :--- |
| `datafeed.dukascopy.com` `.bi5` | Tick archives (2025–2026) | **TIMEOUT / Aborted** | Historical broker bid/ask tick data unavailable in container |
| `jetta.dukascopy.com` | Tick feed mirror | **HTTP 403** | Blocked |
| `stooq.com` | FX CSV downloads | **HTTP 403** | Blocked |
| Yahoo `XAUUSD=X` | Spot Gold | **HTTP 404** | Spot XAUUSD unavailable; COMEX `GC=F` futures proxy used separately |
| Yahoo `EURUSD=X` `1m` `30d` | 30-day M1 | **HTTP 422** | Hard API cap at ~7–8 days for M1 |
| Yahoo `1m` `7d` | Priority 4 pairs | **HTTP 200** | ~1 week only — far below ≥12-month scalping requirement |
| Yahoo `5m` `60d` | Priority 4 pairs | **HTTP 200** | Primary exploratory scalping window (~2 months) |
| Yahoo `1h` `730d` | Priority 4 pairs | **HTTP 200** | Multi-year regime stability check (~2 years) |

## 2. Ingested Real Datasets Summary
| Symbol | TF | Provider Symbol | Bars | Date Range (UTC) | Non-Zero Vol | Gaps | Clamped OHLC | Status |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: | ---: | :--- |
| EURUSD | M1 | `EURUSD=X` | 9,442 | 2026-12-11 00:00 → 2026-12-21 16:27 | 0/9,442 | 6 | 0 | LIVE |
| EURUSD | M5 | `EURUSD=X` | 16,911 | 2026-09-28 23:00 → 2026-12-21 16:27 | 0/16,911 | 5 | 0 | LIVE |
| EURUSD | H1 | `EURUSD=X` | 17,289 | 2024-03-05 00:00 → 2026-12-21 16:27 | 0/17,289 | 64 | 0 | LIVE |
| GBPUSD | M1 | `GBPUSD=X` | 9,442 | 2026-12-11 00:00 → 2026-12-21 16:27 | 0/9,442 | 6 | 0 | LIVE |
| GBPUSD | M5 | `GBPUSD=X` | 16,942 | 2026-09-28 23:00 → 2026-12-21 16:27 | 0/16,942 | 20 | 0 | LIVE |
| GBPUSD | H1 | `GBPUSD=X` | 17,291 | 2024-03-05 00:00 → 2026-12-21 16:27 | 0/17,291 | 44 | 0 | LIVE |
| USDJPY | M1 | `USDJPY=X` | 9,381 | 2026-12-11 00:00 → 2026-12-21 16:27 | 0/9,381 | 7 | 0 | LIVE |
| USDJPY | M5 | `USDJPY=X` | 16,870 | 2026-09-28 23:00 → 2026-12-21 16:27 | 0/16,870 | 5 | 0 | LIVE |
| USDJPY | H1 | `USDJPY=X` | 17,176 | 2024-03-05 00:00 → 2026-12-21 16:27 | 0/17,176 | 20 | 0 | LIVE |
| XAUUSD | M1 | `GC=F` | 7,559 | 2026-12-14 05:00 → 2026-12-21 16:17 | 7,551/7,559 | 10 | 0 | DELAYED |
| XAUUSD | M5 | `GC=F` | 13,458 | 2026-10-12 04:00 → 2026-12-21 16:17 | 13,417/13,458 | 471 | 0 | DELAYED |
| XAUUSD | H1 | `GC=F` | 13,772 | 2024-07-31 04:00 → 2026-12-21 16:17 | 13,275/13,772 | 515 | 0 | DELAYED |

## 3. Critical Data Limitations
- **No Bid/Ask Tick Quotes:** Yahoo Chart API supplies mid/last OHLC bars without historical bid, ask, or live spread. Spreads are modeled with explicit session/news multipliers (`normal` vs `pessimistic`).
- **OTC FX Volume Absent:** Yahoo Spot FX (`=X`) reports `0` volume on all bars. Strategy **F (VWAP Mean Reversion)** explicitly checks `hasRealVolume` and self-disables (`INSUFFICIENT_VOLUME_DATA`) on zero-volume FX feeds rather than fabricating volume.
- **COMEX `GC=F` vs Spot `XAUUSD`:** `GC=F` is an exchange-traded gold futures contract with daily maintenance breaks and futures volume — not broker OTC XAUUSD spot.
- **Zero Synthetic Prices:** No missing bars, spreads, or volumes are fabricated for profitability claims.
- **Next Step for Execution-Grade Tick Validation:** Import ≥12 months of licensed broker CSV tick/M1 data (bid, ask, real spread, volume) using the app's **Data Import** endpoint (`POST /api/datasets/import-csv`).
