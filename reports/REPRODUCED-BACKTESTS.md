# FOREX EMPIRE 3.2 — Reproduced Backtests & Gold Discrepancy Investigation

**Generated:** 2026-12-21T17:25:56.897Z
**Dataset:** Fixed checksum-locked snapshot (`reports/dataset-manifest-3.2.json`, grade **EXPLORATORY_CANDLE_BASED**).

## 1. Investigation: Gold (`GC=F` proxy) `london_breakout` Full-History vs OOS Discrepancy
Earlier v2.1 reported **`-3.91%` full-history** vs **`+32.56%` final 30% OOS** on `XAUUSD` (`GC=F` H1). Re-running on our fixed checksum-locked `GC=F H1 730d` snapshot confirms **why** — there is NO leakage bug; it is **severe regime concentration**:

| Slice | Trades | Return / Net P&L | Win Rate | Profit Factor | Max Eq DD |
| :--- | ---: | ---: | ---: | ---: | ---: |
| Full History (730d) | 222 | +3.63% ($3625.64) | 39.19% | 1.029 | 28.35% |
| First 70% (IS) trades in full run | 164 | $-16461.23 | 34.1% | — | — |
| Final 30% (OOS) trades in full run | 58 | $20086.84 | 53.4% | — | — |
| Final 30% Standalone ($100k reset) | 58 | +23.96% ($23961.86) | 53.45% | 1.71 | 7.41% |

### Chronological Half-Year Breakdown (`GC=F` H1 `london_breakout`)
| Period | Trades | Win Rate | Net P&L ($) |
| :--- | ---: | ---: | ---: |
| 2024-H2 | 39 | 30.8% | $-7471.10 |
| 2025-H1 | 54 | 35.2% | $-3940.17 |
| 2025-H2 | 54 | 31.5% | $-8145.75 |
| 2026-H1 | 35 | 60.0% | $17718.81 |
| 2026-H2 | 40 | 45.0% | $5463.82 |

**Root-Cause Finding:** Gains were heavily concentrated in the trailing gold trending/breakout period, while earlier chop/reversal periods eroded equity. Selecting a strategy off its trailing 30% OOS window creates classic **recency / regime-selection bias**, NOT proof of a durable all-weather edge.

## 2. 36-Strategy Side-by-Side Diff vs v3.0 & v3.1 (Untouched Final 20% Holdout, Pessimistic Costs)
*Material difference on `G_mtf_confirm` reflects replacing the same-timeframe EMA50/200 proxy with genuine strictly causal completed **H1+H4** candles. Other deltas reflect fixed snapshot dates vs earlier rolling Yahoo pulls.*

| Symbol | Strategy | Holdout Trades | 3.2 Pess Ret | Δ vs v3.0 | Δ vs v3.1 | 3.2 Verdict |
| :--- | :--- | ---: | ---: | ---: | ---: | :--- |
| EURUSD | `A_london_orb` | 1 | +0.73% | +0.03% | +0.00% | **INSUFFICIENT DATA** |
| EURUSD | `B_ny_momentum` | 66 | -24.90% | +7.30% | -1.72% | **REJECTED** |
| EURUSD | `C_trend_pullback` | 74 | -34.85% | +11.17% | +0.27% | **REJECTED** |
| EURUSD | `D_liquidity_sweep` | 52 | -19.96% | +10.35% | +0.02% | **REJECTED** |
| EURUSD | `E_vol_contraction` | 19 | -7.72% | +1.47% | -0.62% | **INSUFFICIENT DATA** |
| EURUSD | `F_vwap_reversion` | 0 | +0.00% | +0.00% | +0.00% | **INSUFFICIENT DATA** |
| EURUSD | `G_mtf_confirm` | 50 | -20.68% | +14.19% | +6.25% | **REJECTED** |
| EURUSD | `H_session_adaptive` | 58 | -17.40% | +6.17% | +0.63% | **REJECTED** |
| EURUSD | `I_no_trade` | 0 | +0.00% | +0.00% | +0.00% | **RESEARCH ONLY** |
| GBPUSD | `A_london_orb` | 5 | -3.36% | +1.30% | +0.01% | **INSUFFICIENT DATA** |
| GBPUSD | `B_ny_momentum` | 70 | -20.31% | +12.12% | +0.64% | **REJECTED** |
| GBPUSD | `C_trend_pullback` | 100 | -35.54% | +12.65% | +0.81% | **REJECTED** |
| GBPUSD | `D_liquidity_sweep` | 76 | -36.45% | +12.15% | -0.01% | **REJECTED** |
| GBPUSD | `E_vol_contraction` | 19 | -5.70% | -0.05% | -0.75% | **INSUFFICIENT DATA** |
| GBPUSD | `F_vwap_reversion` | 0 | +0.00% | +0.00% | +0.00% | **INSUFFICIENT DATA** |
| GBPUSD | `G_mtf_confirm` | 38 | -13.21% | +13.62% | +4.18% | **REJECTED** |
| GBPUSD | `H_session_adaptive` | 57 | -16.48% | +7.93% | -0.43% | **REJECTED** |
| GBPUSD | `I_no_trade` | 0 | +0.00% | +0.00% | +0.00% | **RESEARCH ONLY** |
| USDJPY | `A_london_orb` | 4 | -1.02% | +1.68% | +0.00% | **INSUFFICIENT DATA** |
| USDJPY | `B_ny_momentum` | 52 | -22.59% | +4.97% | +0.07% | **REJECTED** |
| USDJPY | `C_trend_pullback` | 92 | -34.44% | +13.51% | +0.00% | **REJECTED** |
| USDJPY | `D_liquidity_sweep` | 84 | -35.38% | +11.06% | +0.00% | **REJECTED** |
| USDJPY | `E_vol_contraction` | 0 | +0.00% | +0.00% | +0.00% | **INSUFFICIENT DATA** |
| USDJPY | `F_vwap_reversion` | 0 | +0.00% | +0.00% | +0.00% | **INSUFFICIENT DATA** |
| USDJPY | `G_mtf_confirm` | 32 | -13.32% | +20.42% | +10.13% | **REJECTED** |
| USDJPY | `H_session_adaptive` | 49 | -17.46% | +6.79% | +0.00% | **REJECTED** |
| USDJPY | `I_no_trade` | 0 | +0.00% | +0.00% | +0.00% | **RESEARCH ONLY** |
| XAUUSD | `A_london_orb` | 11 | +2.72% | +0.69% | +0.00% | **INSUFFICIENT DATA** |
| XAUUSD | `B_ny_momentum` | 48 | +2.81% | +3.81% | +0.00% | **RESEARCH ONLY** |
| XAUUSD | `C_trend_pullback` | 134 | -5.65% | -7.77% | -0.22% | **REJECTED** |
| XAUUSD | `D_liquidity_sweep` | 109 | -12.70% | +8.90% | +0.00% | **REJECTED** |
| XAUUSD | `E_vol_contraction` | 3 | +0.35% | -0.41% | -0.04% | **INSUFFICIENT DATA** |
| XAUUSD | `F_vwap_reversion` | 31 | -7.22% | +6.04% | -0.10% | **REJECTED** |
| XAUUSD | `G_mtf_confirm` | 15 | -4.74% | -1.38% | +0.34% | **INSUFFICIENT DATA** |
| XAUUSD | `H_session_adaptive` | 40 | -1.69% | -0.14% | -0.03% | **REJECTED** |
| XAUUSD | `I_no_trade` | 0 | +0.00% | +0.00% | +0.00% | **RESEARCH ONLY** |
