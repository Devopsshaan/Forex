# FOREX EMPIRE 3.1 — Backtest Reproduction & Audit Diff

**Generated:** 2026-12-21T17:00:49.759Z
**Audited Base Commit:** `244e2055dd44486afbd4dbe0d086ccf867622a68` (`git ls-remote` confirmed exact HEAD match; local container has no `.git` folder).
**Committed v3.0 Baseline (36 M5 OOS Hypotheses):** `0` candidates, `5` research-only, `9` insufficient-data, `22` rejected.

## 1. Exact Reproduction vs Fresh Rolling Window (M5 60d, Final 30% OOS, Pessimistic Costs)
| Symbol | Strategy | v3.0 Trades | v3.1 Trades | v3.0 Pess Ret | v3.1 Pess Ret | Δ Ret | v3.0 Verdict | v3.1 Verdict |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- | :--- |
| EURUSD | `A_london_orb` | 3 | 3 | +0.70% | +0.70% | +0.00% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| EURUSD | `B_ny_momentum` | 108 | 109 | -32.20% | -32.20% | +0.00% | REJECTED | REJECTED |
| EURUSD | `C_trend_pullback` | 216 | 217 | -46.02% | -46.39% | -0.37% | REJECTED | REJECTED |
| EURUSD | `D_liquidity_sweep` | 79 | 79 | -30.31% | -30.31% | +0.00% | REJECTED | REJECTED |
| EURUSD | `E_vol_contraction` | 26 | 26 | -9.19% | -9.19% | +0.00% | REJECTED | REJECTED |
| EURUSD | `F_vwap_reversion` | 0 | 0 | +0.00% | +0.00% | +0.00% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| EURUSD | `G_mtf_confirm` | 103 | 104 | -34.87% | -35.37% | -0.50% | REJECTED | REJECTED |
| EURUSD | `H_session_adaptive` | 88 | 88 | -23.57% | -23.57% | +0.00% | REJECTED | REJECTED |
| EURUSD | `I_no_trade` | 0 | 0 | +0.00% | +0.00% | +0.00% | RESEARCH ONLY | RESEARCH ONLY |
| GBPUSD | `A_london_orb` | 10 | 10 | -4.66% | -4.66% | +0.00% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| GBPUSD | `B_ny_momentum` | 116 | 117 | -32.43% | -32.29% | +0.14% | REJECTED | REJECTED |
| GBPUSD | `C_trend_pullback` | 208 | 208 | -48.19% | -48.19% | +0.00% | REJECTED | REJECTED |
| GBPUSD | `D_liquidity_sweep` | 160 | 160 | -48.60% | -48.60% | +0.00% | REJECTED | REJECTED |
| GBPUSD | `E_vol_contraction` | 25 | 25 | -5.65% | -5.65% | +0.00% | REJECTED | REJECTED |
| GBPUSD | `F_vwap_reversion` | 0 | 0 | +0.00% | +0.00% | +0.00% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| GBPUSD | `G_mtf_confirm` | 100 | 100 | -26.83% | -26.83% | +0.00% | REJECTED | REJECTED |
| GBPUSD | `H_session_adaptive` | 106 | 107 | -24.41% | -24.25% | +0.16% | REJECTED | REJECTED |
| GBPUSD | `I_no_trade` | 0 | 0 | +0.00% | +0.00% | +0.00% | RESEARCH ONLY | RESEARCH ONLY |
| USDJPY | `A_london_orb` | 9 | 9 | -2.70% | -2.70% | +0.00% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| USDJPY | `B_ny_momentum` | 99 | 99 | -27.56% | -27.56% | +0.00% | REJECTED | REJECTED |
| USDJPY | `C_trend_pullback` | 210 | 210 | -47.95% | -47.95% | +0.00% | REJECTED | REJECTED |
| USDJPY | `D_liquidity_sweep` | 177 | 177 | -46.44% | -46.43% | +0.01% | REJECTED | REJECTED |
| USDJPY | `E_vol_contraction` | 1 | 1 | +0.00% | +0.00% | +0.00% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| USDJPY | `F_vwap_reversion` | 0 | 0 | +0.00% | +0.00% | +0.00% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| USDJPY | `G_mtf_confirm` | 102 | 99 | -33.74% | -33.85% | -0.11% | REJECTED | REJECTED |
| USDJPY | `H_session_adaptive` | 84 | 85 | -24.25% | -24.17% | +0.08% | REJECTED | REJECTED |
| USDJPY | `I_no_trade` | 0 | 0 | +0.00% | +0.00% | +0.00% | RESEARCH ONLY | RESEARCH ONLY |
| XAUUSD | `A_london_orb` | 15 | 14 | +2.03% | +2.58% | +0.55% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| XAUUSD | `B_ny_momentum` | 108 | 108 | -1.00% | -0.60% | +0.40% | REJECTED | REJECTED |
| XAUUSD | `C_trend_pullback` | 229 | 228 | +2.12% | +3.16% | +1.04% | RESEARCH ONLY | RESEARCH ONLY |
| XAUUSD | `D_liquidity_sweep` | 191 | 193 | -21.60% | -19.18% | +2.42% | REJECTED | REJECTED |
| XAUUSD | `E_vol_contraction` | 5 | 4 | +0.76% | -0.15% | -0.91% | INSUFFICIENT DATA | INSUFFICIENT DATA |
| XAUUSD | `F_vwap_reversion` | 52 | 56 | -13.26% | -12.80% | +0.46% | REJECTED | REJECTED |
| XAUUSD | `G_mtf_confirm` | 60 | 60 | -3.36% | -3.36% | +0.00% | REJECTED | REJECTED |
| XAUUSD | `H_session_adaptive` | 68 | 67 | -1.55% | -1.08% | +0.47% | REJECTED | REJECTED |
| XAUUSD | `I_no_trade` | 0 | 0 | +0.00% | +0.00% | +0.00% | RESEARCH ONLY | RESEARCH ONLY |

## 2. Identified Bugs, Leakage Risks & Assumptions
1. **`server/marketData.ts` legacy `getGlobalTradingSessions()`:** Uses fixed UTC hours (`openH: 7, 16`) rather than IANA DST zones (note: the Global Clock Bar & `scalpingEngine.ts` DO use DST-aware `src/shared/marketClock.ts`).
2. **`G_mtf_confirm` higher-TF proxy:** Uses `EMA50/200` on the same timeframe rather than true resampled `H1`/`H4` completed bars.
3. **Rolling-window drift:** Because Yahoo `5m 60d` is a rolling window, deltas between v3.0 and v3.1 pulls reflect newly arrived/dropped bars — NOT nondeterminism (same bar array produces identical SHA-256 hash & P&L).
4. **No bid/ask OHLC simulation gap:** OHLC engines infer intrabar SL/TP order conservatively (SL first on ambiguous bars) and apply modeled spread multipliers; true tick-by-tick fills require imported bid/ask ticks.
