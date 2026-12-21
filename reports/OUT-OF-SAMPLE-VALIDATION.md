# FOREX EMPIRE 3.1 — Walk-Forward & Out-of-Sample Validation

**Generated:** 2026-12-21T17:00:49.759Z
**Protocol:** 3 chronological rolling folds (18-bar embargo between train/test) on first 80% + untouched final 20% holdout with **BH-FDR `q`-values** & **Deflated Sharpe Probability** across all 36 hypotheses.

## 1. Walk-Forward Folds + Untouched Final 20% Holdout (Pessimistic Costs)
| Symbol | Strategy | Rolling Folds (ExpR, Trades) | Pos Folds | Mean Fold Exp | Holdout Exp | Win CI95 | BH-FDR q | DSR | Verdict |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- | ---: | ---: | :--- |
| EURUSD | `A_london_orb` | F1:0.03R(9) · F2:-0.54R(11) · F3:0.01R(4) | 2/3 | -0.164R | 1.457R | [20.65, 100] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| EURUSD | `B_ny_momentum` | F1:-0.95R(74) · F2:-0.65R(82) · F3:-0.74R(71) | 0/3 | -0.776R | -0.739R | [14.37, 33.52] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `C_trend_pullback` | F1:-0.90R(101) · F2:-0.72R(111) · F3:-0.84R(99) | 0/3 | -0.822R | -1.134R | [4.53, 17.81] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `D_liquidity_sweep` | F1:-0.69R(40) · F2:-0.96R(53) · F3:-1.21R(41) | 0/3 | -0.954R | -0.852R | [12.24, 34.03] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `E_vol_contraction` | F1:-1.17R(20) · F2:-1.00R(14) · F3:-0.60R(16) | 0/3 | -0.921R | -0.814R | [12.5, 50.87] | 0.0009 | 0.0% | **INSUFFICIENT DATA** |
| EURUSD | `F_vwap_reversion` | F1:0.00R(0) · F2:0.00R(0) · F3:0.00R(0) | 0/3 | 0.000R | 0.000R | [0, 0] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| EURUSD | `G_mtf_confirm` | F1:-0.79R(60) · F2:-0.82R(55) · F3:-0.69R(57) | 0/3 | -0.767R | -0.977R | [6.47, 22.77] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `H_session_adaptive` | F1:-0.83R(69) · F2:-0.68R(67) · F3:-0.60R(62) | 0/3 | -0.701R | -0.670R | [16.06, 37.8] | 0.0000 | 0.0% | **REJECTED** |
| EURUSD | `I_no_trade` | F1:0.00R(0) · F2:0.00R(0) · F3:0.00R(0) | 0/3 | 0.000R | 0.000R | [0, 0] | 1.0000 | 0.0% | **RESEARCH ONLY** |
| GBPUSD | `A_london_orb` | F1:-0.53R(15) · F2:-1.13R(12) · F3:-0.71R(17) | 0/3 | -0.787R | -1.365R | [0, 43.45] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| GBPUSD | `B_ny_momentum` | F1:-0.77R(56) · F2:-0.66R(63) · F3:-0.68R(64) | 0/3 | -0.703R | -0.658R | [16.68, 36.55] | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `C_trend_pullback` | F1:-0.97R(92) · F2:-1.06R(80) · F3:-0.94R(87) | 0/3 | -0.988R | -0.917R | [12.78, 28.31] | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `D_liquidity_sweep` | F1:-1.03R(80) · F2:-0.83R(84) · F3:-1.03R(80) | 0/3 | -0.963R | -1.187R | [4.53, 17.81] | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `E_vol_contraction` | F1:-1.24R(14) · F2:-0.92R(13) · F3:-0.34R(6) | 0/3 | -0.832R | -0.531R | [15.36, 53.99] | 0.0951 | 0.0% | **REJECTED** |
| GBPUSD | `F_vwap_reversion` | F1:0.00R(0) · F2:0.00R(0) · F3:0.00R(0) | 0/3 | 0.000R | 0.000R | [0, 0] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| GBPUSD | `G_mtf_confirm` | F1:-0.81R(55) · F2:-0.95R(59) · F3:-0.64R(56) | 0/3 | -0.800R | -0.633R | [15.78, 37.23] | 0.0000 | 0.0% | **REJECTED** |
| GBPUSD | `H_session_adaptive` | F1:-0.80R(60) · F2:-0.89R(54) · F3:-0.65R(67) | 0/3 | -0.780R | -0.599R | [19.18, 42.01] | 0.0002 | 0.0% | **REJECTED** |
| GBPUSD | `I_no_trade` | F1:0.00R(0) · F2:0.00R(0) · F3:0.00R(0) | 0/3 | 0.000R | 0.000R | [0, 0] | 1.0000 | 0.0% | **RESEARCH ONLY** |
| USDJPY | `A_london_orb` | F1:-0.81R(13) · F2:-0.40R(17) · F3:-0.46R(12) | 0/3 | -0.554R | -0.511R | [4.56, 69.94] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `B_ny_momentum` | F1:-0.46R(39) · F2:-0.54R(52) · F3:-0.58R(55) | 0/3 | -0.529R | -0.984R | [8.01, 27.52] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `C_trend_pullback` | F1:-0.92R(98) · F2:-0.79R(104) · F3:-1.17R(71) | 0/3 | -0.962R | -0.913R | [12.75, 28.82] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `D_liquidity_sweep` | F1:-0.79R(109) · F2:-0.95R(84) · F3:-0.92R(79) | 0/3 | -0.886R | -1.035R | [9.27, 24.7] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `E_vol_contraction` | F1:-1.46R(1) · F2:-1.38R(1) · F3:0.00R(0) | 0/3 | -0.945R | 0.000R | [0, 0] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `F_vwap_reversion` | F1:0.00R(0) · F2:0.00R(0) · F3:0.00R(0) | 0/3 | 0.000R | 0.000R | [0, 0] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| USDJPY | `G_mtf_confirm` | F1:-0.62R(52) · F2:-0.78R(62) · F3:-0.87R(60) | 0/3 | -0.758R | -0.872R | [10.38, 29.47] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `H_session_adaptive` | F1:-0.70R(49) · F2:-0.52R(48) · F3:-0.65R(52) | 0/3 | -0.622R | -0.779R | [11.48, 33.64] | 0.0000 | 0.0% | **REJECTED** |
| USDJPY | `I_no_trade` | F1:0.00R(0) · F2:0.00R(0) · F3:0.00R(0) | 0/3 | 0.000R | 0.000R | [0, 0] | 1.0000 | 0.0% | **RESEARCH ONLY** |
| XAUUSD | `A_london_orb` | F1:-0.59R(6) · F2:-0.11R(9) · F3:-0.47R(5) | 0/3 | -0.388R | 0.494R | [28.01, 78.73] | 0.4533 | 0.0% | **INSUFFICIENT DATA** |
| XAUUSD | `B_ny_momentum` | F1:-0.03R(36) · F2:0.01R(48) · F3:0.05R(41) | 2/3 | 0.010R | 0.119R | [34.47, 61.67] | 0.7998 | 0.0% | **RESEARCH ONLY** |
| XAUUSD | `C_trend_pullback` | F1:-0.17R(155) · F2:-0.15R(148) · F3:0.10R(127) | 1/3 | -0.075R | -0.079R | [30.74, 46.94] | 0.7498 | 0.0% | **REJECTED** |
| XAUUSD | `D_liquidity_sweep` | F1:-0.13R(102) · F2:-0.19R(76) · F3:-0.14R(99) | 0/3 | -0.153R | -0.246R | [23.26, 40.4] | 0.0570 | 0.0% | **REJECTED** |
| XAUUSD | `E_vol_contraction` | F1:0.28R(3) · F2:-1.05R(1) · F3:-0.11R(3) | 1/3 | -0.292R | 0.393R | [9.45, 90.55] | 1.0000 | 0.0% | **INSUFFICIENT DATA** |
| XAUUSD | `F_vwap_reversion` | F1:-0.31R(29) · F2:-0.34R(30) · F3:-0.53R(36) | 0/3 | -0.393R | -0.445R | [15.07, 44.22] | 0.0203 | 0.0% | **REJECTED** |
| XAUUSD | `G_mtf_confirm` | F1:-0.13R(47) · F2:-0.07R(41) · F3:0.37R(29) | 1/3 | 0.053R | -0.271R | [19.08, 47.46] | 0.2317 | 0.0% | **REJECTED** |
| XAUUSD | `H_session_adaptive` | F1:-0.08R(36) · F2:-0.03R(33) · F3:-0.06R(27) | 0/3 | -0.056R | -0.082R | [22.74, 51.58] | 1.0000 | 0.0% | **REJECTED** |
| XAUUSD | `I_no_trade` | F1:0.00R(0) · F2:0.00R(0) · F3:0.00R(0) | 0/3 | 0.000R | 0.000R | [0, 0] | 1.0000 | 0.0% | **RESEARCH ONLY** |

