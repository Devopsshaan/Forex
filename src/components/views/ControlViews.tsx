import { useEffect, useState } from 'react';
import { ShieldAlert, Database, Download, RefreshCw, Play } from 'lucide-react';
import type {
  AuditReport,
  InstrumentConfig,
  OHLCBar,
  PaperAccount,
  PaperPosition,
  PaperTradeHistoryItem,
  PredictionLogEntry,
  RiskConfig,
  StrategyId,
  Timeframe,
} from '../../shared/types.ts';
import {
  ALL_STRATEGIES,
  SCALPING_STRATEGY_OPTIONS,
  api,
  statusColorClass,
  strategyLabel,
  type ScalpingSignalEntry,
  type ScalpingStrategyId,
} from '../../lib/api.ts';
import { ForwardFillPanel } from '../ForwardFillPanel.tsx';

export function PredictionHistoryView() {
  const [logs, setLogs] = useState<PredictionLogEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setLogs(await api.getPredictionHistory(200));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="border border-[#2a2e39] bg-[#1e222d]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e39] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Immutable Prediction Log ({logs.length})</h2>
          <p className="text-xs text-slate-500">
            Protected by SQLite BEFORE UPDATE / BEFORE DELETE triggers. Recorded probabilities and inputs cannot be overwritten when models retrain.
          </p>
        </div>
        <button onClick={load} disabled={loading} className="flex items-center gap-1.5 border border-[#363a45] px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500/50">
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left font-mono text-[11px] tabular-nums">
          <thead className="border-b border-[#2a2e39] text-slate-500">
            <tr>
              <th className="px-3 py-2">Logged At</th>
              <th className="px-3 py-2">Symbol / TF</th>
              <th className="px-3 py-2">Model</th>
              <th className="px-3 py-2">Source</th>
              <th className="px-3 py-2 text-right">P(Up)</th>
              <th className="px-3 py-2 text-right">Agreement</th>
              <th className="px-3 py-2">Regime</th>
              <th className="px-3 py-2">Gate</th>
              <th className="px-3 py-2">Outcome</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222631]">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center font-sans text-xs text-slate-400">
                  No predictions logged yet. Run a forecast from the Neural Prediction Engine to record your first immutable entry.
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id} className="hover:bg-[#242936]">
                  <td className="px-3 py-2 text-slate-400">{l.createdAt.slice(0, 19).replace('T', ' ')}</td>
                  <td className="px-3 py-2 text-slate-100">
                    {l.symbol} {l.timeframe}
                  </td>
                  <td className="px-3 py-2 text-slate-400">{l.modelVersion}</td>
                  <td className={`px-3 py-2 ${l.isSynthetic ? 'text-amber-400' : 'text-cyan-400'}`}>
                    {l.isSynthetic ? 'SYNTH' : 'HIST'}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-200">{(l.bullishProb * 100).toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right text-slate-300">{(l.modelAgreement * 100).toFixed(0)}%</td>
                  <td className="px-3 py-2 text-slate-400">{l.regime}</td>
                  <td className={`px-3 py-2 ${statusColorClass(l.gateState)}`}>{l.gateState}</td>
                  <td className="px-3 py-2 text-slate-500">{l.eventualOutcome}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PaperTradingView({
  symbol,
  marketBars,
  onRefreshOverview,
}: {
  symbol: string;
  marketBars: OHLCBar[];
  onRefreshOverview: () => Promise<void>;
}) {
  const [account, setAccount] = useState<PaperAccount | null>(null);
  const [positions, setPositions] = useState<PaperPosition[]>([]);
  const [history, setHistory] = useState<PaperTradeHistoryItem[]>([]);
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [strategyId, setStrategyId] = useState<StrategyId>('trend_following');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [scalpStrategy, setScalpStrategy] = useState<ScalpingStrategyId>('H_session_adaptive');
  const [scalpTimeframe, setScalpTimeframe] = useState<Timeframe>('M5');
  const [scalpRiskPct, setScalpRiskPct] = useState<number>(0.5);
  const [scalpEvaluating, setScalpEvaluating] = useState(false);
  const [latestSignal, setLatestSignal] = useState<ScalpingSignalEntry | null>(null);
  const [scalpLogs, setScalpLogs] = useState<ScalpingSignalEntry[]>([]);
  const [scalpNotice, setScalpNotice] = useState<string | null>(null);
  const [scalpError, setScalpError] = useState<string | null>(null);

  const lastClose = marketBars[marketBars.length - 1]?.close ?? 1.085;
  const isGold = symbol === 'XAUUSD';
  const offset = isGold ? 12 : symbol === 'USDJPY' ? 0.35 : 0.0025;

  const load = async () => {
    const [res, sigRes] = await Promise.all([api.getPaperState(), api.getScalpingSignals(30)]);
    setAccount(res.account);
    setPositions(res.positions);
    setHistory(res.history);
    setScalpLogs(sigRes.signals);
    if (!latestSignal && sigRes.signals.length > 0) setLatestSignal(sigRes.signals[0]);
  };

  const evaluateSignal = async () => {
    setScalpEvaluating(true);
    setScalpError(null);
    try {
      const res = await api.evaluateScalpingSignal({
        symbol,
        timeframe: scalpTimeframe,
        strategyId: scalpStrategy,
        riskPerTradePct: scalpRiskPct,
        logSignal: true,
      });
      setLatestSignal(res.signal);
      setScalpNotice(res.dataNotice);
      const sigRes = await api.getScalpingSignals(30);
      setScalpLogs(sigRes.signals);
    } catch (err) {
      setScalpError(err instanceof Error ? err.message : 'Signal evaluation failed');
    } finally {
      setScalpEvaluating(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (direction === 'LONG') {
      setStopLoss((lastClose - offset).toFixed(isGold ? 2 : symbol === 'USDJPY' ? 3 : 5));
      setTakeProfit((lastClose + offset * 1.6).toFixed(isGold ? 2 : symbol === 'USDJPY' ? 3 : 5));
    } else {
      setStopLoss((lastClose + offset).toFixed(isGold ? 2 : symbol === 'USDJPY' ? 3 : 5));
      setTakeProfit((lastClose - offset * 1.6).toFixed(isGold ? 2 : symbol === 'USDJPY' ? 3 : 5));
    }
  }, [symbol, direction, lastClose]);

  const submitOrder = async (isMartingaleAttempt = false) => {
    setFeedback(null);
    try {
      const res = await api.placePaperOrder({
        symbol,
        direction,
        stopLoss: Number(stopLoss),
        takeProfit: Number(takeProfit),
        strategyId,
        slippagePips: 0.2,
        isMartingaleAttempt,
      });
      if (res.ok) {
        setFeedback({ ok: true, text: `Paper ${direction} opened (${res.position?.lots} lots @ ${res.position?.entryPrice}).` });
      }
      await load();
      await onRefreshOverview();
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Order rejected by risk engine' });
    }
  };

  const closePos = async (id: string) => {
    await api.closePaperPosition(id);
    await load();
    await onRefreshOverview();
  };

  const reset = async () => {
    await api.resetPaperAccount(100000);
    setFeedback({ ok: true, text: 'Paper account reset to $100,000.00.' });
    await load();
    await onRefreshOverview();
  };

  return (
    <div className="space-y-5">
      <div className="border border-cyan-500/30 bg-cyan-500/5 px-4 py-2.5 text-xs text-cyan-200">
        {account?.isolationNotice ?? 'ISOLATED PAPER ENVIRONMENT — No live broker execution routes exist in this release.'}
      </div>

      <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] lg:grid-cols-5">
        <div className="bg-[#1e222d] p-3.5">
          <div className="text-[11px] text-slate-400">Balance</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
            ${account?.balance.toLocaleString(undefined, { minimumFractionDigits: 2 }) ?? '—'}
          </div>
        </div>
        <div className="bg-[#1e222d] p-3.5">
          <div className="text-[11px] text-slate-400">Equity</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
            ${account?.equity.toLocaleString(undefined, { minimumFractionDigits: 2 }) ?? '—'}
          </div>
        </div>
        <div className="bg-[#1e222d] p-3.5">
          <div className="text-[11px] text-slate-400">Daily P&amp;L</div>
          <div className={`mt-1 font-mono text-lg font-semibold tabular-nums ${(account?.dailyPnl ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            ${account?.dailyPnl.toFixed(2) ?? '0.00'}
          </div>
        </div>
        <div className="bg-[#1e222d] p-3.5">
          <div className="text-[11px] text-slate-400">Total Drawdown</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-amber-400">
            {account?.totalDrawdownPct.toFixed(2) ?? '0.00'}%
          </div>
        </div>
        <div className="bg-[#1e222d] p-3.5">
          <div className="text-[11px] text-slate-400">Free Margin</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-200">
            ${account?.freeMargin.toLocaleString(undefined, { minimumFractionDigits: 2 }) ?? '—'}
          </div>
        </div>
      </div>

      {/* Order Ticket */}
      <div className="border border-[#2a2e39] bg-[#1e222d] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Simulated Order Ticket — {symbol} (Ref: {lastClose})</h2>
          <button onClick={reset} className="border border-[#363a45] px-3 py-1 text-xs text-slate-400 hover:text-slate-200">
            Reset $100k
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <label className="text-[11px] text-slate-400">
            Direction
            <select value={direction} onChange={(e) => setDirection(e.target.value as 'LONG' | 'SHORT')} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 text-xs text-slate-100">
              <option value="LONG">LONG (Buy)</option>
              <option value="SHORT">SHORT (Sell)</option>
            </select>
          </label>
          <label className="text-[11px] text-slate-400">
            Stop-Loss
            <input value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 font-mono text-xs text-slate-100" />
          </label>
          <label className="text-[11px] text-slate-400">
            Take-Profit
            <input value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 font-mono text-xs text-slate-100" />
          </label>
          <label className="text-[11px] text-slate-400">
            Strategy Attribution
            <select value={strategyId} onChange={(e) => setStrategyId(e.target.value as StrategyId)} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 text-xs text-slate-100">
              {ALL_STRATEGIES.map((id) => (
                <option key={id} value={id}>
                  {strategyLabel(id)}
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={() => submitOrder(false)}
            className="mt-4 bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            Submit Paper Order
          </button>
          <button
            onClick={() => submitOrder(true)}
            className="mt-4 border border-amber-500/40 px-3 py-1.5 text-xs text-amber-300 hover:bg-amber-500/10"
            title="Verifies the risk engine blocks martingale/lot-doubling"
          >
            Test Risk Block
          </button>
        </div>
        {feedback && (
          <div className={`mt-2 text-xs ${feedback.ok ? 'text-emerald-400' : 'text-red-400'}`}>{feedback.text}</div>
        )}
      </div>

      {/* Open positions */}
      <div className="border border-[#2a2e39] bg-[#1e222d]">
        <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
          Open Paper Positions ({positions.length})
        </div>
        <table className="w-full text-left font-mono text-[11px] tabular-nums">
          <thead className="border-b border-[#2a2e39] text-slate-500">
            <tr>
              <th className="px-4 py-2">Symbol</th>
              <th className="px-4 py-2">Dir</th>
              <th className="px-4 py-2 text-right">Lots</th>
              <th className="px-4 py-2 text-right">Entry</th>
              <th className="px-4 py-2 text-right">SL / TP</th>
              <th className="px-4 py-2 text-right">Floating P&amp;L</th>
              <th className="px-4 py-2">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222631]">
            {positions.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-5 text-center font-sans text-xs text-slate-500">
                  No open paper positions.
                </td>
              </tr>
            ) : (
              positions.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2 text-slate-100">{p.symbol}</td>
                  <td className={`px-4 py-2 ${p.direction === 'LONG' ? 'text-emerald-400' : 'text-red-400'}`}>{p.direction}</td>
                  <td className="px-4 py-2 text-right text-slate-200">{p.lots.toFixed(2)}</td>
                  <td className="px-4 py-2 text-right text-slate-200">{p.entryPrice}</td>
                  <td className="px-4 py-2 text-right text-slate-400">
                    {p.stopLoss} / {p.takeProfit}
                  </td>
                  <td className={`px-4 py-2 text-right ${p.floatingPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    ${p.floatingPnl.toFixed(2)}
                  </td>
                  <td className="px-4 py-2">
                    <button onClick={() => closePos(p.id)} className="text-cyan-400 hover:underline">
                      Close
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Trade history */}
      <div className="border border-[#2a2e39] bg-[#1e222d]">
        <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
          Paper Trade History ({history.length})
        </div>
        <table className="w-full text-left font-mono text-[11px] tabular-nums">
          <thead className="border-b border-[#2a2e39] text-slate-500">
            <tr>
              <th className="px-4 py-2">Closed At</th>
              <th className="px-4 py-2">Symbol</th>
              <th className="px-4 py-2">Dir</th>
              <th className="px-4 py-2 text-right">Entry</th>
              <th className="px-4 py-2 text-right">Exit</th>
              <th className="px-4 py-2 text-right">Lots</th>
              <th className="px-4 py-2 text-right">Net P&amp;L</th>
              <th className="px-4 py-2">Strategy</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222631]">
            {history.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-5 text-center font-sans text-xs text-slate-500">
                  No closed paper trades yet.
                </td>
              </tr>
            ) : (
              history.map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-2 text-slate-400">{h.closedAt.slice(0, 19).replace('T', ' ')}</td>
                  <td className="px-4 py-2 text-slate-100">{h.symbol}</td>
                  <td className={`px-4 py-2 ${h.direction === 'LONG' ? 'text-emerald-400' : 'text-red-400'}`}>{h.direction}</td>
                  <td className="px-4 py-2 text-right text-slate-300">{h.entryPrice}</td>
                  <td className="px-4 py-2 text-right text-slate-300">{h.exitPrice}</td>
                  <td className="px-4 py-2 text-right text-slate-300">{h.lots.toFixed(2)}</td>
                  <td className={`px-4 py-2 text-right font-semibold ${h.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    ${h.netPnl.toFixed(2)}
                  </td>
                  <td className="px-4 py-2 text-slate-500">{h.strategyId}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Phase 9: Immutable Scalping Forward Signal Monitor (Paper Only) */}
      <div className="border border-[#2a2e39] bg-[#1e222d]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2e39] px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Scalping Forward Signal Monitor (Immutable Paper Log)</h2>
            <p className="text-xs text-slate-500">
              Evaluates strictly on completed real OHLC bars and logs each snapshot immutably to SQLite before future candles arrive. Live execution disabled.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={scalpStrategy}
              onChange={(e) => setScalpStrategy(e.target.value as ScalpingStrategyId)}
              className="border border-[#363a45] bg-[#090d16] px-2 py-1 text-xs text-slate-100"
            >
              {SCALPING_STRATEGY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={scalpTimeframe}
              onChange={(e) => setScalpTimeframe(e.target.value as Timeframe)}
              className="border border-[#363a45] bg-[#090d16] px-2 py-1 text-xs text-slate-100"
            >
              {(['M1', 'M5', 'M15', 'M30', 'H1'] as Timeframe[]).map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
            <select
              value={String(scalpRiskPct)}
              onChange={(e) => setScalpRiskPct(Number(e.target.value))}
              className="border border-[#363a45] bg-[#090d16] px-2 py-1 text-xs text-slate-100"
            >
              <option value="0.25">0.25% Risk</option>
              <option value="0.5">0.50% Risk</option>
              <option value="1">1.00% Risk</option>
            </select>
            <button
              onClick={evaluateSignal}
              disabled={scalpEvaluating}
              className="bg-cyan-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-60"
            >
              {scalpEvaluating ? 'Evaluating...' : `Evaluate & Log ${symbol}`}
            </button>
          </div>
        </div>

        {scalpError && <div className="border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-300">{scalpError}</div>}
        {scalpNotice && <div className="border-b border-[#2a2e39] bg-[#131722] px-4 py-1.5 text-[11px] text-slate-400">{scalpNotice}</div>}

        {latestSignal && (
          <div className="grid grid-cols-2 gap-px border-b border-[#2a2e39] bg-[#2a2e39] text-xs md:grid-cols-6">
            <div className="bg-[#131722] p-2.5">
              <div className="text-[10px] text-slate-500">Signal / Status</div>
              <div className={`mt-0.5 font-mono font-semibold ${latestSignal.signal === 'LONG' ? 'text-emerald-400' : latestSignal.signal === 'SHORT' ? 'text-red-400' : 'text-amber-400'}`}>
                {latestSignal.signal}
              </div>
              <div className="text-[10px] text-slate-500">{latestSignal.symbol} {latestSignal.timeframe} · {latestSignal.dataStatus}</div>
            </div>
            <div className="bg-[#131722] p-2.5">
              <div className="text-[10px] text-slate-500">Session / Regime</div>
              <div className="mt-0.5 font-mono text-slate-200">{latestSignal.sessionBucket}</div>
              <div className="text-[10px] text-slate-500">{latestSignal.regime}</div>
            </div>
            <div className="bg-[#131722] p-2.5">
              <div className="text-[10px] text-slate-500">Entry / SL / TP</div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-200">{latestSignal.entryPrice}</div>
              <div className="font-mono text-[10px] tabular-nums text-slate-500">
                {latestSignal.stopLoss ?? '—'} / {latestSignal.takeProfit ?? '—'}
              </div>
            </div>
            <div className="bg-[#131722] p-2.5">
              <div className="text-[10px] text-slate-500">Est. Spread / Cost</div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-200">{latestSignal.estimatedSpreadPips.toFixed(2)} p</div>
              <div className="font-mono text-[10px] tabular-nums text-slate-500">${latestSignal.estimatedCostUsd.toFixed(2)}</div>
            </div>
            <div className="bg-[#131722] p-2.5">
              <div className="text-[10px] text-slate-500">Model Conf / Calib</div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                {latestSignal.modelConfidence !== null ? `${latestSignal.modelConfidence.toFixed(1)}%` : '—'}
              </div>
              <div className="text-[10px] text-amber-400/90">{latestSignal.modelCalibrationStatus}</div>
            </div>
            <div className="bg-[#131722] p-2.5">
              <div className="text-[10px] text-slate-500">Risk / Lots / DD</div>
              <div className="mt-0.5 font-mono tabular-nums text-slate-200">
                ${latestSignal.riskAmountUsd.toFixed(2)} · {latestSignal.computedLots.toFixed(2)}L
              </div>
              <div className="font-mono text-[10px] tabular-nums text-slate-500">
                Day ${latestSignal.dailyPnlAtSignal.toFixed(2)} · DD {latestSignal.drawdownPctAtSignal.toFixed(2)}%
              </div>
            </div>
            {latestSignal.rejectionReason && (
              <div className="col-span-2 bg-[#131722] px-3 py-1.5 text-[11px] text-amber-300 md:col-span-6">
                No-Trade Reason: {latestSignal.rejectionReason}
              </div>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-[11px] tabular-nums">
            <thead className="border-b border-[#2a2e39] text-slate-500">
              <tr>
                <th className="px-3 py-2">Logged (UTC)</th>
                <th className="px-3 py-2">Inst / TF</th>
                <th className="px-3 py-2">Strategy</th>
                <th className="px-3 py-2">Session</th>
                <th className="px-3 py-2">Signal</th>
                <th className="px-3 py-2 text-right">Entry</th>
                <th className="px-3 py-2 text-right">Spread</th>
                <th className="px-3 py-2 text-right">Risk $</th>
                <th className="px-3 py-2">Note / Rejection</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222631]">
              {scalpLogs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-5 text-center font-sans text-xs text-slate-500">
                    No immutable scalping signals logged yet. Click &ldquo;Evaluate &amp; Log&rdquo; to snapshot the current completed real bar.
                  </td>
                </tr>
              ) : (
                scalpLogs.slice(0, 12).map((s) => (
                  <tr key={s.id} className="hover:bg-[#242936]">
                    <td className="px-3 py-2 text-slate-400">{s.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td className="px-3 py-2 text-slate-200">{s.symbol} {s.timeframe}</td>
                    <td className="px-3 py-2 text-slate-400">{s.strategyId}</td>
                    <td className="px-3 py-2 text-slate-400">{s.sessionBucket}</td>
                    <td className={`px-3 py-2 font-semibold ${s.signal === 'LONG' ? 'text-emerald-400' : s.signal === 'SHORT' ? 'text-red-400' : 'text-amber-400'}`}>
                      {s.signal}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-200">{s.entryPrice}</td>
                    <td className="px-3 py-2 text-right text-slate-300">{s.estimatedSpreadPips.toFixed(2)}p</td>
                    <td className="px-3 py-2 text-right text-slate-300">${s.riskAmountUsd.toFixed(2)}</td>
                    <td className="max-w-[260px] truncate px-3 py-2 font-sans text-slate-500">{s.rejectionReason ?? 'Active candidate'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* FOREX EMPIRE 3.1: Forward Signal-vs-Fill Audit & Demo Adapters */}
      <ForwardFillPanel recentSignals={scalpLogs} />
    </div>
  );
}

export function RiskManagementView({ onRefreshOverview }: { onRefreshOverview: () => Promise<void> }) {
  const [cfg, setCfg] = useState<RiskConfig | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    api.getRisk().then(setCfg);
  }, []);

  if (!cfg) return <div className="p-6 text-sm text-slate-400">Loading risk parameters...</div>;

  const save = async (next: RiskConfig) => {
    const res = await api.saveRisk({
      riskPerTradePct: next.riskPerTradePct,
      maxDailyLossPct: next.maxDailyLossPct,
      maxTotalDrawdownPct: next.maxTotalDrawdownPct,
      maxExposureLots: next.maxExposureLots,
      maxCorrelatedPositions: next.maxCorrelatedPositions,
      maxLeverage: next.maxLeverage,
      maxSpreadPipsForex: next.maxSpreadPipsForex,
      maxSpreadPipsGold: next.maxSpreadPipsGold,
      newsBlackoutEnabled: next.newsBlackoutEnabled,
      newsBlackoutWindowsUtc: next.newsBlackoutWindowsUtc,
      staleDataMaxAgeSec: next.staleDataMaxAgeSec,
      emergencyShutdown: next.emergencyShutdown,
    });
    setCfg(res.risk);
    setSavedMsg('Risk parameters persisted to SQLite.');
    await onRefreshOverview();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2a2e39] bg-[#1e222d] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Independent Risk Management Engine</h2>
          <p className="text-xs text-slate-500">Operates independently from neural predictions. Hard guardrails permanently forbid martingale, unbounded grids, and lot doubling.</p>
        </div>
        <button
          onClick={() => save({ ...cfg, emergencyShutdown: !cfg.emergencyShutdown })}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-semibold ${
            cfg.emergencyShutdown
              ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              : 'bg-red-500 text-white hover:bg-red-400'
          }`}
        >
          <ShieldAlert className="h-4 w-4" />
          {cfg.emergencyShutdown ? 'Clear Emergency Shutdown' : 'Activate Emergency Shutdown'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 border border-[#2a2e39] bg-[#1e222d] p-4 md:grid-cols-3">
        {[
          { key: 'riskPerTradePct', label: 'Risk per Trade (%)', step: 0.1 },
          { key: 'maxDailyLossPct', label: 'Max Daily Loss (%)', step: 0.5 },
          { key: 'maxTotalDrawdownPct', label: 'Max Total Drawdown (%)', step: 0.5 },
          { key: 'maxExposureLots', label: 'Max Exposure (lots)', step: 0.5 },
          { key: 'maxCorrelatedPositions', label: 'Max Correlated Positions', step: 1 },
          { key: 'maxLeverage', label: 'Max Leverage (x)', step: 1 },
          { key: 'maxSpreadPipsForex', label: 'Max Spread Forex (pips)', step: 0.1 },
          { key: 'maxSpreadPipsGold', label: 'Max Spread XAUUSD (pips)', step: 0.2 },
          { key: 'staleDataMaxAgeSec', label: 'Stale Data Filter (sec)', step: 30 },
        ].map((f) => (
          <label key={f.key} className="text-xs text-slate-400">
            {f.label}
            <input
              type="number"
              step={f.step}
              value={cfg[f.key as keyof RiskConfig] as number}
              onChange={(e) => setCfg({ ...cfg, [f.key]: Number(e.target.value) })}
              className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100"
            />
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2a2e39] bg-[#1e222d] px-4 py-3 text-xs">
        <div className="space-y-1 text-slate-400">
          <div>Locked Invariant: <span className="font-mono text-emerald-400">prohibitMartingale = true</span></div>
          <div>Locked Invariant: <span className="font-mono text-emerald-400">prohibitUnboundedGrid = true</span></div>
          <div>Locked Invariant: <span className="font-mono text-emerald-400">prohibitLotDoublingAfterLoss = true</span></div>
        </div>
        <div className="flex items-center gap-3">
          {savedMsg && <span className="text-emerald-400">{savedMsg}</span>}
          <button
            onClick={() => save(cfg)}
            className="bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            Save Risk Config
          </button>
        </div>
      </div>
    </div>
  );
}

export function DataSourceHealthView() {
  const [health, setHealth] = useState<Awaited<ReturnType<typeof api.getHealth>> | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  const load = () => api.getHealth().then(setHealth);
  useEffect(() => {
    load();
  }, []);

  const backup = async () => {
    const res = await api.backupDatabase();
    setBackupMsg(`Created SQLite backup ${res.backupFile} (${res.bytes} bytes).`);
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-px border border-[#2a2e39] bg-[#2a2e39] md:grid-cols-4">
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Overall Feed Status</div>
          <div className={`mt-1 font-mono text-lg font-semibold ${statusColorClass(health?.overallDataStatus ?? 'DISCONNECTED')}`}>
            {health?.overallDataStatus ?? '—'}
          </div>
          <div className="text-[11px] text-slate-500">Live MT5 Feed: Not connected</div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">SQLite Integrity</div>
          <div className={`mt-1 font-mono text-lg font-semibold ${health?.database.ok ? 'text-emerald-400' : 'text-red-400'}`}>
            {health?.database.detail.toUpperCase() ?? '—'}
          </div>
          <div className="font-mono text-[11px] text-slate-500">
            {health ? `${(health.database.sizeBytes / 1024).toFixed(1)} KB · v${health.database.migrationsApplied}` : '—'}
          </div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Stored Datasets</div>
          <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
            {health?.datasetCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">
            {health?.realDatasetCount ?? 0} historical · {health?.syntheticDatasetCount ?? 0} synthetic
          </div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Live Broker Execution</div>
          <div className="mt-1 font-mono text-lg font-semibold text-amber-400">DISABLED</div>
          <div className="text-[11px] text-slate-500">Paper trading strictly isolated</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2a2e39] bg-[#1e222d] p-4 text-xs">
        <div>
          <div className="font-semibold text-slate-200">Database Recovery &amp; Snapshots</div>
          <div className="text-slate-500">Create a consistent snapshot inside /data/backups/ before upgrading datasets or schemas.</div>
          {backupMsg && <div className="mt-1 text-emerald-400">{backupMsg}</div>}
        </div>
        <button onClick={backup} className="flex items-center gap-1.5 border border-[#363a45] px-3.5 py-2 text-xs text-slate-200 hover:border-cyan-500/50">
          <Database className="h-3.5 w-3.5" />
          Backup SQLite DB
        </button>
      </div>
    </div>
  );
}

export function SystemAuditView() {
  const [report, setReport] = useState<AuditReport | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.getAuditReports().then((reports) => {
      if (reports.length > 0) setReport(reports[0]);
    });
  }, []);

  const run = async () => {
    setBusy(true);
    try {
      setReport(await api.runAudit());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2a2e39] bg-[#1e222d] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Independent Technical Audit Suite (A–M)</h2>
          <p className="text-xs text-slate-500">
            Executes live integrity, look-ahead perturbation, calibration sanity, cost-drag, risk-guardrail, SQLite trigger, and security checks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/api/export/zip"
            className="flex items-center gap-1.5 border border-[#363a45] px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/50"
          >
            <Download className="h-3.5 w-3.5" />
            Export ZIP with Report
          </a>
          <button
            onClick={run}
            disabled={busy}
            className="flex items-center gap-1.5 bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5" />
            {busy ? 'Executing Checks...' : 'Execute Audit'}
          </button>
        </div>
      </div>

      {report ? (
        <>
          <div className="border border-[#2a2e39] bg-[#1e222d] px-4 py-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono">
                <span className="text-slate-400">Run {report.runId}</span>
                <span className="mx-2 text-slate-600">·</span>
                <span className="text-emerald-400">{report.passedChecks} PASSED</span>
                <span className="mx-2 text-slate-600">·</span>
                <span className={report.failedChecks > 0 ? 'text-red-400' : 'text-slate-400'}>{report.failedChecks} FAILED</span>
                <span className="mx-2 text-slate-600">·</span>
                <span className="text-amber-400">Production-Ready: NO</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">{report.executedAt.slice(0, 19).replace('T', ' ')} UTC</span>
            </div>
            <p className="mt-1.5 text-slate-400">{report.readinessNote}</p>
          </div>

          <div className="border border-[#2a2e39] bg-[#1e222d] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2a2e39] text-[11px] text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">ID</th>
                  <th className="px-3 py-2 font-medium">Category</th>
                  <th className="px-3 py-2 font-medium">Description &amp; Evidence</th>
                  <th className="px-3 py-2 font-medium">Actual vs Expected</th>
                  <th className="px-3 py-2 font-medium">Result</th>
                  <th className="px-3 py-2 font-medium">Severity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222631]">
                {report.checks.map((c) => (
                  <tr key={c.auditId} className="hover:bg-[#242936]">
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">{c.auditId}</td>
                    <td className="px-3 py-2.5 text-slate-200 whitespace-nowrap">{c.category}</td>
                    <td className="px-3 py-2.5">
                      <div className="text-slate-200">{c.testDescription}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-500">{c.evidence}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">
                      <div>Act: {c.actualResult}</div>
                      <div className="text-slate-500">Exp: {c.expectedResult}</div>
                    </td>
                    <td className={`px-3 py-2.5 font-mono font-semibold ${c.passed ? 'text-emerald-400' : 'text-red-400'}`}>
                      {c.passed ? 'PASS' : 'FAIL'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">{c.severity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="border border-[#2a2e39] bg-[#1e222d] p-8 text-center text-xs text-slate-400">
          No audit run recorded yet. Click &ldquo;Execute Audit&rdquo; to verify all 13 categories (A–M).
        </div>
      )}
    </div>
  );
}

export function ConfigView({ onRefreshAll }: { onRefreshAll: () => Promise<void> }) {
  const [instruments, setInstruments] = useState<InstrumentConfig[]>([]);
  const [symbol, setSymbol] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [pipSize, setPipSize] = useState('0.0001');
  const [digits, setDigits] = useState('5');
  const [msg, setMsg] = useState<string | null>(null);

  const load = () => api.getInstruments().then(setInstruments);
  useEffect(() => {
    load();
  }, []);

  const addInstrument = async () => {
    setMsg(null);
    const s = symbol.trim().toUpperCase();
    if (s.length < 3) return;
    await api.upsertInstrument({
      symbol: s,
      displayName: displayName.trim() || s,
      assetClass: s.startsWith('XAU') || s.startsWith('XAG') ? 'METAL' : 'FOREX',
      baseCurrency: s.slice(0, 3),
      quoteCurrency: s.slice(3, 6) || 'USD',
      pipSize: Number(pipSize),
      digits: Number(digits),
      contractSize: s.startsWith('XAU') ? 100 : 100000,
      typicalSpreadPips: 1.4,
      commissionPerLot: 7.0,
      swapLongPerLot: -3.0,
      swapShortPerLot: 0.5,
      enabled: true,
      correlationGroup: 'CUSTOM',
    });
    setSymbol('');
    setDisplayName('');
    setMsg(`Added/updated ${s}.`);
    await load();
    await onRefreshAll();
  };

  return (
    <div className="space-y-5">
      <div className="border border-[#2a2e39] bg-[#1e222d] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Configurable Instruments &amp; Export Archive</h2>
            <p className="text-xs text-slate-500">Add additional FX pairs or metals beyond the 8 defaults. Download the complete multi-directory ZIP for independent technical inspection.</p>
          </div>
          <a
            href="/api/export/zip"
            className="flex items-center gap-1.5 bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            <Download className="h-3.5 w-3.5" />
            Download FOREX-EMPIRE-COMPLETE.zip
          </a>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="EURGBP" className="border border-[#363a45] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100" />
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="EUR / GBP" className="border border-[#363a45] bg-[#090d16] px-3 py-2 text-xs text-slate-100" />
          <input value={pipSize} onChange={(e) => setPipSize(e.target.value)} placeholder="Pip size" className="border border-[#363a45] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100" />
          <input value={digits} onChange={(e) => setDigits(e.target.value)} placeholder="Digits" className="border border-[#363a45] bg-[#090d16] px-3 py-2 font-mono text-xs text-slate-100" />
          <button onClick={addInstrument} className="border border-cyan-500/50 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20">
            Save Instrument
          </button>
        </div>
        {msg && <div className="mt-2 text-xs text-emerald-400">{msg}</div>}
      </div>

      <div className="border border-[#2a2e39] bg-[#1e222d] overflow-x-auto">
        <table className="w-full text-left font-mono text-[11px] tabular-nums">
          <thead className="border-b border-[#2a2e39] text-slate-500">
            <tr>
              <th className="px-4 py-2">Symbol</th>
              <th className="px-4 py-2">Class</th>
              <th className="px-4 py-2 text-right">Pip Size</th>
              <th className="px-4 py-2 text-right">Digits</th>
              <th className="px-4 py-2 text-right">Contract Size</th>
              <th className="px-4 py-2 text-right">Typ Spread</th>
              <th className="px-4 py-2 text-right">Comm ($/lot)</th>
              <th className="px-4 py-2">Corr Group</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222631]">
            {instruments.map((inst) => (
              <tr key={inst.symbol} className="hover:bg-[#242936]">
                <td className="px-4 py-2 text-slate-100">{inst.symbol}</td>
                <td className="px-4 py-2 text-slate-400">{inst.assetClass}</td>
                <td className="px-4 py-2 text-right text-slate-300">{inst.pipSize}</td>
                <td className="px-4 py-2 text-right text-slate-300">{inst.digits}</td>
                <td className="px-4 py-2 text-right text-slate-300">{inst.contractSize}</td>
                <td className="px-4 py-2 text-right text-slate-300">{inst.typicalSpreadPips}</td>
                <td className="px-4 py-2 text-right text-slate-300">${inst.commissionPerLot.toFixed(2)}</td>
                <td className="px-4 py-2 text-slate-500">{inst.correlationGroup}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
