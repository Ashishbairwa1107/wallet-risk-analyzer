import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Calendar, Eye, Filter, History, Plus, Search, Trash2, UserCheck, X } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { RiskBadge } from '@/components/common/RiskBadge';
import { ModuleHeader } from '@/components/common/ModuleHeader';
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

type HistoryRiskFilter = 'All' | RiskCategory | 'HighCritical';

const RISK_FILTER_LABELS: Record<HistoryRiskFilter, string> = {
  All: 'All Categories',
  Low: 'Low Risk',
  Medium: 'Medium Risk',
  HighCritical: 'High & Critical Risk',
  High: 'High Risk Only',
  Critical: 'Critical Risk Only',
};

function parseRiskParam(raw: string | null): { filter: HistoryRiskFilter; valid: boolean } {
  if (!raw) return { filter: 'All', valid: true };
  switch (raw.trim().toLowerCase()) {
    case 'all':
      return { filter: 'All', valid: true };
    case 'low':
      return { filter: 'Low', valid: true };
    case 'medium':
      return { filter: 'Medium', valid: true };
    case 'high':
      return { filter: 'HighCritical', valid: true };
    case 'high-only':
      return { filter: 'High', valid: true };
    case 'critical':
      return { filter: 'Critical', valid: true };
    default:
      return { filter: 'All', valid: false };
  }
}

function riskFilterToParam(filter: HistoryRiskFilter): string | null {
  switch (filter) {
    case 'Low':
      return 'low';
    case 'Medium':
      return 'medium';
    case 'HighCritical':
      return 'high';
    case 'High':
      return 'high-only';
    case 'Critical':
      return 'critical';
    default:
      return null;
  }
}

export function HistoryPage() {
  const { useDemoMode, setUseDemoMode, settings } = useSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<AnalysisHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const initialRisk = parseRiskParam(searchParams.get('risk')).filter;
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [riskFilter, setRiskFilter] = useState<HistoryRiskFilter>(initialRisk);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState<AnalysisHistoryItem | null>(null);
  const pageSize = 8;
  const navigate = useNavigate();

  useEffect(() => {
    const rawRisk = searchParams.get('risk');
    const parsed = parseRiskParam(rawRisk);
    setRiskFilter(parsed.filter);
    setSearch(searchParams.get('search') ?? '');
    setPage(1);

    if (rawRisk !== null && !parsed.valid) {
      const next = new URLSearchParams(searchParams);
      next.delete('risk');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const updateRiskFilter = (nextFilter: HistoryRiskFilter) => {
    setRiskFilter(nextFilter);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    const paramVal = riskFilterToParam(nextFilter);
    if (paramVal) {
      next.set('risk', paramVal);
    } else {
      next.delete('risk');
    }
    setSearchParams(next);
  };

  const resetAllFilters = () => {
    setSearch('');
    setRiskFilter('All');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    const next = new URLSearchParams(searchParams);
    next.delete('risk');
    next.delete('search');
    setSearchParams(next);
  };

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
      if (riskFilter === 'HighCritical') {
        if (item.riskCategory !== 'High' && item.riskCategory !== 'Critical') return false;
      } else if (riskFilter !== 'All' && item.riskCategory !== riskFilter) {
        return false;
      }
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
        <ModuleHeader
          icon={History}
          badge="Analysis History"
          title="Evaluated Wallet Records & Audit Trail"
          description="Review, filter by date or risk tier, and reopen previously evaluated blockchain wallet assessments."
          accent="blue"
        />

        {useDemoMode && (
          <DemoBanner text="DEMO DATA — History records shown below are stored locally / illustrative until backend persistence is connected." />
        )}

        {/* Filters */}
        <div className="wra-card grid grid-cols-1 gap-3 p-4 md:grid-cols-12">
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
              onChange={(e) => updateRiskFilter(e.target.value as HistoryRiskFilter)}
              aria-label="Filter by risk category"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="All">All Categories</option>
              <option value="Low">Low Risk</option>
              <option value="Medium">Medium Risk</option>
              <option value="HighCritical">High &amp; Critical Risk</option>
              <option value="High">High Risk Only</option>
              <option value="Critical">Critical Risk Only</option>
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

        {riskFilter !== 'All' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/80 bg-blue-50/70 px-4 py-2.5 text-xs dark:border-sky-500/30 dark:bg-sky-500/10">
            <div className="flex items-center gap-2 font-medium text-blue-800 dark:text-sky-200">
              <Filter className="h-3.5 w-3.5" />
              <span>
                Active Risk Filter: <strong>{RISK_FILTER_LABELS[riskFilter]}</strong> ({filtered.length}{' '}
                {filtered.length === 1 ? 'record' : 'records'})
              </span>
            </div>
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-50 dark:border-sky-500/30 dark:bg-[#0D1526] dark:text-sky-300"
            >
              <X className="h-3 w-3" />
              Clear Filter
            </button>
          </div>
        )}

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
                onClick={resetAllFilters}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
              >
                Reset Filters
              </button>
            }
          />
        ) : (
          <div className="wra-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="wra-table-head">
                  <tr>
                    <th className="px-4 py-3.5">Wallet Address</th>
                    <th className="px-4 py-3.5">Blockchain</th>
                    <th className="px-4 py-3.5">Risk Score</th>
                    <th className="px-4 py-3.5">Risk Category</th>
                    <th className="px-4 py-3.5">Date Analyzed</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
                  {paginated.map((row) => {
                    const net = getNetworkMeta(row.chain);
                    return (
                      <tr key={row.analysisId} className="wra-table-row">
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
