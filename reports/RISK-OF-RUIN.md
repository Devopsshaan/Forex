# FOREX EMPIRE — Risk-of-Ruin Analysis (50% Drawdown Ruin Definition)

Generated: 2026-12-21T15:58:55.974Z  
Definition of Ruin: Account equity falls to or below **50% of starting capital** at any point during the simulation horizon.

## Risk-of-Ruin Across Position Risk Levels (Accumulation, 24 Months, 1,000 Iterations)

| Source | Pair / Strategy | Start | Risk % / Trade | Win % | Mean R | Prob Ruin % | Prob < Start % | P50 Max DD % | P95 Max DD % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Best OOS | XAUUSD/london_breakout | $500 | 0.5% | 57.1% | +0.513R | 0.0% | 0.0% | 2.9% | 5.0% |
| Best OOS | XAUUSD/london_breakout | $500 | 1% | 57.1% | +0.513R | 0.0% | 0.0% | 5.8% | 9.8% |
| Best OOS | XAUUSD/london_breakout | $500 | 2% | 57.1% | +0.513R | 0.0% | 0.0% | 11.3% | 18.8% |
| Best OOS | XAUUSD/london_breakout | $500 | 5% | 57.1% | +0.513R | 0.0% | 0.0% | 26.4% | 41.4% |
| Best OOS | XAUUSD/london_breakout | $1000 | 0.5% | 57.1% | +0.513R | 0.0% | 0.0% | 2.9% | 5.0% |
| Best OOS | XAUUSD/london_breakout | $1000 | 1% | 57.1% | +0.513R | 0.0% | 0.0% | 5.8% | 9.8% |
| Best OOS | XAUUSD/london_breakout | $1000 | 2% | 57.1% | +0.513R | 0.0% | 0.0% | 11.3% | 18.8% |
| Best OOS | XAUUSD/london_breakout | $1000 | 5% | 57.1% | +0.513R | 0.0% | 0.0% | 26.4% | 41.4% |
| Median OOS | GBPUSD/breakout | $500 | 0.5% | 38.1% | -0.051R | 0.6% | 89.1% | 27.4% | 42.4% |
| Median OOS | GBPUSD/breakout | $500 | 1% | 38.1% | -0.051R | 34.9% | 90.4% | 48.5% | 56.3% |
| Median OOS | GBPUSD/breakout | $500 | 2% | 38.1% | -0.051R | 81.8% | 93.9% | 56.1% | 68.7% |
| Median OOS | GBPUSD/breakout | $500 | 5% | 38.1% | -0.051R | 99.2% | 99.4% | 61.9% | 83.9% |
| Median OOS | GBPUSD/breakout | $1000 | 0.5% | 38.1% | -0.051R | 0.6% | 89.1% | 27.4% | 42.4% |
| Median OOS | GBPUSD/breakout | $1000 | 1% | 38.1% | -0.051R | 34.9% | 90.4% | 48.5% | 56.3% |
| Median OOS | GBPUSD/breakout | $1000 | 2% | 38.1% | -0.051R | 81.8% | 93.9% | 56.1% | 68.7% |
| Median OOS | GBPUSD/breakout | $1000 | 5% | 38.1% | -0.051R | 99.2% | 99.4% | 61.9% | 83.9% |

## Key Risk Engineering Conclusions
1. **IID bootstrap understates real tail risk**: Real losing streaks cluster during choppy regimes, macro shocks, and spread spikes.
2. Raising risk per trade from **0.5% → 5.0%** scales drawdown variance violently without creating positive expectancy where none exists.
3. For a $500–$1,000 account, **capital preservation and cent/micro-lot sizing** matter far more than aggressive compounding targets.
