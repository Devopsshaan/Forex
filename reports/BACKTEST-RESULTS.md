# FOREX EMPIRE — Execution-Grade Backtest Results

Generated: 2026-12-21T15:58:55.974Z  
Execution Model: Signal evaluated on `bar[t-1]` close, filled at `bar[t]` open with round-trip spread, round-trip slippage, commission, NY 17:00 rollover swap (3× Wednesday, skips weekends), entry-bar SL/TP check, and conservative **SL-before-TP** intrabar ambiguity tie-break.

## Full-History vs Untouched 30% OOS Matrix (Selected Highlights)

| Symbol | Strategy | Full Trades | Full Ret % | Full Max DD % | OOS Trades | OOS Ret % | OOS Win % | OOS PF | OOS Sharpe | Ambig. Bars |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| XAUUSD | london_breakout | 216 | -3.91% | 31.63% | 56 | 32.56% | 57.1% | 2.11 | 3.28 | 0 |
| XAUUSD | adaptive_ensemble | 614 | 91.68% | 19.04% | 196 | 27.09% | 42.9% | 1.22 | 1.60 | 0 |
| XAUUSD | breakout | 733 | 121.65% | 20.42% | 235 | 17.61% | 40.9% | 1.11 | 0.93 | 1 |
| USDCAD | mtf_confirm | 277 | -20.78% | 36.92% | 75 | 17.20% | 48.0% | 1.38 | 1.49 | 0 |
| XAUUSD | mtf_confirm | 218 | 7.31% | 13.57% | 73 | 14.76% | 45.2% | 1.34 | 1.44 | 1 |
| AUDUSD | mtf_confirm | 298 | -33.75% | 47.20% | 81 | 9.44% | 45.7% | 1.19 | 0.84 | 0 |
| AUDUSD | trend_following | 645 | -59.34% | 69.07% | 180 | 5.40% | 43.3% | 1.05 | 0.33 | 3 |
| USDCAD | vol_regime_switch | 14 | 3.41% | 3.87% | 5 | 5.24% | 80.0% | 5.79 | 2.14 | 0 |
| USDCAD | london_breakout | 248 | -2.61% | 16.43% | 78 | 5.21% | 42.3% | 1.11 | 0.49 | 1 |
| EURUSD | mean_reversion | 456 | -36.12% | 51.83% | 130 | 4.61% | 41.5% | 1.06 | 0.33 | 4 |
| XAUUSD | momentum | 888 | 66.74% | 25.30% | 305 | 4.55% | 38.7% | 1.02 | 0.22 | 2 |
| NZDUSD | mtf_confirm | 302 | -33.42% | 43.93% | 91 | 3.00% | 42.9% | 1.05 | 0.27 | 0 |
| XAUUSD | mean_reversion | 385 | -27.12% | 37.65% | 116 | 1.73% | 38.8% | 1.02 | 0.14 | 3 |
| XAUUSD | trend_following | 439 | -2.43% | 25.68% | 155 | 1.15% | 38.7% | 1.01 | 0.08 | 1 |
| USDCHF | vol_regime_switch | 9 | -4.08% | 5.16% | 4 | 1.14% | 50.0% | 1.52 | 0.39 | 0 |
| XAUUSD | vol_regime_switch | 24 | 7.83% | 3.54% | 2 | 0.65% | 50.0% | 1.65 | 0.29 | 0 |
| USDJPY | mean_reversion | 449 | -38.69% | 41.76% | 106 | 0.12% | 40.6% | 1.00 | 0.01 | 4 |
| USDCAD | adaptive_ensemble | 518 | -37.48% | 47.99% | 153 | -0.20% | 39.9% | 1.00 | -0.01 | 0 |
| AUDUSD | vol_regime_switch | 7 | -2.08% | 3.21% | 3 | -0.52% | 33.3% | 0.75 | -0.21 | 0 |
| USDJPY | vol_regime_switch | 2 | 0.56% | 1.05% | 1 | -1.05% | 0.0% | 0.00 | 0.00 | 0 |
| USDCHF | ldn_ny_overlap | 266 | -19.85% | 24.91% | 77 | -1.08% | 39.0% | 0.98 | -0.10 | 3 |
| NZDUSD | vol_regime_switch | 7 | -4.89% | 5.32% | 1 | -1.08% | 0.0% | 0.00 | 0.00 | 0 |
| GBPUSD | vol_regime_switch | 6 | -6.07% | 6.11% | 2 | -2.10% | 0.0% | 0.00 | -2173.62 | 0 |
| EURUSD | vol_regime_switch | 8 | -5.62% | 5.62% | 2 | -2.12% | 0.0% | 0.00 | -927.48 | 0 |

## Micro-Account Minimum-Lot Reality Check ($500 & $1,000, Strict 0.01 Min Lot)

| Symbol | Start Balance | Risk % | Trades Executed | Return % | Max Eq DD % | Final Balance |
| --- | --- | --- | --- | --- | --- | --- |
| EURUSD | $500 | 1% | 632 | -44.22% | 51.25% | $278.92 |
| EURUSD | $500 | 2% | 638 | -74.65% | 81.01% | $126.74 |
| EURUSD | $1000 | 1% | 642 | -49.83% | 56.73% | $501.67 |
| EURUSD | $1000 | 2% | 642 | -77.97% | 83.49% | $220.27 |
| XAUUSD | $500 | 1% | 0 | 0.00% | 0.00% | $500.00 |
| XAUUSD | $500 | 2% | 36 | -3.40% | 14.26% | $483.02 |
| XAUUSD | $1000 | 1% | 52 | 0.16% | 6.51% | $1001.62 |
| XAUUSD | $1000 | 2% | 187 | 16.60% | 19.57% | $1166.04 |

> **Why small accounts skip trades under strict 0.01 min lot**: At 1% risk on **$500**, the risk budget is **$5.00**. On standard EURUSD (100k contract), 0.01 lot = $0.10/pip — any stop-loss wider than 50 pips exceeds $5.00, so the risk engine intentionally **skips** the trade rather than silently over-risking the account. Cent/nano lots or higher starting capital are required for strict 1% sizing.

Sample OOS trade ledger exported to `reports/sample-trades-oos.csv` (56 trades).
