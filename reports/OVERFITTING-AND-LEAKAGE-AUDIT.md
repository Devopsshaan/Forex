# FOREX EMPIRE 3.0 — Overfitting, Leakage & Phase 1 Audit

**Generated:** 2026-12-21T16:28:40.753Z

## 1. Phase 1 Audit Finding: `XAUUSD / london_breakout` H1 Anomaly
Latest live Yahoo `GC=F` 730d reproduction (13,772 bars):
| Window | Trades | Win Rate | Net Return | Profit Factor | Max Equity DD |
| :--- | ---: | ---: | ---: | ---: | ---: |
| First 70% IS | 160 | 30.63% | -26.66% | 0.697 | 31.63% |
| Final 30% OOS | 56 | 57.14% | +32.56% | 2.108 | 5.00% |
| Full 100% | 216 | 37.50% | -3.91% | 0.964 | 31.63% |

**Year-by-Year Attribution:**
| Year | Trades | Win Rate | Net P&L |
| :--- | ---: | ---: | ---: |
| 2024 | 41 | 19.5% | -$18,324.50 |
| 2025 | 101 | 32.7% | -$10,932.02 |
| 2026 | 74 | 54.1% | $25,344.78 |

**Root Cause:** Extreme regime dependence + rolling-window drift. Earlier snapshot returned `-3.91%` full-history; latest rolling 730d pull shifted to `-3.91%`. Profits concentrate in 2026 after losing in 2024–2025.

## 2. Other Defects Found & Fixed in 3.0
1. **Sharpe/Sortino Explosion (FIXED in `server/backtester.ts`):** Old code annualized `mean/std` on as few as 2 trades (`GBPUSD vol_regime_switch` = `-2173.62`). Now requires `n >= 10` and `std > 1e-6`, clamped to `±20`, and 3.0 adds proper **daily-equity Sharpe (`√252`)**.
2. **Holdout Selection Bias (FIXED in 3.0):** v2.1 ranked 88 pairs by OOS return to pick walk-forward candidates. 3.0 applies **Benjamini-Hochberg FDR `q`-values** and **Deflated Sharpe Ratio** across ALL 36 tested OOS hypotheses.
3. **Volume Fabrication Guard (ACTIVE):** Yahoo FX returns `0` volume; strategy `F_vwap_reversion` explicitly disables itself instead of faking volume.
4. **AI Validation Embargo (ACTIVE):** Phase 4 uses chronological 60/20/20 splits with an **18-bar embargo** (`>= maxHoldingBars`) between train/val and val/test to prevent label overlap leakage.
5. **No Future-Bar Peeking:** `scalpingSignalAt(i - 1)` strictly executes at `bar[i].open`. London opening range searches strictly backwards (`j < i`).
