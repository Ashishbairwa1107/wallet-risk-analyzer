import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { WalletFlowMetrics } from '@/types/walletComparison';
import { useTheme } from '@/context/ThemeContext';
import { formatDateShort, formatEth, shortenAddress } from '@/utils/formatters';

interface FlowComparisonChartProps {
  wallets: WalletFlowMetrics[];
  nativeSymbol: string;
}

const IN_COLOR = '#16A34A';
const OUT_COLOR = '#F97316';

export function FlowComparisonChart({
  wallets,
  nativeSymbol,
}: FlowComparisonChartProps) {
  const { theme } = useTheme();
  const gridColor = theme === 'dark' ? '#1E2D47' : '#E2E8F0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748B';

  const volumeBarData = wallets.map((w, idx) => ({
    wallet: `W${idx + 1} (${w.shortAddress})`,
    incomingVolume: w.incomingVolume ?? 0,
    outgoingVolume: w.outgoingVolume ?? 0,
  }));

  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0D1526' : '#ffffff',
    borderColor: gridColor,
    borderRadius: '0.75rem',
    fontSize: '12px',
    color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
  };

  return (
    <section className="space-y-5">
      <div className="wra-card p-5 sm:p-6">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            Incoming &amp; Outgoing Pattern Comparison
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Financial flow counts, native {nativeSymbol} volume, safe directional ratios, and peak transfers
          </p>
        </div>

        {/* Flow Breakdown Table */}
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-[#1E2D47]">
          <table className="w-full text-left text-xs">
            <thead className="wra-table-head">
              <tr>
                <th className="px-4 py-3">Flow Metric</th>
                {wallets.map((w, idx) => (
                  <th key={w.address} className="px-4 py-3">
                    Wallet {idx + 1} ({w.shortAddress})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
              {[
                {
                  label: 'Incoming Tx Count',
                  render: (w: WalletFlowMetrics) =>
                    w.incomingCount !== null ? w.incomingCount.toLocaleString() : 'Missing',
                },
                {
                  label: 'Outgoing Tx Count',
                  render: (w: WalletFlowMetrics) =>
                    w.outgoingCount !== null ? w.outgoingCount.toLocaleString() : 'Missing',
                },
                {
                  label: `Incoming Volume (${nativeSymbol})`,
                  render: (w: WalletFlowMetrics) =>
                    w.incomingVolume !== null
                      ? `${formatEth(w.incomingVolume, 4)} ${nativeSymbol}`
                      : 'Missing',
                },
                {
                  label: `Outgoing Volume (${nativeSymbol})`,
                  render: (w: WalletFlowMetrics) =>
                    w.outgoingVolume !== null
                      ? `${formatEth(w.outgoingVolume, 4)} ${nativeSymbol}`
                      : 'Missing',
                },
                {
                  label: 'Incoming / Outgoing Tx Ratio',
                  render: (w: WalletFlowMetrics) =>
                    w.incomingToOutgoingTxRatio !== null
                      ? `${w.incomingToOutgoingTxRatio}x`
                      : w.ratioNote,
                },
                {
                  label: `Avg Incoming Value (${nativeSymbol})`,
                  render: (w: WalletFlowMetrics) =>
                    w.averageIncomingValue !== null
                      ? `${formatEth(w.averageIncomingValue, 4)} ${nativeSymbol}`
                      : w.hasAnalysis
                        ? 'N/A (0 incoming)'
                        : 'Missing',
                },
                {
                  label: `Avg Outgoing Value (${nativeSymbol})`,
                  render: (w: WalletFlowMetrics) =>
                    w.averageOutgoingValue !== null
                      ? `${formatEth(w.averageOutgoingValue, 4)} ${nativeSymbol}`
                      : w.hasAnalysis
                        ? 'N/A (0 outgoing)'
                        : 'Missing',
                },
                {
                  label: 'Largest Incoming Tx',
                  render: (w: WalletFlowMetrics) =>
                    w.largestIncomingTx
                      ? `${formatEth(w.largestIncomingTx.value, 4)} ${nativeSymbol} (${formatDateShort(w.largestIncomingTx.timestamp)} · ${shortenAddress(w.largestIncomingTx.hash)})`
                      : w.hasAnalysis
                        ? 'None'
                        : 'Missing',
                },
                {
                  label: 'Largest Outgoing Tx',
                  render: (w: WalletFlowMetrics) =>
                    w.largestOutgoingTx
                      ? `${formatEth(w.largestOutgoingTx.value, 4)} ${nativeSymbol} (${formatDateShort(w.largestOutgoingTx.timestamp)} · ${shortenAddress(w.largestOutgoingTx.hash)})`
                      : w.hasAnalysis
                        ? 'None'
                        : 'Missing',
                },
              ].map((row) => (
                <tr key={row.label} className="wra-table-row">
                  <td className="px-4 py-2.5 font-medium text-slate-700 dark:text-slate-300">
                    {row.label}
                  </td>
                  {wallets.map((w) => (
                    <td
                      key={`${row.label}-${w.address}`}
                      className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-900 dark:text-white"
                    >
                      {row.render(w)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Charts: Volume Bar + Donut Distribution per Wallet */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="wra-card p-5 lg:col-span-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Comparative Flow Volume ({nativeSymbol})
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Incoming vs outgoing native {nativeSymbol} volume per wallet
          </p>
          <div className="mt-3 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={volumeBarData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="wallet" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value: number) => [`${formatEth(value, 4)} ${nativeSymbol}`, '']}
                  contentStyle={tooltipStyle}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="incomingVolume" name="Incoming Volume" fill={IN_COLOR} radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="outgoingVolume" name="Outgoing Volume" fill={OUT_COLOR} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="wra-card p-5 lg:col-span-6">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Incoming / Outgoing Distribution (Donut)
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Proportion of incoming vs outgoing transactions per wallet
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {wallets.map((w, idx) => {
              const inVal = w.incomingCount ?? 0;
              const outVal = w.outgoingCount ?? 0;
              const hasTx = w.hasAnalysis && inVal + outVal > 0;
              const pieData = [
                { name: 'Incoming', value: inVal },
                { name: 'Outgoing', value: outVal },
              ];
              return (
                <div
                  key={w.address}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70"
                >
                  <p className="text-center font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    W{idx + 1} · {w.shortAddress}
                  </p>
                  {hasTx ? (
                    <div className="h-36 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pieData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={28}
                            outerRadius={48}
                            paddingAngle={3}
                          >
                            <Cell fill={IN_COLOR} />
                            <Cell fill={OUT_COLOR} />
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-36 items-center justify-center text-[11px] text-slate-400">
                      {w.hasAnalysis ? '0 transactions' : 'Analysis missing'}
                    </div>
                  )}
                  <div className="flex justify-center gap-3 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      In: {w.incomingCount ?? '—'}
                    </span>
                    <span className="text-orange-600 dark:text-orange-400">
                      Out: {w.outgoingCount ?? '—'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
