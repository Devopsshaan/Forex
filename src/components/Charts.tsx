import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BacktestResult, CalibrationBin, PressureSnapshot } from '../shared/types.ts';
import { formatTs } from '../lib/api.ts';

const TOOLTIP_STYLE = {
  backgroundColor: '#1e222d',
  border: '1px solid #363a45',
  borderRadius: '2px',
  fontSize: '12px',
  fontFamily: '-apple-system, BlinkMacSystemFont, "Trebuchet MS", "Inter", Roboto, Ubuntu, sans-serif',
  color: '#d1d4dc',
};

export function PressureSeriesChart({ series, height = 240 }: { series: PressureSnapshot['series']; height?: number }) {
  const data = series.map((s) => ({
    label: formatTs(s.timestamp).slice(5),
    buying: s.buying,
    selling: s.selling,
    net: s.net,
    spreadPips: s.spreadPips,
  }));
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="2 3" stroke="#252936" vertical={false} />
          <XAxis dataKey="label" stroke="#787b86" tick={{ fontSize: 11 }} minTickGap={24} />
          <YAxis stroke="#787b86" tick={{ fontSize: 11 }} domain={[-100, 100]} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <ReferenceLine y={0} stroke="#363a45" />
          <Bar dataKey="net" name="Net Pressure Proxy">
            {data.map((entry, idx) => (
              <Cell key={idx} fill={entry.net >= 0 ? '#089981' : '#f23645'} fillOpacity={0.85} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EquityCurveChart({
  curve,
  initialBalance,
  height = 260,
}: {
  curve: BacktestResult['equityCurve'];
  initialBalance: number;
  height?: number;
}) {
  const data = curve.map((c) => ({
    label: formatTs(c.timestamp).slice(5, 10),
    equity: c.equity,
    balance: c.balance,
    dd: c.drawdownPct,
  }));
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#2962ff" stopOpacity={0.22} />
              <stop offset="95%" stopColor="#2962ff" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="2 3" stroke="#252936" vertical={false} />
          <XAxis dataKey="label" stroke="#787b86" tick={{ fontSize: 11 }} minTickGap={28} />
          <YAxis stroke="#787b86" tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <ReferenceLine y={initialBalance} stroke="#434651" strokeDasharray="3 3" />
          <Area type="monotone" dataKey="equity" name="Equity ($)" stroke="#2962ff" strokeWidth={1.8} fill="url(#eqFill)" />
          <Line type="monotone" dataKey="balance" name="Balance ($)" stroke="#089981" strokeWidth={1.4} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyPnlChart({
  monthly,
  height = 200,
}: {
  monthly: BacktestResult['monthlyPerformance'];
  height?: number;
}) {
  if (monthly.length === 0) {
    return (
      <div style={{ height }} className="flex items-center justify-center text-xs text-slate-500">
        No closed trades to aggregate monthly.
      </div>
    );
  }
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={monthly} margin={{ top: 8, right: 12, left: -6, bottom: 0 }}>
          <CartesianGrid strokeDasharray="2 3" stroke="#252936" vertical={false} />
          <XAxis dataKey="month" stroke="#787b86" tick={{ fontSize: 11 }} />
          <YAxis stroke="#787b86" tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <ReferenceLine y={0} stroke="#363a45" />
          <Bar dataKey="netPnl" name="Net P&L ($)">
            {monthly.map((m, idx) => (
              <Cell key={idx} fill={m.netPnl >= 0 ? '#089981' : '#f23645'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ReliabilityChart({
  rawBins,
  plattBins,
  height = 220,
}: {
  rawBins: CalibrationBin[];
  plattBins: CalibrationBin[];
  height?: number;
}) {
  if (rawBins.length === 0) {
    return (
      <div style={{ height }} className="flex items-center justify-center text-xs text-amber-400">
        INSUFFICIENT VALIDATION — At least 30 out-of-sample observations required for reliability diagram.
      </div>
    );
  }
  const data = rawBins.map((b, i) => ({
    bin: `${Math.round(b.lower * 100)}–${Math.round(b.upper * 100)}%`,
    ideal: Number(((b.lower + b.upper) / 2).toFixed(2)),
    raw: b.count > 0 ? b.observedFrequency : null,
    platt: plattBins[i]?.count > 0 ? plattBins[i].observedFrequency : null,
    count: b.count,
  }));

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: -10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="2 3" stroke="#252936" />
          <XAxis dataKey="bin" stroke="#787b86" tick={{ fontSize: 11 }} />
          <YAxis stroke="#787b86" tick={{ fontSize: 11 }} domain={[0, 1]} />
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Line type="monotone" dataKey="ideal" name="Perfect Calibration" stroke="#434651" strokeDasharray="4 4" dot={false} />
          <Line type="monotone" dataKey="raw" name="Raw Observed Freq" stroke="#ff9800" strokeWidth={1.6} connectNulls />
          <Line type="monotone" dataKey="platt" name="Platt Calibrated Freq" stroke="#2962ff" strokeWidth={1.8} connectNulls />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
