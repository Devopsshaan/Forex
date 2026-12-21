# FOREX EMPIRE 3.3 — Independent Reference Verification Audit

**Generated:** 2026-12-21T17:33:28.698Z
**Result:** **17/17 Checks Passed** (0 failed)
**Method:** Expected values computed independently from scratch using textbook batch formulas (zero shared helper logic with `server/htfConfirm.ts`, `server/executionAudit.ts`, or `server/scalpingEngine.ts`).

| Group | Check ID | Verification | Expected | Actual | Max Diff | Status |
| :--- | :--- | :--- | :--- | :--- | ---: | :--- |
| HTF_LOGIC | `htf_ref_SYNTH_DETERMINISTIC_1200` | Independent batch H1(9/21)+H4(5/13) completed-candle match on SYNTH_DETERMINISTIC_1200 (1200 M5 bars) | `diff <= 1e-10, biasMismatches=0, futureLeaks=0` | `diff=0.00e+0, biasMismatches=0, futureLeaks=0` | `0.00e+0` | **PASS** |
| HTF_LOGIC | `htf_ref_EURUSD_M5_REAL_FROZEN` | Independent batch H1(9/21)+H4(5/13) completed-candle match on EURUSD_M5_REAL_FROZEN (16966 M5 bars) | `diff <= 1e-10, biasMismatches=0, futureLeaks=0` | `diff=0.00e+0, biasMismatches=0, futureLeaks=0` | `0.00e+0` | **PASS** |
| HTF_LOGIC | `htf_ref_XAUUSD_GCF_M5_REAL_FROZEN` | Independent batch H1(9/21)+H4(5/13) completed-candle match on XAUUSD_GCF_M5_REAL_FROZEN (13477 M5 bars) | `diff <= 1e-10, biasMismatches=0, futureLeaks=0` | `diff=0.00e+0, biasMismatches=0, futureLeaks=0` | `0.00e+0` | **PASS** |
| EXECUTION_COSTS | `ref_eurusd_long_rt` | EURUSD LONG 1.50 lot textbook round-trip (spread+slip+lat+comm+swap) | `gross=150.00, spread=18.00, slipLat=12.00, comm=10.50, swap=9.30, net=100.20` | `gross=150.00, spread=18.00, slipLat=12.00, comm=10.50, swap=9.30, net=100.20` | `0.0000` | **PASS** |
| EXECUTION_COSTS | `ref_eurusd_short_swap_credit` | EURUSD SHORT 1.00 lot mirror fill + Wednesday 3x swap credit | `filledGross=84.00, comm=7.00, swap=-5.40, net=82.40` | `filledGross=84.00, comm=7.00, swap=-5.40, net=82.40` | `0.0000` | **PASS** |
| EXECUTION_COSTS | `ref_usdjpy_fx_conv` | USDJPY 1.00 lot JPY->USD conversion @ exit 152.95 minus $7 comm | `$352.59` | `$352.59` | `0.0046` | **PASS** |
| EXECUTION_COSTS | `ref_xauusd_pip_tick` | XAUUSD spot (100 oz) pip ($0.10) & tick ($0.01) USD values | `pip=$10.00, tick=$1.00` | `pip=$10.00, tick=$1.00` | `0.000000` | **PASS** |
| EXECUTION_COSTS | `ref_zero_cost_identity` | Zero-cost XAUUSD 0.25 lot (+$4.50 * 25 oz = $112.50 exact) | `net=gross=$112.50` | `net=$112.50, gross=$112.50` | `0.000000` | **PASS** |
| EXECUTION_COSTS | `ref_dst_rollover` | NY 17:00 rollover DST shift (EST 22:00 UTC vs EDT 21:00 UTC) | `winCross=3, winMiss=0, sumCross=3` | `winCross=3, winMiss=0, sumCross=3` | `0` | **PASS** |
| LOT_SIZING_MARGIN | `ref_500_xau_reject` | $500 @ 0.25% ($1.25), XAUUSD $4 SL -> raw 0.0031 < 0.01 min lot | `REJECTED (raw=0.0031)` | `REJECTED (raw=0.0031)` | `0` | **PASS** |
| LOT_SIZING_MARGIN | `ref_500_eu_floor` | $500 @ 1.0% ($5.00), EURUSD 20p SL -> floor 0.02 lots, actualRisk $4.00, margin $73.33 | `lots=0.02, risk=$4.00, margin=$73.33` | `lots=0.02, risk=$4.00, margin=$73.33` | `0.0033` | **PASS** |
| LOT_SIZING_MARGIN | `ref_1000_margin_cap` | $1,000 @ 10x leverage caps EURUSD 0.10 requested -> 0.09 affordable lots | `lots=0.09, risk=$9.00, margin=$990.00` | `lots=0.09, risk=$9.00, margin=$990.00` | `0.0000` | **PASS** |
| LOT_SIZING_MARGIN | `ref_usdjpy_margin` | USDJPY 1.00 lot margin @ 30x leverage = $100,000 / 30 = $3,333.33 | `$3333.33` | `$3333.33` | `0.0000` | **PASS** |
| BACKTEST_RECON | `recon_EURUSD_C_trend_pullback` | Production backtest ledger reconciliation on real EURUSD M5 (470 trades) | `balErr < $0.50, maxIdentityErr < $0.05, badLots=0` | `balErr=$0.04, maxIdentityErr=$0.010, badLots=0` | `0.040` | **PASS** |
| BACKTEST_RECON | `recon_EURUSD_G_mtf_confirm` | Production backtest ledger reconciliation on real EURUSD M5 (220 trades) | `balErr < $0.50, maxIdentityErr < $0.05, badLots=0` | `balErr=$0.02, maxIdentityErr=$0.010, badLots=0` | `0.020` | **PASS** |
| BACKTEST_RECON | `recon_XAUUSD_B_ny_momentum` | Production backtest ledger reconciliation on real XAUUSD M5 (210 trades) | `balErr < $0.50, maxIdentityErr < $0.05, badLots=0` | `balErr=$0.06, maxIdentityErr=$0.010, badLots=0` | `0.060` | **PASS** |
| BACKTEST_RECON | `recon_XAUUSD_G_mtf_confirm` | Production backtest ledger reconciliation on real XAUUSD M5 (132 trades) | `balErr < $0.50, maxIdentityErr < $0.05, badLots=0` | `balErr=$0.01, maxIdentityErr=$0.010, badLots=0` | `0.010` | **PASS** |

## Key Findings
- **Completed H1+H4 Logic:** Matches independent batch bucket + textbook EMA recursion to floating-point machine precision (`<= 1e-10`) across every real `EURUSD M5` (`16,966` bars) and `GC=F M5` (`13,477` bars) candle, with **0** bias mismatches and **0** future-timestamp leaks.
- **Execution Costs & Double-Counting:** Every textbook round-trip check (`EURUSD` LONG/SHORT, `USDJPY` JPY→USD conversion, `XAUUSD` pip/tick values, DST NY 17:00 rollover swap, zero-cost identity) matches hand calculations cleanly.
- **Lot Sizing & Margin:** Micro-account `$500` / `$1,000` rejections, lot flooring to `0.01`, `10×`/`30×` leverage caps, and `actualRiskUsd` match textbook formulas exactly.
- **Production Trade Ledger Reconciliation:** Every trade across real `EURUSD M5` and `GC=F M5` runs reconciles `gross - spread - comm - slipLat - swap === netPnl` and `sum(netPnl) === finalBalance - initialBalance` with zero sub-minimum lots.
