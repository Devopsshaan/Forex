# FOREX EMPIRE 3.1 — Test & Validation Execution Report

**Generated:** 2026-12-21T17:00:49.759Z
**Audited Base Commit:** `244e2055dd44486afbd4dbe0d086ccf867622a68`
**Study Script:** `npx tsx scripts/run-validation-3.1.ts` (runtime: **37.56s**)
**Machine-Readable Artifacts:** `reports/validation-3.1-summary.json`, `reports/validation-3.1-oos-trades.csv` (1485 untouched holdout trades)

## Execution Summary
- Phase 3 deterministic execution audit checks: **8/8 passed**
- Phase 4 walk-forward + final 20% holdout tally (36 hypotheses): `CANDIDATE`=0, `RESEARCH ONLY`=5, `INSUFFICIENT DATA`=10, `REJECTED`=21
- Phase 6 micro-account scenarios executed: **192**
- Deterministic unit test suite (`npx tsx tests/run-all.ts`): **31 passed, 0 failed**
- TypeScript check (`tsc --noEmit` via `lint_applet`): **0 errors** (fixed 1 index-vs-value typo in `server/tickData.ts:375`)
- Production Vite build (`compile_applet`): **succeeded**
- Live API smoke tests (`http://localhost:3000`):
  - `GET /api/health` → `ok: true`, `liveBrokerExecutionEnabled: false`
  - `GET /api/data/provenance` → `tickDatasets: 0` (honestly classified `EXPLORATORY_CANDLE_BASED`)
  - `POST /api/execution/verify` → **8/8 passed, 0 failed**
  - `GET /api/adapters/demo-status` → **3 demo adapters**
  - `GET /api/scalping/forward-stats` → `totalFills: 0` (immutable ledger active)
  - `POST /api/audit/run` → **13/13 passed**
- Clean ZIP export (`GET /api/export/zip`): **548,627 bytes**, **129 entries**, all **8/8** required 3.1 markdown reports + `validation-3.1-summary.json` + `validation-3.1-oos-trades.csv` present under `FOREX-EMPIRE/reports/`, **0 leaked** `.sqlite`/`.wal`/`.shm`/`data/`/`.env` files.
- Git status: Local container has no `.git` directory; remote `HEAD` verified at `244e2055dd44486afbd4dbe0d086ccf867622a68`. No branch was pushed from the container.
