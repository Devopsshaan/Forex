# FOREX EMPIRE 3.0 — Micro-Account Feasibility ($500 & $1,000)

**Generated:** 2026-12-21T16:28:40.753Z
**Assumptions:** No recurring deposits (primary test), compounding strictly after realized gains, `0.01` min lot, `30×` max leverage, `3%` daily loss limit, pessimistic transaction costs.

## 1. $500 & $1,000 Reality Check (M5 60d, Pessimistic Costs)
| Symbol | Strategy | Start | Risk | Trades | MinLot Rej | Margin Rej | Final $ | Return | Max DD | Win Day % | Ruin 50% |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| EURUSD | `H_session_adaptive` | $500 | 0.5% | 331 | 0 | 0 | $191.11 | -61.78% | 61.8% | 6.3% | 70.4% |
| EURUSD | `H_session_adaptive` | $500 | 1% | 227 | 0 | 0 | $97.93 | -80.41% | 80.5% | 6.3% | 100% |
| EURUSD | `H_session_adaptive` | $1000 | 0.5% | 323 | 0 | 0 | $353.31 | -64.67% | 64.7% | 6.3% | 90.8% |
| EURUSD | `H_session_adaptive` | $1000 | 1% | 220 | 0 | 0 | $178.37 | -82.16% | 82.2% | 6.3% | 100% |
| EURUSD | `C_trend_pullback` | $500 | 0.5% | 546 | 459 | 0 | $95.62 | -80.88% | 81.0% | 0% | 86% |
| EURUSD | `C_trend_pullback` | $500 | 1% | 312 | 0 | 0 | $54.95 | -89.01% | 89.2% | 0% | 100% |
| EURUSD | `C_trend_pullback` | $1000 | 0.5% | 573 | 0 | 0 | $139.61 | -86.04% | 86.1% | 0% | 99.8% |
| EURUSD | `C_trend_pullback` | $1000 | 1% | 290 | 0 | 0 | $105.42 | -89.46% | 89.6% | 0% | 100% |
| EURUSD | `A_london_orb` | $500 | 0.5% | 29 | 0 | 0 | $480.95 | -3.81% | 5.5% | 7.9% | 0% |
| EURUSD | `A_london_orb` | $500 | 1% | 27 | 0 | 0 | $466.58 | -6.68% | 10.6% | 9.5% | 0% |
| EURUSD | `A_london_orb` | $1000 | 0.5% | 29 | 0 | 0 | $964.09 | -3.59% | 5.4% | 9.5% | 0% |
| EURUSD | `A_london_orb` | $1000 | 1% | 27 | 0 | 0 | $929.66 | -7.03% | 11.1% | 9.5% | 0% |
| EURUSD | `I_no_trade` | $500 | 0.5% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| EURUSD | `I_no_trade` | $500 | 1% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| EURUSD | `I_no_trade` | $1000 | 0.5% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| EURUSD | `I_no_trade` | $1000 | 1% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `H_session_adaptive` | $500 | 0.5% | 287 | 0 | 0 | $205.93 | -58.81% | 58.8% | 14.3% | 86.8% |
| GBPUSD | `H_session_adaptive` | $500 | 1% | 221 | 0 | 0 | $126.73 | -74.65% | 74.7% | 12.7% | 100% |
| GBPUSD | `H_session_adaptive` | $1000 | 0.5% | 281 | 0 | 0 | $391.15 | -60.89% | 60.9% | 14.3% | 96.4% |
| GBPUSD | `H_session_adaptive` | $1000 | 1% | 218 | 0 | 0 | $239.56 | -76.04% | 76.0% | 14.3% | 100% |
| GBPUSD | `C_trend_pullback` | $500 | 0.5% | 470 | 575 | 0 | $95.35 | -80.93% | 80.9% | 0% | 100% |
| GBPUSD | `C_trend_pullback` | $500 | 1% | 286 | 0 | 0 | $54.25 | -89.15% | 89.2% | 0% | 100% |
| GBPUSD | `C_trend_pullback` | $1000 | 0.5% | 526 | 0 | 0 | $137.61 | -86.24% | 86.2% | 0% | 100% |
| GBPUSD | `C_trend_pullback` | $1000 | 1% | 255 | 0 | 0 | $108.01 | -89.20% | 89.2% | 0% | 100% |
| GBPUSD | `A_london_orb` | $500 | 0.5% | 55 | 0 | 0 | $407.65 | -18.47% | 18.5% | 9.5% | 0% |
| GBPUSD | `A_london_orb` | $500 | 1% | 47 | 0 | 0 | $348.00 | -30.40% | 30.5% | 9.5% | 0% |
| GBPUSD | `A_london_orb` | $1000 | 0.5% | 55 | 0 | 0 | $803.95 | -19.60% | 19.7% | 9.5% | 0% |
| GBPUSD | `A_london_orb` | $1000 | 1% | 47 | 0 | 0 | $688.75 | -31.13% | 31.2% | 7.9% | 0% |
| GBPUSD | `I_no_trade` | $500 | 0.5% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `I_no_trade` | $500 | 1% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `I_no_trade` | $1000 | 0.5% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `I_no_trade` | $1000 | 1% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `H_session_adaptive` | $500 | 0.5% | 244 | 0 | 0 | $247.53 | -50.49% | 50.5% | 12.7% | 57.4% |
| USDJPY | `H_session_adaptive` | $500 | 1% | 206 | 0 | 0 | $150.92 | -69.82% | 69.9% | 12.7% | 99.8% |
| USDJPY | `H_session_adaptive` | $1000 | 0.5% | 242 | 0 | 0 | $475.41 | -52.46% | 52.5% | 12.7% | 76.8% |
| USDJPY | `H_session_adaptive` | $1000 | 1% | 203 | 0 | 0 | $283.08 | -71.69% | 71.8% | 12.7% | 100% |
| USDJPY | `C_trend_pullback` | $500 | 0.5% | 580 | 72 | 0 | $70.25 | -85.95% | 86.0% | 0% | 99.4% |
| USDJPY | `C_trend_pullback` | $500 | 1% | 273 | 0 | 0 | $58.28 | -88.34% | 88.3% | 0% | 100% |
| USDJPY | `C_trend_pullback` | $1000 | 0.5% | 529 | 8 | 0 | $130.23 | -86.98% | 87.0% | 0% | 100% |
| USDJPY | `C_trend_pullback` | $1000 | 1% | 268 | 0 | 0 | $107.41 | -89.26% | 89.3% | 0% | 100% |
| USDJPY | `A_london_orb` | $500 | 0.5% | 61 | 0 | 0 | $435.08 | -12.98% | 14.2% | 20.6% | 0% |
| USDJPY | `A_london_orb` | $500 | 1% | 60 | 0 | 0 | $375.83 | -24.83% | 26.9% | 20.6% | 0% |
| USDJPY | `A_london_orb` | $1000 | 0.5% | 61 | 0 | 0 | $862.61 | -13.74% | 15.0% | 20.6% | 0% |
| USDJPY | `A_london_orb` | $1000 | 1% | 60 | 0 | 0 | $749.31 | -25.07% | 27.2% | 20.6% | 0% |
| USDJPY | `I_no_trade` | $500 | 0.5% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `I_no_trade` | $500 | 1% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `I_no_trade` | $1000 | 0.5% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `I_no_trade` | $1000 | 1% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `H_session_adaptive` | $500 | 0.5% | 1 | 235 | 0 | $497.03 | -0.59% | 0.7% | 0% | 0% |
| XAUUSD | `H_session_adaptive` | $500 | 1% | 25 | 204 | 0 | $483.68 | -3.26% | 7.1% | 8.2% | 0% |
| XAUUSD | `H_session_adaptive` | $1000 | 0.5% | 28 | 202 | 0 | $976.77 | -2.32% | 4.0% | 9.8% | 0% |
| XAUUSD | `H_session_adaptive` | $1000 | 1% | 121 | 66 | 0 | $862.03 | -13.80% | 18.0% | 29.5% | 0% |
| XAUUSD | `C_trend_pullback` | $500 | 0.5% | 15 | 1404 | 0 | $496.48 | -0.70% | 2.6% | 4.9% | 0% |
| XAUUSD | `C_trend_pullback` | $500 | 1% | 137 | 1115 | 0 | $352.25 | -29.55% | 31.6% | 18% | 0.2% |
| XAUUSD | `C_trend_pullback` | $1000 | 0.5% | 205 | 1034 | 0 | $804.22 | -19.58% | 23.4% | 23% | 0% |
| XAUUSD | `C_trend_pullback` | $1000 | 1% | 475 | 252 | 0 | $589.19 | -41.08% | 44.3% | 23% | 0.4% |
| XAUUSD | `A_london_orb` | $500 | 0.5% | 0 | 53 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `A_london_orb` | $500 | 1% | 17 | 33 | 0 | $504.83 | +0.97% | 5.6% | 8.2% | 0% |
| XAUUSD | `A_london_orb` | $1000 | 0.5% | 18 | 32 | 0 | $999.59 | -0.04% | 3.1% | 8.2% | 0% |
| XAUUSD | `A_london_orb` | $1000 | 1% | 44 | 0 | 0 | $992.73 | -0.73% | 10.9% | 16.4% | 0% |
| XAUUSD | `I_no_trade` | $500 | 0.5% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `I_no_trade` | $500 | 1% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `I_no_trade` | $1000 | 0.5% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `I_no_trade` | $1000 | 1% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |

