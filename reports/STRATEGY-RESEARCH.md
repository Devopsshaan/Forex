# FOREX EMPIRE 3.0 — Scalping Strategy Research

**Generated:** 2026-12-21T16:28:40.753Z
**Execution Rule:** Strictly causal — signals evaluate on completed `bar[t-1]`, execute on `bar[t]` open. Zero look-ahead.

## 1. Independent Strategy Specifications (A–I)
| ID | Name | SL Rule | TP Rule | Timeout | Real Vol Required | Logic Summary |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `A_london_orb` | A. London Opening-Range Breakout | 1.2× ATR | 2.2× ATR | 18 bars | No | Breaks 08:00–08:30 LDN opening range during 08:30–11:30 LDN; skips wide >2.5x ATR ranges. |
| `B_ny_momentum` | B. New York Momentum Continuation | 1.3× ATR | 2.2× ATR | 14 bars | No | 4-bar impulse > 0.8x ATR aligned with EMA9/21 during 08:00–12:00 NY. |
| `C_trend_pullback` | C. Trend Pullback Scalping | 1.2× ATR | 2× ATR | 16 bars | No | EMA20/50 trend with touch pullback into EMA20 zone and rejection candle confirmation. |
| `D_liquidity_sweep` | D. Liquidity Sweep Reversal | 1.1× ATR | 1.8× ATR | 12 bars | No | Wick sweep beyond 20-bar high/low that closes back inside the range. |
| `E_vol_contraction` | E. Volatility Contraction Breakout | 1.3× ATR | 2.4× ATR | 18 bars | No | ATR(5)/ATR(20) < 0.65 compression squeeze breaking 12-bar range. |
| `F_vwap_reversion` | F. Session VWAP Mean Reversion | 1.2× ATR | 1.6× ATR | 12 bars | YES (gated) | Fades ±1.8σ distance from volume-weighted session VWAP; disabled when volume is absent. |
| `G_mtf_confirm` | G. Multi-Timeframe Trend Confirm | 1.5× ATR | 2.5× ATR | 20 bars | No | Causal EMA50/200 higher-TF proxy bias + EMA9/21 entry trigger. |
| `H_session_adaptive` | H. Session-Dependent Adaptive | 1.3× ATR | 2.1× ATR | 16 bars | No | Routes London ORB (LDN open), Trend Pullback (LDN/NY overlap), Vol Squeeze (other active), flat in dead zone. |
| `I_no_trade` | I. No-Trade Baseline | 1× ATR | 1× ATR | 0 bars | No | Zero-risk benchmark: 0 trades, 0% return, 0% drawdown. |

## 2. Full M5 (60d Exploratory) Performance — Normal vs Pessimistic Costs
*Note: Full-window metrics include the in-sample region; use `OUT-OF-SAMPLE-RESULTS.md` for holdout decisions.*

