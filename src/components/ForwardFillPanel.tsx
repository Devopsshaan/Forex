import { useEffect, useState } from 'react';
import { api, type ScalpingSignalEntry } from '../lib/api.ts';

type ForwardStats = Awaited<ReturnType<typeof api.getForwardStats>>;
type AdapterInfo = Awaited<ReturnType<typeof api.getDemoAdapterStatus>>;

export function ForwardFillPanel({ recentSignals }: { recentSignals: ScalpingSignalEntry[] }) {
  const [stats, setStats] = useState<ForwardStats | null>(null);
  const [adapters, setAdapters] = useState<AdapterInfo | null>(null);
  const [sigId, setSigId] = useState('');
  const [brokerSource, setBrokerSource] = useState('MT5 Demo Account');
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [fillPrice, setFillPrice] = useState('');
  const [spreadPips, setSpreadPips] = useState('0.8');
  const [latencyMs, setLatencyMs] = useState('140');
  const [lots, setLots] = useState('0.01');
  const [pnlUsd, setPnlUsd] = useState('');
  const [status, setStatus] = useState<'FILLED' | 'PARTIAL' | 'REJECTED'>('FILLED');
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    try {
      const [st, ad] = await Promise.all([api.getForwardStats(), api.getDemoAdapterStatus()]);
      setStats(st);
      setAdapters(ad);
    } catch {
      // non-fatal
    }
  };

  useEffect(() => {
    load();
  }, [recentSignals.length]);

  useEffect(() => {
    if (!sigId && recentSignals.length > 0) {
      setSigId(recentSignals[0].id);
      setFillPrice(String(recentSignals[0].entryPrice));
      if (recentSignals[0].signal === 'SHORT') setDirection('SHORT');
    }
  }, [recentSignals, sigId]);

  const recordFill = async () => {
    const matched = recentSignals.find((s) => s.id === sigId);
    if (!matched) {
      setFeedback('Select a logged signal ID first.');
      return;
    }
    try {
      await api.recordForwardFill({
        signalId: matched.id,
        brokerSource,
        symbol: matched.symbol,
        direction,
        signalPrice: matched.entryPrice,
        fillPrice: Number(fillPrice),
        actualSpreadPips: Number(spreadPips),
        latencyMs: Number(latencyMs),
        requestedLots: Number(lots),
        filledLots: status === 'REJECTED' ? 0 : Number(lots),
        fillStatus: status,
        realizedPnlUsd: pnlUsd.trim() ? Number(pnlUsd) : null,
      });
      setFeedback(`Recorded immutable signal-vs-fill comparison for ${matched.id}.`);
      setPnlUsd('');
      await load();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Failed to record fill');
    }
  };

  return (
    <div className="border border-[#2a2e39] bg-[#1e222d]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e39] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Forward Signal-vs-Fill Audit &amp; Demo Data Adapters</h2>
          <p className="text-xs text-slate-500">
            Compares immutable logged signals against actual broker demo fills (latency, slippage, spread, rejections). Real-money execution stays DISABLED.
          </p>
        </div>
        <span className="border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
          LIVE EXEC: DISABLED
        </span>
      </div>

      {stats && (
        <div className="grid grid-cols-2 gap-px border-b border-[#2a2e39] bg-[#2a2e39] text-xs md:grid-cols-6">
          <div className="bg-[#131722] p-2.5">
            <div className="text-[10px] text-slate-500">Signals (Act / NoTrd)</div>
            <div className="mt-0.5 font-mono tabular-nums text-slate-100">
              {stats.totalSignalsLogged} ({stats.activeSignalsCount}/{stats.noTradeSignalsCount})
            </div>
          </div>
          <div className="bg-[#131722] p-2.5">
            <div className="text-[10px] text-slate-500">Demo Fills Recorded</div>
            <div className="mt-0.5 font-mono tabular-nums text-slate-100">{stats.totalFillsRecorded}</div>
          </div>
          <div className="bg-[#131722] p-2.5">
            <div className="text-[10px] text-slate-500">Avg Latency</div>
            <div className="mt-0.5 font-mono tabular-nums text-slate-200">{stats.avgLatencyMs} ms</div>
          </div>
          <div className="bg-[#131722] p-2.5">
            <div className="text-[10px] text-slate-500">Avg Slippage</div>
            <div className="mt-0.5 font-mono tabular-nums text-slate-200">{stats.avgSlippagePips} p</div>
          </div>
          <div className="bg-[#131722] p-2.5">
            <div className="text-[10px] text-slate-500">Avg Actual Spread</div>
            <div className="mt-0.5 font-mono tabular-nums text-slate-200">{stats.avgSpreadPips} p</div>
          </div>
          <div className="bg-[#131722] p-2.5">
            <div className="text-[10px] text-slate-500">Fill Realized P&amp;L</div>
            <div className={`mt-0.5 font-mono tabular-nums ${stats.totalRealizedPnlUsd >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              ${stats.totalRealizedPnlUsd.toFixed(2)}
            </div>
          </div>
        </div>
      )}

      {/* Adapter Status strip */}
      {adapters && (
        <div className="grid grid-cols-1 gap-px border-b border-[#2a2e39] bg-[#2a2e39] md:grid-cols-3">
          {adapters.adapters.map((a) => (
            <div key={a.id} className="bg-[#171b26] px-3 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-200">{a.name}</span>
                <span className="font-mono text-[9px] text-cyan-400">{a.mode}</span>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">{a.note}</div>
            </div>
          ))}
        </div>
      )}

      {/* Record Demo Fill Form */}
      <div className="grid grid-cols-2 gap-2 border-b border-[#2a2e39] p-3 md:grid-cols-9">
        <select
          value={sigId}
          onChange={(e) => setSigId(e.target.value)}
          className="col-span-2 border border-[#363a45] bg-[#090d16] px-2 py-1 font-mono text-[11px] text-slate-100"
        >
          <option value="">Select Logged Signal...</option>
          {recentSignals.slice(0, 15).map((s) => (
            <option key={s.id} value={s.id}>
              {s.id} ({s.symbol} {s.signal})
            </option>
          ))}
        </select>
        <input value={brokerSource} onChange={(e) => setBrokerSource(e.target.value)} placeholder="Broker Demo" className="border border-[#363a45] bg-[#090d16] px-2 py-1 text-[11px] text-slate-100" />
        <select value={direction} onChange={(e) => setDirection(e.target.value as 'LONG' | 'SHORT')} className="border border-[#363a45] bg-[#090d16] px-2 py-1 text-[11px] text-slate-100">
          <option value="LONG">LONG</option>
          <option value="SHORT">SHORT</option>
        </select>
        <input value={fillPrice} onChange={(e) => setFillPrice(e.target.value)} placeholder="Fill Px" className="border border-[#363a45] bg-[#090d16] px-2 py-1 font-mono text-[11px] text-slate-100" />
        <input value={spreadPips} onChange={(e) => setSpreadPips(e.target.value)} placeholder="Spread p" className="border border-[#363a45] bg-[#090d16] px-2 py-1 font-mono text-[11px] text-slate-100" />
        <input value={latencyMs} onChange={(e) => setLatencyMs(e.target.value)} placeholder="ms" className="border border-[#363a45] bg-[#090d16] px-2 py-1 font-mono text-[11px] text-slate-100" />
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="border border-[#363a45] bg-[#090d16] px-2 py-1 text-[11px] text-slate-100">
          <option value="FILLED">FILLED</option>
          <option value="PARTIAL">PARTIAL</option>
          <option value="REJECTED">REJECTED</option>
        </select>
        <button onClick={recordFill} className="bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-cyan-400">
          Log Demo Fill
        </button>
        <input value={lots} onChange={(e) => setLots(e.target.value)} placeholder="Lots" className="border border-[#363a45] bg-[#090d16] px-2 py-1 font-mono text-[11px] text-slate-100" />
        <input value={pnlUsd} onChange={(e) => setPnlUsd(e.target.value)} placeholder="P&L $ (opt)" className="border border-[#363a45] bg-[#090d16] px-2 py-1 font-mono text-[11px] text-slate-100" />
        {feedback && <div className="col-span-2 self-center text-[11px] text-emerald-400 md:col-span-7">{feedback}</div>}
      </div>

      {/* Recent Fills */}
      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-[11px] tabular-nums">
          <thead className="border-b border-[#2a2e39] text-slate-500">
            <tr>
              <th className="px-3 py-2">Signal ID</th>
              <th className="px-3 py-2">Broker Demo</th>
              <th className="px-3 py-2">Sym / Dir</th>
              <th className="px-3 py-2 text-right">Sig Px</th>
              <th className="px-3 py-2 text-right">Fill Px</th>
              <th className="px-3 py-2 text-right">Slip (p)</th>
              <th className="px-3 py-2 text-right">Spread (p)</th>
              <th className="px-3 py-2 text-right">Latency</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222631]">
            {!stats || stats.recentFills.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-4 text-center font-sans text-xs text-slate-500">
                  No broker demo fills logged yet. Evaluate a signal above, execute on your broker demo, and log the actual fill to audit slippage &amp; latency.
                </td>
              </tr>
            ) : (
              stats.recentFills.map((f) => (
                <tr key={f.id} className="hover:bg-[#242936]">
                  <td className="px-3 py-1.5 text-slate-400">{f.signalId}</td>
                  <td className="px-3 py-1.5 text-slate-300">{f.brokerSource}</td>
                  <td className="px-3 py-1.5 text-slate-200">{f.symbol} {f.direction}</td>
                  <td className="px-3 py-1.5 text-right text-slate-300">{f.signalPrice}</td>
                  <td className="px-3 py-1.5 text-right text-slate-100">{f.fillPrice}</td>
                  <td className={`px-3 py-1.5 text-right ${f.slippagePips > 0.3 ? 'text-amber-400' : 'text-emerald-400'}`}>{f.slippagePips}</td>
                  <td className="px-3 py-1.5 text-right text-slate-300">{f.actualSpreadPips}</td>
                  <td className="px-3 py-1.5 text-right text-slate-400">{f.latencyMs}ms</td>
                  <td className="px-3 py-1.5 text-cyan-400">{f.fillStatus}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
