import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Info } from 'lucide-react';
import {
  ComparisonTimelinePoint,
  WalletActivityMetrics,
} from '@/types/walletComparison';
import { useTheme } from '@/context/ThemeContext';
import { formatDateShort, formatEth } from '@/utils/formatters';

interface TransactionActivityComparisonProps {
  wallets: WalletActivityMetrics[];
  timeline: ComparisonTimelinePoint[];
  nativeSymbol: string;
  coverageDifferences: string[];
  unitSeparationNote: string;
}

const WALLET_COLORS = ['#2563EB', '#7C3AED', '#0891B2', '#D97706'];

export function TransactionActivityComparison({
  wallets,
  timeline,
  nativeSymbol,
  coverageDifferences,
  unitSeparationNote,
}: TransactionActivityComparisonProps) {
  const { theme } = useTheme();
  const gridColor = theme === 'dark' ? '#1E2D47' : '#E2E8F0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748B';

  const totalTxBarData = wallets.map((w, idx) => ({
    wallet: `W${idx + 1} (${w.shortAddress})`,
    totalTransactions: w.totalTransactions ?? 0,
    hasAnalysis: w.hasAnalysis,
  }));

  const inOutBarData = wallets.map((w, idx) => ({
    wallet: `W${idx + 1} (${w.shortAddress})`,
    incoming: w.incomingTransactions ?? 0,
    outgoing: w.outgoingTransactions ?? 0,
  }));

  const timelineChartData = timeline.map((pt) => {
    const row: Record<string, string | number> = { date: pt.date };
    wallets.forEach((w, idx) => {
      const bucket = pt.wallets.find((b) => b.address === w.address);
      row[`w${idx}`] = bucket ? bucket.txCount : 0;
    });
    return row;
  });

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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white sm:text-base">
              Transaction Activity Comparison
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Aligned transaction counts, native {nativeSymbol} volume, date span, and cadence
            </p>
          </div>
          <span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-semibold text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300">
            Native Unit: {nativeSymbol}
          </span>
        </div>

        {coverageDifferences.length > 0 && (
          <div className="mt-4 rounded-xl border border-amber-200/90 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-bold">Data Coverage Notice</p>
                <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
                  {coverageDifferences.map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80 dark:border-[#1E2D47]">
          <table className="w-full text-left text-xs">
            <thead className="wra-table-head">
              <tr>
                <th className="px-4 py-3">Activity Metric</th>
                {wallets.map((w, idx) => (
                  <th key={w.address} className="px-4 py-3">
                    <span
                      className="mr-1.5 inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: WALLET_COLORS[idx % WALLET_COLORS.length] }}
                    />
                    Wallet {idx + 1} ({w.shortAddress})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
              {[
                {
                  label: 'Total Transactions',
                  render: (w: WalletActivityMetrics) =>
                    w.totalTransactions !== null ? w.totalTransactions.toLocaleString() : 'Missing',
                },
                {
                  label: 'Incoming Transactions',
                  render: (w: WalletActivityMetrics) =>
                    w.incomingTransactions !== null ? w.incomingTransactions.toLocaleString() : 'Missing',
                },
                {
                  label: 'Outgoing Transactions',
                  render: (w: WalletActivityMetrics) =>
                    w.outgoingTransactions !== null ? w.outgoingTransactions.toLocaleString() : 'Missing',
                },
                {
                  label: `Total Incoming Volume (${nativeSymbol})`,
                  render: (w: WalletActivityMetrics) =>
                    w.totalIncomingVolume !== null
                      ? `${formatEth(w.totalIncomingVolume, 4)} ${nativeSymbol}`
                      : 'Missing',
                },
                {
                  label: `Total Outgoing Volume (${nativeSymbol})`,
                  render: (w: WalletActivityMetrics) =>
                    w.totalOutgoingVolume !== null
                      ? `${formatEth(w.totalOutgoingVolume, 4)} ${nativeSymbol}`
                      : 'Missing',
                },
                {
                  label: `Average Tx Value (${nativeSymbol})`,
                  render: (w: WalletActivityMetrics) =>
                    w.averageTransactionValue !== null
                      ? `${formatEth(w.averageTransactionValue, 4)} ${nativeSymbol}`
                      : w.hasAnalysis
                        ? 'N/A (0 tx)'
                        : 'Missing',
                },
                {
                  label: 'First Transaction Date',
                  render: (w: WalletActivityMetrics) =>
                    w.firstTransactionDate ? formatDateShort(w.firstTransactionDate) : 'N/A',
                },
                {
                  label: 'Last Transaction Date',
                  render: (w: WalletActivityMetrics) =>
                    w.lastTransactionDate ? formatDateShort(w.lastTransactionDate) : 'N/A',
                },
                {
                  label: 'Transaction Frequency',
                  render: (w: WalletActivityMetrics) =>
                    w.transactionFrequency.txPerDay !== null
                      ? `${w.transactionFrequency.txPerDay} tx/day (${w.transactionFrequency.activeDays} active d)`
                      : w.hasAnalysis
                        ? 'Insufficient data'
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
                      className="px-4 py-2.5 font-mono tabular-nums text-slate-900 dark:text-white"
                    >
                      {row.render(w)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2 text-[11px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#0D1526]/80 dark:text-slate-400">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500 dark:text-sky-400" />
          <span>{unitSeparationNote}</span>
        </div>
      </div>

      {/* 3 Activity Charts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Bar chart for total transaction counts */}
        <div className="wra-card p-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Total Transaction Counts
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Observed transfers in active comparison window
          </p>
          <div className="mt-3 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={totalTxBarData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="wallet" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar
                  dataKey="totalTransactions"
                  name="Total Transactions"
                  fill="#2563EB"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Grouped bar chart for incoming vs outgoing transactions */}
        <div className="wra-card p-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Incoming vs Outgoing Transactions
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Transfer direction counts per wallet
          </p>
          <div className="mt-3 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={inOutBarData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="wallet" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="incoming" name="Incoming Tx" fill="#16A34A" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="outgoing" name="Outgoing Tx" fill="#F97316" radius={[4, 4, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Line chart for transaction activity over time */}
      <div className="wra-card p-5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          Transaction Activity Over Time (UTC Daily Alignment)
        </h4>
        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          Daily transaction count aligned across all selected wallets
        </p>

        {timelineChartData.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500 dark:border-[#1E2D47] dark:text-slate-400">
            No timestamped transactions available in the selected window to plot timeline activity.
          </div>
        ) : (
          <div className="mt-3 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timelineChartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="date" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                {wallets.map((w, idx) => (
                  <Line
                    key={w.address}
                    type="monotone"
                    dataKey={`w${idx}`}
                    name={`W${idx + 1} (${w.shortAddress})`}
                    stroke={WALLET_COLORS[idx % WALLET_COLORS.length]}
                    strokeWidth={2.2}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
