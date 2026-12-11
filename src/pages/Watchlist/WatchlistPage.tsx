import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  BookmarkPlus,
  Brain,
  Clock,
  Eye,
  LayoutGrid,
  Pencil,
  Radio,
  Search,
  SearchCheck,
  ShieldAlert,
  Sparkles,
  Table as TableIcon,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { StatCard } from '@/components/dashboard/StatCard';
import { RiskBadge } from '@/components/common/RiskBadge';
import { CopyButton } from '@/components/common/CopyButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DemoBanner } from '@/components/common/DemoBanner';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Skeleton, TableSkeleton } from '@/components/common/Skeleton';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { EditWatchlistModal } from '@/components/watchlist/EditWatchlistModal';
import { useWatchlist } from '@/context/WatchlistContext';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { isApiConfigured } from '@/services/api';
import { RiskCategory, WatchlistEntry } from '@/types/wallet';
import { formatDateShort, formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta, SUPPORTED_NETWORKS } from '@/utils/validators';
import { toast } from 'sonner';

type SortOption =
  | 'createdAt:desc'
  | 'createdAt:asc'
  | 'lastAnalyzed:desc'
  | 'riskScore:desc'
  | 'riskScore:asc';

export function WatchlistPage() {
  const { items, summary, loading, error, refreshWatchlist, removeWallet } = useWatchlist();
  const { isAuthenticated, isDemoSession } = useAuth();
  const { useDemoMode } = useSettings();
  const navigate = useNavigate();

  const effectiveDemoMode = useDemoMode || (!isAuthenticated && isDemoSession) || !isApiConfigured();

  const [search, setSearch] = useState('');
  const [chainFilter, setChainFilter] = useState<string>('all');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskCategory | 'Not Analyzed'>('All');
  const [sortOption, setSortOption] = useState<SortOption>('createdAt:desc');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<WatchlistEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WatchlistEntry | null>(null);

  useEffect(() => {
    void refreshWatchlist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const [sortField, sortDir] = sortOption.split(':') as [string, 'asc' | 'desc'];
    const dir = sortDir === 'asc' ? 1 : -1;

    return items
      .filter((item) => {
        if (chainFilter !== 'all' && item.blockchain !== chainFilter) {
          return false;
        }
        if (riskFilter !== 'All') {
          if (riskFilter === 'Not Analyzed') {
            if (item.latestAnalysis !== null) return false;
          } else if (item.latestRiskCategory !== riskFilter) {
            return false;
          }
        }
        if (q) {
          const matchesAddr = item.walletAddress.toLowerCase().includes(q);
          const matchesLabel = (item.label || '').toLowerCase().includes(q);
          if (!matchesAddr && !matchesLabel) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortField === 'riskScore') {
          if (a.latestRiskScore === null && b.latestRiskScore === null) return 0;
          if (a.latestRiskScore === null) return 1;
          if (b.latestRiskScore === null) return -1;
          return (a.latestRiskScore - b.latestRiskScore) * dir;
        }
        if (sortField === 'lastAnalyzed') {
          if (!a.lastAnalyzedAt && !b.lastAnalyzedAt) return 0;
          if (!a.lastAnalyzedAt) return 1;
          if (!b.lastAnalyzedAt) return -1;
          return (
            (new Date(a.lastAnalyzedAt).getTime() - new Date(b.lastAnalyzedAt).getTime()) * dir
          );
        }
        return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dir;
      });
  }, [items, search, chainFilter, riskFilter, sortOption]);

  const hasActiveFilters =
    search.trim().length > 0 || chainFilter !== 'all' || riskFilter !== 'All';

  const resetFilters = () => {
    setSearch('');
    setChainFilter('all');
    setRiskFilter('All');
    setSortOption('createdAt:desc');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const label = deleteTarget.label || shortenAddress(deleteTarget.walletAddress);
    try {
      await removeWallet(deleteTarget.id);
      toast.success(`Removed ${label} from watchlist`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to remove wallet from watchlist.');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <DashboardLayout
      title="Wallet Watchlist"
      subtitle="Save, organize, and manually re-analyze selected blockchain wallet addresses"
    >
      <div className="space-y-6">
        {effectiveDemoMode && (
          <DemoBanner text="DEMO MODE — Watchlist preview is running with sample in-memory entries. Connect backend API and sign in to persist wallets in MongoDB." />
        )}

        {/* Top Action & Future Monitoring Status Bar */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033] sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] dark:text-[#38BDF8]">
              <Radio className="h-3 w-3" />
              Background Monitoring – Coming Soon
            </span>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Manual watchlist management is active. Trigger wallet analyses on demand.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
          >
            <BookmarkPlus className="h-4 w-4" />
            Add to Watchlist
          </button>
        </div>

        {/* Summary Cards */}
        {loading && items.length === 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]"
              >
                <Skeleton className="h-3 w-28" />
                <Skeleton className="mt-3 h-7 w-14" />
                <Skeleton className="mt-3 h-3 w-32" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Saved Wallets"
              value={summary.totalSaved}
              subtitle="Personal watchlist entries"
              icon={Bookmark}
              accent="sky"
            />
            <StatCard
              title="High/Critical Risk"
              value={summary.highCriticalRisk}
              subtitle="Based on latest analysis"
              icon={ShieldAlert}
              accent="red"
            />
            <StatCard
              title="Not Yet Analyzed"
              value={summary.notAnalyzed}
              subtitle="Awaiting manual scan"
              icon={Clock}
              accent="amber"
            />
            <StatCard
              title="Recently Added"
              value={summary.recentlyAdded}
              subtitle="Added in last 7 days"
              icon={Sparkles}
              accent="teal"
            />
          </div>
        )}

        {/* Search, Filter & Sort Toolbar */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033] lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search watchlist by wallet address or label"
              placeholder="Search wallet address or custom label..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              value={chainFilter}
              onChange={(e) => setChainFilter(e.target.value)}
              aria-label="Filter by blockchain network"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="all">All Networks</option>
              {SUPPORTED_NETWORKS.map((net) => (
                <option key={net.id} value={net.id}>
                  {net.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={riskFilter}
              onChange={(e) =>
                setRiskFilter(e.target.value as 'All' | RiskCategory | 'Not Analyzed')
              }
              aria-label="Filter by risk category"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="All">All Risk Categories</option>
              <option value="Low">Low Risk</option>
              <option value="Medium">Medium Risk</option>
              <option value="High">High Risk</option>
              <option value="Critical">Critical Risk</option>
              <option value="Not Analyzed">Not Analyzed</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value as SortOption)}
              aria-label="Sort watchlist entries"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="createdAt:desc">Date Added (Newest)</option>
              <option value="createdAt:asc">Date Added (Oldest)</option>
              <option value="lastAnalyzed:desc">Last Analyzed (Recent)</option>
              <option value="riskScore:desc">Risk Score (Highest)</option>
              <option value="riskScore:asc">Risk Score (Lowest)</option>
            </select>
          </div>

          <div className="flex items-center justify-end gap-1 lg:col-span-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              title="Table view"
              aria-label="Table view"
              className={`rounded-lg border p-2 transition ${
                viewMode === 'table'
                  ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                  : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]'
              }`}
            >
              <TableIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              title="Card view"
              aria-label="Card view"
              className={`rounded-lg border p-2 transition ${
                viewMode === 'cards'
                  ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#0284C7] dark:text-[#38BDF8]'
                  : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main Content States */}
        {error ? (
          <ErrorState
            title="Unable to Load Watchlist"
            message={error}
            onRetry={refreshWatchlist}
          />
        ) : loading ? (
          <TableSkeleton rows={5} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No wallets saved yet."
            description="Save blockchain wallet addresses from the Analyze Wallet page, Analysis Result page, or click Add to Watchlist above to organize addresses for future manual analysis."
            action={
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                <BookmarkPlus className="h-4 w-4" />
                Add to Watchlist
              </button>
            }
          />
        ) : filteredItems.length === 0 ? (
          <EmptyState
            title="No matching watchlist entries"
            description="No saved wallets match your current search query or filter criteria."
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                >
                  Clear Filters
                </button>
              ) : undefined
            }
          />
        ) : viewMode === 'table' ? (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                  <tr>
                    <th className="px-4 py-3">Label &amp; Wallet</th>
                    <th className="px-4 py-3">Network</th>
                    <th className="px-4 py-3">Risk Score</th>
                    <th className="px-4 py-3">Risk Category</th>
                    <th className="px-4 py-3">Analyses</th>
                    <th className="px-4 py-3">Last Analyzed</th>
                    <th className="px-4 py-3">Date Added</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                  {filteredItems.map((entry) => {
                    const net = getNetworkMeta(entry.blockchain);
                    return (
                      <tr
                        key={entry.id}
                        className="transition-colors hover:bg-slate-50 dark:hover:bg-[#111827]/60"
                      >
                        <td className="px-4 py-3.5">
                          <div className="space-y-1">
                            <Link
                              to={`/watchlist/${entry.id}`}
                              className="inline-flex items-center gap-1.5 font-semibold text-slate-900 transition hover:text-[#38BDF8] dark:text-[#F8FAFC]"
                            >
                              <span>{entry.label || (entry.addressType === 'contract' ? 'Unlabeled Contract' : 'Unlabeled Wallet')}</span>
                              {entry.addressType === 'contract' && (
                                <span className="rounded border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                                  Contract
                                </span>
                              )}
                            </Link>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] text-[#0284C7] dark:text-[#38BDF8]">
                                {shortenAddress(entry.walletAddress, 8, 6)}
                              </span>
                              <CopyButton
                                value={entry.walletAddress}
                                label="Copy wallet address"
                                toastMessage="Wallet address copied"
                              />
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 text-slate-700 dark:text-slate-300">
                          {net.name}
                        </td>

                        <td className="px-4 py-3.5 font-mono font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                          {entry.latestRiskScore !== null
                            ? `${entry.latestRiskScore} / 100`
                            : '—'}
                        </td>

                        <td className="px-4 py-3.5">
                          {entry.latestRiskCategory ? (
                            <RiskBadge category={entry.latestRiskCategory} />
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                              Not Analyzed
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 font-mono text-slate-700 tabular-nums dark:text-slate-300">
                          {entry.analysisCount}
                        </td>

                        <td className="px-4 py-3.5 text-slate-600 dark:text-[#94A3B8]">
                          {entry.lastAnalyzedAt ? formatDateTime(entry.lastAnalyzedAt) : 'Never'}
                        </td>

                        <td className="px-4 py-3.5 text-slate-600 dark:text-[#94A3B8]">
                          {formatDateShort(entry.addedAt)}
                        </td>

                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              entry.status === 'Analyzed'
                                ? 'border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[#0F766E] dark:text-[#14B8A6]'
                                : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]'
                            }`}
                          >
                            {entry.status}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => navigate(`/watchlist/${entry.id}`)}
                              title="Open wallet details"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Details
                            </button>

                            {entry.latestAnalysisId && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(
                                      entry.addressType === 'contract'
                                        ? `/contracts/${entry.latestAnalysisId}`
                                        : `/results/${entry.latestAnalysisId}`
                                    )
                                  }
                                  title="Open latest analysis"
                                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-[#14B8A6] hover:text-[#14B8A6] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                                >
                                  Latest
                                </button>
                                {entry.addressType !== 'contract' && (
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/xai/${entry.latestAnalysisId}`)}
                                    title="Open Explainable AI risk explanation"
                                    className="inline-flex items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-300"
                                  >
                                    <Brain className="h-3.5 w-3.5" />
                                    Explain
                                  </button>
                                )}
                              </>
                            )}

                            <Link
                              to={
                                entry.addressType === 'contract'
                                  ? `/contracts?address=${encodeURIComponent(entry.walletAddress)}&chain=${entry.blockchain}&autorun=1`
                                  : `/analyze?address=${encodeURIComponent(entry.walletAddress)}&chain=${entry.blockchain}&autorun=1`
                              }
                              title={entry.addressType === 'contract' ? 'Analyze contract' : 'Analyze wallet'}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8]/15 px-2.5 py-1 text-xs font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/25 dark:text-[#38BDF8]"
                            >
                              <SearchCheck className="h-3.5 w-3.5" />
                              Analyze
                            </Link>

                            <button
                              type="button"
                              onClick={() => setEditTarget(entry)}
                              title="Edit label and notes"
                              aria-label="Edit label and notes"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:text-[#94A3B8]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(entry)}
                              title="Remove from watchlist"
                              aria-label="Remove from watchlist"
                              className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-500 dark:border-[#263449]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {filteredItems.map((entry) => {
              const net = getNetworkMeta(entry.blockchain);
              return (
                <div
                  key={entry.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition hover:border-slate-300 dark:border-[#263449] dark:bg-[#172033] dark:hover:border-slate-600"
                >
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/watchlist/${entry.id}`}
                            className="text-sm font-semibold text-slate-900 transition hover:text-[#38BDF8] dark:text-[#F8FAFC]"
                          >
                            {entry.label || 'Unlabeled Wallet'}
                          </Link>
                          <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                            {net.name}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <span className="font-mono text-xs text-[#0284C7] dark:text-[#38BDF8]">
                            {shortenAddress(entry.walletAddress, 10, 8)}
                          </span>
                          <CopyButton
                            value={entry.walletAddress}
                            label="Copy wallet address"
                            toastMessage="Wallet address copied"
                          />
                        </div>
                      </div>

                      {entry.latestRiskCategory ? (
                        <RiskBadge
                          category={entry.latestRiskCategory}
                          score={entry.latestRiskScore ?? undefined}
                        />
                      ) : (
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                          Not Analyzed
                        </span>
                      )}
                    </div>

                    {entry.notes && (
                      <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                        {entry.notes}
                      </p>
                    )}

                    <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827] sm:grid-cols-4">
                      <div>
                        <dt className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                          Status
                        </dt>
                        <dd className="mt-0.5 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                          {entry.status}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                          Analyses
                        </dt>
                        <dd className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                          {entry.analysisCount}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                          Last Analyzed
                        </dt>
                        <dd className="mt-0.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
                          {entry.lastAnalyzedAt ? formatDateShort(entry.lastAnalyzedAt) : 'Never'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                          Added
                        </dt>
                        <dd className="mt-0.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
                          {formatDateShort(entry.addedAt)}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-[#263449]">
                    <button
                      type="button"
                      onClick={() => navigate(`/watchlist/${entry.id}`)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Wallet Details
                    </button>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.latestAnalysisId && (
                        <>
                          <button
                            type="button"
                            onClick={() => navigate(`/results/${entry.latestAnalysisId}`)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#14B8A6] hover:text-[#14B8A6] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                          >
                            Latest Analysis
                          </button>
                          {entry.addressType !== 'contract' && (
                            <button
                              type="button"
                              onClick={() => navigate(`/xai/${entry.latestAnalysisId}`)}
                              className="inline-flex items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1.5 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-300"
                            >
                              <Brain className="h-3.5 w-3.5" />
                              Explain Risk
                            </button>
                          )}
                        </>
                      )}
                      <Link
                        to={`/analyze?address=${encodeURIComponent(entry.walletAddress)}&chain=${entry.blockchain}&autorun=1`}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8]/15 px-3 py-1.5 text-xs font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/25 dark:text-[#38BDF8]"
                      >
                        <SearchCheck className="h-3.5 w-3.5" />
                        Analyze
                      </Link>
                      <button
                        type="button"
                        onClick={() => setEditTarget(entry)}
                        title="Edit label and notes"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:text-[#94A3B8]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(entry)}
                        title="Remove from watchlist"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-500 dark:border-[#263449]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <AddToWatchlistModal open={addModalOpen} onClose={() => setAddModalOpen(false)} />

      <EditWatchlistModal entry={editTarget} onClose={() => setEditTarget(null)} />

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Remove Wallet from Watchlist"
        description={
          deleteTarget
            ? `Remove ${
                deleteTarget.label || shortenAddress(deleteTarget.walletAddress)
              } from your personal watchlist? Historical analysis records in Analysis History will NOT be deleted.`
            : ''
        }
        confirmLabel="Remove Wallet"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </DashboardLayout>
  );
}
