import { type ChangeEvent, useEffect, useState } from 'react';
import { Upload, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.ts';

type ProvenanceData = Awaited<ReturnType<typeof api.getDataProvenance>>;
type ExecAudit = Awaited<ReturnType<typeof api.verifyExecutionEngine>>;

export function BrokerTickPanel({ onRefreshAll }: { onRefreshAll: () => Promise<void> }) {
  const [symbol, setSymbol] = useState('XAUUSD.m');
  const [brokerName, setBrokerName] = useState('MetaTrader 5 Export');
  const [sourceFormat, setSourceFormat] = useState<'MT5_TICK_CSV' | 'DUKASCOPY_TICK_CSV' | 'GENERIC_TICK_CSV'>('MT5_TICK_CSV');
  const [aggTf, setAggTf] = useState<'M1' | 'M5'>('M1');
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [prov, setProv] = useState<ProvenanceData | null>(null);
  const [execAudit, setExecAudit] = useState<ExecAudit | null>(null);

  const loadProv = async () => {
    try {
      setProv(await api.getDataProvenance());
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    loadProv();
  }, []);

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result);
    };
    reader.readAsText(f);
  };

  const handleImportTicks = async () => {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await api.importBrokerTicks({
        symbol,
        brokerName,
        sourceFormat,
        csvText,
        aggregateTimeframe: aggTf,
      });
      const rep = res.report as { tickCount?: number; validationGrade?: string; spreadMeanPips?: number; canonicalSymbol?: string };
      setMsg(
        `Imported ${rep.tickCount ?? 0} real bid/ask ticks (${rep.canonicalSymbol ?? symbol}, grade: ${rep.validationGrade ?? 'OK'}, avg spread: ${rep.spreadMeanPips ?? 0}p, ${res.aggregatedBarsCount} ${aggTf} bars built).`
      );
      setCsvText('');
      await loadProv();
      await onRefreshAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Tick import failed');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyExec = async () => {
    try {
      setExecAudit(await api.verifyExecutionEngine());
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Execution verification failed');
    }
  };

  return (
    <div className="space-y-4">
      <div className="border border-[#2a2e39] bg-[#1e222d] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Broker Bid/Ask Tick Ingestion (MT5 / Dukascopy / Licensed CSV)</h2>
            <p className="text-xs text-slate-500">
              Normalizes UTC timestamps, maps broker suffixes (e.g. XAUUSD.m, EURUSDpro), removes duplicates, validates ask &ge; bid, flags outliers, computes variable spread stats &amp; SHA-256 checksums.
            </p>
          </div>
          <button
            onClick={handleVerifyExec}
            className="flex items-center gap-1.5 border border-[#363a45] px-3 py-1.5 text-xs text-cyan-300 hover:border-cyan-500/60"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Verify Execution Math
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-6">
          <input
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            placeholder="Broker Symbol (XAUUSD.m)"
            className="border border-[#363a45] bg-[#090d16] px-2.5 py-1.5 font-mono text-xs text-slate-100"
          />
          <input
            value={brokerName}
            onChange={(e) => setBrokerName(e.target.value)}
            placeholder="Broker / Provider Name"
            className="border border-[#363a45] bg-[#090d16] px-2.5 py-1.5 text-xs text-slate-100"
          />
          <select
            value={sourceFormat}
            onChange={(e) => setSourceFormat(e.target.value as typeof sourceFormat)}
            className="border border-[#363a45] bg-[#090d16] px-2 py-1.5 text-xs text-slate-100"
          >
            <option value="MT5_TICK_CSV">MT5 Tick Export</option>
            <option value="DUKASCOPY_TICK_CSV">Dukascopy Tick CSV</option>
            <option value="GENERIC_TICK_CSV">Generic Bid/Ask CSV</option>
          </select>
          <select
            value={aggTf}
            onChange={(e) => setAggTf(e.target.value as 'M1' | 'M5')}
            className="border border-[#363a45] bg-[#090d16] px-2 py-1.5 text-xs text-slate-100"
          >
            <option value="M1">Build M1 Bars</option>
            <option value="M5">Build M5 Bars</option>
          </select>
          <label className="flex cursor-pointer items-center justify-center gap-1.5 border border-[#363a45] bg-[#242936] px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50">
            <Upload className="h-3.5 w-3.5" />
            Tick CSV/TSV
            <input type="file" accept=".csv,.tsv,.txt" onChange={onFile} className="hidden" />
          </label>
          <button
            onClick={handleImportTicks}
            disabled={busy || csvText.trim().length < 30}
            className="bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
          >
            {busy ? 'Auditing...' : 'Import Ticks'}
          </button>
        </div>

        <textarea
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          rows={3}
          placeholder={'<DATE>\t<TIME>\t<BID>\t<ASK>\t<LAST>\t<VOLUME>\n2026.01.02\t08:00:00.120\t2650.10\t2650.28\t0\t1'}
          className="mt-2.5 w-full border border-[#363a45] bg-[#090d16] p-2.5 font-mono text-[11px] text-slate-200"
        />

        {msg && <div className="mt-2 text-xs text-emerald-400">{msg}</div>}
        {err && <div className="mt-2 text-xs text-red-400">{err}</div>}

        {execAudit && (
          <div className="mt-3 border border-[#2a2e39] bg-[#131722] p-3">
            <div className={`mb-2 text-xs font-semibold ${execAudit.ok ? 'text-emerald-400' : 'text-red-400'}`}>
              Execution Engine Deterministic Audit: {execAudit.passed}/{execAudit.passed + execAudit.failed} Passed
            </div>
            <div className="grid grid-cols-1 gap-1 font-mono text-[10px] md:grid-cols-2">
              {execAudit.checks.map((c) => (
                <div key={c.id} className="flex items-center justify-between border border-[#222631] px-2 py-1">
                  <span className="truncate text-slate-300">{c.name}</span>
                  <span className={c.passed ? 'text-emerald-400' : 'text-red-400'}>
                    {c.passed ? 'PASS' : `FAIL (${c.actual})`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Tick Datasets Provenance Table */}
      <div className="border border-[#2a2e39] bg-[#1e222d]">
        <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
          Imported Real Tick Datasets ({prov?.tickDatasets.length ?? 0})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-[11px] tabular-nums">
            <thead className="border-b border-[#2a2e39] text-slate-500">
              <tr>
                <th className="px-3 py-2">Symbol / Map</th>
                <th className="px-3 py-2">Broker / Format</th>
                <th className="px-3 py-2">Grade</th>
                <th className="px-3 py-2 text-right">Ticks</th>
                <th className="px-3 py-2 text-right">Days</th>
                <th className="px-3 py-2 text-right">Spread Mean/p95</th>
                <th className="px-3 py-2 text-right">Outliers/Gaps</th>
                <th className="px-3 py-2">SHA-256</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631]">
              {!prov || prov.tickDatasets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-4 text-center font-sans text-xs text-slate-500">
                    No real broker bid/ask tick datasets imported yet. Public Yahoo feeds remain tagged EXPLORATORY_CANDLE_BASED.
                  </td>
                </tr>
              ) : (
                prov.tickDatasets.map((td) => (
                  <tr key={td.datasetId} className="hover:bg-[#242936]">
                    <td className="px-3 py-2 text-slate-100">{td.rawSymbol} &rarr; {td.canonicalSymbol}</td>
                    <td className="px-3 py-2 text-slate-400">{td.brokerName} ({td.sourceFormat})</td>
                    <td className={`px-3 py-2 ${td.validationGrade === 'EXECUTION_GRADE_TICK' ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {td.validationGrade}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-200">{td.tickCount.toLocaleString()}</td>
                    <td className="px-3 py-2 text-right text-slate-300">{td.activeTradingDays}</td>
                    <td className="px-3 py-2 text-right text-slate-300">{td.spreadMeanPips}p / {td.spreadP95Pips}p</td>
                    <td className="px-3 py-2 text-right text-slate-400">{td.outlierTicksFlagged} / {td.suspiciousIntradayGaps}</td>
                    <td className="px-3 py-2 text-slate-500">{td.sha256.slice(0, 10)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
