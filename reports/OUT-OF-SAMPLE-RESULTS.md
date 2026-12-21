# FOREX EMPIRE 3.0 — Out-of-Sample & Multiple-Testing Results

**Generated:** 2026-12-21T16:28:40.753Z
**Primary OOS Holdout:** Untouched final **30%** of M5 (60d) bars across 4 pairs × 9 strategies = **36 hypotheses**.
**Promotion Criteria for `PAPER TRADING CANDIDATE`:** BH-FDR `q < 0.05`, positive pessimistic OOS expectancy, positive pessimistic return, Deflated Sharpe Probability ≥ 50%, and ≥ 20 trades.

## 1. Classification Tally (36 M5 OOS Hypotheses)
- **PAPER TRADING CANDIDATE:** **0**
- **RESEARCH ONLY:** **5**
- **INSUFFICIENT DATA:** **9**
- **REJECTED:** **22**

## 2. Full M5 Untouched Holdout Table (All 36 Hypotheses)
| Symbol | Strategy | Trades | Norm Ret | Norm Exp | 95% CI (R) | Pess Ret | Pess Exp | Raw p | BH-FDR q | DSR Prob | Verdict |
| :--- | :--- | ---: | ---: | ---: | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| EURUSD | `A_london_orb` | 3 | +1.03% | 0.691R | [0.00, 0.00] | +0.70% | 0.473R | 1.0000 | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| EURUSD | `B_ny_momentum` | 108 | -11.48% | -0.222R | [-0.47, -0.00] | -32.20% | -0.743R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `C_trend_pullback` | 216 | -44.17% | -0.536R | [-0.67, -0.40] | -46.02% | -1.041R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `D_liquidity_sweep` | 79 | -20.87% | -0.589R | [-0.82, -0.36] | -30.31% | -0.946R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `E_vol_contraction` | 26 | -4.96% | -0.388R | [-0.79, 0.03] | -9.19% | -0.738R | 0.0002 | 0.0004 | 0.0% | **REJECTED** |
| EURUSD | `F_vwap_reversion` | 0 | +0.00% | 0.000R | [0.00, 0.00] | +0.00% | 0.000R | 1.0000 | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| EURUSD | `G_mtf_confirm` | 103 | -19.44% | -0.416R | [-0.61, -0.21] | -34.87% | -0.871R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `H_session_adaptive` | 88 | -4.72% | -0.106R | [-0.33, 0.14] | -23.57% | -0.574R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `I_no_trade` | 0 | +0.00% | 0.000R | [0.00, 0.00] | +0.00% | 0.000R | 1.0000 | 1.0000 | 0.0% | **RESEARCH ONLY** |
| GBPUSD | `A_london_orb` | 10 | -3.23% | -0.652R | [-1.26, -0.05] | -4.66% | -0.862R | 0.0127 | 0.0241 | 0.0% | **INSUFFICIENT DATA** |
| GBPUSD | `B_ny_momentum` | 116 | -24.73% | -0.486R | [-0.70, -0.28] | -32.43% | -0.804R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `C_trend_pullback` | 208 | -42.73% | -0.532R | [-0.69, -0.38] | -48.19% | -0.902R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `D_liquidity_sweep` | 160 | -34.72% | -0.529R | [-0.69, -0.35] | -48.60% | -1.104R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `E_vol_contraction` | 25 | -0.25% | -0.016R | [-0.49, 0.50] | -5.65% | -0.525R | 0.0284 | 0.0511 | 0.0% | **REJECTED** |
| GBPUSD | `F_vwap_reversion` | 0 | +0.00% | 0.000R | [0.00, 0.00] | +0.00% | 0.000R | 1.0000 | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| GBPUSD | `G_mtf_confirm` | 100 | -16.76% | -0.363R | [-0.57, -0.16] | -26.83% | -0.675R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `H_session_adaptive` | 106 | -14.90% | -0.300R | [-0.50, -0.05] | -24.41% | -0.631R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `I_no_trade` | 0 | +0.00% | 0.000R | [0.00, 0.00] | +0.00% | 0.000R | 1.0000 | 1.0000 | 0.0% | **RESEARCH ONLY** |
| USDJPY | `A_london_orb` | 9 | -0.07% | -0.011R | [0.00, 0.00] | -2.70% | -0.604R | 1.0000 | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `B_ny_momentum` | 99 | -27.20% | -0.638R | [-0.84, -0.43] | -27.56% | -0.812R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `C_trend_pullback` | 210 | -46.40% | -0.590R | [-0.73, -0.43] | -47.95% | -1.032R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `D_liquidity_sweep` | 177 | -43.83% | -0.648R | [-0.78, -0.49] | -46.44% | -1.027R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `E_vol_contraction` | 1 | -0.60% | -1.204R | [0.00, 0.00] | +0.00% | 0.000R | 1.0000 | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `F_vwap_reversion` | 0 | +0.00% | 0.000R | [0.00, 0.00] | +0.00% | 0.000R | 1.0000 | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `G_mtf_confirm` | 102 | -24.45% | -0.547R | [-0.74, -0.33] | -33.74% | -0.921R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `H_session_adaptive` | 84 | -21.02% | -0.558R | [-0.78, -0.33] | -24.25% | -0.757R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `I_no_trade` | 0 | +0.00% | 0.000R | [0.00, 0.00] | +0.00% | 0.000R | 1.0000 | 1.0000 | 0.0% | **RESEARCH ONLY** |
| XAUUSD | `A_london_orb` | 15 | +2.22% | 0.297R | [-0.45, 1.05] | +2.03% | 0.274R | 0.4665 | 0.7634 | 0.0% | **INSUFFICIENT DATA** |
| XAUUSD | `B_ny_momentum` | 108 | +1.63% | 0.034R | [-0.21, 0.28] | -1.00% | -0.025R | 0.8617 | 1.0000 | 0.0% | **REJECTED** |
| XAUUSD | `C_trend_pullback` | 229 | +3.78% | 0.036R | [-0.11, 0.19] | +2.12% | 0.025R | 0.7788 | 1.0000 | 0.0% | **RESEARCH ONLY** |
| XAUUSD | `D_liquidity_sweep` | 191 | -14.69% | -0.163R | [-0.34, 0.01] | -21.60% | -0.302R | 0.0009 | 0.0018 | 0.0% | **REJECTED** |
| XAUUSD | `E_vol_contraction` | 5 | +0.29% | 0.120R | [0.00, 0.00] | +0.76% | 0.382R | 1.0000 | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| XAUUSD | `F_vwap_reversion` | 52 | -9.05% | -0.362R | [-0.61, -0.08] | -13.26% | -0.616R | 0.0000 | 0.0000 | 0.0% | **REJECTED** |
| XAUUSD | `G_mtf_confirm` | 60 | -0.68% | -0.019R | [-0.30, 0.27] | -3.36% | -0.133R | 0.4256 | 0.7296 | 0.0% | **REJECTED** |
| XAUUSD | `H_session_adaptive` | 68 | -1.66% | -0.045R | [-0.32, 0.25] | -1.55% | -0.054R | 0.7528 | 1.0000 | 0.0% | **REJECTED** |
| XAUUSD | `I_no_trade` | 0 | +0.00% | 0.000R | [0.00, 0.00] | +0.00% | 0.000R | 1.0000 | 1.0000 | 0.0% | **RESEARCH ONLY** |

