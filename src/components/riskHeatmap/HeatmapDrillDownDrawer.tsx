import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Briefcase,
  CalendarClock,
  ExternalLink,
  GitBranch,
  Loader2,
  Network,
  UserCheck,
  Waypoints,
  X,
} from 'lucide-react';
import {
  CellDetailsResponse,
  DrillDownTarget,
  HeatmapFilterState,
} from '@/types/riskHeatmap';
import { fetchCellDetails } from '@/services/riskHeatmapService';
import { CopyButton } from '@/components/common/CopyButton';
import { Pagination } from '@/components/common/Pagination';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { DETECTION_METHOD_META, formatAssetVolumes } from './heatmapStyles';

interface HeatmapDrillDownDrawerProps {
  target: DrillDownTarget | null;
  filters: HeatmapFilterState;
  onClose: () => void;
}

export function HeatmapDrillDownDrawer({
  target,
  filters,
  onClose,
}: HeatmapDrillDownDrawerProps) {
  const [data, setData] = useState<CellDetailsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const loadDetails = useCallback(
    async (pageNum: number) => {
      if (!target) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchCellDetails(filters, target, pageNum, 15);
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load cell details.');
      } finally {
        setLoading(false);
      }
    },
    [target, filters]
  );

  useEffect(() => {
    setPage(1);
    if (target) {
      void loadDetails(1);
    } else {
      setData(null);
    }
  }, [target, loadDetails]);

  if (!target) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Heatmap cell drill-down details"
    >
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]" onClick={onClose} />

      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-slate-200 bg-white shadow-2xl dark:border-[#1E2D47] dark:bg-[#0D1526]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-amber-200/80 bg-amber-50/70 px-5 py-4 dark:border-[#1E2D47] dark:bg-[#131E34]">
          <div className="min-w-0">
            <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
              Evidence Drill-Down · {target.dimension.replace('_', ' ')}
            </span>
            <h3 className="mt-1.5 truncate text-base font-bold text-slate-900 dark:text-white">
              {target.title}
            </h3>
            {target.subtitle && (
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{target.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drill-down panel"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-[#1A2640] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
              Loading underlying blockchain records...
            </div>
          )}

          {error && !loading && (
            <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300">
              <p className="font-semibold">{error}</p>
              <button
                type="button"
                onClick={() => void loadDetails(page)}
                className="mt-2 rounded-lg border border-red-300 bg-white px-3 py-1 font-semibold text-red-700 hover:bg-red-50 dark:bg-[#0D1526] dark:text-red-300"
              >
                Retry
              </button>
            </div>
          )}

          {data && !loading && (
            <>
              {/* Summary Strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Matched Txs</p>
                  <p className="mt-0.5 font-mono text-base font-extrabold text-slate-900 dark:text-white">
                    {data.summary.totalTransactions}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-500/20 dark:bg-emerald-950/20">
                  <p className="text-[10px] font-semibold uppercase text-emerald-700 dark:text-emerald-300">In / Out</p>
                  <p className="mt-0.5 font-mono text-base font-extrabold text-emerald-900 dark:text-emerald-100">
                    {data.summary.incomingCount} / {data.summary.outgoingCount}
                  </p>
                </div>
                <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-500/20 dark:bg-blue-950/20">
                  <p className="text-[10px] font-semibold uppercase text-blue-700 dark:text-blue-300">Wallets</p>
                  <p className="mt-0.5 font-mono text-base font-extrabold text-blue-900 dark:text-blue-100">
                    {data.summary.uniqueWallets}
                  </p>
                </div>
                <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3 dark:border-orange-500/20 dark:bg-orange-950/20">
                  <p className="text-[10px] font-semibold uppercase text-orange-700 dark:text-orange-300">Anomalies</p>
                  <p className="mt-0.5 font-mono text-base font-extrabold text-orange-900 dark:text-orange-100">
                    {data.summary.anomalyCount}
                  </p>
                </div>
              </div>

              {Object.keys(data.summary.volumeByAsset).length > 0 && (
                <div className="rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/20 dark:text-amber-200">
                  <strong>Cell Volume (Separated by Asset):</strong>{' '}
                  <span className="font-mono">{formatAssetVolumes(data.summary.volumeByAsset)}</span>
                </div>
              )}

              {/* Associated Anomalies */}
              {data.anomalies.length > 0 && (
                <div className="space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    <AlertTriangle className="h-3.5 w-3.5 text-orange-500" />
                    Associated Activity Indicators ({data.anomalies.length})
                  </h4>
                  <div className="space-y-1.5">
                    {data.anomalies.slice(0, 6).map((a) => {
                      const m =
                        DETECTION_METHOD_META[a.detectionMethod] || DETECTION_METHOD_META.rule_based;
                      return (
                        <div
                          key={a.id}
                          className="rounded-xl border border-orange-200/70 bg-orange-50/40 p-2.5 text-[11px] dark:border-orange-500/20 dark:bg-orange-950/15"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{a.title}</span>
                            <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${m.badgeClass}`}>
                              {m.label} · {a.severity}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">{a.description}</p>
                          <p className="mt-1 font-mono text-[10px] text-slate-500">
                            Ref: {a.evidenceReference}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Underlying Transactions */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Underlying Transactions ({data.pagination.total})
                </h4>

                {data.transactions.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-[#263654]">
                    No individual transaction records match this cell.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.transactions.map((tx) => (
                      <div
                        key={tx.transactionHash}
                        className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            {tx.direction === 'incoming' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                                <ArrowDownLeft className="h-3 w-3" /> Incoming
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                <ArrowUpRight className="h-3 w-3" /> Outgoing
                              </span>
                            )}
                            <span className="font-mono font-bold text-slate-900 dark:text-white">
                              {tx.value.toLocaleString('en-US', { maximumFractionDigits: 6 })} {tx.assetSymbol}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-500 dark:bg-[#0D1526]">
                              {tx.blockchain}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {tx.walletRiskScore !== null && (
                              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-800 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200">
                                Wallet Risk: {tx.walletRiskScore}
                              </span>
                            )}
                            {tx.explorerUrl && (
                              <a
                                href={tx.explorerUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded border border-slate-200 p-1 text-sky-600 hover:bg-sky-50 dark:border-[#263654] dark:text-sky-400"
                                title="View on block explorer"
                              >
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                          <span className="text-slate-400">Tx:</span>
                          <span>{shortenAddress(tx.transactionHash, 10, 8)}</span>
                          <CopyButton value={tx.transactionHash} label="Copy transaction hash" />
                          <span className="ml-auto text-[10px] text-slate-500">
                            {formatDateTime(tx.timestamp)}
                          </span>
                        </div>

                        <div className="mt-1 grid grid-cols-1 gap-1 font-mono text-[10px] text-slate-600 dark:text-slate-400 sm:grid-cols-2">
                          <span>From: {shortenAddress(tx.fromAddress, 8, 6)}</span>
                          <span>To: {shortenAddress(tx.toAddress, 8, 6)}</span>
                        </div>

                        {(tx.clusterIds.length > 0 || tx.flaggedCounterparty || tx.linkedCases.length > 0) && (
                          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                            {tx.flaggedCounterparty && (
                              <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700 dark:bg-red-500/20 dark:text-red-300">
                                Flagged Counterparty
                              </span>
                            )}
                            {tx.clusterIds.map((cid) => (
                              <span
                                key={cid}
                                className="rounded-full bg-purple-100 px-2 py-0.5 font-semibold text-purple-700 dark:bg-purple-500/20 dark:text-purple-300"
                              >
                                Cluster: {cid}
                              </span>
                            ))}
                            {tx.linkedCases.map((c) => (
                              <span
                                key={c.caseId}
                                className="rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300"
                              >
                                Case: {c.caseId}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Cross-Module Investigation Links */}
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 text-[10px] font-semibold dark:border-[#1E2D47]">
                          <Link
                            to={tx.links.analysisResult}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-slate-700 hover:border-amber-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
                          >
                            Details
                          </Link>
                          <Link
                            to={tx.links.walletProfile}
                            className="inline-flex items-center gap-1 rounded-lg border border-cyan-200 bg-cyan-50 px-2 py-1 text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300"
                          >
                            <UserCheck className="h-3 w-3" /> Profile
                          </Link>
                          <Link
                            to={tx.links.transactionTimeline}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                          >
                            <CalendarClock className="h-3 w-3" /> Timeline
                          </Link>
                          <Link
                            to={tx.links.relationshipDetection}
                            className="inline-flex items-center gap-1 rounded-lg border border-pink-200 bg-pink-50 px-2 py-1 text-pink-800 hover:bg-pink-100 dark:border-pink-500/30 dark:bg-pink-500/15 dark:text-pink-300"
                          >
                            <Network className="h-3 w-3" /> Relationships
                          </Link>
                          <Link
                            to={tx.links.networkVisualization}
                            className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1 text-purple-800 hover:bg-purple-100 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300"
                          >
                            <Waypoints className="h-3 w-3" /> Graph
                          </Link>
                          <Link
                            to={tx.links.fundFlow}
                            className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2 py-1 text-orange-800 hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300"
                          >
                            <GitBranch className="h-3 w-3" /> Fund Flow
                          </Link>
                          <Link
                            to={tx.links.investigations}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-blue-800 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300"
                          >
                            <Briefcase className="h-3 w-3" /> Cases
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {data.pagination.totalPages > 1 && (
                <Pagination
                  currentPage={page}
                  totalItems={data.pagination.total}
                  pageSize={data.pagination.limit}
                  onPageChange={(p) => {
                    setPage(p);
                    void loadDetails(p);
                  }}
                />
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
