# FOREX EMPIRE 3.0 — Test & Study Execution Report

**Generated:** 2026-12-21T16:28:40.753Z
**Research Script:** `npx tsx scripts/run-scalping-study.ts`
**Study Runtime:** **49.06s**
**Machine-Readable Artifacts:**
- `reports/scalping-study-summary.json`
- `reports/scalping-trades-oos.csv` (2188 simulated OOS pessimistic trades logged)

## Study Execution Checks
- Priority instruments probed: `EURUSD`, `GBPUSD`, `USDJPY`, `XAUUSD (GC=F)`
- M5 60d runs completed: **36** normal + **36** pessimistic full, **36** normal + **36** pessimistic OOS
- H1 730d OOS runs completed: **36** normal + **36** pessimistic
- M1 7d short-window runs completed: **36** exploratory
- Phase 4 AI regime models evaluated: **16** model-instrument runs
- Phase 8 micro-account scenarios evaluated: **192**
- Multiple-testing summary (36 M5 OOS hypotheses): `PAPER TRADING CANDIDATE`: 0, `RESEARCH ONLY`: 5, `INSUFFICIENT DATA`: 9, `REJECTED`: 22

## Automated Verification Results (Final Run)
- Unit tests (`npx tsx tests/run-all.ts`): **26 passed, 0 failed**
- TypeScript check (`tsc --noEmit`): **PASS**
- Production build (`compile_applet`): **PASS**
- Independent System Audit (`POST /api/audit/run`): **13 passed, 0 failed**
- Phase 9 signal API (`POST /api/scalping/signals/evaluate` & `GET /api/scalping/signals`): **PASS** (`ok: true`, `liveExecutionEnabled: false`, immutable SQLite row logged)
- Security ZIP export (`GET /api/export/zip`): **433,720 bytes**, **114 files**, **0 missing required reports/logs**, **0 leaked `.sqlite*`/`.env` files**

