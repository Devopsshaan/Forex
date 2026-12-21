# FOREX EMPIRE 3.3 — Independent Reproducibility Package & Audit Guide

**Generated:** 2026-12-21T17:34:00Z
**Base Repository:** `https://github.com/Devopsshaan/Forex` (verified base commit `c9aa90bf16bf1736c9a59f410ed21eccd8b3bb9f`)
**Dashboard & Strategy Scope:** All **18** dashboard sections preserved unchanged. **Zero** new strategies added. Live real-money execution remains **DISABLED** (`liveBrokerExecutionEnabled: false`).

---

## 1. Version 3.2 Snapshot Redistribution & Legitimate Retrieval Procedure

- **Is the raw Yahoo Finance snapshot redistributed inside this ZIP / GitHub repo?** **No.**
  - Raw OHLC series in `data/snapshot-3.2-real-ohlc.json` were fetched directly from the public **Yahoo Finance Chart API** (`EURUSD=X`, `GBPUSD=X`, `USDJPY=X`, `GC=F`).
  - Yahoo Finance Terms of Service **do not permit bulk redistribution** of raw market-data archives as a standalone third-party dataset. Accordingly, `data/snapshot-3.2-real-ohlc.json` is excluded from both Git tracking and `/api/export/zip`.
- **Why exact bit-for-bit reproduction from Yahoo is unavailable after rollover:**
  - Yahoo's `5m` endpoint enforces a **rolling 60-day cap**. As days pass, older M5 bars roll off and newer bars arrive, so a fresh pull produces a slightly shifted SHA-256 hash. (The `H1` 730-day series overlaps older bars much longer, but still rolls daily.)
- **Published SHA-256 Checksum Manifest (`reports/dataset-manifest-3.2.json`):**

| Symbol | TF | Ticker | Bars | Range (UTC) | Non-Zero Vol | Gaps | SHA-256 |
| :--- | :--- | :--- | ---: | :--- | ---: | ---: | :--- |
| EURUSD | M5 | `EURUSD=X` | 16,966 | 2026-09-28 23:00 → 2026-12-21 17:19 | 0 | 2 | `101f51bb7f85b82030794e5ffb00acc31dc03b4198cc3170cd222f936818fd24` |
| EURUSD | H1 | `EURUSD=X` | 17,196 | 2024-03-05 00:00 → 2026-12-21 17:19 | 0 | 11 | `578dc33263509abda641c43a61d690ffc1586aa816c8f922d36ad72640709841` |
| GBPUSD | M5 | `GBPUSD=X` | 16,969 | 2026-09-28 23:00 → 2026-12-21 17:19 | 0 | 3 | `79de8dd2ef1fb3c5e0461c223f63d9fd5e443755409746e2f994b4c0c40f0516` |
| GBPUSD | H1 | `GBPUSD=X` | 17,199 | 2024-03-05 00:00 → 2026-12-21 17:19 | 0 | 10 | `ebab0575d414a02e448cd77f617eb34b98ce780d6dc21948ebc796a230af91d7` |
| USDJPY | M5 | `USDJPY=X` | 16,899 | 2026-09-28 23:00 → 2026-12-21 17:19 | 0 | 2 | `01e2a56768c905734e8c305b69648a2773f07c775829c2f18d914b866be126b5` |
| USDJPY | H1 | `USDJPY=X` | 17,100 | 2024-03-05 00:00 → 2026-12-21 17:19 | 0 | 9 | `bc330f9a595ac7bf07f0ef8428ed93af2b100ebb55aff1c7655701b0531a9f32` |
| XAUUSD* | M5 | `GC=F` | 13,477 | 2026-10-12 04:00 → 2026-12-21 17:09 | 13,434 | 43 | `d591ce73555702489eab12397035728ee9092a36b726ee7b47f9e9dcb1bddf4f` |
| XAUUSD* | H1 | `GC=F` | 13,679 | 2024-07-31 04:00 → 2026-12-21 17:09 | 13,182 | 28 | `943d128c3d21375ce546d685a256f48d4bd05d04c4db1542d453c35fdce1f867` |

*\*`GC=F` is COMEX gold futures — NOT broker OTC spot `XAUUSD`.*

- **Legitimate Self-Retrieval Procedure (run locally under your own Yahoo Finance session):**
  ```bash
  # Downloads fresh real bars once into local data/snapshot-3.2-real-ohlc.json
  # and locks SHA-256 checksums for bit-exact repeat runs on your machine.
  npx tsx scripts/run-validation-3.2.ts
  ```
  *Note: For archival reproducibility on your own licensed data, prefer exporting ≥12–24 months of real broker bid/ask ticks (Section 2 below), which do not roll off.*

---

## 2. Real XAUUSD Spot & EURUSD Broker Bid/Ask Tick Data Availability

All legitimate public endpoints were re-probed directly from this container on **2026-12-21**:

| Endpoint | Probe Result | Can Supply ≥12m Bid/Ask Ticks? |
| :--- | :--- | :--- |
| `datafeed.dukascopy.com/.../EURUSD/2025/00/02/08h_ticks.bi5` | `AbortError` (Timeout) | **No** (unreachable from container) |
| `datafeed.dukascopy.com/.../XAUUSD/2025/00/02/08h_ticks.bi5` | `AbortError` (Timeout) | **No** (unreachable from container) |
| `jetta.dukascopy.com/v1/ticks/XAUUSD/...` | `HTTP 403` (`text/html`) | **No** (blocked) |
| `stooq.com/q/d/l/?s=eurusd&i=d` | `HTTP 403` (`text/html`) | **No** (blocked) |
| `darwinex.com/tick-data` | `HTTP 200` (`text/html` portal, 13.6 KB) | **No** (requires authenticated account/FTPS) |
| `truefx.com` | `HTTP 200` (`text/html` portal, 192 KB) | **No** (requires authenticated account download) |
| `histdata.com/.../xauusd` | `HTTP 200` (`text/html` form, 34 KB) | **No** (requires interactive browser session token) |
| `query1.finance.yahoo.com/.../XAUUSD=X` | `HTTP 404` | **No** (spot gold unavailable on Yahoo) |

