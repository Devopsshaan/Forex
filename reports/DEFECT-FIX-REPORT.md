# FOREX EMPIRE 3.2 — Defect Fix Report

**Generated:** 2026-12-21T17:25:56.897Z
**Starting Commit:** `c9aa90bf16bf1736c9a59f410ed21eccd8b3bb9f`
**Preserved Functionality:** All 18 dashboard sections, 3D Global Market Clock Bar, existing v2.1/v3.0/v3.1 reports, compounding lab, and paper trading remain intact. Live real-money execution remains **DISABLED**.

## Fixed Technical & Research Defects
| # | File | Defect Found in 3.1 Review | Fix Implemented in 3.2 | Verification |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `server/marketData.ts` | `getGlobalTradingSessions()` used fixed UTC hours (`openH: 21, 0, 7, 12`), ignoring DST & weekends | Replaced with authentic IANA timezone logic reusing `MARKET_CENTERS`, `isMarketCenterOpenAt`, `findNextMarketCenterTransition`, and `getCenterUtcWindowForDay` from `src/shared/marketClock.ts` | Winter LDN=8–17 UTC; Summer LDN=7–16 UTC; Weekend open=0/4 |
| 2 | `server/htfConfirm.ts` (NEW), `server/scalpingEngine.ts`, `server/backtester.ts` | `G_mtf_confirm` and `mtf_confirm` used a same-timeframe EMA50/200 proxy instead of genuine completed higher-timeframe candles | Built strictly causal `buildCompletedHigherTimeframeSeries()`: aggregates **H1 (3600s) + H4 (14400s)** for M1–M30, **H4 + D1** for H1; only exposes buckets whose `closeTs <= bar.timestamp` (never reads forming bucket) | **11069/16966** EURUSD M5 bars have aligned completed H1+H4 bias; zero leakage check = **PASS** |
| 3 | `server/scalpingEngine.ts` | Mark-to-market liquidation equity omitted accrued rollover swap when holding across NY 17:00 | Deducted `accruedRoll * -swapRate * lots` inside MTM equity loop (matching `server/backtester.ts`) | Unit test `Scalping engine deducts swap and maintains exact trade-sum equity reconciliation` PASS |
| 4 | `server/scalpingEngine.ts` | `rMultiple` divided net P&L by *target* risk budget before lot flooring, distorting micro-account R-multiples | Switched `openPos.riskUsd` to `actualRiskUsd = lots * stopDist * perLotValue` (true dollar risk on floored lot) | Audit check #12 `actual_vs_target_r_mult` PASS |
| 5 | `server/executionAudit.ts` | Only 8 known-value audit checks; missing SHORT fill, Wed 3× swap, USDJPY conversion, floored-lot risk checks | Expanded to **12 deterministic known-value checks** covering all execution identities | **12/12 PASS** |
| 6 | `scripts/run-validation-3.2.ts` | Prior rolling Yahoo pulls drifted across runs | Added checksum-locked local snapshot (`data/snapshot-3.2-real-ohlc.json`) & `reports/dataset-manifest-3.2.json` | SHA-256 verified on every reload |

## Historical Session Bug Impact Measurement
- On the frozen **XAUUSD (GC=F) H1 730d** dataset (13679 bars), **596** bars differed between the old fixed-UTC London window (`07:00–11:59 UTC`) and the authentic DST-aware `Europe/London` window (`08:00–11:59 local`).