## 3. Multi-Year H1 OOS Regime Check (Top 10 by Pessimistic Expectancy R)
| Symbol | Strategy | Trades | Pess Ret | Pess Exp | Max DD | Raw p | BH-FDR q | DSR Prob |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| USDJPY | `E_vol_contraction` | 7 | +4.04% | 1.137R | 1.05% | 1.0000 | 1.0000 | 0.0% |
| XAUUSD | `E_vol_contraction` | 2 | +0.41% | 0.415R | 0.50% | 1.0000 | 1.0000 | 0.0% |
| XAUUSD | `F_vwap_reversion` | 13 | +1.18% | 0.184R | 1.55% | 0.5666 | 0.9527 | 6.6% |
| XAUUSD | `G_mtf_confirm` | 63 | +2.47% | 0.081R | 4.19% | 0.6042 | 0.9527 | 5.6% |
| XAUUSD | `A_london_orb` | 142 | +4.63% | 0.068R | 4.76% | 0.5451 | 0.9527 | 6.5% |
| XAUUSD | `H_session_adaptive` | 182 | +3.26% | 0.039R | 5.73% | 0.6692 | 1.0000 | 4.3% |
| EURUSD | `F_vwap_reversion` | 0 | +0.00% | 0.000R | 0.00% | 1.0000 | 1.0000 | 0.0% |
| EURUSD | `I_no_trade` | 0 | +0.00% | 0.000R | 0.00% | 1.0000 | 1.0000 | 0.0% |
| GBPUSD | `F_vwap_reversion` | 0 | +0.00% | 0.000R | 0.00% | 1.0000 | 1.0000 | 0.0% |
| GBPUSD | `I_no_trade` | 0 | +0.00% | 0.000R | 0.00% | 1.0000 | 1.0000 | 0.0% |

