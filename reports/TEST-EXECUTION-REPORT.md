# FOREX EMPIRE — Research & Verification Execution Report

Generated: 2026-12-21T15:58:55.974Z  
Study Runtime: **23.45s**

## Executed Study Components
- Real 730-day H1 downloads completed: **8/8 instruments**
- Intraday cap probes completed: **8** + `XAUUSD=X` spot check (**404 / HTTP 404**)
- Full-history + OOS backtests executed: **192** (96 full + 96 OOS)
- Tiny-account strict min-lot backtests executed: **8**
- Chronological ML validation bundles executed: **8**
- Purged/embargoed walk-forward & stress suites executed: **5** (3/5 positive avg OOS)
- Compounding & risk-of-ruin scenarios executed: **28** (1,000 iterations each)
- Automated unit tests (`npx tsx tests/run-all.ts`): **21 passed, 0 failed**
- TypeScript check (`tsc --noEmit` via `lint_applet`): **PASS (0 errors)**
- Production build (`vite build` via `compile_applet`): **PASS**
