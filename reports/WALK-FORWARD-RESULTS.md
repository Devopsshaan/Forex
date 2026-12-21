# FOREX EMPIRE — Walk-Forward, Cost & Slippage Stress Testing

Generated: 2026-12-21T15:58:55.974Z  
Window: Tail **4,000 real H1 bars** per tested instrument with purged & embargoed folds, 600-run Monte Carlo resampling, cost multipliers, slippage stress, and leakage assertions.

## Purged Walk-Forward Summary

| Role | Symbol | Strategy | Avg IS % | Avg OOS % | Overfit Gap % | MC P05 ($) | MC P50 ($) | MC P95 ($) | P95 Max DD % | Prob Loss % | Leakage |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Top OOS | XAUUSD | london_breakout | 14.81% | 3.13% | 11.68% | $112330 | $133194 | $150955 | 8.83% | 0.2% | PASS |
| Top OOS | XAUUSD | adaptive_ensemble | 12.56% | 3.55% | 9.01% | $99577 | $134163 | $170203 | 23.49% | 5.5% | PASS |
| Top OOS | XAUUSD | breakout | 14.70% | -1.20% | 15.89% | $81478 | $119136 | $158302 | 32.45% | 22.2% | PASS |
| Benchmark | EURUSD | trend_following | 0.55% | -4.72% | 5.27% | $59521 | $83182 | $110187 | 44.06% | 84.7% | PASS |
| Benchmark | XAUUSD | trend_following | 15.85% | 3.36% | 12.49% | $77763 | $104405 | $130625 | 29.94% | 37.5% | PASS |

## Cost Multiplier & Slippage Stress

### XAUUSD / london_breakout (Top OOS)
| Cost Mult | Net Profit ($) | Return % | Profit Factor |
| --- | --- | --- | --- |
| 0.5× | 32648.04 | 32.65% | 2.11 |
| 1.0× | 32557.22 | 32.56% | 2.11 |
| 1.5× | 32490.44 | 32.49% | 2.10 |
| 2.0× | 28946.10 | 28.95% | 1.95 |
| 3.0× | 25279.57 | 25.28% | 1.80 |

| Slippage (pips) | Net Profit ($) | Return % |
| --- | --- | --- |
| 0.0 | 32609.12 | 32.61% |
| 0.5 | 32503.41 | 32.50% |
| 1.0 | 32265.00 | 32.27% |
| 2.0 | 28610.60 | 28.61% |
| 3.5 | 24865.01 | 24.87% |

### XAUUSD / adaptive_ensemble (Top OOS)
| Cost Mult | Net Profit ($) | Return % | Profit Factor |
| --- | --- | --- | --- |
| 0.5× | 32664.23 | 32.66% | 1.26 |
| 1.0× | 32938.46 | 32.94% | 1.26 |
| 1.5× | 28237.80 | 28.24% | 1.23 |
| 2.0× | 23425.61 | 23.43% | 1.19 |
| 3.0× | 26343.86 | 26.34% | 1.22 |

| Slippage (pips) | Net Profit ($) | Return % |
| --- | --- | --- |
| 0.0 | 33108.60 | 33.11% |
| 0.5 | 30442.02 | 30.44% |
| 1.0 | 27874.24 | 27.87% |
| 2.0 | 22559.65 | 22.56% |
| 3.5 | 20965.92 | 20.97% |

### XAUUSD / breakout (Top OOS)
| Cost Mult | Net Profit ($) | Return % | Profit Factor |
| --- | --- | --- | --- |
| 0.5× | 19911.82 | 19.91% | 1.13 |
| 1.0× | 20541.38 | 20.54% | 1.13 |
| 1.5× | 18456.03 | 18.46% | 1.12 |
| 2.0× | 18271.23 | 18.27% | 1.12 |
| 3.0× | 10226.39 | 10.23% | 1.06 |

| Slippage (pips) | Net Profit ($) | Return % |
| --- | --- | --- |
| 0.0 | 20710.82 | 20.71% |
| 0.5 | 18499.06 | 18.50% |
| 1.0 | 18175.03 | 18.18% |
| 2.0 | 17317.56 | 17.32% |
| 3.5 | 8722.98 | 8.72% |

### EURUSD / trend_following (Benchmark)
| Cost Mult | Net Profit ($) | Return % | Profit Factor |
| --- | --- | --- | --- |
| 0.5× | -11617.32 | -11.62% | 0.88 |
| 1.0× | -17743.94 | -17.74% | 0.83 |
| 1.5× | -28128.76 | -28.13% | 0.73 |
| 2.0× | -31940.87 | -31.94% | 0.70 |
| 3.0× | -45032.81 | -45.03% | 0.55 |

| Slippage (pips) | Net Profit ($) | Return % |
| --- | --- | --- |
| 0.0 | -17185.45 | -17.19% |
| 0.5 | -28784.56 | -28.78% |
| 1.0 | -32767.50 | -32.77% |
| 2.0 | -49044.30 | -49.04% |
| 3.5 | -62887.49 | -62.89% |

### XAUUSD / trend_following (Benchmark)
| Cost Mult | Net Profit ($) | Return % | Profit Factor |
| --- | --- | --- | --- |
| 0.5× | 4924.70 | 4.92% | 1.05 |
| 1.0× | 4939.48 | 4.94% | 1.05 |
| 1.5× | 4261.76 | 4.26% | 1.04 |
| 2.0× | 4704.96 | 4.70% | 1.05 |
| 3.0× | 6004.02 | 6.00% | 1.06 |

| Slippage (pips) | Net Profit ($) | Return % |
| --- | --- | --- |
| 0.0 | 4868.56 | 4.87% |
| 0.5 | 4796.30 | 4.80% |
| 1.0 | 4465.52 | 4.47% |
| 2.0 | 4098.37 | 4.10% |
| 3.5 | 4833.63 | 4.83% |