## 4. Phase 4 AI Market Regime Filter (Purged/Embargoed 60/20/20, Pessimistic Costs)
| Symbol | Model | Family | Test N | Brier | LogLoss | ECE | AUC | Calib Status | Unfilt Exp | Filt Exp | Δ Exp (R) | Filt Trades |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- | ---: | ---: | ---: | ---: |
| EURUSD | L2 Logistic Regression | Linear Baseline | 3320 | 0.2229 | 0.6376 | 0.0556 | 0.572 | VALIDATED | -0.670R | -0.038R | +0.631R | 2 |
| EURUSD | Bagged Stump Forest (RF Proxy) | Ensemble Tree Proxy | 3320 | 0.2238 | 0.6396 | 0.0509 | 0.574 | VALIDATED | -0.670R | 1.268R | +1.938R | 1 |
| EURUSD | Gradient Boosted Stumps (GBDT Proxy) | Boosting Proxy | 3320 | 0.2232 | 0.6382 | 0.0507 | 0.574 | VALIDATED | -0.670R | 1.268R | +1.938R | 1 |
| EURUSD | Single-Hidden-Layer MLP (Neural Proxy) | Simplified Neural Proxy | 3320 | 0.2380 | 0.6689 | 0.0378 | 0.468 | VALIDATED | -0.670R | -0.581R | +0.089R | 18 |
| GBPUSD | L2 Logistic Regression | Linear Baseline | 3326 | 0.2227 | 0.6368 | 0.0247 | 0.603 | VALIDATED | -0.617R | -1.374R | -0.758R | 8 |
| GBPUSD | Bagged Stump Forest (RF Proxy) | Ensemble Tree Proxy | 3326 | 0.2249 | 0.6417 | 0.0028 | 0.589 | VALIDATED | -0.617R | -1.391R | -0.774R | 5 |
| GBPUSD | Gradient Boosted Stumps (GBDT Proxy) | Boosting Proxy | 3326 | 0.2237 | 0.6390 | 0.0022 | 0.600 | VALIDATED | -0.617R | -0.829R | -0.212R | 25 |
| GBPUSD | Single-Hidden-Layer MLP (Neural Proxy) | Simplified Neural Proxy | 3326 | 0.2385 | 0.6701 | 0.0130 | 0.486 | VALIDATED | -0.617R | -0.503R | +0.114R | 31 |
| USDJPY | L2 Logistic Regression | Linear Baseline | 3312 | 0.2487 | 0.6905 | 0.0281 | 0.554 | VALIDATED | -0.781R | -1.003R | -0.222R | 24 |
| USDJPY | Bagged Stump Forest (RF Proxy) | Ensemble Tree Proxy | 3312 | 0.2490 | 0.6912 | 0.0210 | 0.558 | VALIDATED | -0.781R | -0.447R | +0.334R | 8 |
| USDJPY | Gradient Boosted Stumps (GBDT Proxy) | Boosting Proxy | 3312 | 0.2473 | 0.6877 | 0.0270 | 0.575 | VALIDATED | -0.781R | -0.296R | +0.485R | 15 |
| USDJPY | Single-Hidden-Layer MLP (Neural Proxy) | Simplified Neural Proxy | 3312 | 0.2494 | 0.6920 | 0.0196 | 0.531 | VALIDATED | -0.781R | -0.889R | -0.108R | 18 |
| XAUUSD | L2 Logistic Regression | Linear Baseline | 2629 | 0.2444 | 0.6818 | 0.0122 | 0.564 | VALIDATED | -0.079R | 0.382R | +0.461R | 17 |
| XAUUSD | Bagged Stump Forest (RF Proxy) | Ensemble Tree Proxy | 2629 | 0.2455 | 0.6841 | 0.0133 | 0.556 | VALIDATED | -0.079R | 0.131R | +0.210R | 23 |
| XAUUSD | Gradient Boosted Stumps (GBDT Proxy) | Boosting Proxy | 2629 | 0.2445 | 0.6820 | 0.0133 | 0.570 | VALIDATED | -0.079R | 0.368R | +0.448R | 13 |
| XAUUSD | Single-Hidden-Layer MLP (Neural Proxy) | Simplified Neural Proxy | 2629 | 0.2496 | 0.6924 | 0.0252 | 0.489 | VALIDATED | -0.079R | 0.159R | +0.238R | 12 |

*Honest note:* All AI models evaluate BOTH statistical calibration AND net trading expectancy after pessimistic transaction costs. A neural/ML model with lower Brier score does NOT automatically confer positive trading expectancy.
