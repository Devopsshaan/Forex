# FOREX EMPIRE — Strategy Comparison (8 Instruments × 12 Strategies)

Generated: 2026-12-21T15:58:55.974Z  
Total Executed Backtests: **192** (96 full-history + 96 untouched final-30% OOS)  
Initial Balance: **$100,000** (for clean lot-sizing comparability; see `BACKTEST-RESULTS.md` for $500/$1,000 min-lot tests)  
Risk per Trade: **1.0%** | Max Leverage: **30x** | Commission: **Instrument default** | Slippage: **0.2 pips**

## Aggregate Out-of-Sample Ranking Across All 8 Instruments

| Strategy | Total OOS Trades | Profitable Pairs (/8) | Avg Full Ret % | Avg OOS Ret % | Avg OOS PF | Avg OOS Max DD % | Avg OOS Sharpe |
| --- | --- | --- | --- | --- | --- | --- | --- |
| vol_regime_switch | 20 | 3/8 | -1.37% | 0.02% | 1.214 | 1.75% | -387.310 |
| no_trade_baseline | 0 | 0/8 | 0.00% | 0.00% | — | 0.00% | 0.000 |
| mtf_confirm | 676 | 4/8 | -30.59% | -0.26% | 1.018 | 14.35% | -0.071 |
| london_breakout | 752 | 2/8 | -23.29% | -4.41% | 1.010 | 16.89% | -0.386 |
| ldn_ny_overlap | 592 | 0/8 | -22.21% | -11.28% | 0.775 | 18.86% | -1.210 |
| mean_reversion | 1036 | 3/8 | -52.28% | -13.13% | 0.850 | 23.80% | -1.172 |
| trend_following | 1421 | 2/8 | -52.32% | -18.46% | 0.826 | 28.29% | -1.457 |
| adaptive_ensemble | 1842 | 1/8 | -34.40% | -20.43% | 0.848 | 33.70% | -1.527 |
| breakout | 2301 | 1/8 | -31.90% | -23.43% | 0.861 | 34.35% | -1.479 |
| momentum | 2866 | 1/8 | -59.23% | -31.18% | 0.836 | 42.55% | -1.864 |
| ny_momentum | 2186 | 0/8 | -67.97% | -38.40% | 0.743 | 42.38% | -2.609 |
| neural_prediction | 4304 | 0/8 | -93.99% | -59.69% | 0.744 | 65.80% | -3.513 |

## Key Findings
- **No-Trade Baseline** (`no_trade_baseline`): exactly **0 trades, 0.00% return, 0.00% drawdown** — the risk-free floor every active strategy must beat after transaction costs.
- **Best Single OOS Combination**: **XAUUSD / london_breakout** — OOS Return **32.56%**, Trades **56**, Win Rate **57.1%**, PF **2.108**, Max Eq DD **5.00%**, Sharpe **3.276**.
- **Median Active OOS Combination**: **GBPUSD / breakout** — OOS Return **-17.36%**, Trades **320**, Max Eq DD **28.05%**, Sharpe **-0.924**.
- Single-pair winners do **not** establish a repeatable cross-market edge without multi-regime walk-forward validation.