## 2. Aspirational Monthly Withdrawal Math ($5,000 & $10,000/mo)
*Pure arithmetic — NOT a promise or forecast.*

| Target $/mo | Monthly Return | Required Capital | Req. %/mo on $500 | Req. %/mo on $1,000 | Feasibility |
| ---: | ---: | ---: | ---: | ---: | :--- |
| $5,000.00 | 1% | $500,000.00 | 1000% | 500% | Institutional benchmark range (1–2%/mo net). |
| $5,000.00 | 2% | $250,000.00 | 1000% | 500% | Institutional benchmark range (1–2%/mo net). |
| $5,000.00 | 3% | $166,666.67 | 1000% | 500% | Strong professional target; requires verified positive expectancy. |
| $5,000.00 | 5% | $100,000.00 | 1000% | 500% | Strong professional target; requires verified positive expectancy. |
| $5,000.00 | 10% | $50,000.00 | 1000% | 500% | Exceptional top-decile target; unverified at multi-year scale. |
| $5,000.00 | 20% | $25,000.00 | 1000% | 500% | High-risk aggressive return; extreme drawdown probability. |
| $5,000.00 | 50% | $10,000.00 | 1000% | 500% | Extreme outlier territory; historically unsustainable without severe ruin risk. |
| $10,000.00 | 1% | $1,000,000.00 | 2000% | 1000% | Institutional benchmark range (1–2%/mo net). |
| $10,000.00 | 2% | $500,000.00 | 2000% | 1000% | Institutional benchmark range (1–2%/mo net). |
| $10,000.00 | 3% | $333,333.33 | 2000% | 1000% | Strong professional target; requires verified positive expectancy. |
| $10,000.00 | 5% | $200,000.00 | 2000% | 1000% | Strong professional target; requires verified positive expectancy. |
| $10,000.00 | 10% | $100,000.00 | 2000% | 1000% | Exceptional top-decile target; unverified at multi-year scale. |
| $10,000.00 | 20% | $50,000.00 | 2000% | 1000% | High-risk aggressive return; extreme drawdown probability. |
| $10,000.00 | 50% | $20,000.00 | 2000% | 1000% | Extreme outlier territory; historically unsustainable without severe ruin risk. |

## 3. Conclusion
Generating **$5,000–$10,000/month** from **$500–$1,000** requires **500%–2,000% monthly returns**, which is mathematically incompatible with risk-controlled trading. On a $500 account at 0.5% risk ($2.50/trade), the minimum `0.01` lot size frequently rejects valid setups (especially Gold `GC=F` and wide-ATR pairs), creating severe position-sizing discretization.
