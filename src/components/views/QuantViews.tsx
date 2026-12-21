import { useEffect, useState } from 'react';
import { Download, Play } from 'lucide-react';
import type {
  BacktestResult,
  DatasetMeta,
  OHLCBar,
  PredictionBundle,
  PressureSnapshot,
  StrategyId,
  Timeframe,
  ValidationReport,
} from '../../shared/types.ts';
import {
  ALL_STRATEGIES,
  api,
  downloadCsv,
  formatTs,
  statusColorClass,
  strategyLabel,
  type CompoundingResponse,
} from '../../lib/api.ts';
import { EquityCurveChart, MonthlyPnlChart, PressureSeriesChart, ReliabilityChart } from '../Charts.tsx';

interface QuantViewProps {
  symbol: string;
  timeframe: Timeframe;
  marketMeta: DatasetMeta | null;
  marketBars: OHLCBar[];
  pressure: PressureSnapshot | null;
  prediction: PredictionBundle | null;
  onRunPrediction: () => Promise<void>;
  predictionBusy: boolean;
}

export function PressureView({ symbol, timeframe, pressure }: Pick<QuantViewProps, 'symbol' | 'timeframe' | 'pressure'>) {
  if (!pressure) return <div className="p-6 text-sm text-slate-400">Loading pressure proxy engine...</div>;

  return (
    <div className="space-y-5">
      <div className="border border-[#2a2e39] bg-[#1e222d] px-4 py-3 text-xs">
        <div className="font-semibold text-amber-400">Decentralized Spot FX Disclosure</div>
        <p className="mt-1 text-slate-400">{pressure.imbalanceNote}</p>
        <div className="mt-1 font-mono text-[11px] text-slate-500">Source: {pressure.dataSourceLabel}</div>
      </div>

      <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] lg:grid-cols-4">
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Estimated Buying Pressure</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-400">
            {pressure.estimatedBuyingPressure.toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500">CLV + tick direction proxy</div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Estimated Selling Pressure</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-red-400">
            {pressure.estimatedSellingPressure.toFixed(1)}%
          </div>
          <div className="mt-1 text-[11px] text-slate-500">CLV + tick direction proxy</div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Net Pressure / Persistence</div>
          <div
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              pressure.netPressure >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {pressure.netPressure >= 0 ? '+' : ''}
            {pressure.netPressure.toFixed(1)}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
            Persist {(pressure.pressurePersistence * 100).toFixed(0)}% · Accel {pressure.pressureAcceleration >= 0 ? '+' : ''}
            {pressure.pressureAcceleration.toFixed(1)}
          </div>
        </div>
        <div className="bg-[#1e222d] p-4">
          <div className="text-xs text-slate-400">Spread Expansion / Divergence</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
            {pressure.spreadExpansionRatio.toFixed(2)}x
          </div>
          <div
            className={`mt-1 font-mono text-[11px] ${
              pressure.pressureDivergence === 'NONE'
                ? 'text-slate-500'
                : pressure.pressureDivergence === 'BULLISH_DIVERGENCE'
                ? 'text-emerald-400'
                : 'text-red-400'
            }`}
          >
            {pressure.pressureDivergence} · Tick {pressure.tickActivityRatio.toFixed(2)}x
          </div>
        </div>
      </div>

      <div className="border border-[#2a2e39] bg-[#1e222d] p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            Pressure Proxy Oscillator — {symbol} {timeframe}
          </h2>
          <span className="font-mono text-[11px] text-slate-500">Last {pressure.series.length} bars</span>
        </div>
        <PressureSeriesChart series={pressure.series} height={280} />
      </div>
    </div>
  );
}

