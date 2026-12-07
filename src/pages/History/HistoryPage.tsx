import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Calendar, Eye, Plus, Search, Trash2, UserCheck } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { RiskBadge } from '@/components/common/RiskBadge';
import { Pagination } from '@/components/common/Pagination';
import { DemoBanner } from '@/components/common/DemoBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { CopyButton } from '@/components/common/CopyButton';
import { TableSkeleton } from '@/components/common/Skeleton';
import { useSettings } from '@/context/SettingsContext';
import { deleteAnalysisRecord, getAnalysisHistory } from '@/services/walletService';
import { AnalysisHistoryItem, RiskCategory } from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import { toast } from 'sonner';

export function HistoryPage() {
  const { useDemoMode, setUseDemoMode, settings } = useSettings();
  const [items, setItems] = useState<AnalysisHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskCategory>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<AnalysisHistoryItem | null>(null);
  const pageSize = 8;
  const navigate = useNavigate();

  const loadHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAnalysisHistory({
        useDemoMode,
        thresholds: settings.riskThresholds,
      });
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analysis history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useDemoMode, settings.riskThresholds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (riskFilter !== 'All' && item.riskCategory !== riskFilter) return false;
      if (q && !item.walletAddress.toLowerCase().includes(q)) return false;

      const itemDate = new Date(item.analyzedAt).getTime();
      if (dateFrom) {
        const fromMs = new Date(`${dateFrom}T00:00:00Z`).getTime();
        if (itemDate < fromMs) return false;
      }
      if (dateTo) {
        const toMs = new Date(`${dateTo}T23:59:59Z`).getTime();
        if (itemDate > toMs) return false;
      }
      return true;
    });
  }, [items, search, riskFilter, dateFrom, dateTo]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteAnalysisRecord(deleteTarget.analysisId, { useDemoMode });
      setItems((prev) => prev.filter((x) => x.analysisId !== deleteTarget.analysisId));
      toast.success('Analysis record removed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete record');
    } finally {
      setDeleteTarget(null);
    }
  };

  return (
    <DashboardLayout
      title="Analysis History"
      subtitle="Review, filter, and manage previously evaluated blockchain wallet addresses"
    >
      <div className="space-y-6">
        {useDemoMode && (
          <DemoBanner text="DEMO DATA — History records shown below are stored locally / illustrative until backend persistence is connected." />
        )}

        {/* Filters */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033] md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by wallet address..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={riskFilter}
              onChange={(e) => {
                setRiskFilter(e.target.value as 'All' | RiskCategory);
                setPage(1);
              }}
              aria-label="Filter by risk category"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="All">All Categories</option>
              <option value="Low">Low Risk</option>
              <option value="Medium">Medium Risk</option>
              <option value="High">High Risk</option>
              <option value="Critical">Critical Risk</option>
            </select>
          </div>

          <div className="relative md:col-span-2">
            <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="From date"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-2 text-xs text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            />
          </div>

          <div className="relative md:col-span-2">
            <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="To date"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-2 text-xs text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            />
          </div>

          <div className="flex justify-end md:col-span-2">
            <Link
              to="/analyze"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8] px-3 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              <Plus className="h-3.5 w-3.5" />
              New Analysis
            </Link>
          </div>
        </div>

        {/* Table */}
        {error ? (
          <ErrorState
            message={error}
            onRetry={loadHistory}
            onUseDemo={() => setUseDemoMode(true)}
          />
        ) : loading ? (
          <TableSkeleton rows={6} />
        ) : paginated.length === 0 ? (
          <EmptyState
            title="No analysis records match your filters"
            description="Clear your date or risk category filters, or run a new wallet analysis."
            action={
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setRiskFilter('All');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
              >
                Reset Filters
              </button>
            }
          />
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                  <tr>
                    <th className="px-4 py-3">Wallet Address</th>
                    <th className="px-4 py-3">Blockchain</th>
                    <th className="px-4 py-3">Risk Score</th>
                    <th className="px-4 py-3">Risk Category</th>
                    <th className="px-4 py-3">Date Analyzed</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                  {paginated.map((row) => {
                    const net = getNetworkMeta(row.chain);
                    return (
                      <tr
                        key={row.analysisId}
                        className="transition-colors hover:bg-slate-50 dark:hover:bg-[#111827]/50"
                      >
                        <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-[#F8FAFC]">
                          <div className="flex items-center gap-1.5">
                            <span>{shortenAddress(row.walletAddress, 10, 8)}</span>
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
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => navigate(`/results/${row.analysisId}`)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View Report
                            </button>
                            <Link
                              to={`/intelligence-profile?address=${encodeURIComponent(row.walletAddress)}&chain=${row.chain}&autorun=1`}
                              title="Open Wallet Intelligence Profile"
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-[#14B8A6] hover:text-[#14B8A6] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              Profile
                            </Link>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row)}
                              title="Delete record"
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

            <Pagination
              currentPage={page}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Delete Analysis Record"
        description={`Remove the analysis entry for ${
          deleteTarget ? shortenAddress(deleteTarget.walletAddress) : ''
        } from your history?`}
        confirmLabel="Delete Record"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </DashboardLayout>
  );
}
