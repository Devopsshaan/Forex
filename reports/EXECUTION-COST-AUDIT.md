# FOREX EMPIRE 3.0 — Execution & Transaction Cost Audit

**Generated:** 2026-12-21T16:28:40.753Z

## 1. Simulated Execution Realism
| Parameter | Normal Scenario | Pessimistic Scenario |
| :--- | :--- | :--- |
| Base Spread | Configured typical spread | **1.35×** typical spread |
| Commission (round-trip/lot) | Instrument baseline | Baseline **+$3.00/lot** |
| Slippage (per fill side) | 0.2p FX / 0.4p Gold | **0.6p FX / 1.2p Gold** |
| Execution Latency Penalty | 0.05p FX / 0.2p Gold | **0.2p FX / 0.5p Gold** |
| News Window Widening (12:25–14:00 & 17:55–19:15 UTC) | **2.2×** spread | **3.5×** spread |
| Asian / Off-Hours Widening | **1.4×** spread | **1.8×** spread |
| Max Spread Rejection Cap | 3.0p FX / 6.0p Gold | 4.0p FX / 8.0p Gold |
| SL/TP Intrabar Ambiguity | Worst-case **SL hit first** | Worst-case **SL hit first** |
| SL Gap Fill | Filled at `min(SL, open)` / `max(SL, open)` ± slippage | Same + wider slippage |
| Minimum Lot & Step | `0.01` lot (no fractional rounding up) | `0.01` lot |
| Rollover Swap | NY 17:00 boundaries, 3× Wednesday, skip weekends | 1.2× long carry drag |
| Daily Loss Halt | Stops trading for remainder of UTC day at **-3.0%** | Same |

## 2. Phase 1 Cost Non-Monotonicity Explanation
In v2.1 `XAUUSD trend_following`, increasing cost from `1.0×` to `3.0×` shifted `entryPrice`, which shifted fixed ATR-based SL/TP levels and changed which historical bars stopped out — a **path-dependency artifact**, not a free-lunch edge. In 3.0, transaction cost totals (spread, commission, slippage/latency, swap) are tracked explicitly alongside gross mid-price P&L.

