import { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Search } from 'lucide-react';
import {
  CenterReportType,
  ReportDateRange,
  ReportSourcesResponse,
} from '@/types/reportCenter';
import { BlockchainNetworkId } from '@/types/wallet';
import { RiskBadge } from '@/components/common/RiskBadge';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface ReportDataSelectorProps {
  reportType: CenterReportType;
  sources: ReportSourcesResponse;
  selectedSourceId: string;
  onSelectSourceId: (id: string) => void;
  manualTxHash: string;
  onManualTxHashChange: (hash: string) => void;
  blockchain: BlockchainNetworkId;
  onBlockchainChange: (chain: BlockchainNetworkId) => void;
  dateRange: ReportDateRange;
  onDateRangeChange: (range: ReportDateRange) => void;
  customTitle: string;
  onCustomTitleChange: (title: string) => void;
}

export function ReportDataSelector({
  reportType,
  sources,
  selectedSourceId,
  onSelectSourceId,
  manualTxHash,
  onManualTxHashChange,
  blockchain,
  onBlockchainChange,
  dateRange,
  onDateRangeChange,
  customTitle,
  onCustomTitleChange,
}: ReportDataSelectorProps) {
  const [search, setSearch] = useState('');
  const [chainFilter, setChainFilter] = useState<'all' | BlockchainNetworkId>('all');

  const q = search.trim().toLowerCase();

  const filteredWallets = useMemo(() => {
    return sources.walletAnalyses.filter((w) => {
      if (chainFilter !== 'all' && w.blockchain !== chainFilter) return false;
      if (!q) return true;
      return w.walletAddress.toLowerCase().includes(q) || w.id.toLowerCase().includes(q);
    });
  }, [sources.walletAnalyses, chainFilter, q]);

  const filteredTxs = useMemo(() => {
    return sources.transactions.filter((tx) => {
      if (chainFilter !== 'all' && tx.blockchain !== chainFilter) return false;
      if (!q) return true;
      return (
        tx.transactionHash.toLowerCase().includes(q) ||
        (tx.fromAddress || '').toLowerCase().includes(q) ||
        (tx.toAddress || '').toLowerCase().includes(q)
      );
    });
  }, [sources.transactions, chainFilter, q]);

  const filteredTraces = useMemo(() => {
    return sources.fundFlowTraces.filter((tr) => {
      if (chainFilter !== 'all' && tr.blockchain !== chainFilter) return false;
      if (!q) return true;
      return (
        tr.sourceWallet.toLowerCase().includes(q) ||
        (tr.destinationWallet || '').toLowerCase().includes(q) ||
        tr.id.toLowerCase().includes(q)
      );
    });
  }, [sources.fundFlowTraces, chainFilter, q]);

  const filteredCases = useMemo(() => {
    return sources.investigationCases.filter((c) => {
      if (chainFilter !== 'all' && !c.blockchainNetworks.includes(chainFilter)) return false;
      if (!q) return true;
      return (
        c.caseId.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q)
      );
    });
  }, [sources.investigationCases, chainFilter, q]);

  return (
    <div className="space-y-5">
      {/* Search + Network Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              reportType === 'wallet_analysis'
                ? 'Search wallet address or analysis ID...'
                : reportType === 'transaction_analysis'
                  ? 'Search transaction hash or address...'
                  : reportType === 'fund_flow'
                    ? 'Search source/destination wallet or trace ID...'
                    : 'Search case ID or title...'
            }
            className="wra-input pl-9"
          />
        </div>
        <select
          value={chainFilter}
          onChange={(e) => {
            const val = e.target.value as 'all' | BlockchainNetworkId;
            setChainFilter(val);
            if (val !== 'all') onBlockchainChange(val);
          }}
          aria-label="Filter by blockchain network"
          className="wra-select"
        >
          <option value="all">All Networks</option>
          <option value="ethereum">Ethereum</option>
          <option value="polygon">Polygon</option>
          <option value="arbitrum">Arbitrum</option>
          <option value="bsc">BNB Smart Chain</option>
        </select>
      </div>

      {/* Optional Transaction Hash direct lookup for transaction_analysis */}
      {reportType === 'transaction_analysis' && (
        <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5 dark:border-amber-500/25 dark:bg-amber-950/15">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
            Or Enter Specific Transaction Hash (0x...)
          </label>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-4">
            <input
              type="text"
              value={manualTxHash}
              onChange={(e) => {
                onManualTxHashChange(e.target.value);
                if (e.target.value.trim()) onSelectSourceId('');
              }}
              placeholder="0x followed by 64 hex characters..."
              className="wra-input font-mono sm:col-span-3"
            />
            <select
              value={blockchain}
              onChange={(e) => onBlockchainChange(e.target.value as BlockchainNetworkId)}
              aria-label="Select blockchain network for transaction lookup"
              className="wra-select"
            >
              <option value="ethereum">Ethereum</option>
              <option value="polygon">Polygon</option>
              <option value="arbitrum">Arbitrum</option>
              <option value="bsc">BSC</option>
            </select>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            Checks your stored transactions first, then queries a live provider only if configured.
          </p>
        </div>
      )}

      {/* Selectable Source Records List */}
      <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
        {reportType === 'wallet_analysis' &&
          (filteredWallets.length === 0 ? (
            <EmptySourceMessage text="No matching wallet analysis records found. Run a wallet analysis first to generate this report." />
          ) : (
            filteredWallets.map((w) => {
              const active = selectedSourceId === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectSourceId(w.id)}
                  className={`flex w-full flex-col justify-between gap-2 rounded-xl border p-3.5 text-left transition sm:flex-row sm:items-center ${
                    active
                      ? 'border-[#FFC400] bg-amber-50/70 ring-2 ring-[#FFC400]/30 dark:bg-amber-950/20'
                      : 'border-slate-200 bg-white hover:border-amber-300 dark:border-[#1E2D47] dark:bg-[#0D1526]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {active && <CheckCircle2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {shortenAddress(w.walletAddress, 10, 8)}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {w.blockchain}
                      </span>
                      <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-sky-300">
                        {w.analysisSource}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {w.totalTransactions} tx(s) · Analyzed {formatDateTime(w.analyzedAt)}
                    </p>
                  </div>
                  <div className="shrink-0">
                    <RiskBadge
                      category={w.riskCategory as 'Low' | 'Medium' | 'High' | 'Critical'}
                      score={w.riskScore}
                    />
                  </div>
                </button>
              );
            })
          ))}

        {reportType === 'transaction_analysis' &&
          (filteredTxs.length === 0 ? (
            <EmptySourceMessage text="No stored transactions match your filter. Analyze a wallet or enter a transaction hash above." />
          ) : (
            filteredTxs.map((tx) => {
              const active = selectedSourceId === tx.transactionHash;
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => {
                    onSelectSourceId(tx.transactionHash);
                    onBlockchainChange(tx.blockchain);
                    onManualTxHashChange('');
                  }}
                  className={`flex w-full flex-col justify-between gap-2 rounded-xl border p-3.5 text-left transition sm:flex-row sm:items-center ${
                    active
                      ? 'border-[#FFC400] bg-amber-50/70 ring-2 ring-[#FFC400]/30 dark:bg-amber-950/20'
                      : 'border-slate-200 bg-white hover:border-amber-300 dark:border-[#1E2D47] dark:bg-[#0D1526]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {active && <CheckCircle2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {shortenAddress(tx.transactionHash, 12, 8)}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {tx.blockchain}
                      </span>
                      <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        {tx.status}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {tx.fromAddress ? shortenAddress(tx.fromAddress, 6, 4) : 'Unknown'} →{' '}
                      {tx.toAddress ? shortenAddress(tx.toAddress, 6, 4) : 'Unknown'} ·{' '}
                      {tx.timestamp ? formatDateTime(tx.timestamp) : 'Timestamp unavailable'}
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {tx.value !== null ? `${tx.value} ${tx.assetSymbol}` : 'Value N/A'}
                  </div>
                </button>
              );
            })
          ))}

        {reportType === 'fund_flow' &&
          (filteredTraces.length === 0 ? (
            <EmptySourceMessage text="No saved fund-flow traces found. Execute a trace in Fund Flow Tracing first." />
          ) : (
            filteredTraces.map((tr) => {
              const active = selectedSourceId === tr.id;
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => onSelectSourceId(tr.id)}
                  className={`flex w-full flex-col justify-between gap-2 rounded-xl border p-3.5 text-left transition sm:flex-row sm:items-center ${
                    active
                      ? 'border-[#FFC400] bg-amber-50/70 ring-2 ring-[#FFC400]/30 dark:bg-amber-950/20'
                      : 'border-slate-200 bg-white hover:border-amber-300 dark:border-[#1E2D47] dark:bg-[#0D1526]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {active && <CheckCircle2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {shortenAddress(tr.sourceWallet, 8, 6)} →{' '}
                        {tr.destinationWallet ? shortenAddress(tr.destinationWallet, 8, 6) : 'Open-ended'}
                      </span>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {tr.blockchain}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Max hops: {tr.maxHops ?? 'N/A'} · Traced {formatDateTime(tr.generatedAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    <span className="rounded-lg bg-orange-100 px-2 py-1 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300">
                      {tr.pathCount} paths
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2 py-1 dark:bg-slate-800">
                      {tr.nodeCount} nodes
                    </span>
                  </div>
                </button>
              );
            })
          ))}

        {reportType === 'complete_investigation' &&
          (filteredCases.length === 0 ? (
            <EmptySourceMessage text="No investigation cases found. Create a case in Investigation Cases first." />
          ) : (
            filteredCases.map((c) => {
              const active = selectedSourceId === c.caseId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectSourceId(c.caseId)}
                  className={`flex w-full flex-col justify-between gap-2 rounded-xl border p-3.5 text-left transition sm:flex-row sm:items-center ${
                    active
                      ? 'border-[#FFC400] bg-amber-50/70 ring-2 ring-[#FFC400]/30 dark:bg-amber-950/20'
                      : 'border-slate-200 bg-white hover:border-amber-300 dark:border-[#1E2D47] dark:bg-[#0D1526]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {active && <CheckCircle2 className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
                      <span className="rounded-md bg-[#FFC400]/25 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-900 dark:text-amber-300">
                        {c.caseId}
                      </span>
                      <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {c.title}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      Status: {c.status} · Priority: {c.priority} · Updated {formatDateTime(c.updatedAt)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 text-[11px] font-semibold">
                    <span className="rounded-lg bg-purple-100 px-2 py-1 text-purple-800 dark:bg-purple-500/15 dark:text-purple-300">
                      {c.walletCount} wallets
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {c.transactionCount} txs
                    </span>
                  </div>
                </button>
              );
            })
          ))}
      </div>

      {/* Date Range & Custom Title */}
      <div className="grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-4 dark:border-[#1E2D47] sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Custom Report Title (Optional)
          </label>
          <input
            type="text"
            value={customTitle}
            maxLength={180}
            onChange={(e) => onCustomTitleChange(e.target.value)}
            placeholder="Leave blank for automatic title"
            className="wra-input"
          />
        </div>
        {reportType === 'wallet_analysis' && (
          <>
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <Calendar className="h-3 w-3" /> Start Date (Optional)
              </label>
              <input
                type="date"
                value={dateRange.startDate || ''}
                onChange={(e) =>
                  onDateRangeChange({ ...dateRange, startDate: e.target.value || null })
                }
                className="wra-input"
              />
            </div>
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <Calendar className="h-3 w-3" /> End Date (Optional)
              </label>
              <input
                type="date"
                value={dateRange.endDate || ''}
                onChange={(e) =>
                  onDateRangeChange({ ...dateRange, endDate: e.target.value || null })
                }
                className="wra-input"
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function EmptySourceMessage({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400">
      {text}
    </div>
  );
}
