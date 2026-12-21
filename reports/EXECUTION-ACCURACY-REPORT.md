# FOREX EMPIRE 3.2 — Backtester & Execution Accuracy Report

**Generated:** 2026-12-21T17:25:56.897Z
**Deterministic Audit Suite Result:** **12/12 PASS**

## 1. Independently Calculated Known-Value Checks
| Check ID | Verification | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- |
| `pip_val_eurusd` | EURUSD pip value (100k contract, 0.0001 pip) | `$10.0000` | `$10.0000` | **PASS** |
| `tick_val_usdjpy` | USDJPY tick value @ 150.00 (currency conversion) | `$0.6667` | `$0.6667` | **PASS** |
| `pip_val_xauusd` | XAUUSD spot pip value (100 oz, $0.10 pip) | `$10.0000` | `$10.0000` | **PASS** |
| `margin_eurusd` | EURUSD required margin (1 lot @ 1.1000, 30x) | `$3666.67` | `$3666.67` | **PASS** |
| `min_lot_rejection` | XAUUSD $500 micro-account rejects sub-0.01 lot | `REJECTED (BELOW_MIN_LOT)` | `REJECTED (BELOW_MIN_LOT (raw=0.0050 < min=0.01))` | **PASS** |
| `bid_ask_fills` | LONG enters at ask+slip/lat and exits at bid-slip/lat | `1.10013 / 1.10097` | `1.10013 / 1.10097` | **PASS** |
| `partial_fill` | Partial fill caps lots to liquidity; rejects below min lot | `PARTIAL(0.5) / REJECTED` | `PARTIAL(0.5) / REJECTED` | **PASS** |
| `pnl_identity` | Realized P&L identity (no double-counted spread/slippage) | `$75.00` | `$75.00` | **PASS** |
| `short_bid_ask_fills` | SHORT enters at bid-slip/lat and exits at ask+slip/lat | `1.10097 / 1.10013` | `1.10097 / 1.10013` | **PASS** |
| `wednesday_triple_swap` | NY 17:00 rollover swap (Wed 3x, Tue 1x, Fri->Sun 0x) | `Wed=3, Tue=1, Wknd=0` | `Wed=3, Tue=1, Wknd=0` | **PASS** |
| `currency_conversion_usdjpy` | USDJPY P&L converts JPY gain via 1/exitPrice ($100.00) | `$100.00` | `$100.00` | **PASS** |
| `actual_vs_target_r_mult` | Floored lot sizing exposes true actualRiskUsd ($9.88 on 0.19 lots) | `0.19 lots / $9.88 risk` | `0.19 lots / $9.88 risk` | **PASS** |

## 2. Verified Mathematical Formulas (Zero Double-Counting)
- **Bid/Ask Execution:** LONG enters `ASK + slip + latency`, exits `BID - slip - latency`. SHORT enters `BID - slip - latency`, exits `ASK + slip + latency`.
- **Intrabar SL/TP Ambiguity:** Conservative **SL-before-TP** tie-break whenever both SL and TP are touched inside one OHLC candle.
- **Gap Stop-Loss Fills:** LONG SL fills at `min(SL, bar.open - halfSpread) - slip`; SHORT SL fills at `max(SL, bar.open + halfSpread) + slip`.
- **Rollover Swap:** Counts 17:00 `America/New_York` transitions (`3×` Wednesday, `1×` Mon/Tue/Thu, `0×` Fri→Sun). **Fixed in 3.2:** `scalpingEngine.ts` now deducts accrued swap in mark-to-market liquidation equity.
- **Lot Sizing & R-Multiple:** Floors strictly to `lotStep` (`0.01`), rejects `< 0.01` (`BELOW_MIN_LOT`), caps by margin (`leverage`). **Fixed in 3.2:** `rMultiple` uses `actualRiskUsd = lots * stopDist * perLotValue` instead of pre-flooring target risk budget.
- **Known OHLC Approximation Disclosure:** Without real tick bid/ask sequences, intrabar spread variation is modeled via session/news multipliers and candle-based fills remain `EXPLORATORY_CANDLE_BASED`. Minor FX translation drift can exist on `USDJPY` between entry-bar and exit-bar `1 / price` conversion factors.
