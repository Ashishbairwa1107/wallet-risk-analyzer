import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Clock,
  ExternalLink,
  Filter,
  GitBranch,
  Info,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BlockchainNetworkId,
  FundFlowFlowSummary,
  FundFlowPath,
  FundFlowTimelineItem,
  FundFlowUnusualMovements,
} from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';
import { CopyButton } from '@/components/common/CopyButton';
import { EmptyState } from '@/components/common/EmptyState';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

/* -------------------------------------------------------------------------- */
/* 1. Incoming & Outgoing Flow Analysis (Per-Asset Strict Separation)         */
/* -------------------------------------------------------------------------- */

interface FlowAnalysisProps {
  incomingSummary: FundFlowFlowSummary;
  outgoingSummary: FundFlowFlowSummary;
  blockchain: BlockchainNetworkId;
  onSelectWallet: (address: string) => void;
}

export function FundFlowIncomingOutgoingSection({
  incomingSummary,
  outgoingSummary,
  blockchain,
  onSelectWallet,
}: FlowAnalysisProps) {
  const { theme } = useTheme();
  const network = getNetworkMeta(blockchain);
  const comparisons = incomingSummary.assetComparison || [];
  const [selectedAssetKey, setSelectedAssetKey] = useState<string>(() => {
    const first = comparisons[0];
    return first ? `${first.assetType}:${first.symbol}:${first.tokenAddress || ''}` : '';
  });

  const activeAsset = useMemo(() => {
    if (comparisons.length === 0) return null;
    return (
      comparisons.find(
        (c) => `${c.assetType}:${c.symbol}:${c.tokenAddress || ''}` === selectedAssetKey
      ) || comparisons[0]
    );
  }, [comparisons, selectedAssetKey]);

  const chartData = useMemo(() => {
    if (!activeAsset) return [];
    return [
      {
        name: 'Incoming Volume',
        volume: activeAsset.incomingVolume,
        txCount: activeAsset.incomingCount,
        color: '#10B981',
      },
      {
        name: 'Outgoing Volume',
        volume: activeAsset.outgoingVolume,
        txCount: activeAsset.outgoingCount,
        color: '#38BDF8',
      },
    ];
  }, [activeAsset]);

  const gridColor = theme === 'dark' ? '#263449' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: theme === 'dark' ? '#0B1120' : '#ffffff',
    borderColor: theme === 'dark' ? '#263449' : '#e2e8f0',
    borderRadius: '0.5rem',
    fontSize: '12px',
    color: theme === 'dark' ? '#F8FAFC' : '#0f172a',
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Incoming Funds Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-emerald-500/10 p-1.5 text-emerald-600 dark:text-emerald-400">
                <ArrowDownLeft className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Incoming Funds
              </h3>
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              {incomingSummary.uniqueCounterparties} unique sender(s)
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Total Incoming Txs</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                {incomingSummary.totalTransactions}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Unique Senders</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                {incomingSummary.uniqueCounterparties}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Total Incoming Volume (By Asset)
            </p>
            {incomingSummary.volumeByAsset.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
                No confirmed incoming transfers in filtered range.
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {incomingSummary.volumeByAsset.map((v) => (
                  <span
                    key={`in-vol-${v.assetType}-${v.symbol}`}
                    className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    {formatEth(v.totalVolume ?? 0, 4)} {v.symbol} ({v.txCount} tx)
                  </span>
                ))}
              </div>
            )}
          </div>

          {incomingSummary.largestTransactionsByAsset.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Largest Incoming Transaction(s)
              </p>
              <div className="mt-1.5 space-y-1.5">
                {incomingSummary.largestTransactionsByAsset.slice(0, 3).map((lg) => (
                  <div
                    key={`lg-in-${lg.assetType}-${lg.symbol}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {formatEth(lg.amount, 4)} {lg.symbol}
                      </span>
                      <span className="ml-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        from{' '}
                        <button
                          type="button"
                          onClick={() => onSelectWallet(lg.from)}
                          className="font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                        >
                          {shortenAddress(lg.from)}
                        </button>
                      </span>
                    </div>
                    <a
                      href={`${network.explorerBaseUrl}/tx/${lg.txHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-slate-400 hover:text-[#38BDF8]"
                      title="View tx on explorer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Recent Incoming Transactions
            </p>
            {incomingSummary.recentTransactions.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500">None observed.</p>
            ) : (
              <div className="mt-1.5 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {incomingSummary.recentTransactions.slice(0, 6).map((tx) => (
                  <div
                    key={`rec-in-${tx.txHash}-${tx.assetSymbol}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <div className="min-w-0 truncate">
                      <button
                        type="button"
                        onClick={() => onSelectWallet(tx.from)}
                        className="font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                      >
                        {shortenAddress(tx.from)}
                      </button>
                      <span className="ml-2 text-slate-500 dark:text-[#94A3B8]">
                        {tx.timestamp ? formatDateTime(tx.timestamp) : 'No timestamp'}
                      </span>
                    </div>
                    <span className="ml-2 shrink-0 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      +{formatEth(tx.amount, 4)} {tx.assetSymbol}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Outgoing Funds Card */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
            <div className="flex items-center gap-2">
              <div className="rounded-lg bg-[#38BDF8]/10 p-1.5 text-[#0284C7] dark:text-[#38BDF8]">
                <ArrowUpRight className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Outgoing Funds
              </h3>
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              {outgoingSummary.uniqueCounterparties} unique receiver(s)
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Total Outgoing Txs</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                {outgoingSummary.totalTransactions}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Unique Receivers</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                {outgoingSummary.uniqueCounterparties}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Total Outgoing Volume (By Asset)
            </p>
            {outgoingSummary.volumeByAsset.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
                No confirmed outgoing transfers in filtered range.
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                {outgoingSummary.volumeByAsset.map((v) => (
                  <span
                    key={`out-vol-${v.assetType}-${v.symbol}`}
                    className="rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-1 font-mono text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]"
                  >
                    {formatEth(v.totalVolume ?? 0, 4)} {v.symbol} ({v.txCount} tx)
                  </span>
                ))}
              </div>
            )}
          </div>

          {outgoingSummary.largestTransactionsByAsset.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Largest Outgoing Transaction(s)
              </p>
              <div className="mt-1.5 space-y-1.5">
                {outgoingSummary.largestTransactionsByAsset.slice(0, 3).map((lg) => (
                  <div
                    key={`lg-out-${lg.assetType}-${lg.symbol}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {formatEth(lg.amount, 4)} {lg.symbol}
                      </span>
                      <span className="ml-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        to{' '}
                        <button
                          type="button"
                          onClick={() => onSelectWallet(lg.to)}
                          className="font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                        >
                          {shortenAddress(lg.to)}
                        </button>
                      </span>
                    </div>
                    <a
                      href={`${network.explorerBaseUrl}/tx/${lg.txHash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-slate-400 hover:text-[#38BDF8]"
                      title="View tx on explorer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Recent Outgoing Transactions
            </p>
            {outgoingSummary.recentTransactions.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500">None observed.</p>
            ) : (
              <div className="mt-1.5 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                {outgoingSummary.recentTransactions.slice(0, 6).map((tx) => (
                  <div
                    key={`rec-out-${tx.txHash}-${tx.assetSymbol}`}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <div className="min-w-0 truncate">
                      <button
                        type="button"
                        onClick={() => onSelectWallet(tx.to)}
                        className="font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                      >
                        {shortenAddress(tx.to)}
                      </button>
                      <span className="ml-2 text-slate-500 dark:text-[#94A3B8]">
                        {tx.timestamp ? formatDateTime(tx.timestamp) : 'No timestamp'}
                      </span>
                    </div>
                    <span className="ml-2 shrink-0 font-mono font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                      -{formatEth(tx.amount, 4)} {tx.assetSymbol}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Visual Incoming vs Outgoing Comparison Chart (Strictly per single asset) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#263449]">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[#38BDF8]" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Incoming vs. Outgoing Volume Comparison
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Native assets and ERC-20 tokens are never mixed; select an individual asset unit below.
              </p>
            </div>
          </div>

          {comparisons.length > 0 && (
            <select
              value={
                activeAsset
                  ? `${activeAsset.assetType}:${activeAsset.symbol}:${activeAsset.tokenAddress || ''}`
                  : ''
              }
              onChange={(e) => setSelectedAssetKey(e.target.value)}
              aria-label="Select asset for volume comparison"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            >
              {comparisons.map((c) => {
                const k = `${c.assetType}:${c.symbol}:${c.tokenAddress || ''}`;
                return (
                  <option key={k} value={k}>
                    {c.symbol} ({c.assetType === 'native' ? 'Native' : 'ERC-20'})
                  </option>
                );
              })}
            </select>
          )}
        </div>

        {!activeAsset ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-[#94A3B8]">
            No confirmed asset transfers available to compare.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="h-52 lg:col-span-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(val: number) => [`${formatEth(val, 6)} ${activeAsset.symbol}`, 'Volume']}
                  />
                  <Bar dataKey="volume" radius={[6, 6, 0, 0]} maxBarSize={68}>
                    {chartData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-col justify-center space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-[#263449] dark:bg-[#111827]">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#94A3B8]">Asset Unit</span>
                <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {activeAsset.symbol} ({activeAsset.assetType.toUpperCase()})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#94A3B8]">Incoming</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  +{formatEth(activeAsset.incomingVolume, 4)} {activeAsset.symbol}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#94A3B8]">Outgoing</span>
                <span className="font-mono font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                  -{formatEth(activeAsset.outgoingVolume, 4)} {activeAsset.symbol}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 dark:border-[#263449]">
                <span className="font-medium text-slate-700 dark:text-slate-300">Net Flow</span>
                <span
                  className={`font-mono font-bold ${
                    activeAsset.netFlow >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-300'
                  }`}
                >
                  {activeAsset.netFlow >= 0 ? '+' : ''}
                  {formatEth(activeAsset.netFlow, 4)} {activeAsset.symbol}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Multi-Hop Transaction Path Tracing                                      */
/* -------------------------------------------------------------------------- */

interface MultiHopPathsProps {
  paths: FundFlowPath[];
  highlightedPathId: string | null;
  blockchain: BlockchainNetworkId;
  onHighlightPath: (pathId: string) => void;
  onSelectWallet: (address: string) => void;
}

export function FundFlowMultiHopPathsSection({
  paths,
  highlightedPathId,
  blockchain,
  onHighlightPath,
  onSelectWallet,
}: MultiHopPathsProps) {
  const network = getNetworkMeta(blockchain);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-[#38BDF8]" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Multi-Hop Connected Transaction Paths ({paths.length})
          </h3>
        </div>
        <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
          Click any path to highlight it in the fund flow graph
        </span>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 text-xs text-slate-700 dark:text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
        <p>
          Paths show chronologically ordered connected transfers without summing amounts across hops to prevent double-counting. Without transaction-level UTXO or internal state attribution, a connected path does not prove the exact same funds were forwarded.
        </p>
      </div>

      {paths.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="No Multi-Hop Paths Matched"
            description="No connected transaction sequences matched your source, destination, date, or minimum value filters within the selected hop depth."
          />
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {paths.map((path) => {
            const isSelected = highlightedPathId === path.pathId;
            return (
              <div
                key={path.pathId}
                className={`rounded-xl border p-4 transition ${
                  isSelected
                    ? 'border-amber-500/60 bg-amber-500/5 dark:bg-amber-500/10'
                    : 'border-slate-200 bg-slate-50/70 hover:border-[#38BDF8]/50 dark:border-[#263449] dark:bg-[#111827]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#38BDF8]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#0284C7] dark:text-[#38BDF8]">
                      {path.pathId}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-[#F8FAFC]">
                      {path.totalHops} Hop{path.totalHops > 1 ? 's' : ''} · {path.totalTransactions} Tx
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      {path.firstTransactionTimestamp
                        ? formatDateTime(path.firstTransactionTimestamp)
                        : 'N/A'}{' '}
                      →{' '}
                      {path.lastTransactionTimestamp
                        ? formatDateTime(path.lastTransactionTimestamp)
                        : 'N/A'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onHighlightPath(path.pathId)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950'
                        : 'border border-slate-300 bg-white text-slate-700 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200'
                    }`}
                  >
                    {isSelected ? 'Highlighted in Graph' : 'Highlight Path'}
                  </button>
                </div>

                {/* Bounded Observed Value Summary (non-additive) */}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {path.observedValueSummary.map((val) => (
                    <span
                      key={`${path.pathId}-${val.assetType}-${val.assetSymbol}`}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-700 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-300"
                    >
                      <span className="font-semibold">{val.assetSymbol}:</span> Initial{' '}
                      <span className="font-mono">{formatEth(val.initialHopAmount, 4)}</span> · Bounded Flow{' '}
                      <span className="font-mono font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                        {formatEth(val.boundedObservedValue, 4)}
                      </span>
                    </span>
                  ))}
                </div>

                {/* Hop-by-hop details */}
                <div className="mt-3 space-y-2">
                  {path.hops.map((hop) => (
                    <div
                      key={`${path.pathId}-h-${hop.hopNumber}-${hop.txHash}`}
                      className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-[#263449] dark:bg-[#172033] md:flex-row md:items-center"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-[#111827] dark:text-slate-300">
                          Hop {hop.hopNumber}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectWallet(hop.from)}
                          className="font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                        >
                          {shortenAddress(hop.from)}
                        </button>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                        <button
                          type="button"
                          onClick={() => onSelectWallet(hop.to)}
                          className="font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                        >
                          {shortenAddress(hop.to)}
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px]">
                        <span className="font-mono font-bold text-slate-900 dark:text-[#F8FAFC]">
                          {formatEth(hop.amount, 5)} {hop.assetSymbol}
                        </span>
                        <span className="text-slate-500 dark:text-[#94A3B8]">
                          {hop.timestamp ? formatDateTime(hop.timestamp) : 'No timestamp'}
                        </span>
                        {hop.blockNumber > 0 && (
                          <span className="font-mono text-slate-500 dark:text-[#94A3B8]">
                            Blk #{hop.blockNumber}
                          </span>
                        )}
                        <div className="flex items-center gap-1">
                          <CopyButton value={hop.txHash} label="Copy tx hash" toastMessage="Tx hash copied" />
                          <a
                            href={`${network.explorerBaseUrl}/tx/${hop.txHash}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                          >
                            {shortenAddress(hop.txHash, 6, 4)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Chronological Transaction Timeline                                      */
/* -------------------------------------------------------------------------- */

interface TimelineSectionProps {
  timeline: FundFlowTimelineItem[];
  blockchain: BlockchainNetworkId;
  selectedEdgeId: string | null;
  onSelectTimelineEvent: (item: FundFlowTimelineItem) => void;
  onSelectWallet: (address: string) => void;
}

export function FundFlowTimelineSection({
  timeline,
  blockchain,
  selectedEdgeId,
  onSelectTimelineEvent,
  onSelectWallet,
}: TimelineSectionProps) {
  const network = getNetworkMeta(blockchain);
  const [directionFilter, setDirectionFilter] = useState<'all' | 'incoming' | 'outgoing' | 'intermediate'>('all');
  const [assetFilter, setAssetFilter] = useState<string>('all');
  const [minAmount, setMinAmount] = useState<string>('');
  const [startFilter, setStartFilter] = useState<string>('');
  const [endFilter, setEndFilter] = useState<string>('');

  const availableAssets = useMemo(
    () => Array.from(new Set(timeline.map((t) => t.assetSymbol))).sort(),
    [timeline]
  );

  const filteredItems = useMemo(() => {
    const minVal = minAmount.trim() !== '' ? Number(minAmount) : null;
    const startMs = startFilter ? Date.parse(startFilter) : null;
    const endMs = endFilter ? Date.parse(endFilter) + 24 * 60 * 60 * 1000 - 1 : null;

    return timeline.filter((item) => {
      if (directionFilter !== 'all' && item.direction !== directionFilter) return false;
      if (assetFilter !== 'all' && item.assetSymbol !== assetFilter) return false;
      if (minVal !== null && !Number.isNaN(minVal) && item.amount < minVal) return false;
      if (startMs !== null || endMs !== null) {
        if (!item.timestamp) return false;
        const ts = Date.parse(item.timestamp);
        if (startMs !== null && ts < startMs) return false;
        if (endMs !== null && ts > endMs) return false;
      }
      return true;
    });
  }, [timeline, directionFilter, assetFilter, minAmount, startFilter, endFilter]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#38BDF8]" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Chronological Transaction Timeline ({filteredItems.length})
          </h3>
        </div>
        <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
          Click any confirmed event to highlight its edge in the graph
        </span>
      </div>

      {/* Timeline Filters */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-[#263449] dark:bg-[#111827]">
          <Filter className="h-3.5 w-3.5 text-slate-400" />
          <select
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value as typeof directionFilter)}
            aria-label="Timeline direction filter"
            className="w-full bg-transparent text-xs text-slate-800 focus:outline-none dark:text-slate-200"
          >
            <option value="all">All Directions</option>
            <option value="incoming">Incoming</option>
            <option value="outgoing">Outgoing</option>
            <option value="intermediate">Intermediate Hops</option>
          </select>
        </div>

        <select
          value={assetFilter}
          onChange={(e) => setAssetFilter(e.target.value)}
          aria-label="Timeline asset filter"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
        >
          <option value="all">All Assets / Tokens</option>
          {availableAssets.map((sym) => (
            <option key={sym} value={sym}>
              {sym}
            </option>
          ))}
        </select>

        <input
          type="number"
          min="0"
          step="any"
          value={minAmount}
          onChange={(e) => setMinAmount(e.target.value)}
          placeholder="Min amount"
          aria-label="Timeline minimum amount"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
        />

        <input
          type="date"
          value={startFilter}
          onChange={(e) => setStartFilter(e.target.value)}
          aria-label="Timeline start date"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
        />

        <input
          type="date"
          value={endFilter}
          onChange={(e) => setEndFilter(e.target.value)}
          aria-label="Timeline end date"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
        />
      </div>

      {filteredItems.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            title="No Timeline Transactions"
            description="No transactions matched the active timeline filters."
          />
        </div>
      ) : (
        <div className="mt-4 max-h-96 space-y-2 overflow-y-auto pr-1">
          {filteredItems.map((item) => {
            const isSelected = Boolean(item.edgeId && selectedEdgeId === item.edgeId);
            return (
              <div
                key={item.id}
                onClick={() => onSelectTimelineEvent(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTimelineEvent(item);
                  }
                }}
                className={`flex cursor-pointer flex-col justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs transition sm:flex-row sm:items-center ${
                  isSelected
                    ? 'border-amber-500/70 bg-amber-500/10'
                    : 'border-slate-200 bg-slate-50 hover:border-[#38BDF8]/60 dark:border-[#263449] dark:bg-[#111827]'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {item.timestamp ? formatDateTime(item.timestamp) : 'Timestamp unavailable'}
                    </span>
                    {item.hopNumber !== null && (
                      <span className="rounded bg-[#38BDF8]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                        Hop {item.hopNumber}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        item.status === 'failed'
                          ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                          : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectWallet(item.from);
                      }}
                      className="text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                    >
                      {shortenAddress(item.from)}
                    </button>
                    <ArrowRight className="h-3 w-3 text-slate-400" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectWallet(item.to);
                      }}
                      className="text-[#0284C7] hover:underline dark:text-[#38BDF8]"
                    >
                      {shortenAddress(item.to)}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <span className="font-mono text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {formatEth(item.amount, 5)} {item.assetSymbol}
                  </span>
                  <a
                    href={`${network.explorerBaseUrl}/tx/${item.txHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 hover:text-[#38BDF8] dark:text-[#94A3B8]"
                  >
                    {shortenAddress(item.txHash, 6, 4)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Unusual Fund Movement Detection                                         */
/* -------------------------------------------------------------------------- */

const SEVERITY_BADGE: Record<'Low' | 'Medium' | 'High', string> = {
  Low: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  Medium: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300',
  High: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
};

interface UnusualMovementProps {
  unusualMovements: FundFlowUnusualMovements;
  blockchain: BlockchainNetworkId;
  onSelectWallet: (address: string) => void;
}

export function FundFlowUnusualMovementSection({
  unusualMovements,
  blockchain,
  onSelectWallet,
}: UnusualMovementProps) {
  const network = getNetworkMeta(blockchain);
  const { findings, insufficientDataNotices, disclaimer } = unusualMovements;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-500" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Unusual Fund Movement Detection ({findings.length})
          </h3>
        </div>
        <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
          Rule-based behavioral pattern analysis
        </span>
      </div>

      {disclaimer && (
        <p className="mt-3 text-xs text-slate-500 dark:text-[#94A3B8]">{disclaimer}</p>
      )}

      {findings.length === 0 ? (
        <div className="mt-4 rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-4 text-xs text-emerald-700 dark:text-emerald-300">
          No unusual movement patterns were triggered across the traced transactions.
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {findings.map((finding) => (
            <div
              key={finding.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {finding.patternName}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {finding.timestamp && (
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      {formatDateTime(finding.timestamp)}
                    </span>
                  )}
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${SEVERITY_BADGE[finding.severity]}`}
                  >
                    {finding.severity} Severity
                  </span>
                </div>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {finding.explanation}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="font-medium text-slate-500 dark:text-[#94A3B8]">Wallets:</span>
                {finding.relevantWallets.map((w) => (
                  <button
                    key={`${finding.id}-w-${w}`}
                    type="button"
                    onClick={() => onSelectWallet(w)}
                    className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[#0284C7] hover:border-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-[#38BDF8]"
                  >
                    {shortenAddress(w)}
                  </button>
                ))}
              </div>

              {finding.relatedTxHashes.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-medium text-slate-500 dark:text-[#94A3B8]">Tx Hashes:</span>
                  {finding.relatedTxHashes.map((h) => (
                    <a
                      key={`${finding.id}-h-${h}`}
                      href={`${network.explorerBaseUrl}/tx/${h}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-slate-700 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-slate-300"
                    >
                      {shortenAddress(h, 6, 4)}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {insufficientDataNotices && insufficientDataNotices.length > 0 && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-[#263449] dark:bg-[#111827]">
          <p className="font-semibold text-slate-700 dark:text-slate-200">
            Baseline Data Coverage Notices
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            {insufficientDataNotices.map((notice, idx) => (
              <li key={idx}>{notice}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
