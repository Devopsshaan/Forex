# FOREX EMPIRE 3.2 — Scalping Edge Validation (Exploratory Only)

**Generated:** 2026-12-21T17:25:56.897Z
**Data Grade:** **EXPLORATORY_CANDLE_BASED** *(NOT execution-grade broker tick validation)*
**Split Protocol:** 60% Train / 18-bar embargo / 20% Validation / 18-bar embargo / **20% Untouched Holdout**. Zero new strategies introduced.
**Summary Tally (36 Combinations):** `PAPER TRADING CANDIDATE`: **0** · `RESEARCH ONLY`: **5** · `INSUFFICIENT DATA`: **12** · `REJECTED`: **19**

| Symbol | Strategy | Tr | Holdout Norm | Holdout Pess | ExpR | PF | Win/Lose/Flat Days % | Max DD | Ruin 50% | MeanR CI95 | BH-FDR q | DSR | Verdict |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- | ---: | ---: | :--- | ---: | ---: | :--- |
| EURUSD | `A_london_orb` | 1 | +0.82% | +0.73% | 1.458R | N/A | 7.7%/0%/92.3% | 0.51% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| EURUSD | `B_ny_momentum` | 66 | -9.76% | -24.90% | -0.864R | 0.203 | 0%/92.3%/7.7% | 25.71% | 0% | [-1.09, -0.62] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `C_trend_pullback` | 74 | -32.58% | -34.85% | -1.154R | 0.05 | 0%/100%/0% | 34.85% | 0% | [-1.29, -1.00] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `D_liquidity_sweep` | 52 | -12.36% | -19.96% | -0.852R | 0.225 | 15.4%/76.9%/7.7% | 19.96% | 0% | [-1.14, -0.56] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `E_vol_contraction` | 19 | -5.38% | -7.72% | -0.842R | 0.166 | 15.4%/69.2%/15.4% | 9.05% | 0% | [-1.20, -0.41] | 0.0002 | 0.0% | **INSUFFICIENT DATA** |
| EURUSD | `F_vwap_reversion` | 0 | +0.00% | +0.00% | 0.000R | N/A | 0%/0%/100% | 0% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| EURUSD | `G_mtf_confirm` | 50 | -11.32% | -20.68% | -0.924R | 0.134 | 0%/84.6%/15.4% | 20.68% | 0% | [-1.14, -0.66] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `H_session_adaptive` | 58 | -6.85% | -17.40% | -0.655R | 0.318 | 7.7%/84.6%/7.7% | 17.58% | 0% | [-0.93, -0.33] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `I_no_trade` | 0 | +0.00% | +0.00% | 0.000R | N/A | 0%/0%/100% | 0% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **RESEARCH ONLY** |
| GBPUSD | `A_london_orb` | 5 | -2.99% | -3.36% | -1.364R | 0 | 0%/15.4%/84.6% | 3.36% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| GBPUSD | `B_ny_momentum` | 70 | -15.98% | -20.31% | -0.645R | 0.331 | 0%/92.3%/7.7% | 21.1% | 0% | [-0.89, -0.38] | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `C_trend_pullback` | 100 | -30.12% | -35.54% | -0.874R | 0.189 | 0%/100%/0% | 35.54% | 0% | [-1.07, -0.68] | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `D_liquidity_sweep` | 76 | -26.99% | -36.45% | -1.188R | 0.08 | 0%/100%/0% | 36.45% | 0% | [-1.38, -1.00] | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `E_vol_contraction` | 19 | -0.91% | -5.70% | -0.614R | 0.329 | 15.4%/53.8%/30.8% | 6.86% | 0% | [-1.07, -0.15] | 0.0443 | 0.0% | **INSUFFICIENT DATA** |
| GBPUSD | `F_vwap_reversion` | 0 | +0.00% | +0.00% | 0.000R | N/A | 0%/0%/100% | 0% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| GBPUSD | `G_mtf_confirm` | 38 | -6.35% | -13.21% | -0.742R | 0.268 | 15.4%/61.5%/23.1% | 13.43% | 0% | [-1.10, -0.39] | 0.0002 | 0.0% | **REJECTED** |
| GBPUSD | `H_session_adaptive` | 57 | -5.64% | -16.48% | -0.628R | 0.353 | 15.4%/76.9%/7.7% | 18% | 0% | [-0.90, -0.36] | 0.0002 | 0.0% | **REJECTED** |
| GBPUSD | `I_no_trade` | 0 | +0.00% | +0.00% | 0.000R | N/A | 0%/0%/100% | 0% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **RESEARCH ONLY** |
| USDJPY | `A_london_orb` | 4 | -0.41% | -1.02% | -0.512R | 0.389 | 7.7%/15.4%/76.9% | 1.97% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `B_ny_momentum` | 52 | -23.65% | -22.59% | -0.981R | 0.109 | 0%/92.3%/7.7% | 22.87% | 0% | [-1.19, -0.73] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `C_trend_pullback` | 92 | -33.09% | -34.44% | -0.914R | 0.197 | 0%/100%/0% | 34.79% | 0% | [-1.14, -0.70] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `D_liquidity_sweep` | 84 | -32.89% | -35.38% | -1.035R | 0.146 | 0%/100%/0% | 35.38% | 0% | [-1.20, -0.83] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `E_vol_contraction` | 0 | +0.00% | +0.00% | 0.000R | N/A | 0%/0%/100% | 0% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `F_vwap_reversion` | 0 | +0.00% | +0.00% | 0.000R | N/A | 0%/0%/100% | 0% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `G_mtf_confirm` | 32 | -8.51% | -13.32% | -0.890R | 0.147 | 7.7%/69.2%/23.1% | 13.59% | 0% | [-1.15, -0.55] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `H_session_adaptive` | 49 | -15.36% | -17.46% | -0.780R | 0.225 | 15.4%/76.9%/7.7% | 17.57% | 0% | [-1.06, -0.49] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `I_no_trade` | 0 | +0.00% | +0.00% | 0.000R | N/A | 0%/0%/100% | 0% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **RESEARCH ONLY** |
| XAUUSD* | `A_london_orb` | 11 | +2.85% | +2.72% | 0.497R | 2.055 | 33.3%/16.7%/50% | 2.03% | 0% | [-0.28, 1.27] | 0.4538 | 0.0% | **INSUFFICIENT DATA** |
| XAUUSD* | `B_ny_momentum` | 48 | +4.21% | +2.81% | 0.119R | 1.217 | 50%/33.3%/16.7% | 4.78% | 0% | [-0.22, 0.45] | 0.8092 | 0.0% | **RESEARCH ONLY** |
| XAUUSD* | `C_trend_pullback` | 134 | -3.83% | -5.65% | -0.084R | 0.86 | 33.3%/50%/16.7% | 9.02% | 0% | [-0.30, 0.13] | 0.7081 | 0.0% | **REJECTED** |
| XAUUSD* | `D_liquidity_sweep` | 109 | -7.20% | -12.70% | -0.247R | 0.645 | 0%/100%/0% | 12.97% | 0% | [-0.46, -0.01] | 0.0513 | 0.0% | **REJECTED** |
| XAUUSD* | `E_vol_contraction` | 3 | +0.41% | +0.35% | 0.235R | 1.649 | 8.3%/16.7%/75% | 0.54% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| XAUUSD* | `F_vwap_reversion` | 31 | -1.54% | -7.22% | -0.481R | 0.364 | 8.3%/58.3%/33.3% | 7.22% | 0% | [-0.81, -0.11] | 0.0121 | 0.0% | **REJECTED** |
| XAUUSD* | `G_mtf_confirm` | 15 | -4.67% | -4.74% | -0.651R | 0.247 | 8.3%/41.7%/50% | 5.66% | 0% | [-1.04, -0.16] | 0.0138 | 0.0% | **INSUFFICIENT DATA** |
| XAUUSD* | `H_session_adaptive` | 40 | -0.64% | -1.69% | -0.082R | 0.863 | 41.7%/41.7%/16.7% | 3.94% | 0% | [-0.43, 0.33] | 1.0000 | 0.0% | **REJECTED** |
| XAUUSD* | `I_no_trade` | 0 | +0.00% | +0.00% | 0.000R | N/A | 0%/0%/100% | 0% | 0% | [0.00, 0.00] | 1.0000 | 0.0% | **RESEARCH ONLY** |

*`XAUUSD*` uses COMEX `GC=F` futures proxy — NOT OTC broker spot XAUUSD.

## Conclusion on Durable Scalping Edge
- **No strategy qualifies as a paper-trading candidate.** After realistic pessimistic costs, completed H1+H4 confirmation, and multiple-testing corrections (BH-FDR & DSR), **zero** of 36 combinations show statistically significant positive out-of-sample expectancy.
- **Next Evidence Needed:** Import ≥12–24 months of real broker bid/ask ticks for spot `XAUUSD` and `EURUSD`, then re-run `scripts/run-validation-3.2.ts` before evaluating any new strategy hypotheses.
