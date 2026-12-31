import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookmarkPlus,
  Briefcase,
  ChevronRight,
  ExternalLink,
  History,
  Info,
  Network,
  SearchCheck,
  UserCheck,
} from 'lucide-react';
import {
  NetworkCluster,
  NetworkVizEdge,
  NetworkVizNode,
  WalletDetailsData,
} from '@/types/networkVisualization';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { WalletNodeBadge } from './WalletNode';
import { WalletEdgeDetails } from './WalletEdge';
import { ClusterDetailsPanel } from './ClusterHighlight';

interface WalletDetailsPanelProps {
  selectedNode: NetworkVizNode | null;
  selectedEdge: NetworkVizEdge | null;
  selectedCluster: NetworkCluster | null;
  walletDetails: WalletDetailsData | null;
  detailsLoading: boolean;
  expandingNode: boolean;
  canCollapseSelected: boolean;
  onExpandNode: (address: string) => void;
  onCollapseNode: (address: string) => void;
  onSelectWallet: (address: string) => void;
  onOpenProfile: (address: string, latestAnalysisId?: string | null) => void;
  onOpenTransactions: (address: string) => void;
  onOpenAnalysis: (address: string, latestAnalysisId?: string | null) => void;
  onAddToWatchlist: (address: string) => void;
  onAddToCase: (address: string) => void;
}