| Symbol | Strategy | Trades | Norm Ret | Norm Exp | Pess Ret | Pess Exp | Max Eq DD (Norm) | Volume Gate |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| EURUSD | `A_london_orb` | 28 | +1.27% | 0.095R | -3.68% | -0.254R | 2.53% | OK |
| EURUSD | `B_ny_momentum` | 387 | -45.13% | -0.306R | -75.69% | -0.774R | 46.36% | OK |
| EURUSD | `C_trend_pullback` | 827 | -80.98% | -0.398R | -87.00% | -0.866R | 81.15% | OK |
| EURUSD | `D_liquidity_sweep` | 267 | -52.89% | -0.560R | -69.74% | -0.948R | 52.89% | OK |
| EURUSD | `E_vol_contraction` | 93 | -19.31% | -0.458R | -34.03% | -0.863R | 20.65% | OK |
| EURUSD | `F_vwap_reversion` | 0 | +0.00% | 0.000R | +0.00% | 0.000R | 0.00% | GATED (0 vol) |
| EURUSD | `G_mtf_confirm` | 304 | -48.75% | -0.436R | -69.41% | -0.802R | 48.75% | OK |
| EURUSD | `H_session_adaptive` | 325 | -37.55% | -0.286R | -67.60% | -0.706R | 37.75% | OK |
| EURUSD | `I_no_trade` | 0 | +0.00% | 0.000R | +0.00% | 0.000R | 0.00% | OK |
| GBPUSD | `A_london_orb` | 51 | -12.78% | -0.532R | -20.55% | -0.832R | 13.02% | OK |
| GBPUSD | `B_ny_momentum` | 400 | -60.95% | -0.466R | -67.06% | -0.724R | 61.10% | OK |
| GBPUSD | `C_trend_pullback` | 799 | -84.80% | -0.468R | -87.59% | -0.964R | 84.80% | OK |
| GBPUSD | `D_liquidity_sweep` | 536 | -78.08% | -0.563R | -86.59% | -1.064R | 78.08% | OK |
| GBPUSD | `E_vol_contraction` | 76 | -14.74% | -0.416R | -24.49% | -0.834R | 19.39% | OK |
| GBPUSD | `F_vwap_reversion` | 0 | +0.00% | 0.000R | +0.00% | 0.000R | 0.00% | GATED (0 vol) |
| GBPUSD | `G_mtf_confirm` | 331 | -53.07% | -0.454R | -69.04% | -0.813R | 53.07% | OK |
| GBPUSD | `H_session_adaptive` | 361 | -58.80% | -0.487R | -63.36% | -0.729R | 59.59% | OK |
| GBPUSD | `I_no_trade` | 0 | +0.00% | 0.000R | +0.00% | 0.000R | 0.00% | OK |
| USDJPY | `A_london_orb` | 58 | -4.34% | -0.149R | -14.33% | -0.503R | 5.98% | OK |
| USDJPY | `B_ny_momentum` | 331 | -56.77% | -0.503R | -53.35% | -0.650R | 56.83% | OK |
| USDJPY | `C_trend_pullback` | 747 | -85.17% | -0.507R | -87.19% | -0.936R | 85.17% | OK |
| USDJPY | `D_liquidity_sweep` | 659 | -79.65% | -0.479R | -86.06% | -0.895R | 79.65% | OK |
| USDJPY | `E_vol_contraction` | 4 | -1.97% | -0.991R | -1.41% | -1.418R | 1.97% | OK |
| USDJPY | `F_vwap_reversion` | 0 | +0.00% | 0.000R | +0.00% | 0.000R | 0.00% | GATED (0 vol) |
| USDJPY | `G_mtf_confirm` | 325 | -54.42% | -0.480R | -67.13% | -0.777R | 54.63% | OK |
| USDJPY | `H_session_adaptive` | 311 | -51.82% | -0.466R | -54.35% | -0.647R | 51.82% | OK |
| USDJPY | `I_no_trade` | 0 | +0.00% | 0.000R | +0.00% | 0.000R | 0.00% | OK |
| XAUUSD | `A_london_orb` | 44 | -1.16% | -0.049R | -1.87% | -0.081R | 7.91% | OK |
| XAUUSD | `B_ny_momentum` | 329 | +9.21% | 0.058R | +0.16% | 0.005R | 9.55% | OK |
| XAUUSD | `C_trend_pullback` | 818 | -6.68% | -0.013R | -33.20% | -0.110R | 24.49% | OK |
| XAUUSD | `D_liquidity_sweep` | 598 | -19.83% | -0.070R | -33.78% | -0.157R | 24.06% | OK |
| XAUUSD | `E_vol_contraction` | 29 | -4.50% | -0.314R | -4.11% | -0.332R | 5.80% | OK |
| XAUUSD | `F_vwap_reversion` | 171 | -22.83% | -0.300R | -26.88% | -0.399R | 23.38% | OK |
| XAUUSD | `G_mtf_confirm` | 244 | -10.88% | -0.090R | -13.40% | -0.136R | 18.02% | OK |
| XAUUSD | `H_session_adaptive` | 248 | -1.65% | -0.009R | -10.49% | -0.124R | 13.26% | OK |
| XAUUSD | `I_no_trade` | 0 | +0.00% | 0.000R | +0.00% | 0.000R | 0.00% | OK |
