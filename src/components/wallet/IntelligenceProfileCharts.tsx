import { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownLeft, ArrowUpRight, Scale } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
import {
  ProfileChartData,
  ProfileFlowAnalysis,
} from '@/types/wallet';
import { formatEth } from '@/utils/formatters';

function ChartEmptyState({ message }: { message: string }) {
  return (
    <div className="flex h-60 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center text-xs text-slate-500 dark:border-[#263449] dark:bg-[#111827]/60 dark:text-[#94A3B8]">
      {message}
    </div>
  );
}

function useChartColors() {
  const { theme } = useTheme();
  return {
    gridColor: theme === 'dark' ? '#263449' : '#e2e8f0',
    tickColor: theme === 'dark' ? '#94A3B8' : '#64748b',
    tooltipStyle: {
      backgroundColor: theme === 'dark' ? '#0B1120' : '#ffffff',
      borderColor: theme === 'dark' ? '#263449' : '#e2e8f0',
      borderRadius: '0.5rem',
      fontSize: '12px',
      color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
    },
  };
}

export function ActivityOverTimeChart({
  data,
}: {
  data: ProfileChartData['activityOverTime'];
}) {
  const { gridColor, tickColor, tooltipStyle } = useChartColors();
  if (!data || data.length === 0) {
    return <ChartEmptyState message="No timestamped transactions available for activity timeline." />;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="inTxGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#14B8A6" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#14B8A6" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="outTxGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="date" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Area
            type="monotone"
            dataKey="incomingCount"
            name="Incoming Txs"
            stroke="#14B8A6"
            strokeWidth={2}
            fill="url(#inTxGrad)"
          />
          <Area
            type="monotone"
            dataKey="outgoingCount"
            name="Outgoing Txs"
            stroke="#38BDF8"
            strokeWidth={2}
            fill="url(#outTxGrad)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ActivityFrequencyChart({
  data,
}: {
  data: ProfileChartData['activityFrequency'];
}) {
  const { gridColor, tickColor, tooltipStyle } = useChartColors();
  if (!data || data.length === 0) {
    return <ChartEmptyState message="Insufficient timestamped transactions to chart frequency." />;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            dataKey="txCount"
            name="Transactions"
            fill="#38BDF8"
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
          />
          <Line
            type="monotone"
            dataKey="avgBaseline"
            name="Observed Avg"
            stroke="#14B8A6"
            strokeWidth={2}
            dot={false}
            strokeDasharray="4 4"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function VolumeOverTimeChart({
  data,
  unit,
}: {
  data: ProfileChartData['volumeOverTime'];
  unit: string;
}) {
  const { gridColor, tickColor, tooltipStyle } = useChartColors();
  if (!data || data.length === 0) {
    return <ChartEmptyState message="No timestamped volume records available in this window." />;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="date" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value: number, name: string) => [`${formatEth(value, 4)} ${unit}`, name]}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar dataKey="incomingEth" name={`Incoming (${unit})`} fill="#14B8A6" radius={[4, 4, 0, 0]} maxBarSize={26} />
          <Bar dataKey="outgoingEth" name={`Outgoing (${unit})`} fill="#38BDF8" radius={[4, 4, 0, 0]} maxBarSize={26} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TopCounterpartiesChart({
  data,
  unit,
}: {
  data: ProfileChartData['topCounterparties'];
  unit: string;
}) {
  const { gridColor, tickColor, tooltipStyle } = useChartColors();
  if (!data || data.length === 0) {
    return <ChartEmptyState message="No counterparty interactions observed." />;
  }

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 20, left: 16, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
          <XAxis type="number" allowDecimals={false} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis
            type="category"
            dataKey="shortAddress"
            width={92}
            tick={{ fill: tickColor, fontSize: 11, fontFamily: 'monospace' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value: number, name: string, item) => {
              if (name === 'Transactions') {
                const vol = item?.payload?.totalInteractionVolume ?? 0;
                return [`${value} txs (${formatEth(vol, 4)} ${unit})`, name];
              }
              return [value, name];
            }}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar dataKey="incomingCount" name="Incoming" stackId="a" fill="#14B8A6" radius={[0, 0, 0, 0]} />
          <Bar dataKey="outgoingCount" name="Outgoing" stackId="a" fill="#38BDF8" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ValueDistributionChart({
  data,
  unit,
}: {
  data: ProfileChartData['valueDistribution'];
  unit: string;
}) {
  const { gridColor, tickColor, tooltipStyle } = useChartColors();
  const hasAny = data?.some((d) => d.count > 0);
  if (!data || !hasAny) {
    return <ChartEmptyState message="No confirmed native transactions to plot value distribution." />;
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis dataKey="range" tick={{ fill: tickColor, fontSize: 10 }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value: number, _name: string, item) => [
              `${value} txs (${formatEth(item?.payload?.volumeEth ?? 0, 4)} ${unit})`,
              'Tx Count',
            ]}
          />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar
            dataKey="count"
            name="Transactions in Tier"
            fill="#14B8A6"
            radius={[4, 4, 0, 0]}
            maxBarSize={38}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function IncomingVsOutgoingComparison({
  flow,
  chartData,
}: {
  flow: ProfileFlowAnalysis;
  chartData: ProfileChartData['incomingVsOutgoing'];
}) {
  const [mode, setMode] = useState<'count' | 'volume'>('count');
  const { gridColor, tickColor, tooltipStyle } = useChartColors();

  const activeSeries = mode === 'count' ? chartData.counts : chartData.volume;
  const total = activeSeries.reduce((acc, s) => acc + s.value, 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449]">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Incoming vs Outgoing Analysis
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
            Directional comparison across confirmed native {flow.unit} transfers
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs dark:border-[#263449] dark:bg-[#111827]">
          <button
            type="button"
            onClick={() => setMode('count')}
            className={`rounded-md px-3 py-1 font-medium transition ${
              mode === 'count'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#38BDF8]'
                : 'text-slate-600 dark:text-[#94A3B8]'
            }`}
          >
            Transaction Count
          </button>
          <button
            type="button"
            onClick={() => setMode('volume')}
            className={`rounded-md px-3 py-1 font-medium transition ${
              mode === 'volume'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#14B8A6]'
                : 'text-slate-600 dark:text-[#94A3B8]'
            }`}
          >
            Transaction Volume ({flow.unit})
          </button>
        </div>
      </div>

      {/* Key Flow Metrics */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#94A3B8]">
            <span>Incoming Txs</span>
            <ArrowDownLeft className="h-3.5 w-3.5 text-[#14B8A6]" />
          </div>
          <p className="mt-1 text-base font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {flow.incomingTransactions}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#94A3B8]">
            <span>Outgoing Txs</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-[#38BDF8]" />
          </div>
          <p className="mt-1 text-base font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {flow.outgoingTransactions}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Incoming Volume</span>
          <p className="mt-1 text-base font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {formatEth(flow.incomingVolume, 4)}{' '}
            <span className="text-[11px] font-medium text-slate-500">{flow.unit}</span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Outgoing Volume</span>
          <p className="mt-1 text-base font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {formatEth(flow.outgoingVolume, 4)}{' '}
            <span className="text-[11px] font-medium text-slate-500">{flow.unit}</span>
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
            In / Out Ratio ({mode === 'count' ? 'Tx' : 'Vol'})
          </span>
          <p className="mt-1 text-sm font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
            {mode === 'count' ? flow.txRatioLabel : flow.volumeRatioLabel}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#94A3B8]">
            <span>Net Flow</span>
            <Scale className="h-3.5 w-3.5 text-[#38BDF8]" />
          </div>
          <p
            className={`mt-1 text-base font-bold tabular-nums ${
              flow.netFlow >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {flow.netFlow >= 0 ? '+' : ''}
            {formatEth(flow.netFlow, 4)}{' '}
            <span className="text-[11px] font-medium">{flow.unit}</span>
          </p>
        </div>
      </div>

      {/* Donut Chart + Bar Chart */}
      {total === 0 ? (
        <div className="mt-4">
          <ChartEmptyState
            message={
              mode === 'count'
                ? 'No confirmed incoming or outgoing transactions to display.'
                : `No non-zero ${flow.unit} volume recorded in this observation window.`
            }
          />
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Donut Chart */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
            <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              {mode === 'count' ? 'Transaction Share (Donut)' : `Volume Share in ${flow.unit} (Donut)`}
            </p>
            <div className="relative h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={activeSeries}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={3}
                    stroke="none"
                  >
                    {activeSeries.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(val: number, name: string) => [
                      mode === 'count'
                        ? `${val} txs (${total > 0 ? ((val / total) * 100).toFixed(1) : 0}%)`
                        : `${formatEth(val, 4)} ${flow.unit} (${total > 0 ? ((val / total) * 100).toFixed(1) : 0}%)`,
                      name,
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
                  {mode === 'count' ? total : formatEth(total, 2)}
                </span>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                  {mode === 'count' ? 'Total Txs' : flow.unit}
                </span>
              </div>
            </div>
          </div>

          {/* Bar Chart */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 dark:border-[#263449] dark:bg-[#111827]/60">
            <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              {mode === 'count' ? 'Incoming vs Outgoing Count (Bar)' : `Incoming vs Outgoing ${flow.unit} (Bar)`}
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activeSeries} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: tickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(val: number) => [
                      mode === 'count' ? `${val} transactions` : `${formatEth(val, 4)} ${flow.unit}`,
                      'Total',
                    ]}
                  />
                  <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={64}>
                    {activeSeries.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
