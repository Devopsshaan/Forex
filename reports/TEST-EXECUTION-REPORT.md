# FOREX EMPIRE 3.2 — Test & Validation Execution Report

**Generated:** 2026-12-21T17:25:56.897Z
**Audited Base Commit:** `c9aa90bf16bf1736c9a59f410ed21eccd8b3bb9f`
**Script:** `npx tsx scripts/run-validation-3.2.ts` (runtime: **68.16s**)
**Frozen Snapshot Manifest:** `reports/dataset-manifest-3.2.json`
**Trade Log CSV:** `reports/validation-3.2-trades.csv` (1389 untouched holdout trades)

## Automated Results
- Execution engine deterministic known-value checks: **12/12 PASS**
- Completed H1+H4 causal leakage check on EURUSD M5: **PASS** (11069/16966 bars with aligned bias)
- Walk-forward/Holdout (36 combinations): `CANDIDATE`=0, `RESEARCH ONLY`=5, `INSUFFICIENT DATA`=12, `REJECTED`=19
- Micro-account matrix scenarios executed: **120**
- Data validation grade: **EXPLORATORY_CANDLE_BASED** (execution-grade broker tick validation halted pending real tick archives)
- Unit test suite (`npx tsx tests/run-all.ts`): **35 passed, 0 failed**
- TypeScript check (`tsc --noEmit` via `lint_applet`): **0 errors** (fixed `realismLabel` -> `feasibilityNote` in `scripts/run-validation-3.2.ts`)
- Production Vite build (`compile_applet`): **succeeded**
- Live API smoke tests (`http://localhost:3000`):
  - `GET /api/health` → `ok: true`, `liveBrokerExecutionEnabled: false`
  - `POST /api/execution/verify` → **12/12 passed**
  - `POST /api/audit/run` → **13/13 passed**
- Clean ZIP export (`GET /api/export/zip`): **641,346 bytes**, **140 entries**, `missing: []` (all 7 required 3.2 reports + `dataset-manifest-3.2.json` + `validation-3.2-summary.json` + `validation-3.2-trades.csv`), `leaked: []` (zero `.sqlite`/`.wal`/`.shm`/`.env`/`snapshot-3.2-real-ohlc.json` files).
- Git status: No `.git` directory exists in this container; remote `HEAD` verified at `c9aa90bf16bf1736c9a59f410ed21eccd8b3bb9f`.