**Result:** **Zero** genuine broker bid/ask tick archives could be acquired from this container. **No fabricated, synthetic, or modeled tick data was created.**

### How to Import Your Own Legitimate Broker Ticks Locally
1. **MetaTrader 5:** Open *Symbols → Ticks*, select `XAUUSD` (or `XAUUSD.m`) and `EURUSD`, export **≥12 months** (tab/CSV with `<DATE>`, `<TIME>`, `<BID>`, `<ASK>`, `<VOLUME>`).
2. **Dukascopy (JForex / Historical Data Export):** Export UTC bid/ask CSVs for `XAUUSD` and `EURUSD`.
3. Import into FOREX EMPIRE SQLite & verify contract specs:
   ```bash
   npx tsx scripts/import-dukascopy-or-mt5.ts --file ./XAUUSD_ticks.csv --symbol XAUUSD.m --broker "YourBroker" --tf M1
   npx tsx scripts/import-dukascopy-or-mt5.ts --file ./EURUSD_ticks.csv --symbol EURUSD --broker "YourBroker" --tf M1
   ```
4. Contract specification defaults to verify against your broker (`server/tickData.ts`):
   - **XAUUSD Spot:** `contractSize = 100 oz`, `digits = 2`, `pipSize = 0.10`, `tickSize = 0.01`, `minLot = 0.01`, `lotStep = 0.01`, `maxLot = 100`
   - **EURUSD:** `contractSize = 100,000`, `digits = 5`, `pipSize = 0.0001`, `tickSize = 0.00001`, `minLot = 0.01`, `lotStep = 0.01`, `maxLot = 100`
   - **GBPUSD:** `contractSize = 100,000`, `digits = 5`, `pipSize = 0.0001`, `tickSize = 0.00001`, `minLot = 0.01`, `lotStep = 0.01`, `maxLot = 100`
   - **USDJPY:** `contractSize = 100,000`, `digits = 3`, `pipSize = 0.01`, `tickSize = 0.001`, `minLot = 0.01`, `lotStep = 0.01`, `maxLot = 100`

---

## 3. Independent Reference Verification Summary

Script: `npx tsx scripts/verify-independent-refs.ts` → Full report: `reports/INDEPENDENT-REFERENCE-AUDIT.md` (`reports/independent-ref-results.json`).

- **Result:** **17/17 checks PASSED, 0 FAILED** using independent textbook formulas (zero shared helper logic):
  - Completed `H1(9/21)+H4(5/13)` candle match across **16,966** real `EURUSD M5` bars: **`maxDiff = 0.00e+0`**, **`0` bias mismatches**, **`0` future-timestamp leaks**.
  - Completed `H1(9/21)+H4(5/13)` candle match across **13,477** real `GC=F M5` bars: **`maxDiff = 0.00e+0`**, **`0` bias mismatches**, **`0` future-timestamp leaks**.
  - Execution costs (`EURUSD` LONG/SHORT round-trip, `USDJPY` conversion, `XAUUSD` pip/tick values, DST NY 17:00 rollover swap, zero-cost identity): **ALL PASS**.
  - Micro-account lot sizing (`$500` / `$1,000`, `0.25%` / `0.5%` / `1.0%`, `10×` / `30×` leverage margin caps): **ALL PASS**.
  - Production backtest trade ledger reconciliation (**1,032** real trades across `EURUSD` & `GC=F` M5): `balErr <= $0.06`, `maxIdentityErr <= $0.010`, `badLots = 0`.

---

## 4. Genuine Broker Data 36-Strategy Rerun Status

- Command: `npx tsx scripts/run-broker-tick-validation.ts`
- Actual output: **`BLOCKED: 0 eligible real broker spot tick datasets in SQLite.`** (`reports/BROKER-TICK-VALIDATION-RESULTS.md`)
- **Zero** strategies are promoted for paper trading or live trading. **No** claim of consistent daily profitability is made.

---

## 5. Exact Reproducibility Commands & Container Limitations

```bash
npm install
npx tsx tests/run-all.ts                        # Deterministic unit tests (35/35 pass)
npx tsx scripts/verify-independent-refs.ts      # Independent reference audit (17/17 pass)
npx tsx scripts/run-broker-tick-validation.ts   # Genuine broker-tick rerun (BLOCKED until real ticks imported)
npx tsx scripts/run-validation-3.2.ts           # Fixed-snapshot exploratory 36-strategy reproduction
npm run lint                                    # tsc --noEmit (0 errors)
npm run build                                   # Vite production bundle
```

### Honest Disclosures & Actual Blockers
1. **No `.git` directory in container:** Cannot commit/push/open a PR directly to `Devopsshaan/Forex`. Export clean archive via `GET /api/export/zip` (`FOREX-EMPIRE-COMPLETE.zip`).
2. **Real broker ticks blocked by egress/auth:** Dukascopy `.bi5` times out, Stooq/Jetta return 403, Yahoo `XAUUSD=X` returns 404, HistData/Darwinex/TrueFX require browser/account auth.
3. **Node SQLite experimental warning:** Node.js v22 emits `ExperimentalWarning: SQLite is an experimental feature` on stderr when running CLI scripts (harmless runtime warning, exit code 0).
4. **No execution-grade profitability claim:** Exploratory candle-based results (`0` candidates, `5` research-only, `12` insufficient-data, `19` rejected in v3.2) are strictly NOT execution-grade evidence.