export function WalletDetailsPanel({
  selectedNode,
  selectedEdge,
  selectedCluster,
  walletDetails,
  detailsLoading,
  expandingNode,
  canCollapseSelected,
  onExpandNode,
  onCollapseNode,
  onSelectWallet,
  onOpenProfile,
  onOpenTransactions,
  onOpenAnalysis,
  onAddToWatchlist,
  onAddToCase,
}: WalletDetailsPanelProps) {
  return (
    <aside className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
      {selectedEdge ? (
        <WalletEdgeDetails edge={selectedEdge} onSelectWallet={onSelectWallet} />
      ) : selectedCluster ? (
        <ClusterDetailsPanel cluster={selectedCluster} onSelectWallet={onSelectWallet} />
      ) : !selectedNode ? (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100/80 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
            <Network className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
            Select a Wallet, Edge, or Cluster
          </h3>
          <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Click any node to inspect risk evidence and stats, click an edge for transaction
            relationship details, or click a detected cluster to explore its members.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Header */}
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {selectedNode.isContract ? 'Smart Contract' : 'Wallet Node'}
                  </span>
                  {selectedNode.isRoot && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                      Root
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <p className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
                    {selectedNode.shortAddress}
                  </p>
                  <CopyButton value={selectedNode.address} label="Copy full address" />
                </div>
              </div>
              <WalletNodeBadge
                category={walletDetails?.riskCategory || selectedNode.riskCategory}
                score={walletDetails?.riskScore ?? selectedNode.riskScore}
              />
            </div>

            <div className="break-all rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-300">
              {selectedNode.address}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="capitalize font-medium">Network: {selectedNode.network}</span>
              <span>Depth: Hop {selectedNode.hopDistance}</span>
            </div>

            {/* Expand / Collapse Controls */}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => onExpandNode(selectedNode.address)}
                disabled={expandingNode}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
              >
                <ChevronRight className="h-3.5 w-3.5" />
                {expandingNode ? 'Expanding...' : 'Expand'}
              </button>
              <button
                type="button"
                onClick={() => onCollapseNode(selectedNode.address)}
                disabled={!canCollapseSelected}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300"
              >
                Collapse
              </button>
            </div>
          </div>

          {detailsLoading && (
            <div className="space-y-2">
              <div className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-[#1A2640]" />
              <div className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-[#1A2640]" />
            </div>
          )}

          {/* Transaction Stats */}
          {!detailsLoading && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]/70">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
                    <Activity className="h-3 w-3" /> Total Txs
                  </p>
                  <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white">
                    {walletDetails?.totalTransactions ?? selectedNode.totalTransactions}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]/70">
                  <p className="text-[10px] font-semibold uppercase text-slate-400">
                    Counterparties
                  </p>
                  <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white">
                    {walletDetails?.connectedCounterpartiesCount ?? selectedNode.connectionCount}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-2.5 dark:border-emerald-500/20 dark:bg-emerald-950/20">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">
                    <ArrowDownLeft className="h-3 w-3" /> Incoming
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-emerald-800 dark:text-emerald-200">
                    {walletDetails?.incomingTransactions ?? selectedNode.incomingTransactions}
                  </p>
                </div>
                <div className="rounded-xl border border-orange-200/70 bg-orange-50/50 p-2.5 dark:border-orange-500/20 dark:bg-orange-950/20">
                  <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-orange-700 dark:text-orange-300">
                    <ArrowUpRight className="h-3 w-3" /> Outgoing
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-orange-800 dark:text-orange-200">
                    {walletDetails?.outgoingTransactions ?? selectedNode.outgoingTransactions}
                  </p>
                </div>
              </div>

              {/* Insufficient Data Notice */}
              {(walletDetails?.insufficientData || selectedNode.riskCategory === 'Unknown') && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
                  <div className="flex items-start gap-1.5">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span>
                      No complete risk assessment is stored for this address yet. Unknown risk
                      means insufficient data, not low risk or guilt.
                    </span>
                  </div>
                </div>
              )}

              {/* Activity Dates */}
              <div className="space-y-1 rounded-xl border border-slate-200/80 bg-white p-2.5 text-[11px] dark:border-[#1E2D47] dark:bg-[#0D1526]/50">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">First Tx</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {walletDetails?.firstTransactionDate
                      ? formatDateTime(walletDetails.firstTransactionDate)
                      : 'Not available'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Last Tx</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {walletDetails?.lastTransactionDate
                      ? formatDateTime(walletDetails.lastTransactionDate)
                      : 'Not available'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Last Analyzed</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {walletDetails?.lastAnalysisDate
                      ? formatDateTime(walletDetails.lastAnalysisDate)
                      : selectedNode.lastAnalyzedAt
                        ? formatDateTime(selectedNode.lastAnalyzedAt)
                        : 'Never'}
                  </span>
                </div>
              </div>

              {/* Existing Risk Indicators */}
              {walletDetails?.riskIndicators && walletDetails.riskIndicators.length > 0 && (
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <AlertTriangle className="h-3 w-3 text-amber-500" />
                    Risk Indicators ({walletDetails.riskIndicators.length})
                  </p>
                  <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                    {walletDetails.riskIndicators.slice(0, 6).map((ind, idx) => (
                      <div
                        key={ind.id || idx}
                        className="rounded-lg border border-amber-200/70 bg-amber-50/50 p-2 text-[11px] dark:border-amber-500/20 dark:bg-amber-950/20"
                      >
                        <p className="font-semibold text-slate-900 dark:text-white">{ind.title}</p>
                        {ind.description && (
                          <p className="mt-0.5 text-[10px] leading-snug text-slate-600 dark:text-slate-300">
                            {ind.description}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Connected Counterparties */}
              {walletDetails?.connectedCounterparties &&
                walletDetails.connectedCounterparties.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Connected Counterparties
                    </p>
                    <div className="max-h-36 space-y-1 overflow-y-auto pr-0.5">
                      {walletDetails.connectedCounterparties.slice(0, 8).map((cp, idx) => (
                        <button
                          key={`${cp.address}-${idx}`}
                          type="button"
                          onClick={() => onSelectWallet(cp.address)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-left transition hover:border-blue-300 hover:bg-blue-50/50 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:hover:border-sky-500/40"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                              {shortenAddress(cp.address, 6, 4)}
                            </p>
                            <p className="text-[10px] capitalize text-slate-500">
                              {cp.direction} · {cp.transactionCount} tx
                            </p>
                          </div>
                          <WalletNodeBadge
                            category={cp.riskCategory}
                            score={cp.riskScore}
                            compact
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {/* Linked Investigation Cases */}
              {walletDetails?.linkedCases && walletDetails.linkedCases.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Linked Investigation Cases
                  </p>
                  <div className="space-y-1">
                    {walletDetails.linkedCases.map((c) => (
                      <a
                        key={c.caseId}
                        href={`/investigations/${encodeURIComponent(c.caseId)}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 transition hover:border-blue-300 hover:bg-blue-50/50 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-100"
                      >
                        <span className="truncate">
                          <span className="font-mono text-blue-600 dark:text-sky-400">{c.caseId}</span> · {c.title}
                        </span>
                        <span className="shrink-0 text-[10px] text-slate-500">{c.status}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              {/* Investigation Navigation Actions */}
              <div className="space-y-1.5 border-t border-slate-200/80 pt-3 dark:border-[#1E2D47]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Investigation Actions
                </p>

                <button
                  type="button"
                  onClick={() =>
                    onOpenProfile(
                      selectedNode.address,
                      walletDetails?.latestAnalysisId || selectedNode.latestAnalysisId
                    )
                  }
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-cyan-300 hover:bg-cyan-50/60 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
                >
                  <span className="flex items-center gap-2">
                    <UserCheck className="h-3.5 w-3.5 text-cyan-600" />
                    Intelligence Profile
                  </span>
                  <ExternalLink className="h-3 w-3 opacity-60" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onOpenAnalysis(
                      selectedNode.address,
                      walletDetails?.latestAnalysisId || selectedNode.latestAnalysisId
                    )
                  }
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
                >
                  <span className="flex items-center gap-2">
                    <SearchCheck className="h-3.5 w-3.5 text-blue-600" />
                    Wallet Analysis
                  </span>
                  <ExternalLink className="h-3 w-3 opacity-60" />
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTransactions(selectedNode.address)}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50/60 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
                >
                  <span className="flex items-center gap-2">
                    <History className="h-3.5 w-3.5 text-amber-600" />
                    Transaction History
                  </span>
                  <ExternalLink className="h-3 w-3 opacity-60" />
                </button>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onAddToWatchlist(selectedNode.address)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    {walletDetails?.inWatchlist ? 'Watched' : 'Watchlist'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddToCase(selectedNode.address)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-pink-200 bg-pink-50 px-2 py-1.5 text-[11px] font-semibold text-pink-700 transition hover:bg-pink-100 dark:border-pink-500/30 dark:bg-pink-500/15 dark:text-pink-300"
                  >
                    <Briefcase className="h-3.5 w-3.5" />
                    Add to Case
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