## 3. Full M5 Cost Drag Breakdown ($100,000 Base)
| Symbol | Strategy | Trades | Spread $ | Comm $ | Slip+Lat $ | Swap $ | Total Norm $ | Total Pess $ | Ambiguous Bars |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| EURUSD | `A_london_orb` | 28 | $2,326.79 | $1,997.38 | $1,426.70 | $0.00 | $5,750.87 | $10,762.68 | 0 |
| EURUSD | `B_ny_momentum` | 387 | $29,115.98 | $18,592.21 | $13,280.15 | $0.00 | $60,988.34 | $88,328.92 | 0 |
| EURUSD | `C_trend_pullback` | 827 | $46,167.71 | $30,996.84 | $22,140.60 | $501.15 | $99,806.30 | $95,682.11 | 1 |
| EURUSD | `D_liquidity_sweep` | 267 | $21,776.82 | $14,625.38 | $10,446.70 | $30.57 | $46,879.47 | $72,669.75 | 1 |
| EURUSD | `E_vol_contraction` | 93 | $9,148.59 | $5,603.01 | $4,002.15 | $123.22 | $18,876.97 | $34,968.50 | 1 |
| EURUSD | `F_vwap_reversion` | 0 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | 0 |
| EURUSD | `G_mtf_confirm` | 304 | $19,521.22 | $13,027.56 | $9,305.40 | -$18.04 | $41,836.14 | $64,787.39 | 1 |
| EURUSD | `H_session_adaptive` | 325 | $25,167.63 | $16,284.66 | $11,631.90 | $23.04 | $53,107.23 | $84,234.09 | 1 |
| EURUSD | `I_no_trade` | 0 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | 0 |
| GBPUSD | `A_london_orb` | 51 | $5,430.48 | $3,416.28 | $2,440.20 | $0.00 | $11,286.96 | $20,737.41 | 0 |
| GBPUSD | `B_ny_momentum` | 400 | $33,142.54 | $15,500.73 | $11,071.95 | $0.00 | $59,715.22 | $66,558.75 | 0 |
| GBPUSD | `C_trend_pullback` | 799 | $53,330.91 | $25,589.13 | $18,277.95 | $44.47 | $97,242.46 | $94,049.25 | 0 |
| GBPUSD | `D_liquidity_sweep` | 536 | $43,630.63 | $21,239.33 | $15,170.95 | $127.46 | $80,168.37 | $88,141.03 | 0 |
| GBPUSD | `E_vol_contraction` | 76 | $9,718.00 | $4,536.14 | $3,240.10 | $73.52 | $17,567.76 | $27,191.75 | 0 |
| GBPUSD | `F_vwap_reversion` | 0 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | 0 |
| GBPUSD | `G_mtf_confirm` | 331 | $26,208.51 | $12,679.59 | $9,056.85 | $285.22 | $48,230.17 | $64,058.33 | 0 |
| GBPUSD | `H_session_adaptive` | 361 | $30,253.61 | $14,133.42 | $10,095.30 | $17.52 | $54,499.85 | $65,502.51 | 0 |
| GBPUSD | `I_no_trade` | 0 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | 0 |
| USDJPY | `A_london_orb` | 58 | $3,741.29 | $4,618.60 | $2,078.50 | $0.00 | $10,438.39 | $18,367.20 | 0 |
| USDJPY | `B_ny_momentum` | 331 | $19,064.89 | $16,828.63 | $7,561.32 | $0.00 | $43,454.84 | $48,979.35 | 2 |
| USDJPY | `C_trend_pullback` | 747 | $33,175.54 | $30,538.48 | $13,762.45 | $146.71 | $77,623.18 | $74,405.35 | 1 |
| USDJPY | `D_liquidity_sweep` | 659 | $36,257.78 | $33,262.53 | $14,984.47 | $906.77 | $85,411.55 | $83,791.77 | 1 |
| USDJPY | `E_vol_contraction` | 4 | $423.03 | $342.30 | $154.00 | $0.00 | $919.33 | $863.15 | 0 |
| USDJPY | `F_vwap_reversion` | 0 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | 0 |
| USDJPY | `G_mtf_confirm` | 325 | $18,146.19 | $16,805.53 | $7,551.38 | $129.02 | $42,632.12 | $58,724.46 | 1 |
| USDJPY | `H_session_adaptive` | 311 | $17,826.40 | $16,528.47 | $7,429.99 | $0.00 | $41,784.86 | $48,845.08 | 1 |
| USDJPY | `I_no_trade` | 0 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | 0 |
| XAUUSD | `A_london_orb` | 44 | $891.75 | $284.27 | $487.32 | $0.00 | $1,663.34 | $2,981.18 | 0 |
| XAUUSD | `B_ny_momentum` | 329 | $7,463.80 | $1,607.34 | $2,755.44 | $12.76 | $11,839.34 | $10,383.32 | 3 |
| XAUUSD | `C_trend_pullback` | 818 | $20,437.92 | $4,832.94 | $8,285.04 | $124.81 | $33,680.71 | $45,644.46 | 3 |
| XAUUSD | `D_liquidity_sweep` | 598 | $17,098.72 | $4,078.20 | $6,991.20 | $165.07 | $28,333.19 | $41,075.69 | 3 |
| XAUUSD | `E_vol_contraction` | 29 | $922.07 | $213.99 | $366.84 | $93.61 | $1,596.51 | $2,529.83 | 0 |
| XAUUSD | `F_vwap_reversion` | 171 | $3,569.62 | $911.82 | $1,563.12 | $41.82 | $6,086.38 | $10,043.39 | 0 |
| XAUUSD | `G_mtf_confirm` | 244 | $5,259.62 | $1,245.30 | $2,134.80 | $21.87 | $8,661.59 | $13,513.18 | 1 |
| XAUUSD | `H_session_adaptive` | 248 | $5,568.80 | $1,301.23 | $2,230.68 | $96.57 | $9,197.28 | $9,037.54 | 2 |
| XAUUSD | `I_no_trade` | 0 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 | 0 |
