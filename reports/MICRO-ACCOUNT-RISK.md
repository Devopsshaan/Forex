# FOREX EMPIRE 3.1 — Micro-Account Risk Reality ($500 & $1,000)

**Generated:** 2026-12-21T17:00:49.759Z
**Rules:** `0.01` min lot, `30×` leverage, `3%` daily loss limit, compounding only after realized gains, pessimistic transaction costs, zero deposits.

## 1. $500 & $1,000 Simulation Matrix (M5 60d, Pessimistic Costs)
| Symbol | Strategy | Start | Risk | Trades | MinLot Rej | Margin Rej | Final $ | Return | Max DD | Win Day % | Ruin 50% |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| EURUSD | `A_london_orb` | $500 | 0.25% | 29 | 0 | 0 | $493.05 | -1.39% | 2.2% | 9.5% | 0% |
| EURUSD | `A_london_orb` | $500 | 0.5% | 29 | 0 | 0 | $480.95 | -3.81% | 5.5% | 7.9% | 0% |
| EURUSD | `A_london_orb` | $500 | 1% | 27 | 0 | 0 | $466.58 | -6.68% | 10.6% | 9.5% | 0% |
| EURUSD | `A_london_orb` | $1000 | 0.25% | 29 | 0 | 0 | $982.39 | -1.76% | 2.8% | 7.9% | 0% |
| EURUSD | `A_london_orb` | $1000 | 0.5% | 29 | 0 | 0 | $964.09 | -3.59% | 5.4% | 9.5% | 0% |
| EURUSD | `A_london_orb` | $1000 | 1% | 27 | 0 | 0 | $929.66 | -7.03% | 11.1% | 9.5% | 0% |
| EURUSD | `C_trend_pullback` | $500 | 0.25% | 660 | 1189 | 0 | $191.97 | -61.61% | 61.7% | 0% | 0% |
| EURUSD | `C_trend_pullback` | $500 | 0.5% | 546 | 455 | 0 | $95.47 | -80.91% | 81.0% | 0% | 85.2% |
| EURUSD | `C_trend_pullback` | $500 | 1% | 302 | 0 | 0 | $55.65 | -88.87% | 89.0% | 0% | 100% |
| EURUSD | `C_trend_pullback` | $1000 | 0.25% | 1075 | 27 | 0 | $191.52 | -80.85% | 80.9% | 0% | 0% |
| EURUSD | `C_trend_pullback` | $1000 | 0.5% | 573 | 0 | 0 | $139.26 | -86.07% | 86.2% | 0% | 99.2% |
| EURUSD | `C_trend_pullback` | $1000 | 1% | 281 | 0 | 0 | $105.32 | -89.47% | 89.6% | 0% | 100% |
| EURUSD | `H_session_adaptive` | $500 | 0.25% | 362 | 0 | 0 | $322.75 | -35.45% | 35.5% | 6.3% | 0% |
| EURUSD | `H_session_adaptive` | $500 | 0.5% | 331 | 0 | 0 | $191.11 | -61.78% | 61.8% | 6.3% | 70.4% |
| EURUSD | `H_session_adaptive` | $500 | 1% | 227 | 0 | 0 | $97.93 | -80.41% | 80.5% | 6.3% | 100% |
| EURUSD | `H_session_adaptive` | $1000 | 0.25% | 362 | 0 | 0 | $574.89 | -42.51% | 42.5% | 6.3% | 0% |
| EURUSD | `H_session_adaptive` | $1000 | 0.5% | 323 | 0 | 0 | $353.31 | -64.67% | 64.7% | 6.3% | 90.8% |
| EURUSD | `H_session_adaptive` | $1000 | 1% | 220 | 0 | 0 | $178.37 | -82.16% | 82.2% | 6.3% | 100% |
| EURUSD | `I_no_trade` | $500 | 0.25% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| EURUSD | `I_no_trade` | $500 | 0.5% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| EURUSD | `I_no_trade` | $500 | 1% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| EURUSD | `I_no_trade` | $1000 | 0.25% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| EURUSD | `I_no_trade` | $1000 | 0.5% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| EURUSD | `I_no_trade` | $1000 | 1% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `A_london_orb` | $500 | 0.25% | 56 | 0 | 0 | $454.10 | -9.18% | 9.2% | 9.5% | 0% |
| GBPUSD | `A_london_orb` | $500 | 0.5% | 55 | 0 | 0 | $407.65 | -18.47% | 18.5% | 9.5% | 0% |
| GBPUSD | `A_london_orb` | $500 | 1% | 47 | 0 | 0 | $348.00 | -30.40% | 30.5% | 9.5% | 0% |
| GBPUSD | `A_london_orb` | $1000 | 0.25% | 56 | 0 | 0 | $897.62 | -10.24% | 10.3% | 9.5% | 0% |
| GBPUSD | `A_london_orb` | $1000 | 0.5% | 55 | 0 | 0 | $803.95 | -19.60% | 19.7% | 9.5% | 0% |
| GBPUSD | `A_london_orb` | $1000 | 1% | 47 | 0 | 0 | $688.75 | -31.13% | 31.2% | 7.9% | 0% |
| GBPUSD | `C_trend_pullback` | $500 | 0.25% | 572 | 1561 | 0 | $191.79 | -61.64% | 61.6% | 0% | 0% |
| GBPUSD | `C_trend_pullback` | $500 | 0.5% | 470 | 576 | 0 | $95.38 | -80.92% | 80.9% | 0% | 99.8% |
| GBPUSD | `C_trend_pullback` | $500 | 1% | 286 | 0 | 0 | $54.30 | -89.14% | 89.1% | 0% | 100% |
| GBPUSD | `C_trend_pullback` | $1000 | 0.25% | 927 | 394 | 0 | $191.59 | -80.84% | 80.8% | 0% | 0% |
| GBPUSD | `C_trend_pullback` | $1000 | 0.5% | 526 | 0 | 0 | $137.67 | -86.23% | 86.2% | 0% | 100% |
| GBPUSD | `C_trend_pullback` | $1000 | 1% | 255 | 0 | 0 | $108.11 | -89.19% | 89.2% | 0% | 100% |
| GBPUSD | `H_session_adaptive` | $500 | 0.25% | 301 | 0 | 0 | $343.84 | -31.23% | 31.3% | 12.7% | 0% |
| GBPUSD | `H_session_adaptive` | $500 | 0.5% | 288 | 0 | 0 | $209.56 | -58.09% | 58.3% | 14.3% | 82.2% |
| GBPUSD | `H_session_adaptive` | $500 | 1% | 221 | 0 | 0 | $126.73 | -74.65% | 74.7% | 12.7% | 100% |
| GBPUSD | `H_session_adaptive` | $1000 | 0.25% | 301 | 0 | 0 | $622.14 | -37.79% | 37.9% | 14.3% | 0% |
| GBPUSD | `H_session_adaptive` | $1000 | 0.5% | 282 | 0 | 0 | $400.22 | -59.98% | 60.1% | 14.3% | 92.8% |
| GBPUSD | `H_session_adaptive` | $1000 | 1% | 218 | 0 | 0 | $239.56 | -76.04% | 76.0% | 14.3% | 100% |
| GBPUSD | `I_no_trade` | $500 | 0.25% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `I_no_trade` | $500 | 0.5% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `I_no_trade` | $500 | 1% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `I_no_trade` | $1000 | 0.25% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `I_no_trade` | $1000 | 0.5% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| GBPUSD | `I_no_trade` | $1000 | 1% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `A_london_orb` | $500 | 0.25% | 61 | 0 | 0 | $468.27 | -6.35% | 6.8% | 19% | 0% |
| USDJPY | `A_london_orb` | $500 | 0.5% | 61 | 0 | 0 | $435.10 | -12.98% | 14.2% | 20.6% | 0% |
| USDJPY | `A_london_orb` | $500 | 1% | 60 | 0 | 0 | $375.86 | -24.83% | 26.9% | 20.6% | 0% |
| USDJPY | `A_london_orb` | $1000 | 0.25% | 61 | 0 | 0 | $930.16 | -6.98% | 7.6% | 19% | 0% |
| USDJPY | `A_london_orb` | $1000 | 0.5% | 61 | 0 | 0 | $862.64 | -13.74% | 15.0% | 20.6% | 0% |
| USDJPY | `A_london_orb` | $1000 | 1% | 60 | 0 | 0 | $749.37 | -25.06% | 27.2% | 20.6% | 0% |
| USDJPY | `C_trend_pullback` | $500 | 0.25% | 833 | 556 | 0 | $117.91 | -76.42% | 76.4% | 0% | 0% |
| USDJPY | `C_trend_pullback` | $500 | 0.5% | 576 | 71 | 0 | $71.09 | -85.78% | 85.8% | 0% | 99.4% |
| USDJPY | `C_trend_pullback` | $500 | 1% | 273 | 0 | 0 | $58.11 | -88.38% | 88.4% | 0% | 100% |
| USDJPY | `C_trend_pullback` | $1000 | 0.25% | 1030 | 55 | 0 | $180.06 | -81.99% | 82.0% | 0% | 0% |
| USDJPY | `C_trend_pullback` | $1000 | 0.5% | 514 | 8 | 0 | $132.64 | -86.74% | 86.7% | 0% | 100% |
| USDJPY | `C_trend_pullback` | $1000 | 1% | 268 | 0 | 0 | $107.67 | -89.23% | 89.2% | 0% | 100% |
| USDJPY | `H_session_adaptive` | $500 | 0.25% | 244 | 0 | 0 | $364.89 | -27.02% | 27.0% | 15.9% | 0% |
| USDJPY | `H_session_adaptive` | $500 | 0.5% | 243 | 0 | 0 | $250.72 | -49.86% | 49.9% | 14.3% | 50.6% |
| USDJPY | `H_session_adaptive` | $500 | 1% | 205 | 0 | 0 | $153.69 | -69.26% | 69.4% | 14.3% | 100% |
| USDJPY | `H_session_adaptive` | $1000 | 0.25% | 244 | 0 | 0 | $701.85 | -29.82% | 29.9% | 15.9% | 0% |
| USDJPY | `H_session_adaptive` | $1000 | 0.5% | 241 | 0 | 0 | $480.51 | -51.95% | 52.0% | 14.3% | 70.6% |
| USDJPY | `H_session_adaptive` | $1000 | 1% | 202 | 0 | 0 | $288.38 | -71.16% | 71.3% | 14.3% | 100% |
| USDJPY | `I_no_trade` | $500 | 0.25% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `I_no_trade` | $500 | 0.5% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `I_no_trade` | $500 | 1% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `I_no_trade` | $1000 | 0.25% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `I_no_trade` | $1000 | 0.5% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| USDJPY | `I_no_trade` | $1000 | 1% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `A_london_orb` | $500 | 0.25% | 0 | 51 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `A_london_orb` | $500 | 0.5% | 0 | 51 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `A_london_orb` | $500 | 1% | 17 | 31 | 0 | $505.13 | +1.03% | 5.6% | 8.2% | 0% |
| XAUUSD | `A_london_orb` | $1000 | 0.25% | 0 | 51 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `A_london_orb` | $1000 | 0.5% | 18 | 30 | 0 | $999.90 | -0.01% | 3.1% | 8.2% | 0% |
| XAUUSD | `A_london_orb` | $1000 | 1% | 42 | 0 | 0 | $985.83 | -1.42% | 10.5% | 14.8% | 0% |
| XAUUSD | `C_trend_pullback` | $500 | 0.25% | 0 | 1430 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `C_trend_pullback` | $500 | 0.5% | 14 | 1404 | 0 | $494.18 | -1.16% | 2.8% | 6.6% | 0% |
| XAUUSD | `C_trend_pullback` | $500 | 1% | 142 | 1096 | 0 | $351.61 | -29.68% | 31.7% | 14.8% | 0.8% |
| XAUUSD | `C_trend_pullback` | $1000 | 0.25% | 14 | 1404 | 0 | $992.75 | -0.72% | 1.7% | 4.9% | 0% |
| XAUUSD | `C_trend_pullback` | $1000 | 0.5% | 202 | 1040 | 0 | $802.75 | -19.73% | 23.6% | 24.6% | 0% |
| XAUUSD | `C_trend_pullback` | $1000 | 1% | 464 | 262 | 0 | $594.01 | -40.60% | 44.2% | 24.6% | 0% |
| XAUUSD | `H_session_adaptive` | $500 | 0.25% | 0 | 232 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `H_session_adaptive` | $500 | 0.5% | 1 | 231 | 0 | $497.03 | -0.59% | 0.7% | 0% | 0% |
| XAUUSD | `H_session_adaptive` | $500 | 1% | 24 | 201 | 0 | $488.76 | -2.25% | 6.6% | 8.2% | 0% |
| XAUUSD | `H_session_adaptive` | $1000 | 0.25% | 1 | 231 | 0 | $997.03 | -0.30% | 0.3% | 0% | 0% |
| XAUUSD | `H_session_adaptive` | $1000 | 0.5% | 27 | 199 | 0 | $981.82 | -1.82% | 3.5% | 9.8% | 0% |
| XAUUSD | `H_session_adaptive` | $1000 | 1% | 118 | 66 | 0 | $857.98 | -14.20% | 17.4% | 27.9% | 0% |
| XAUUSD | `I_no_trade` | $500 | 0.25% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `I_no_trade` | $500 | 0.5% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `I_no_trade` | $500 | 1% | 0 | 0 | 0 | $500.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `I_no_trade` | $1000 | 0.25% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `I_no_trade` | $1000 | 0.5% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |
| XAUUSD | `I_no_trade` | $1000 | 1% | 0 | 0 | 0 | $1,000.00 | +0.00% | 0.0% | 0% | 0% |

## 2. $5,000 / $10,000 Monthly Income Target Math (Separate — Not Promised)
| Target $/mo | Monthly Ret | Required Capital | Req %/mo on $500 | Req %/mo on $1,000 | Feasibility |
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
