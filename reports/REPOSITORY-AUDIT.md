# FOREX EMPIRE — Repository Audit & Defect Report

Generated: 2026-12-21T15:58:55.974Z  
Target Repo Referenced: `https://github.com/Devopsshaan/Forex`  
Local Container Git State: **No `.git` directory present** (manual Git cleanup commands required on local clone).

## Defect & Remediation Matrix

| Severity | Module / File | Finding | Status / Fix |
| --- | --- | --- | --- |
| CRITICAL | Git tracking / `.gitignore` | No `.git` directory in container; SQLite/WAL/SHM must not be tracked publicly | `.gitignore` updated; `server/zipExporter.ts` denylist blocks `.sqlite*`, `.db*`, `.env*` |
| HIGH | `server/backtester.ts` | Mid-to-mid P&L vs spread/slippage reconciliation, rollover swap, non-USD cross handling, `Intl.DateTimeFormat` loop overhead | FIXED — exact spread/slippage, NY 17:00 3x Wed rollover, cached formatters, explicit error on non-USD crosses |
| HIGH | `server/models.ts` | `neural_mlp` proxy naming & validation-set ensemble weighting | FIXED — labeled `Neural MLP (Simplified Proxy)`, uses `yVal` weighting + embargoes |
| HIGH | `server/liveFeed.ts` | Spot `XAUUSD=X` returns HTTP 404 on Yahoo Finance; no bid/ask spreads or OTC FX volume | DISCLOSED — `GC=F` COMEX Gold Futures explicitly labeled as proxy; `tickVolume=0` when missing |
| MEDIUM | `server/marketData.ts` | CSV import previously defaulted missing volume | FIXED — stores `tickVolume = 0` with warning |
| MEDIUM | `server/paperTrading.ts` | `dataAgeSeconds` staleness gate | FIXED — wired to real latest bar age in `server.ts` |
| MEDIUM | `src/shared/marketClock.ts` | Global IANA timezone & repeated formatter allocation | FIXED — zero hardcoded user location, formatter caching added |
| LOW | `models/architectures.py` (ZIP) | Deep PyTorch LSTM/TCN/Transformer are Python blueprints, not executed inside Node runtime | DISCLOSED — Node runtime executes JS proxies only |

## Security & Operational Guardrails
- Live broker execution: **DISABLED** (`liveBrokerExecutionEnabled: false`)
- Martingale / grid / automatic lot doubling: **PERMANENTLY BLOCKED** in risk engine
- Exported ZIP archive excludes `data/`, `backups/`, `*.sqlite*`, `*.db*`, `*.env*` (except `.env.example`), `*.pem`, `*.key`.