## 2. ML Regime Filter Out-of-Sample Audit (From v3.0 Purged 60/20/20)
*Models failing positive pessimistic OOS expectancy with n ≥ 20 are explicitly REJECTED.*

| Symbol | Model | Brier | AUC | Unfilt Exp | Filt Exp | Δ Exp | Trades | Verdict |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| EURUSD | L2 Logistic Regression | 0.2229 | 0.572 | -0.670R | -0.038R | +0.631R | 2 | **REJECTED** |
| EURUSD | Bagged Stump Forest (RF Proxy) | 0.2238 | 0.574 | -0.670R | 1.268R | +1.938R | 1 | **REJECTED** |
| EURUSD | Gradient Boosted Stumps (GBDT Proxy) | 0.2232 | 0.574 | -0.670R | 1.268R | +1.938R | 1 | **REJECTED** |
| EURUSD | Single-Hidden-Layer MLP (Neural Proxy) | 0.2380 | 0.468 | -0.670R | -0.581R | +0.089R | 18 | **REJECTED** |
| GBPUSD | L2 Logistic Regression | 0.2227 | 0.603 | -0.617R | -1.374R | -0.758R | 8 | **REJECTED** |
| GBPUSD | Bagged Stump Forest (RF Proxy) | 0.2249 | 0.589 | -0.617R | -1.391R | -0.774R | 5 | **REJECTED** |
| GBPUSD | Gradient Boosted Stumps (GBDT Proxy) | 0.2237 | 0.600 | -0.617R | -0.829R | -0.212R | 25 | **REJECTED** |
| GBPUSD | Single-Hidden-Layer MLP (Neural Proxy) | 0.2385 | 0.486 | -0.617R | -0.503R | +0.114R | 31 | **REJECTED** |
| USDJPY | L2 Logistic Regression | 0.2487 | 0.554 | -0.781R | -1.003R | -0.222R | 24 | **REJECTED** |
| USDJPY | Bagged Stump Forest (RF Proxy) | 0.2490 | 0.558 | -0.781R | -0.447R | +0.334R | 8 | **REJECTED** |
| USDJPY | Gradient Boosted Stumps (GBDT Proxy) | 0.2473 | 0.575 | -0.781R | -0.296R | +0.485R | 15 | **REJECTED** |
| USDJPY | Single-Hidden-Layer MLP (Neural Proxy) | 0.2494 | 0.531 | -0.781R | -0.889R | -0.108R | 18 | **REJECTED** |
| XAUUSD | L2 Logistic Regression | 0.2444 | 0.564 | -0.079R | 0.382R | +0.461R | 17 | **REJECTED** |
| XAUUSD | Bagged Stump Forest (RF Proxy) | 0.2455 | 0.556 | -0.079R | 0.131R | +0.210R | 23 | **RESEARCH ONLY** |
| XAUUSD | Gradient Boosted Stumps (GBDT Proxy) | 0.2445 | 0.570 | -0.079R | 0.368R | +0.448R | 13 | **REJECTED** |
| XAUUSD | Single-Hidden-Layer MLP (Neural Proxy) | 0.2496 | 0.489 | -0.079R | 0.159R | +0.238R | 12 | **REJECTED** |
