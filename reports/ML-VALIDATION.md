# FOREX EMPIRE — Chronological Machine Learning Validation

Generated: 2026-12-21T15:58:55.974Z  
Split Protocol: **Strict chronological 60% train / 20% validation / 20% untouched test** with horizon-matched embargoes. Ensemble inverse-Brier weights fit strictly on **validation (`yVal`)**.

## Honest Implementation Disclosure
- **Evaluated inside Node.js runtime**: Logistic Regression, Random Forest (Stump Bag proxy), Gradient Boosted Stumps (XGBoost-style proxy), **Neural MLP (Simplified Proxy)**, and Brier-weighted Ensemble.
- **NOT executed in this Node.js environment**: Deep PyTorch **LSTM, TCN, and Transformer** architectures (Python blueprints are bundled at `models/architectures.py` in the exported ZIP).

## Out-of-Sample Model Metrics (Tail 3,000 Real H1 Bars per Instrument)

| Symbol | Gate | Cal Status | ECE | Brier Raw | Brier Platt | Brier Iso | Best Model (Acc / Brier / AUC) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| EURUSD | ACTIONABLE_CANDIDATE | VALIDATED | 0.0212 | 0.2459 | 0.2460 | 0.2544 | Random Forest (Stump Bag) (57.3% / 0.2447 / 0.529) |
| GBPUSD | NO TRADE | VALIDATED | 0.0308 | 0.2513 | 0.2504 | 0.2721 | Neural MLP (Simplified Proxy) (47.5% / 0.2522 / 0.539) |
| USDJPY | NO TRADE | VALIDATED | 0.0091 | 0.2476 | 0.2460 | 0.2462 | Logistic Regression (55.7% / 0.2478 / 0.534) |
| AUDUSD | ACTIONABLE_CANDIDATE | VALIDATED | 0.0020 | 0.2475 | 0.2473 | 0.2516 | Random Forest (Stump Bag) (55.7% / 0.2468 / 0.506) |
| USDCAD | NO TRADE | VALIDATED | 0.0144 | 0.2486 | 0.2485 | 0.2560 | Neural MLP (Simplified Proxy) (54.2% / 0.2481 / 0.567) |
| USDCHF | NO TRADE | VALIDATED | 0.0340 | 0.2496 | 0.2502 | 0.2527 | Gradient Boosted Stumps (48.0% / 0.2502 / 0.524) |
| NZDUSD | NO TRADE | VALIDATED | 0.0529 | 0.2490 | 0.2518 | 0.2593 | Random Forest (Stump Bag) (56.3% / 0.2479 / 0.517) |
| XAUUSD | NO TRADE | VALIDATED | 0.0052 | 0.2487 | 0.2487 | 0.2701 | Random Forest (Stump Bag) (54.2% / 0.2481 / 0.514) |

## Detailed Per-Model OOS Comparison (EURUSD & XAUUSD/GC=F)
### EURUSD
| Model | Test n | Accuracy | Brier | Log Loss | ROC AUC |
| --- | --- | --- | --- | --- | --- |
| Logistic Regression | 592 | 56.9% | 0.2455 | 0.6842 | 0.523 |
| Random Forest (Stump Bag) | 592 | 57.3% | 0.2447 | 0.6825 | 0.529 |
| Gradient Boosted Stumps | 592 | 57.3% | 0.2453 | 0.6836 | 0.520 |
| Neural MLP (Simplified Proxy) | 592 | 57.3% | 0.2450 | 0.6831 | 0.532 |
| Validated Ensemble | 592 | 57.3% | 0.2450 | 0.6832 | 0.529 |

### XAUUSD
| Model | Test n | Accuracy | Brier | Log Loss | ROC AUC |
| --- | --- | --- | --- | --- | --- |
| Logistic Regression | 592 | 54.4% | 0.2494 | 0.6921 | 0.492 |
| Random Forest (Stump Bag) | 592 | 54.2% | 0.2481 | 0.6893 | 0.514 |
| Gradient Boosted Stumps | 592 | 53.9% | 0.2483 | 0.6898 | 0.514 |
| Neural MLP (Simplified Proxy) | 592 | 51.3% | 0.2493 | 0.6917 | 0.509 |
| Validated Ensemble | 592 | 53.5% | 0.2486 | 0.6903 | 0.509 |

> **Interpretation**: A naive 50/50 coin-flip baseline achieves **Brier = 0.2500** and **Log Loss = 0.6931**. Any model hovering near Brier ~0.25 provides minimal directional edge before transaction costs.
