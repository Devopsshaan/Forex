#!/usr/bin/env python3
"""
FOREX EMPIRE 3.4 — Windows MetaTrader 5 (MT5) Demo Read-Only Historical Tick Exporter.

STRICT SAFETY GUARANTEES:
- READ-ONLY historical market data exporter. Contains ZERO order/trading calls.
- Refuses non-DEMO accounts by default (safety guard against real-money terminals).
- Never fabricates, interpolates, or fills missing ticks, spreads, or volumes.
- Exports exact MT5 TSV format consumed directly by:
    npx tsx scripts/import-dukascopy-or-mt5.ts --file <tsv> --symbol <sym> --broker "<broker>" --meta <provenance.json>

Usage (Windows PowerShell / CMD):
  python export_mt5_ticks.py --symbols XAUUSD,EURUSD --months 18 --out ./mt5_exports
  python export_mt5_ticks.py --dry-run
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SYMBOL_CANDIDATES: Dict[str, List[str]] = {
    "XAUUSD": [
        "XAUUSD", "XAUUSD.m", "XAUUSD.r", "XAUUSDm", "XAUUSDpro",
        "XAUUSD_i", "XAUUSD.a", "XAUUSD.raw", "GOLD", "GOLD.m", "XAUUSDc",
    ],
    "EURUSD": [
        "EURUSD", "EURUSD.m", "EURUSD.r", "EURUSDm", "EURUSDpro",
        "EURUSD_i", "EURUSD.a", "EURUSD.raw", "EURUSDc",
    ],
    "GBPUSD": [
        "GBPUSD", "GBPUSD.m", "GBPUSD.r", "GBPUSDm", "GBPUSDpro",
        "GBPUSD_i", "GBPUSD.a", "GBPUSD.raw", "GBPUSDc",
    ],
    "USDJPY": [
        "USDJPY", "USDJPY.m", "USDJPY.r", "USDJPYm", "USDJPYpro",
        "USDJPY_i", "USDJPY.a", "USDJPY.raw", "USDJPYc",
    ],
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def month_range_utc(months_back: int, end_dt: Optional[dt.datetime] = None) -> List[Tuple[str, dt.datetime, dt.datetime]]:
    """Returns chronological (YYYY-MM, start_utc, end_utc) monthly batches."""
    now = (end_dt or dt.datetime.now(dt.timezone.utc)).replace(tzinfo=dt.timezone.utc)
    end_month = dt.datetime(now.year, now.month, 1, tzinfo=dt.timezone.utc)
    batches: List[Tuple[str, dt.datetime, dt.datetime]] = []
    y, m = end_month.year, end_month.month
    for _ in range(max(1, months_back)):
        start = dt.datetime(y, m, 1, tzinfo=dt.timezone.utc)
        if y == now.year and m == now.month:
            end = now
        elif m == 12:
            end = dt.datetime(y + 1, 1, 1, tzinfo=dt.timezone.utc)
        else:
            end = dt.datetime(y, m + 1, 1, tzinfo=dt.timezone.utc)
        batches.append((f"{y:04d}-{m:02d}", start, end))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    batches.reverse()
    return batches


def format_mt5_utc_line(ts_ms: int, bid: float, ask: float, last: float, vol: float, digits: int) -> str:
    sec, ms = divmod(int(ts_ms), 1000)
    d = dt.datetime.fromtimestamp(sec, tz=dt.timezone.utc)
    date_str = d.strftime("%Y.%m.%d")
    time_str = f"{d.strftime('%H:%M:%S')}.{ms:03d}"
    return f"{date_str}\t{time_str}\t{bid:.{digits}f}\t{ask:.{digits}f}\t{last:.{digits}f}\t{vol:g}\n"


def detect_symbol(mt5: Any, target: str) -> Optional[str]:
    """Finds the best matching broker symbol (exact/suffix) from MT5 Market Watch & server list."""
    key = target.strip().upper()
    info = mt5.symbol_info(target)
    if info is not None:
        return info.name

    for cand in SYMBOL_CANDIDATES.get(key, [key]):
        info = mt5.symbol_info(cand)
        if info is not None:
            return info.name

    all_syms = mt5.symbols_get() or []
    matches = []
    for s in all_syms:
        name_up = s.name.upper()
        if name_up.startswith(key) and "FUT" not in name_up and "GC" not in name_up:
            matches.append(s.name)
    if matches:
        matches.sort(key=len)
        return matches[0]
    return None


def extract_contract_spec(info: Any, account: Any) -> Dict[str, Any]:
    digits = int(getattr(info, "digits", 5))
    point = float(getattr(info, "point", 10 ** (-digits)))
    tick_size = float(getattr(info, "trade_tick_size", point) or point)
    pip_size = 0.10 if "XAU" in info.name.upper() or "GOLD" in info.name.upper() else (0.01 if digits in (2, 3) else 0.0001)
    return {
        "brokerSymbol": info.name,
        "description": str(getattr(info, "description", "")),
        "path": str(getattr(info, "path", "")),
        "currencyBase": str(getattr(info, "currency_base", "")),
        "currencyProfit": str(getattr(info, "currency_profit", "")),
        "currencyMargin": str(getattr(info, "currency_margin", "")),
        "digits": digits,
        "point": point,
        "tickSize": tick_size,
        "tickValue": float(getattr(info, "trade_tick_value", 0.0)),
        "pipSize": pip_size,
        "contractSize": float(getattr(info, "trade_contract_size", 100000.0)),
        "minLot": float(getattr(info, "volume_min", 0.01)),
        "lotStep": float(getattr(info, "volume_step", 0.01)),
        "maxLot": float(getattr(info, "volume_max", 100.0)),
        "swapLong": float(getattr(info, "swap_long", 0.0)),
        "swapShort": float(getattr(info, "swap_short", 0.0)),
        "swapMode": int(getattr(info, "swap_mode", 0)),
        "spreadPointsCurrent": int(getattr(info, "spread", 0)),
        "spreadFloat": bool(getattr(info, "spread_float", True)),
        "stopsLevelPoints": int(getattr(info, "trade_stops_level", 0)),
        "accountLeverage": int(getattr(account, "leverage", 30)) if account else 30,
        "accountCurrency": str(getattr(account, "currency", "USD")) if account else "USD",
        "brokerCompany": str(getattr(account, "company", "Unknown MT5 Broker")) if account else "Unknown MT5 Broker",
        "brokerServer": str(getattr(account, "server", "Unknown")) if account else "Unknown",
        "accountTradeMode": "DEMO" if (account and getattr(account, "trade_mode", -1) == 0) else "NON_DEMO",
    }


def estimate_server_utc_offset_hours(mt5: Any, symbol: str) -> Optional[float]:
    tick = mt5.symbol_info_tick(symbol)
    if tick is None or not getattr(tick, "time", 0):
        return None
    diff_sec = float(tick.time) - time.time()
    # Snap to nearest 0.5h only if reasonably close to current wall clock (market open)
    if abs(diff_sec) <= 14 * 3600:
        return round(diff_sec / 1800.0) * 0.5
    return None


def export_symbol(
    mt5: Any,
    canonical: str,
    broker_sym: str,
    account: Any,
    out_dir: Path,
    months: int,
    server_offset_hours: float,
    dry_run: bool,
) -> Dict[str, Any]:
    if not mt5.symbol_select(broker_sym, True):
        raise RuntimeError(f"Failed to select symbol '{broker_sym}' in MT5 Market Watch.")
    info = mt5.symbol_info(broker_sym)
    if info is None:
        raise RuntimeError(f"mt5.symbol_info('{broker_sym}') returned None.")

    spec = extract_contract_spec(info, account)
    digits = spec["digits"]
    pip_size = spec["pipSize"]
    est_offset = estimate_server_utc_offset_hours(mt5, broker_sym)
    if est_offset is not None and abs(est_offset - server_offset_hours) >= 0.5:
        print(
            f"  [WARN] Detected ~{est_offset:+.1f}h difference between MT5 tick.time and system UTC clock. "
            f"Currently applying --server-utc-offset-hours {server_offset_hours:+.1f}. "
            f"Pass --server-utc-offset-hours {est_offset:g} if your broker stores server time instead of UTC."
        )

    batches = month_range_utc(months)
    sym_dir = out_dir / f"chunks_{canonical}"
    sym_dir.mkdir(parents=True, exist_ok=True)
    state_path = out_dir / f"state_{canonical}.json"
    state: Dict[str, Any] = {}
    if state_path.exists():
        state = json.loads(state_path.read_text(encoding="utf-8"))

    completed: Dict[str, Dict[str, Any]] = state.get("completedMonths", {})
    offset_ms = int(round(server_offset_hours * 3600 * 1000))

    print(f"\n[{canonical}] Broker symbol: {broker_sym} | digits={digits} | contract={spec['contractSize']} | minLot={spec['minLot']}")
    if dry_run:
        # Check earliest and latest month only for fast availability probe
        probe_first = batches[0]
        probe_last = batches[-1]
        t_first = mt5.copy_ticks_range(broker_sym, probe_first[1], probe_first[2], mt5.COPY_TICKS_INFO)
        t_last = mt5.copy_ticks_range(broker_sym, probe_last[1], probe_last[2], mt5.COPY_TICKS_INFO)
        print(
            f"  [DRY-RUN] {probe_first[0]} ticks={0 if t_first is None else len(t_first)} | "
            f"{probe_last[0]} ticks={0 if t_last is None else len(t_last)} | "
            f"estimated server-vs-UTC offset={est_offset}"
        )
        return {"symbol": canonical, "brokerSymbol": broker_sym, "contractSpec": spec, "dryRun": True}

    months_with_data: List[str] = []
    months_empty: List[str] = []

    for month_key, start_dt, end_dt in batches:
        chunk_file = sym_dir / f"{canonical}_{month_key}.tsv"
        if month_key in completed and chunk_file.exists():
            rec = completed[month_key]
            print(f"  [{month_key}] RESUME SKIP (already saved {rec['tickCount']} ticks, sha256={rec['sha256'][:10]})")
            if rec["tickCount"] > 0:
                months_with_data.append(month_key)
            else:
                months_empty.append(month_key)
            continue

        # Fetch MT5 historical ticks (read-only)
        req_start = start_dt + dt.timedelta(hours=server_offset_hours)
        req_end = end_dt + dt.timedelta(hours=server_offset_hours)
        ticks = mt5.copy_ticks_range(broker_sym, req_start, req_end, mt5.COPY_TICKS_INFO)
        if ticks is None or len(ticks) == 0:
            err = mt5.last_error()
            chunk_file.write_text("", encoding="utf-8")
            completed[month_key] = {
                "tickCount": 0,
                "invalidQuotes": 0,
                "invertedSpreads": 0,
                "sha256": sha256_file(chunk_file),
                "minTsMs": None,
                "maxTsMs": None,
                "mt5LastError": str(err),
            }
            months_empty.append(month_key)
            print(f"  [{month_key}] 0 ticks available (mt5.last_error={err})")
        else:
            seen = set()
            valid = 0
            dupes = 0
            invalid = 0
            inverted = 0
            min_ts: Optional[int] = None
            max_ts: Optional[int] = None
            spread_sum = 0.0
            spread_min = float("inf")
            spread_max = 0.0

            tmp_file = chunk_file.with_suffix(".tsv.tmp")
            with tmp_file.open("w", encoding="utf-8", newline="\n") as out:
                for t in ticks:
                    bid = float(t["bid"])
                    ask = float(t["ask"])
                    last = float(t["last"]) if "last" in ticks.dtype.names else 0.0
                    vol = float(t["volume_real"]) if "volume_real" in ticks.dtype.names and t["volume_real"] > 0 else float(t["volume"])
                    raw_ms = int(t["time_msc"]) if "time_msc" in ticks.dtype.names else int(t["time"]) * 1000
                    ts_ms = raw_ms - offset_ms

                    if bid <= 0 or ask <= 0:
                        invalid += 1
                        continue
                    if ask < bid:
                        inverted += 1
                        continue
                    dedup_key = (ts_ms, round(bid, digits), round(ask, digits))
                    if dedup_key in seen:
                        dupes += 1
                        continue
                    seen.add(dedup_key)

                    out.write(format_mt5_utc_line(ts_ms, bid, ask, last, vol, digits))
                    valid += 1
                    sp = (ask - bid) / pip_size
                    spread_sum += sp
                    if sp < spread_min:
                        spread_min = sp
                    if sp > spread_max:
                        spread_max = sp
                    if min_ts is None or ts_ms < min_ts:
                        min_ts = ts_ms
                    if max_ts is None or ts_ms > max_ts:
                        max_ts = ts_ms

            tmp_file.replace(chunk_file)
            c_sha = sha256_file(chunk_file)
            completed[month_key] = {
                "tickCount": valid,
                "duplicatesRemoved": dupes,
                "invalidQuotes": invalid,
                "invertedSpreads": inverted,
                "spreadMinPips": round(spread_min, 3) if valid else 0.0,
                "spreadMeanPips": round(spread_sum / valid, 3) if valid else 0.0,
                "spreadMaxPips": round(spread_max, 3) if valid else 0.0,
                "minTsMs": min_ts,
                "maxTsMs": max_ts,
                "sha256": c_sha,
            }
            if valid > 0:
                months_with_data.append(month_key)
            else:
                months_empty.append(month_key)
            print(
                f"  [{month_key}] saved {valid:,} ticks (dupes={dupes}, invalid={invalid}, inverted={inverted}, "
                f"meanSpread={completed[month_key]['spreadMeanPips']}p)"
            )

        state = {
            "canonicalSymbol": canonical,
            "brokerSymbol": broker_sym,
            "serverUtcOffsetHours": server_offset_hours,
            "updatedAtUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
            "completedMonths": completed,
        }
        state_path.write_text(json.dumps(state, indent=2), encoding="utf-8")

    # Merge completed monthly chunks chronologically into a single MT5 TSV file
    final_tsv = out_dir / f"{canonical}_mt5_ticks.tsv"
    tmp_final = final_tsv.with_suffix(".tsv.tmp")
    total_ticks = 0
    total_dupes = 0
    total_invalid = 0
    total_inverted = 0
    active_days = set()
    first_ts_ms: Optional[int] = None
    last_ts_ms: Optional[int] = None
    prev_tail_key: Optional[str] = None

    with tmp_final.open("w", encoding="utf-8", newline="\n") as dst:
        dst.write("<DATE>\t<TIME>\t<BID>\t<ASK>\t<LAST>\t<VOLUME>\n")
        for month_key, _, _ in batches:
            chunk_file = sym_dir / f"{canonical}_{month_key}.tsv"
            if not chunk_file.exists():
                continue
            rec = completed.get(month_key, {})
            total_dupes += int(rec.get("duplicatesRemoved", 0))
            total_invalid += int(rec.get("invalidQuotes", 0))
            total_inverted += int(rec.get("invertedSpreads", 0))
            if rec.get("minTsMs") is not None:
                if first_ts_ms is None or rec["minTsMs"] < first_ts_ms:
                    first_ts_ms = rec["minTsMs"]
            if rec.get("maxTsMs") is not None:
                if last_ts_ms is None or rec["maxTsMs"] > last_ts_ms:
                    last_ts_ms = rec["maxTsMs"]
            with chunk_file.open("r", encoding="utf-8") as src:
                for line in src:
                    if not line.strip():
                        continue
                    # Guard against boundary duplicate between adjacent monthly batches
                    parts = line.rstrip("\n").split("\t")
                    key = f"{parts[0]}|{parts[1]}|{parts[2]}|{parts[3]}"
                    if key == prev_tail_key:
                        total_dupes += 1
                        continue
                    prev_tail_key = key
                    dst.write(line)
                    active_days.add(parts[0])
                    total_ticks += 1

    tmp_final.replace(final_tsv)
    final_sha = sha256_file(final_tsv)
    provenance = {
        "schemaVersion": "3.4.0",
        "exportedAtUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "canonicalSymbol": canonical,
        "brokerSymbol": broker_sym,
        "brokerName": spec["brokerCompany"],
        "brokerServer": spec["brokerServer"],
        "sourceFormat": "MT5_TICK_CSV",
        "readOnlyExport": True,
        "liveBrokerExecutionEnabled": False,
        "serverUtcOffsetHoursApplied": server_offset_hours,
        "estimatedServerUtcOffsetHours": est_offset,
        "outputFile": str(final_tsv.name),
        "fileSha256": final_sha,
        "requestedMonths": months,
        "monthsWithData": months_with_data,
        "monthsEmpty": months_empty,
        "actualActiveTradingDays": len(active_days),
        "firstUtc": dt.datetime.fromtimestamp(first_ts_ms / 1000, tz=dt.timezone.utc).isoformat() if first_ts_ms else None,
        "lastUtc": dt.datetime.fromtimestamp(last_ts_ms / 1000, tz=dt.timezone.utc).isoformat() if last_ts_ms else None,
        "totalTicksExported": total_ticks,
        "duplicatesRemoved": total_dupes,
        "invalidQuotesSkipped": total_invalid,
        "invertedSpreadsSkipped": total_inverted,
        "contractSpec": spec,
        "meets12MonthCoverageGate": len(active_days) >= 250 and len(months_with_data) >= 12 and total_ticks >= 500_000,
    }
    prov_path = out_dir / f"{canonical}_provenance.json"
    prov_path.write_text(json.dumps(provenance, indent=2), encoding="utf-8")

    print(
        f"[{canonical}] DONE -> {final_tsv} ({total_ticks:,} ticks, {len(active_days)} active days, "
        f"{len(months_with_data)}/{months} months, sha256={final_sha[:12]})"
    )
    print(f"[{canonical}] Provenance written -> {prov_path}")
    return provenance


def main() -> int:
    parser = argparse.ArgumentParser(description="FOREX EMPIRE 3.4 — Read-Only MT5 Demo Tick Exporter")
    parser.add_argument("--symbols", default="XAUUSD,EURUSD", help="Comma-separated canonical or broker symbols")
    parser.add_argument("--months", type=int, default=18, help="Number of monthly UTC batches to request (default: 18)")
    parser.add_argument("--out", default="./mt5_exports", help="Output directory for TSV, chunks, resume state & provenance JSON")
    parser.add_argument("--server-utc-offset-hours", type=float, default=0.0, help="Broker server time minus UTC hours (default: 0.0)")
    parser.add_argument("--dry-run", action="store_true", help="Detect symbols, contract specs, and boundary availability without downloading")
    parser.add_argument("--allow-non-demo-readonly", action="store_true", help="Allow read-only export from a non-DEMO terminal (NEVER places orders)")
    args = parser.parse_args()

    try:
        import MetaTrader5 as mt5  # type: ignore
    except ImportError:
        print(
            "[ERROR] The 'MetaTrader5' Python package is not available on this OS/environment.\n"
            "This exporter requires 64-bit Windows Python with the MetaTrader 5 desktop terminal installed:\n"
            "  pip install -r tools/mt5-exporter/requirements.txt\n"
            "See tools/mt5-exporter/README-WINDOWS-MT5.md for alternative MT5 GUI / Dukascopy import steps.",
            file=sys.stderr,
        )
        return 2

    if not mt5.initialize():
        print(f"[ERROR] mt5.initialize() failed: {mt5.last_error()}", file=sys.stderr)
        print("Ensure MetaTrader 5 desktop terminal is open and logged into your demo account.", file=sys.stderr)
        return 3

    try:
        account = mt5.account_info()
        if account is None:
            print("[ERROR] Could not read MT5 account info. Log into your MT5 demo account first.", file=sys.stderr)
            return 4

        is_demo = getattr(account, "trade_mode", -1) == getattr(mt5, "ACCOUNT_TRADE_MODE_DEMO", 0)
        print(f"[MT5] Connected: company='{account.company}' server='{account.server}' mode={'DEMO' if is_demo else 'NON-DEMO'} leverage=1:{account.leverage}")
        if not is_demo and not args.allow_non_demo_readonly:
            print(
                "[SAFETY STOP] Connected MT5 terminal is NOT a DEMO account. "
                "Switch to your demo account (or pass --allow-non-demo-readonly for read-only historical export).",
                file=sys.stderr,
            )
            return 5

        out_dir = Path(args.out).resolve()
        out_dir.mkdir(parents=True, exist_ok=True)
        requested = [s.strip().upper() for s in args.symbols.split(",") if s.strip()]
        summaries = []
        for sym in requested:
            detected = detect_symbol(mt5, sym)
            if not detected:
                print(f"[WARN] Could not locate symbol matching '{sym}' on broker '{account.company}'. Skipping.")
                summaries.append({"symbol": sym, "status": "NOT_FOUND"})
                continue
            summaries.append(
                export_symbol(
                    mt5=mt5,
                    canonical=sym,
                    broker_sym=detected,
                    account=account,
                    out_dir=out_dir,
                    months=max(1, args.months),
                    server_offset_hours=args.server_utc_offset_hours,
                    dry_run=args.dry_run,
                )
            )

        summary_path = out_dir / "export_summary.json"
        summary_path.write_text(
            json.dumps(
                {
                    "generatedAtUtc": dt.datetime.now(dt.timezone.utc).isoformat(),
                    "liveBrokerExecutionEnabled": False,
                    "readOnlyExport": True,
                    "results": summaries,
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        print(f"\n[MT5] Export summary written -> {summary_path}")
        return 0
    finally:
        mt5.shutdown()


if __name__ == "__main__":
    raise SystemExit(main())