export function PredictionsView({
  symbol,
  timeframe,
  prediction,
  onRunPrediction,
  predictionBusy,
}: Pick<QuantViewProps, 'symbol' | 'timeframe' | 'prediction' | 'onRunPrediction' | 'predictionBusy'>) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2a2e39] bg-[#1e222d] px-4 py-3">
        <div>
          <div className="flex items-center gap-2 text-sm">
            <h2 className="font-semibold text-slate-100">
              Neural &amp; Statistical Prediction Engine — {symbol} {timeframe}
            </h2>
            {prediction && (
              <>
                <span className="text-slate-600">·</span>
                <span className={`font-mono text-xs font-semibold ${statusColorClass(prediction.gateState)}`}>
                  {prediction.gateState}
                </span>
              </>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Chronological 60/20/20 train/validation/test split with embargo. Every run logs immutably to SQLite before outcome is known.
          </p>
        </div>
        <button
          onClick={onRunPrediction}
          disabled={predictionBusy}
          className="flex items-center gap-1.5 bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5" />
          {predictionBusy ? 'Training & Calibrating...' : 'Run & Log Forecast'}
        </button>
      </div>

      {!prediction ? (
        <div className="border border-[#2a2e39] bg-[#1e222d] p-8 text-center text-xs text-slate-400">
          Click &ldquo;Run &amp; Log Forecast&rdquo; to train Logistic Regression, Random Forest (Stump Bag), Gradient Boosted Stumps, Neural MLP, and the Brier-weighted ensemble on {symbol} {timeframe}.
        </div>
      ) : (
        <>
          {/* Gate summary */}
          <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] lg:grid-cols-4">
            <div className="bg-[#1e222d] p-4">
              <div className="text-xs text-slate-400">Signal Gate</div>
              <div className={`mt-1 font-mono text-sm font-semibold ${statusColorClass(prediction.gateState)}`}>
                {prediction.gateState}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">{prediction.gateReasons[0]}</div>
            </div>
            <div className="bg-[#1e222d] p-4">
              <div className="text-xs text-slate-400">Model Agreement</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
                {(prediction.modelAgreement * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-[11px] text-slate-500">Regime: {prediction.regime}</div>
            </div>
            <div className="bg-[#1e222d] p-4">
              <div className="text-xs text-slate-400">Calibration Status</div>
              <div className={`mt-1 font-mono text-sm font-semibold ${statusColorClass(prediction.calibration.status)}`}>
                {prediction.calibration.status}
              </div>
              <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500">
                n={prediction.calibration.sampleCount} · ECE{' '}
                {prediction.calibration.expectedCalibrationError !== null
                  ? prediction.calibration.expectedCalibrationError.toFixed(4)
                  : '—'}
              </div>
            </div>
            <div className="bg-[#1e222d] p-4">
              <div className="text-xs text-slate-400">Data Provenance</div>
              <div className={`mt-1 font-mono text-sm font-semibold ${statusColorClass(prediction.dataStatus)}`}>
                {prediction.isSynthetic ? 'SIMULATED (SYNTH)' : prediction.dataStatus}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">{prediction.datasetVersion}</div>
            </div>
          </div>

          {/* Tasks A - E */}
          <div className="border border-[#2a2e39] bg-[#1e222d]">
            <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
              Independent Forecasting Tasks (A–E)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#2a2e39] text-[11px] text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Task</th>
                    <th className="px-4 py-2 text-right font-medium">Output</th>
                    <th className="px-4 py-2 font-medium">Gate</th>
                    <th className="px-4 py-2 font-medium">Methodology &amp; Rationale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631]">
                  {prediction.tasks.map((t) => (
                    <tr key={t.taskId} className="hover:bg-[#242936]">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-100">{t.label}</div>
                        <div className="font-mono text-[10px] text-slate-500">{t.taskId}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                        {t.bullishProb !== null && t.bearishProb !== null
                          ? `Up ${(t.bullishProb * 100).toFixed(1)}% / Down ${(t.bearishProb * 100).toFixed(1)}%`
                          : t.expectedLow !== null && t.expectedHigh !== null
                          ? `${t.expectedLow} – ${t.expectedHigh}`
                          : t.upperBarrierProb !== null
                          ? `↑${(t.upperBarrierProb * 100).toFixed(1)}% / ↓${((t.lowerBarrierProb ?? 0) * 100).toFixed(1)}% / —${((t.neitherBarrierProb ?? 0) * 100).toFixed(1)}%`
                          : 'INSUFFICIENT DATA'}
                      </td>
                      <td className={`px-4 py-2.5 font-mono text-[11px] ${statusColorClass(t.gateState)}`}>{t.gateState}</td>
                      <td className="px-4 py-2.5 text-[11px] text-slate-400">{t.rationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Model candidates comparison */}
          <div className="border border-[#2a2e39] bg-[#1e222d]">
            <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
              Candidate Models (Out-of-Sample Test Metrics)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#2a2e39] text-[11px] text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Model</th>
                    <th className="px-4 py-2 font-medium">Version</th>
                    <th className="px-4 py-2 text-right font-medium">OOS n</th>
                    <th className="px-4 py-2 text-right font-medium">Accuracy</th>
                    <th className="px-4 py-2 text-right font-medium">Brier</th>
                    <th className="px-4 py-2 text-right font-medium">Log Loss</th>
                    <th className="px-4 py-2 text-right font-medium">AUC</th>
                    <th className="px-4 py-2 text-right font-medium">Cal. P(Up)</th>
                    <th className="px-4 py-2 font-medium">Health</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631]">
                  {prediction.models.map((m) => (
                    <tr key={m.modelId} className="hover:bg-[#242936]">
                      <td className="px-4 py-2">
                        <div className="font-medium text-slate-100">{m.modelName}</div>
                        <div className="text-[10px] text-slate-500">{m.family}</div>
                      </td>
                      <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{m.version}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-300">{m.testSamples}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-200">{(m.accuracy * 100).toFixed(1)}%</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-200">{m.brierScore.toFixed(4)}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-300">{m.logLoss.toFixed(4)}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-300">{m.rocAucProxy.toFixed(3)}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-cyan-300">
                        {(m.calibratedProbUp * 100).toFixed(1)}%
                      </td>
                      <td className={`px-4 py-2 font-mono text-[11px] ${statusColorClass(m.healthStatus)}`}>{m.healthStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-[#2a2e39] px-4 py-2 text-[11px] text-slate-500">
              Full PyTorch LSTM, TCN, and Transformer sequence architectures plus scikit-learn/XGBoost pipelines are included in the exported FOREX-EMPIRE-COMPLETE.zip archive (/models/architectures.py).
            </div>
          </div>

          {/* Calibration Reliability Diagram */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="border border-[#2a2e39] bg-[#1e222d] p-4 xl:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-200">Probability Calibration Reliability Diagram</h3>
                <div className="flex gap-3 font-mono text-[11px] tabular-nums text-slate-400">
                  <span>Brier Raw {prediction.calibration.brierScoreRaw ?? '—'}</span>
                  <span className="text-cyan-400">Platt {prediction.calibration.brierScorePlatt ?? '—'}</span>
                  <span className="text-emerald-400">Iso {prediction.calibration.brierScoreIsotonic ?? '—'}</span>
                </div>
              </div>
              <ReliabilityChart
                rawBins={prediction.calibration.reliabilityRaw}
                plattBins={prediction.calibration.reliabilityPlatt}
                height={230}
              />
            </div>

            <div className="border border-[#2a2e39] bg-[#1e222d] p-4 xl:col-span-5">
              <h3 className="mb-3 text-xs font-semibold text-slate-200">Calibration by Market Regime</h3>
              {Object.keys(prediction.calibration.byRegime).length === 0 ? (
                <div className="text-xs text-amber-400">INSUFFICIENT VALIDATION</div>
              ) : (
                <table className="w-full text-left font-mono text-[11px] tabular-nums">
                  <thead className="border-b border-[#2a2e39] text-slate-500">
                    <tr>
                      <th className="py-1.5">Regime</th>
                      <th className="py-1.5 text-right">n</th>
                      <th className="py-1.5 text-right">Brier</th>
                      <th className="py-1.5 text-right">ECE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#222631]">
                    {Object.entries(prediction.calibration.byRegime).map(([reg, v]) => (
                      <tr key={reg}>
                        <td className="py-2 text-slate-300">{reg}</td>
                        <td className="py-2 text-right text-slate-400">{v.count}</td>
                        <td className="py-2 text-right text-slate-200">{v.brierScore ?? '—'}</td>
                        <td className="py-2 text-right text-slate-200">{v.ece ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function MultiTimeframeView({ symbol }: { symbol: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getMtf>> | null>(null);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.getMtf(symbol));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [symbol]);

  return (
    <div className="border border-[#2a2e39] bg-[#1e222d]">
      <div className="flex items-center justify-between border-b border-[#2a2e39] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Multi-Timeframe Forecast Matrix — {symbol}</h2>
          <p className="text-xs text-slate-500">Independent chronological models evaluated across M1, M5, M15, M30, and H1.</p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="border border-[#363a45] px-3 py-1.5 text-xs text-slate-300 hover:border-cyan-500/50"
        >
          {loading ? 'Refreshing...' : 'Recompute Matrix'}
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#2a2e39] text-[11px] text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Timeframe</th>
              <th className="px-4 py-2.5 font-medium">Source Status</th>
              <th className="px-4 py-2.5 font-medium">Regime</th>
              <th className="px-4 py-2.5 text-right font-medium">P(Up)</th>
              <th className="px-4 py-2.5 text-right font-medium">Agreement</th>
              <th className="px-4 py-2.5 text-right font-medium">Net Pressure</th>
              <th className="px-4 py-2.5 text-right font-medium">OOS Brier</th>
              <th className="px-4 py-2.5 font-medium">Gate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222631]">
            {loading && !data ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-400">
                  Running multi-timeframe inference...
                </td>
              </tr>
            ) : (
              data?.timeframes.map((tf) => (
                <tr key={tf.timeframe} className="hover:bg-[#242936]">
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-100">{tf.timeframe}</td>
                  <td className={`px-4 py-2.5 font-mono text-[11px] ${statusColorClass(tf.status)}`}>
                    {tf.isSynthetic ? 'SIMULATED (SYNTH)' : tf.status}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-300">{tf.regime ?? '—'}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                    {tf.bullishProb !== null && tf.bullishProb !== undefined ? `${(tf.bullishProb * 100).toFixed(1)}%` : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                    {tf.modelAgreement !== undefined ? `${(tf.modelAgreement * 100).toFixed(0)}%` : '—'}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                      (tf.netPressure ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {tf.netPressure !== undefined ? `${tf.netPressure >= 0 ? '+' : ''}${tf.netPressure.toFixed(1)}` : '—'}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">
                    {tf.brierScore !== null && tf.brierScore !== undefined ? tf.brierScore.toFixed(4) : '—'}
                  </td>
                  <td className={`px-4 py-2.5 font-mono text-[11px] ${statusColorClass(tf.gateState)}`}>{tf.gateState}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function StrategyLabView({ symbol, timeframe }: { symbol: string; timeframe: Timeframe }) {
  const [res, setRes] = useState<Awaited<ReturnType<typeof api.compareStrategies>> | null>(null);
  const [busy, setBusy] = useState(false);

  const runCompare = async () => {
    setBusy(true);
    try {
      setRes(await api.compareStrategies(symbol, timeframe, 100000, 1.0));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    runCompare();
  }, [symbol, timeframe]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[#2a2e39] bg-[#1e222d] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Strategy Laboratory — {symbol} {timeframe}
          </h2>
          <p className="text-xs text-slate-500">
            Side-by-side chronological backtest across all {ALL_STRATEGIES.length} strategies (incl. session &amp; no-trade baseline) using identical costs and $100,000 balance.
            {res?.isSynthetic ? ' Currently evaluated on SYNTHETIC TEST FIXTURE.' : ''}
          </p>
        </div>
        <button
          onClick={runCompare}
          disabled={busy}
          className="bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
        >
          {busy ? `Running ${ALL_STRATEGIES.length} Backtests...` : 'Re-run Comparison'}
        </button>
      </div>

      <div className="border border-[#2a2e39] bg-[#1e222d] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#2a2e39] text-[11px] text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Strategy</th>
              <th className="px-4 py-2.5 text-right font-medium">Trades</th>
              <th className="px-4 py-2.5 text-right font-medium">Win %</th>
              <th className="px-4 py-2.5 text-right font-medium">Net Profit</th>
              <th className="px-4 py-2.5 text-right font-medium">Return %</th>
              <th className="px-4 py-2.5 text-right font-medium">Profit Factor</th>
              <th className="px-4 py-2.5 text-right font-medium">Max Eq DD</th>
              <th className="px-4 py-2.5 text-right font-medium">Sharpe</th>
              <th className="px-4 py-2.5 font-medium">Hash</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#222631]">
            {res?.results.map((r) => (
              <tr key={r.strategyId} className="hover:bg-[#242936]">
                <td className="px-4 py-2.5 font-medium text-slate-100">{strategyLabel(r.strategyId)}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">{r.metrics.totalTrades}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-300">{r.metrics.winRate.toFixed(1)}%</td>
                <td
                  className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                    r.metrics.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  ${r.metrics.netProfit.toFixed(2)}
                </td>
                <td
                  className={`px-4 py-2.5 text-right font-mono tabular-nums ${
                    r.metrics.returnPct >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {r.metrics.returnPct >= 0 ? '+' : ''}
                  {r.metrics.returnPct.toFixed(2)}%
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">
                  {r.metrics.profitFactor !== null ? r.metrics.profitFactor.toFixed(2) : '—'}
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-400">
                  {r.metrics.maxEquityDrawdownPct.toFixed(2)}%
                </td>
                <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-200">{r.metrics.sharpeRatio.toFixed(2)}</td>
                <td className="px-4 py-2.5 font-mono text-[10px] text-slate-500">{r.reproducibilityHash}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BacktestingLabView({ symbol, timeframe }: { symbol: string; timeframe: Timeframe }) {
  const [strategyId, setStrategyId] = useState<StrategyId>('trend_following');
  const [initialBalance, setInitialBalance] = useState(100000);
  const [riskPerTradePct, setRiskPerTradePct] = useState(1.0);
  const [spreadPips, setSpreadPips] = useState(symbol === 'XAUUSD' ? 2.2 : 1.0);
  const [commissionPerLot, setCommissionPerLot] = useState(7.0);
  const [slippagePips, setSlippagePips] = useState(0.2);
  const [slMult, setSlMult] = useState(1.5);
  const [tpMult, setTpMult] = useState(2.5);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.runBacktest({
        symbol,
        timeframe,
        strategyId,
        initialBalance,
        riskPerTradePct,
        maxLeverage: 30,
        spreadPips,
        commissionPerLot,
        slippagePips,
        swapLongPerLot: symbol === 'XAUUSD' ? -18.5 : -5.0,
        swapShortPerLot: symbol === 'XAUUSD' ? 4.2 : 1.2,
        stopLossAtrMult: slMult,
        takeProfitAtrMult: tpMult,
      });
      setResult(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Backtest failed');
    } finally {
      setBusy(false);
    }
  };

  const exportTradesCsv = () => {
    if (!result) return;
    const header = 'id,direction,entry_time,exit_time,entry_price,exit_price,sl,tp,lots,gross_pnl,spread_cost,commission,slippage,swap,net_pnl,exit_reason,holding_bars,ambiguous_intrabar,regime';
    const rows = result.trades.map(
      (t) =>
        `${t.id},${t.direction},${new Date(t.entryTime * 1000).toISOString()},${new Date(t.exitTime * 1000).toISOString()},${t.entryPrice},${t.exitPrice},${t.stopLoss},${t.takeProfit},${t.lots},${t.grossPnl},${t.spreadCost},${t.commissionCost},${t.slippageCost},${t.swapCost},${t.netPnl},${t.exitReason},${t.holdingBars},${t.intrabarAmbiguityFlag},${t.regimeAtEntry}`
    );
    downloadCsv(`${result.isSynthetic ? 'SYNTHETIC_' : ''}${result.config.symbol}_${result.config.strategyId}_trades.csv`, [header, ...rows].join('\n'));
  };

  return (
    <div className="space-y-5">
      {/* Configuration panel */}
      <div className="border border-[#2a2e39] bg-[#1e222d] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              Backtesting Laboratory — {symbol} {timeframe}
            </h2>
            <p className="text-xs text-slate-500">
              Chronological bar[t-1] signal → bar[t] open execution with conservative SL-before-TP intrabar ordering.
            </p>
          </div>
          <div className="flex gap-2">
            {result && (
              <button
                onClick={exportTradesCsv}
                className="flex items-center gap-1.5 border border-[#363a45] px-3 py-2 text-xs text-slate-300 hover:border-cyan-500/50"
              >
                <Download className="h-3.5 w-3.5" />
                Export Trades CSV
              </button>
            )}
            <button
              onClick={run}
              disabled={busy}
              className="flex items-center gap-1.5 bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              {busy ? 'Simulating...' : 'Execute Backtest'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
          <label className="text-[11px] text-slate-400">
            Strategy
            <select
              value={strategyId}
              onChange={(e) => setStrategyId(e.target.value as StrategyId)}
              className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 text-xs text-slate-100"
            >
              {ALL_STRATEGIES.map((id) => (
                <option key={id} value={id}>
                  {strategyLabel(id)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[11px] text-slate-400">
            Balance ($)
            <input type="number" value={initialBalance} onChange={(e) => setInitialBalance(Number(e.target.value))} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 font-mono text-xs text-slate-100" />
          </label>
          <label className="text-[11px] text-slate-400">
            Risk % / Trade
            <input type="number" step="0.1" value={riskPerTradePct} onChange={(e) => setRiskPerTradePct(Number(e.target.value))} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 font-mono text-xs text-slate-100" />
          </label>
          <label className="text-[11px] text-slate-400">
            Spread (pips)
            <input type="number" step="0.1" value={spreadPips} onChange={(e) => setSpreadPips(Number(e.target.value))} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 font-mono text-xs text-slate-100" />
          </label>
          <label className="text-[11px] text-slate-400">
            Comm ($/lot)
            <input type="number" step="0.5" value={commissionPerLot} onChange={(e) => setCommissionPerLot(Number(e.target.value))} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 font-mono text-xs text-slate-100" />
          </label>
          <label className="text-[11px] text-slate-400">
            SL (ATR ×)
            <input type="number" step="0.1" value={slMult} onChange={(e) => setSlMult(Number(e.target.value))} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 font-mono text-xs text-slate-100" />
          </label>
          <label className="text-[11px] text-slate-400">
            TP (ATR ×)
            <input type="number" step="0.1" value={tpMult} onChange={(e) => setTpMult(Number(e.target.value))} className="mt-1 w-full border border-[#363a45] bg-[#090d16] px-2 py-1.5 font-mono text-xs text-slate-100" />
          </label>
        </div>
        <div className="mt-2 flex items-center gap-4 text-[11px] text-slate-500">
          <label className="flex items-center gap-2">
            Slippage (pips):
            <input type="number" step="0.1" value={slippagePips} onChange={(e) => setSlippagePips(Number(e.target.value))} className="w-16 border border-[#363a45] bg-[#090d16] px-2 py-0.5 font-mono text-slate-200" />
          </label>
        </div>
        {error && <div className="mt-2 text-xs text-red-400">{error}</div>}
      </div>

      {result && (
        <>
          {result.isSynthetic && (
            <div className="border border-amber-500/30 bg-amber-500/5 px-4 py-2 text-xs text-amber-300">
              SYNTHETIC TEST FIXTURE — These backtest figures verify engine mechanics only and do NOT represent real market performance. Hash: <span className="font-mono">{result.reproducibilityHash}</span>
            </div>
          )}

          {/* Metrics grid */}
          <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] md:grid-cols-4 lg:grid-cols-6">
            {[
              { label: 'Net Profit', value: `$${result.metrics.netProfit.toFixed(2)}`, cls: result.metrics.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400' },
              { label: 'Return %', value: `${result.metrics.returnPct >= 0 ? '+' : ''}${result.metrics.returnPct.toFixed(2)}%`, cls: result.metrics.returnPct >= 0 ? 'text-emerald-400' : 'text-red-400' },
              { label: 'Total Trades', value: `${result.metrics.totalTrades} (${result.metrics.winningTrades}W/${result.metrics.losingTrades}L)` },
              { label: 'Win Rate', value: `${result.metrics.winRate.toFixed(2)}%` },
              { label: 'Profit Factor', value: result.metrics.profitFactor !== null ? result.metrics.profitFactor.toFixed(3) : '—' },
              { label: 'Expected Value', value: `$${result.metrics.expectedValue.toFixed(2)}` },
              { label: 'Max Bal DD', value: `${result.metrics.maxBalanceDrawdownPct.toFixed(2)}%`, cls: 'text-amber-400' },
              { label: 'Max Eq DD', value: `${result.metrics.maxEquityDrawdownPct.toFixed(2)}%`, cls: 'text-amber-400' },
              { label: 'Sharpe / Sortino', value: `${result.metrics.sharpeRatio.toFixed(2)} / ${result.metrics.sortinoRatio.toFixed(2)}` },
              { label: 'Recovery Factor', value: result.metrics.recoveryFactor !== null ? result.metrics.recoveryFactor.toFixed(2) : '—' },
              { label: 'Avg Hold (bars)', value: `${result.metrics.avgHoldingBars.toFixed(1)}` },
              { label: 'Max Consec. Loss', value: `${result.metrics.maxConsecutiveLosses}` },
            ].map((m) => (
              <div key={m.label} className="bg-[#1e222d] px-3 py-2.5">
                <div className="text-[11px] text-slate-500">{m.label}</div>
                <div className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${m.cls ?? 'text-slate-100'}`}>{m.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="border border-[#2a2e39] bg-[#1e222d] p-4 xl:col-span-8">
              <div className="mb-2 text-xs font-semibold text-slate-200">Equity &amp; Balance Curve</div>
              <EquityCurveChart curve={result.equityCurve} initialBalance={result.config.initialBalance} height={240} />
            </div>
            <div className="border border-[#2a2e39] bg-[#1e222d] p-4 xl:col-span-4">
              <div className="mb-2 text-xs font-semibold text-slate-200">Monthly Performance ($)</div>
              <MonthlyPnlChart monthly={result.monthlyPerformance} height={240} />
            </div>
          </div>

          <div className="border border-[#2a2e39] bg-[#1e222d] px-4 py-2 text-[11px] text-slate-400">
            {result.executionDisclosure} Costs paid: spread ${result.metrics.totalSpreadCost.toFixed(2)} · comm ${result.metrics.totalCommissionCost.toFixed(2)} · slip ${result.metrics.totalSlippageCost.toFixed(2)} · swap ${result.metrics.totalSwapCost.toFixed(2)} · ambiguous intrabar trades: {result.metrics.intrabarAmbiguousTrades}.
          </div>

          <div className="border border-[#2a2e39] bg-[#1e222d]">
            <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
              Trade Ledger ({result.trades.length} executed trades)
            </div>
            <div className="max-h-72 overflow-auto">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="sticky top-0 border-b border-[#2a2e39] bg-[#1e222d] text-slate-500">
                  <tr>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Dir</th>
                    <th className="px-3 py-2">Entry (UTC)</th>
                    <th className="px-3 py-2">Exit (UTC)</th>
                    <th className="px-3 py-2 text-right">Entry</th>
                    <th className="px-3 py-2 text-right">Exit</th>
                    <th className="px-3 py-2 text-right">Lots</th>
                    <th className="px-3 py-2 text-right">Net P&amp;L</th>
                    <th className="px-3 py-2">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631]">
                  {result.trades.map((t) => (
                    <tr key={t.id} className="hover:bg-[#242936]">
                      <td className="px-3 py-1.5 text-slate-500">{t.id}</td>
                      <td className={`px-3 py-1.5 ${t.direction === 'LONG' ? 'text-emerald-400' : 'text-red-400'}`}>{t.direction}</td>
                      <td className="px-3 py-1.5 text-slate-400">{formatTs(t.entryTime)}</td>
                      <td className="px-3 py-1.5 text-slate-400">{formatTs(t.exitTime)}</td>
                      <td className="px-3 py-1.5 text-right text-slate-200">{t.entryPrice}</td>
                      <td className="px-3 py-1.5 text-right text-slate-200">{t.exitPrice}</td>
                      <td className="px-3 py-1.5 text-right text-slate-300">{t.lots.toFixed(2)}</td>
                      <td className={`px-3 py-1.5 text-right font-semibold ${t.netPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        ${t.netPnl.toFixed(2)}
                      </td>
                      <td className="px-3 py-1.5 text-slate-400">
                        {t.exitReason}
                        {t.intrabarAmbiguityFlag ? ' *' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function AnalyticsValidationView({ symbol, timeframe }: { symbol: string; timeframe: Timeframe }) {
  const [strategyId, setStrategyId] = useState<StrategyId>('trend_following');
  const [report, setReport] = useState<ValidationReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.runValidation({
        datasetId: '',
        symbol,
        timeframe,
        strategyId,
        initialBalance: 100000,
        riskPerTradePct: 1.0,
        maxLeverage: 30,
        spreadPips: symbol === 'XAUUSD' ? 2.2 : 1.0,
        commissionPerLot: 7.0,
        slippagePips: 0.2,
        swapLongPerLot: -5.0,
        swapShortPerLot: 1.2,
        stopLossAtrMult: 1.5,
        takeProfitAtrMult: 2.5,
      });
      setReport(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-[#2a2e39] bg-[#1e222d] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            Out-of-Sample Walk-Forward &amp; Monte Carlo Validation — {symbol} {timeframe}
          </h2>
          <p className="text-xs text-slate-500">
            Purged embargoed folds, parameter stability sweep, 600-run Monte Carlo resampling, bootstrap 95% CIs, cost/slippage stress tests, and leakage assertions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={strategyId}
            onChange={(e) => setStrategyId(e.target.value as StrategyId)}
            className="border border-[#363a45] bg-[#090d16] px-2.5 py-2 text-xs text-slate-100"
          >
            {ALL_STRATEGIES.map((id) => (
              <option key={id} value={id}>
                {strategyLabel(id)}
              </option>
            ))}
          </select>
          <button
            onClick={run}
            disabled={busy}
            className="bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
          >
            {busy ? 'Running Validation...' : 'Run Full Validation'}
          </button>
        </div>
      </div>

      {error && <div className="border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">{error}</div>}

      {report && (
        <>
          <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] lg:grid-cols-4">
            <div className="bg-[#1e222d] p-4">
              <div className="text-xs text-slate-400">Avg Out-of-Sample Return</div>
              <div className={`mt-1 font-mono text-lg font-semibold tabular-nums ${report.avgOutOfSampleReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {report.avgOutOfSampleReturnPct >= 0 ? '+' : ''}
                {report.avgOutOfSampleReturnPct.toFixed(2)}%
              </div>
              <div className="text-[11px] text-slate-500">IS Avg {report.avgInSampleReturnPct.toFixed(2)}% · Gap {report.overfitGapPct.toFixed(2)}%</div>
            </div>
            <div className="bg-[#1e222d] p-4">
              <div className="text-xs text-slate-400">Monte Carlo P05 / P50 / P95</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                ${report.monteCarlo.p05FinalBalance.toFixed(0)} / ${report.monteCarlo.p50FinalBalance.toFixed(0)} / ${report.monteCarlo.p95FinalBalance.toFixed(0)}
              </div>
              <div className="text-[11px] text-amber-400">P95 Max DD: {report.monteCarlo.p95MaxDrawdownPct.toFixed(2)}%</div>
            </div>
            <div className="bg-[#1e222d] p-4">
              <div className="text-xs text-slate-400">Bootstrap 95% CI (Trade P&amp;L)</div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-100">
                ${report.bootstrapCi95.meanTradePnlLower.toFixed(2)} .. ${report.bootstrapCi95.meanTradePnlUpper.toFixed(2)}
              </div>
              <div className="text-[11px] text-slate-500">
                Win CI: {report.bootstrapCi95.winRateLower.toFixed(1)}%–{report.bootstrapCi95.winRateUpper.toFixed(1)}%
              </div>
            </div>
            <div className="bg-[#1e222d] p-4">
              <div className="text-xs text-slate-400">Leakage Test Suite</div>
              <div className={`mt-1 font-mono text-lg font-semibold ${report.leakageChecks.every((c) => c.passed) ? 'text-emerald-400' : 'text-red-400'}`}>
                {report.leakageChecks.filter((c) => c.passed).length}/{report.leakageChecks.length} PASS
              </div>
              <div className="text-[11px] text-slate-500">Prob Loss (MC): {report.monteCarlo.probLossPct.toFixed(1)}%</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="border border-[#2a2e39] bg-[#1e222d]">
              <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
                Walk-Forward Folds (Embargoed)
              </div>
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#2a2e39] text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Fold</th>
                    <th className="px-3 py-2 text-right">IS %</th>
                    <th className="px-3 py-2 text-right">OOS %</th>
                    <th className="px-3 py-2 text-right">Trades</th>
                    <th className="px-3 py-2 text-right">Max DD</th>
                    <th className="px-3 py-2 text-right">Sharpe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631]">
                  {report.folds.map((f) => (
                    <tr key={f.foldIndex}>
                      <td className="px-3 py-2 text-slate-300">#{f.foldIndex} (emb {f.embargoBars})</td>
                      <td className="px-3 py-2 text-right text-slate-400">{f.inSampleReturnPct.toFixed(2)}%</td>
                      <td className={`px-3 py-2 text-right ${f.outOfSampleReturnPct >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {f.outOfSampleReturnPct.toFixed(2)}%
                      </td>
                      <td className="px-3 py-2 text-right text-slate-300">{f.outOfSampleTrades}</td>
                      <td className="px-3 py-2 text-right text-amber-400">{f.outOfSampleMaxDdPct.toFixed(2)}%</td>
                      <td className="px-3 py-2 text-right text-slate-300">{f.outOfSampleSharpe.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border border-[#2a2e39] bg-[#1e222d]">
              <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
                Leakage Detection Checks
              </div>
              <div className="divide-y divide-[#222631]">
                {report.leakageChecks.map((c) => (
                  <div key={c.testName} className="px-4 py-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-200">{c.testName}</span>
                      <span className={`font-mono font-semibold ${c.passed ? 'text-emerald-400' : 'text-red-400'}`}>
                        {c.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">{c.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <div className="border border-[#2a2e39] bg-[#1e222d]">
              <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
                Cost Sensitivity (Spread + Commission Multiplier)
              </div>
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#2a2e39] text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Multiplier</th>
                    <th className="px-4 py-2 text-right">Net Profit</th>
                    <th className="px-4 py-2 text-right">Return %</th>
                    <th className="px-4 py-2 text-right">Profit Factor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631]">
                  {report.costSensitivity.map((c) => (
                    <tr key={c.multiplier}>
                      <td className="px-4 py-2 text-slate-300">{c.multiplier.toFixed(1)}×</td>
                      <td className={`px-4 py-2 text-right ${c.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        ${c.netProfit.toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-right text-slate-300">{c.returnPct.toFixed(2)}%</td>
                      <td className="px-4 py-2 text-right text-slate-300">{c.profitFactor !== null ? c.profitFactor.toFixed(2) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border border-[#2a2e39] bg-[#1e222d]">
              <div className="border-b border-[#2a2e39] px-4 py-2.5 text-xs font-semibold text-slate-200">
                Slippage Stress Test &amp; Regime Breakdown
              </div>
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#2a2e39] text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Slippage</th>
                    <th className="px-4 py-2 text-right">Net Profit</th>
                    <th className="px-4 py-2 text-right">Return %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631]">
                  {report.slippageStress.map((s) => (
                    <tr key={s.slippagePips}>
                      <td className="px-4 py-2 text-slate-300">{s.slippagePips.toFixed(1)} pips</td>
                      <td className={`px-4 py-2 text-right ${s.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        ${s.netProfit.toFixed(2)}
                      </td>
                      <td className="px-4 py-2 text-right text-slate-300">{s.returnPct.toFixed(2)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <CompoundingLabPanel symbol={symbol} timeframe={timeframe} defaultStrategy={strategyId} />
    </div>
  );
}

function CompoundingLabPanel({
  symbol,
  timeframe,
  defaultStrategy,
}: {
  symbol: string;
  timeframe: Timeframe;
  defaultStrategy: StrategyId;
}) {
  const [strategyId, setStrategyId] = useState<StrategyId>(defaultStrategy);
  const [startingCapital, setStartingCapital] = useState(1000);
  const [riskPerTradePct, setRiskPerTradePct] = useState(1.0);
  const [monthlyDeposit, setMonthlyDeposit] = useState(0);
  const [monthlyWithdrawal, setMonthlyWithdrawal] = useState(0);
  const [horizonMonths, setHorizonMonths] = useState(24);
  const [ruinThresholdPct, setRuinThresholdPct] = useState(50);
  const [res, setRes] = useState<CompoundingResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStrategyId(defaultStrategy);
  }, [defaultStrategy]);

  const runSim = async (overrides?: Partial<{ startingCapital: number; monthlyWithdrawal: number }>) => {
    setBusy(true);
    setError(null);
    const sc = overrides?.startingCapital ?? startingCapital;
    const mw = overrides?.monthlyWithdrawal ?? monthlyWithdrawal;
    if (overrides?.startingCapital !== undefined) setStartingCapital(sc);
    if (overrides?.monthlyWithdrawal !== undefined) setMonthlyWithdrawal(mw);
    try {
      const out = await api.runCompounding({
        symbol,
        timeframe,
        strategyId,
        startingCapital: sc,
        riskPerTradePct,
        monthlyDeposit,
        monthlyWithdrawal: mw,
        horizonMonths,
        ruinThresholdPct,
        iterations: 1000,
      });
      setRes(out);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compounding simulation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-[#2a2e39] bg-[#1e222d]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2a2e39] px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Compounding &amp; Risk-of-Ruin Laboratory ($500 / $1,000 Feasibility)
          </h3>
          <p className="text-xs text-slate-500">
            1,000-run seeded bootstrap over real closed-trade R-multiples ({symbol} {timeframe}). Tests aspirational $5,000 / $10,000 monthly targets without curve-fitting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => runSim({ startingCapital: 500, monthlyWithdrawal: 0 })}
            disabled={busy}
            className="border border-[#2a2e39] bg-[#131722] px-2.5 py-1.5 font-mono text-[11px] text-slate-300 hover:border-[#2962ff] disabled:opacity-40"
          >
            $500 Accum
          </button>
          <button
            onClick={() => runSim({ startingCapital: 1000, monthlyWithdrawal: 5000 })}
            disabled={busy}
            className="border border-[#2a2e39] bg-[#131722] px-2.5 py-1.5 font-mono text-[11px] text-[#f23645] hover:border-[#f23645] disabled:opacity-40"
          >
            $1k → $5k/mo WD
          </button>
          <button
            onClick={() => runSim()}
            disabled={busy}
            className="bg-[#2962ff] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1e53e5] disabled:opacity-40"
          >
            {busy ? 'Simulating...' : 'Run 1,000-Path Sim'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 border-b border-[#2a2e39] bg-[#131722] p-4 md:grid-cols-4 lg:grid-cols-7">
        <label className="text-[11px] text-slate-400">
          Strategy
          <select
            value={strategyId}
            onChange={(e) => setStrategyId(e.target.value as StrategyId)}
            className="mt-1 w-full border border-[#2a2e39] bg-[#1e222d] px-2 py-1.5 text-xs text-slate-100"
          >
            {ALL_STRATEGIES.map((id) => (
              <option key={id} value={id}>
                {strategyLabel(id)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] text-slate-400">
          Start Capital ($)
          <input
            type="number"
            min={100}
            value={startingCapital}
            onChange={(e) => setStartingCapital(Number(e.target.value))}
            className="mt-1 w-full border border-[#2a2e39] bg-[#1e222d] px-2 py-1.5 font-mono text-xs text-slate-100"
          />
        </label>
        <label className="text-[11px] text-slate-400">
          Risk % / Trade
          <input
            type="number"
            step="0.25"
            min={0.1}
            max={5}
            value={riskPerTradePct}
            onChange={(e) => setRiskPerTradePct(Number(e.target.value))}
            className="mt-1 w-full border border-[#2a2e39] bg-[#1e222d] px-2 py-1.5 font-mono text-xs text-slate-100"
          />
        </label>
        <label className="text-[11px] text-slate-400">
          Monthly Deposit ($)
          <input
            type="number"
            min={0}
            value={monthlyDeposit}
            onChange={(e) => setMonthlyDeposit(Number(e.target.value))}
            className="mt-1 w-full border border-[#2a2e39] bg-[#1e222d] px-2 py-1.5 font-mono text-xs text-slate-100"
          />
        </label>
        <label className="text-[11px] text-slate-400">
          Monthly Withdrawal ($)
          <input
            type="number"
            min={0}
            value={monthlyWithdrawal}
            onChange={(e) => setMonthlyWithdrawal(Number(e.target.value))}
            className="mt-1 w-full border border-[#2a2e39] bg-[#1e222d] px-2 py-1.5 font-mono text-xs text-slate-100"
          />
        </label>
        <label className="text-[11px] text-slate-400">
          Horizon (Months)
          <input
            type="number"
            min={1}
            max={120}
            value={horizonMonths}
            onChange={(e) => setHorizonMonths(Number(e.target.value))}
            className="mt-1 w-full border border-[#2a2e39] bg-[#1e222d] px-2 py-1.5 font-mono text-xs text-slate-100"
          />
        </label>
        <label className="text-[11px] text-slate-400">
          Ruin DD Threshold %
          <input
            type="number"
            min={10}
            max={95}
            value={ruinThresholdPct}
            onChange={(e) => setRuinThresholdPct(Number(e.target.value))}
            className="mt-1 w-full border border-[#2a2e39] bg-[#1e222d] px-2 py-1.5 font-mono text-xs text-slate-100"
          />
        </label>
      </div>

      {error && <div className="border-b border-[#2a2e39] bg-[#f23645]/10 px-4 py-2 text-xs text-[#f23645]">{error}</div>}

      {!res ? (
        <div className="px-4 py-6 text-xs text-slate-400">
          Click <strong className="text-slate-200">Run 1,000-Path Sim</strong> (or a preset) to simulate compounding &amp; ruin probability from real closed-trade R-multiples on {symbol} {timeframe}.
        </div>
      ) : (
        <div className="space-y-4 p-4">
          <div className="grid grid-cols-2 gap-px border border-[#2a2e39] bg-[#2a2e39] md:grid-cols-3 lg:grid-cols-6">
            {[
              {
                label: 'Prob Ruin',
                value: `${res.simulation.probRuinPct.toFixed(1)}%`,
                cls: res.simulation.probRuinPct >= 20 ? 'text-[#f23645]' : 'text-[#089981]',
              },
              {
                label: 'Prob Below Start',
                value: `${res.simulation.probFinishBelowStartPct.toFixed(1)}%`,
                cls: res.simulation.probFinishBelowStartPct >= 50 ? 'text-[#f23645]' : 'text-slate-100',
              },
              {
                label: 'Prob Reach $5k',
                value: `${res.simulation.probReach5kPct.toFixed(1)}%`,
                cls: res.simulation.probReach5kPct >= 20 ? 'text-[#089981]' : 'text-amber-400',
              },
              {
                label: 'Prob Reach $10k',
                value: `${res.simulation.probReach10kPct.toFixed(1)}%`,
                cls: res.simulation.probReach10kPct >= 20 ? 'text-[#089981]' : 'text-amber-400',
              },
              {
                label: 'Prob Sustain WD',
                value: `${res.simulation.probSustainWithdrawalPct.toFixed(1)}%`,
                cls: res.simulation.probSustainWithdrawalPct >= 80 ? 'text-[#089981]' : 'text-[#f23645]',
              },
              {
                label: 'Source Mean R / Win %',
                value: `${res.simulation.meanR >= 0 ? '+' : ''}${res.simulation.meanR.toFixed(3)}R · ${res.simulation.winRatePct.toFixed(1)}%`,
                cls: res.simulation.meanR > 0 ? 'text-[#089981]' : 'text-[#f23645]',
              },
            ].map((k) => (
              <div key={k.label} className="bg-[#131722] px-3 py-2.5">
                <div className="text-[11px] text-slate-500">{k.label}</div>
                <div className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${k.cls}`}>{k.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="border border-[#2a2e39] bg-[#131722] p-3 text-xs xl:col-span-5">
              <div className="mb-2 font-semibold text-slate-200">Ending Balance Percentiles ({res.simulation.config.horizonMonths} mo)</div>
              <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                <div>
                  <div className="text-slate-500">P05 (Tail)</div>
                  <div className="text-[#f23645]">${res.simulation.p05EndBalance.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-slate-500">P50 (Median)</div>
                  <div className="text-slate-100">${res.simulation.p50EndBalance.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-slate-500">P95 (Upper)</div>
                  <div className="text-[#089981]">${res.simulation.p95EndBalance.toLocaleString()}</div>
                </div>
              </div>
              <div className="mt-3 border-t border-[#2a2e39] pt-2 text-[11px] text-slate-400">
                Source: {res.sourceBars} bars · {res.sourceTrades} trades ({res.tradesPerMonthObserved}/mo) · P50 Max DD{' '}
                <span className="font-mono text-amber-400">{res.simulation.p50MaxDrawdownPct.toFixed(1)}%</span> · P95 Max DD{' '}
                <span className="font-mono text-[#f23645]">{res.simulation.p95MaxDrawdownPct.toFixed(1)}%</span>
              </div>
              <div className="mt-2 text-[11px] text-amber-300/90">{res.simulation.note}</div>
            </div>

            <div className="overflow-x-auto border border-[#2a2e39] bg-[#131722] xl:col-span-7">
              <div className="border-b border-[#2a2e39] px-3 py-2 text-xs font-semibold text-slate-200">
                Required Starting Capital Table ($5,000 &amp; $10,000 Monthly Income Targets)
              </div>
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="border-b border-[#2a2e39] text-slate-500">
                  <tr>
                    <th className="px-3 py-1.5">Target/mo</th>
                    <th className="px-3 py-1.5 text-right">Return/mo</th>
                    <th className="px-3 py-1.5 text-right">Req. Capital</th>
                    <th className="px-3 py-1.5 text-right">Req on $500</th>
                    <th className="px-3 py-1.5 text-right">Req on $1,000</th>
                    <th className="px-3 py-1.5">Assessment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222631]">
                  {res.requiredCapitalTable.map((row) => (
                    <tr key={`${row.targetMonthlyIncomeUsd}-${row.assumedMonthlyReturnPct}`} className="hover:bg-[#1e222d]">
                      <td className="px-3 py-1.5 text-slate-200">${row.targetMonthlyIncomeUsd.toLocaleString()}</td>
                      <td className="px-3 py-1.5 text-right text-cyan-300">{row.assumedMonthlyReturnPct}%</td>
                      <td className="px-3 py-1.5 text-right font-semibold text-slate-100">${row.requiredCapitalUsd.toLocaleString()}</td>
                      <td className="px-3 py-1.5 text-right text-[#f23645]">{row.requiredReturnOn500PctPerMonth}%/mo</td>
                      <td className="px-3 py-1.5 text-right text-[#f23645]">{row.requiredReturnOn1000PctPerMonth}%/mo</td>
                      <td className="px-3 py-1.5 font-sans text-[10px] text-slate-400">{row.feasibilityNote}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="border-t border-[#2a2e39] pt-2 text-[11px] text-slate-500">{res.disclaimer}</div>
        </div>
      )}
    </div>
  );
}
