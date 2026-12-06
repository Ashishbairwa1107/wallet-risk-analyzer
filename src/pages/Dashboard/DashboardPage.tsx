import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  Eye,
  Search,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { StatCard } from '@/components/dashboard/StatCard';
import { RiskDistributionChart } from '@/components/charts/RiskDistributionChart';
import { ActivityTrendChart, VolumeBarChart } from '@/components/charts/DashboardCharts';
import { RiskBadge } from '@/components/common/RiskBadge';
import { Pagination } from '@/components/common/Pagination';
import { DemoBanner } from '@/components/common/DemoBanner';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { CopyButton } from '@/components/common/CopyButton';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { DashboardSkeleton } from '@/components/common/Skeleton';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import { useNotifications } from '@/context/NotificationContext';
import { getAnalysisHistory, getDashboardMetrics } from '@/services/walletService';
import {
  AnalysisHistoryItem,
  BlockchainNetworkId,
  DashboardMetrics,
  RiskCategory,
  WatchlistEntry,
} from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import { toast } from 'sonner';

export function DashboardPage() {
  const { useDemoMode, setUseDemoMode, settings } = useSettings();
  const { isWatched, findWatchedEntry, removeWallet } = useWatchlist();
  const { refreshUnreadCount } = useNotifications();
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [recentAnalyses, setRecentAnalyses] = useState<AnalysisHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskCategory>('All');
  const [page, setPage] = useState(1);
  const [watchlistModalTarget, setWatchlistModalTarget] = useState<{
    address?: string;
    chain?: BlockchainNetworkId;
  } | null>(null);
  const [removeWatchlistTarget, setRemoveWatchlistTarget] = useState<WatchlistEntry | null>(null);
  const pageSize = 5;
  const navigate = useNavigate();

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [m, hist] = await Promise.all([
        getDashboardMetrics({ useDemoMode, thresholds: settings.riskThresholds }),
        getAnalysisHistory({ useDemoMode, thresholds: settings.riskThresholds }),
      ]);
      setMetrics(m);
      setRecentAnalyses(hist);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    refreshUnreadCount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useDemoMode, settings.riskThresholds]);

  const recentSuspicious = useMemo(() => {
    return recentAnalyses
      .filter((item) => item.riskCategory === 'High' || item.riskCategory === 'Critical')
      .slice(0, 4);
  }, [recentAnalyses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recentAnalyses.filter((item) => {
      if (riskFilter !== 'All' && item.riskCategory !== riskFilter) return false;
      if (!q) return true;
      return (
        item.walletAddress.toLowerCase().includes(q) ||
        item.chain.toLowerCase().includes(q)
      );
    });
  }, [recentAnalyses, search, riskFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const toggleWatchlist = (item: AnalysisHistoryItem) => {
    const existing = findWatchedEntry(item.walletAddress, item.chain);
    if (existing) {
      setRemoveWatchlistTarget(existing);
    } else {
      setWatchlistModalTarget({
        address: item.walletAddress,
        chain: item.chain,
      });
    }
  };

  const handleConfirmRemoveWatchlist = async () => {
    if (!removeWatchlistTarget) return;
    try {
      await removeWallet(removeWatchlistTarget.id);
      toast.success(
        `Removed ${shortenAddress(removeWatchlistTarget.walletAddress)} from watchlist`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove wallet from watchlist');
    } finally {
      setRemoveWatchlistTarget(null);
    }
  };

  return (
    <DashboardLayout
      title="Analytics Overview"
      subtitle="Summary of wallet risk assessments, suspicious activity indicators, and recent analyses"
    >
      <div className="space-y-6">
        {(useDemoMode || metrics?.dataSource === 'demo') && (
          <DemoBanner text="DEMO DATA — Dashboard metrics, charts, and recent records are illustrative sample data until a live ML backend is connected." />
        )}

        {error ? (
          <ErrorState
            message={error}
            onRetry={loadData}
            onUseDemo={() => setUseDemoMode(true)}
          />
        ) : loading || !metrics ? (
          <DashboardSkeleton />
        ) : (
          <>
            {/* Overview KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                title="Total Wallets Analyzed"
                value={metrics.totalWalletsAnalyzed}
                subtitle="Unique public addresses"
                badge={metrics.dataSource === 'demo' ? 'Demo' : 'Live'}
                icon={Wallet}
                accent="sky"
              />
              <StatCard
                title="High-Risk Wallets"
                value={metrics.highRiskWallets}
                subtitle="High or Critical potential risk"
                badge={metrics.dataSource === 'demo' ? 'Demo' : 'Live'}
                icon={ShieldAlert}
                accent="red"
              />
              <StatCard
                title="Suspicious Transactions"
                value={metrics.suspiciousTransactions}
                subtitle="Flagged behavioral patterns"
                badge={metrics.dataSource === 'demo' ? 'Demo' : 'Live'}
                icon={AlertTriangle}
                accent="amber"
              />
              <StatCard
                title="Total Analyses"
                value={metrics.totalAnalyses}
                subtitle="Completed pipeline evaluations"
                badge={metrics.dataSource === 'demo' ? 'Demo' : 'Live'}
                icon={Activity}
                accent="teal"
              />
            </div>

            {/* Charts Row */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033] lg:col-span-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Wallet Risk Distribution
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      Breakdown by risk tier
                    </p>
                  </div>
                </div>
                <RiskDistributionChart data={metrics.riskDistribution} />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033] lg:col-span-4">
                <div className="mb-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Suspicious Activity Trend
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Analyses vs elevated risk indicators
                  </p>
                </div>
                <ActivityTrendChart data={metrics.activityTrend} />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033] lg:col-span-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Transaction Volume
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      Observed daily ETH volume
                    </p>
                  </div>
                  <BarChart3 className="h-4 w-4 text-[#14B8A6]" />
                </div>
                <VolumeBarChart data={metrics.volumeByDay} />
              </div>
            </div>

            {/* Recent Suspicious Wallets Section */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449]">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-2 text-[#EF4444]">
                    <ShieldAlert className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Recent High-Attention &amp; Suspicious Wallets
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      Addresses classified as High or Critical risk requiring priority review
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWatchlistModalTarget({})}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5 text-[#14B8A6]" />
                    Add to Watchlist
                  </button>
                  <Link
                    to="/watchlist"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    Manage Watchlist
                  </Link>
                </div>
              </div>

              {recentSuspicious.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    title="No high-risk wallets recorded yet"
                    description="High and Critical risk wallet evaluations will surface here automatically for quick triage."
                  />
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {recentSuspicious.map((item) => {
                    const net = getNetworkMeta(item.chain);
                    const watched = isWatched(item.walletAddress, item.chain);
                    return (
                      <div
                        key={item.analysisId}
                        className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 transition hover:border-slate-300 dark:border-[#263449] dark:bg-[#111827] dark:hover:border-slate-600 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                              {shortenAddress(item.walletAddress, 10, 6)}
                            </span>
                            <CopyButton
                              value={item.walletAddress}
                              label="Copy wallet address"
                              toastMessage="Wallet address copied"
                            />
                            <RiskBadge category={item.riskCategory} score={item.riskScore} />
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                            {net.name} · {item.totalTransactions} txs · {formatDateTime(item.analyzedAt)}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleWatchlist(item)}
                            title={watched ? 'Remove from watchlist' : 'Save to watchlist'}
                            className={`rounded-lg border p-1.5 transition ${
                              watched
                                ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]'
                                : 'border-slate-200 bg-white text-slate-500 hover:text-slate-900 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
                            }`}
                          >
                            {watched ? (
                              <BookmarkCheck className="h-3.5 w-3.5" />
                            ) : (
                              <Bookmark className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/results/${item.analysisId}`)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/25 dark:text-[#38BDF8]"
                          >
                            Investigate
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Recent Wallet Analyses Table */}
            <div className="rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-5 dark:border-[#263449] sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Recent Wallet Analyses
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                    Inspect recent risk assessments or start a new wallet scan
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setPage(1);
                      }}
                      aria-label="Filter recent analyses by wallet address"
                      placeholder="Filter wallet address..."
                      className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
                    />
                  </div>

                  <select
                    value={riskFilter}
                    onChange={(e) => {
                      setRiskFilter(e.target.value as 'All' | RiskCategory);
                      setPage(1);
                    }}
                    aria-label="Filter by risk level"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
                  >
                    <option value="All">All Risk Levels</option>
                    <option value="Low">Low Risk</option>
                    <option value="Medium">Medium Risk</option>
                    <option value="High">High Risk</option>
                    <option value="Critical">Critical Risk</option>
                  </select>

                  <Link
                    to="/analyze"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                  >
                    New Analysis
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {paginated.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title="No matching analyses"
                    description="Adjust your search filter or run a new wallet analysis."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                      <tr>
                        <th className="px-4 py-3">Wallet Address</th>
                        <th className="px-4 py-3">Blockchain</th>
                        <th className="px-4 py-3">Risk Score</th>
                        <th className="px-4 py-3">Risk Level</th>
                        <th className="px-4 py-3">Analysis Date</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                      {paginated.map((row) => {
                        const net = getNetworkMeta(row.chain);
                        const watched = isWatched(row.walletAddress, row.chain);
                        return (
                          <tr
                            key={row.analysisId}
                            className="transition-colors hover:bg-slate-50 dark:hover:bg-[#111827]/50"
                          >
                            <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-[#F8FAFC]">
                              <div className="flex items-center gap-2">
                                <span>{shortenAddress(row.walletAddress, 8, 6)}</span>
                                <CopyButton
                                  value={row.walletAddress}
                                  label="Copy wallet address"
                                  toastMessage="Wallet address copied"
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                              {net.name}
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                              {row.riskScore} / 100
                            </td>
                            <td className="px-4 py-3">
                              <RiskBadge category={row.riskCategory} />
                            </td>
                            <td className="px-4 py-3 text-slate-600 dark:text-[#94A3B8]">
                              {formatDateTime(row.analyzedAt)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleWatchlist(row)}
                                  title={watched ? 'Remove from watchlist' : 'Add to watchlist'}
                                  className={`rounded-lg border p-1.5 transition ${
                                    watched
                                      ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]'
                                      : 'border-slate-200 bg-slate-50 text-slate-500 hover:text-slate-900 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]'
                                  }`}
                                >
                                  {watched ? (
                                    <BookmarkCheck className="h-3.5 w-3.5" />
                                  ) : (
                                    <Bookmark className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => navigate(`/results/${row.analysisId}`)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  View Details
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <Pagination
                currentPage={page}
                totalItems={filtered.length}
                pageSize={pageSize}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </div>

      <AddToWatchlistModal
        open={Boolean(watchlistModalTarget)}
        onClose={() => setWatchlistModalTarget(null)}
        initialAddress={watchlistModalTarget?.address}
        initialChain={watchlistModalTarget?.chain}
      />

      <ConfirmationModal
        open={Boolean(removeWatchlistTarget)}
        title="Remove Wallet from Watchlist"
        description={
          removeWatchlistTarget
            ? `Remove ${
                removeWatchlistTarget.label || shortenAddress(removeWatchlistTarget.walletAddress)
              } from your personal watchlist? Historical analysis records will NOT be deleted.`
            : ''
        }
        confirmLabel="Remove Wallet"
        variant="danger"
        onConfirm={handleConfirmRemoveWatchlist}
        onCancel={() => setRemoveWatchlistTarget(null)}
      />
    </DashboardLayout>
  );
}
