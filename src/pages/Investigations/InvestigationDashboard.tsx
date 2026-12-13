import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Plus, RefreshCw, Search } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { InvestigationStats } from '@/components/investigations/InvestigationStats';
import { InvestigationTable } from '@/components/investigations/InvestigationTable';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Pagination } from '@/components/common/Pagination';
import { Skeleton, TableSkeleton } from '@/components/common/Skeleton';
import { useSettings } from '@/context/SettingsContext';
import { useAuth } from '@/context/AuthContext';
import { listInvestigationCases } from '@/services/investigationService';
import {
  CasePriority,
  CaseStatus,
  InvestigationListItem,
  InvestigationStats as InvestigationStatsData,
} from '@/types/investigation';

const STATUS_OPTIONS: Array<'All' | CaseStatus> = [
  'All',
  'Open',
  'In Progress',
  'Under Review',
  'Closed',
  'Archived',
];

const PRIORITY_OPTIONS: Array<'All' | CasePriority> = [
  'All',
  'Low',
  'Medium',
  'High',
  'Critical',
];

const EMPTY_STATS: InvestigationStatsData = {
  totalCases: 0,
  openCases: 0,
  inProgressCases: 0,
  underReviewCases: 0,
  closedCases: 0,
  archivedCases: 0,
  highPriorityCases: 0,
};

export function InvestigationDashboard() {
  const { useDemoMode, setUseDemoMode } = useSettings();
  const { isAuthenticated } = useAuth();

  const [items, setItems] = useState<InvestigationListItem[]>([]);
  const [stats, setStats] = useState<InvestigationStatsData>(EMPTY_STATS);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 10;

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | CaseStatus>('All');
  const [priorityFilter, setPriorityFilter] = useState<'All' | CasePriority>('All');
  const [sortOption, setSortOption] = useState<'updatedAt:desc' | 'createdAt:desc' | 'createdAt:asc' | 'updatedAt:asc'>('updatedAt:desc');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadCases = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sortBy, order] = sortOption.split(':') as ['createdAt' | 'updatedAt', 'asc' | 'desc'];
      const res = await listInvestigationCases(
        {
          search: debouncedSearch || undefined,
          status: statusFilter !== 'All' ? statusFilter : undefined,
          priority: priorityFilter !== 'All' ? priorityFilter : undefined,
          sortBy,
          order,
          page,
          limit,
        },
        { useDemoMode }
      );
      setItems(res.items || []);
      setStats(res.stats || EMPTY_STATS);
      setTotal(res.total || 0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load investigation cases from MongoDB.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCases();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, statusFilter, priorityFilter, sortOption, page, useDemoMode, isAuthenticated]);

  const hasFilters =
    Boolean(debouncedSearch) || statusFilter !== 'All' || priorityFilter !== 'All';

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('All');
    setPriorityFilter('All');
    setSortOption('updatedAt:desc');
    setPage(1);
  };

  return (
    <DashboardLayout
      title="Investigation Cases"
      subtitle="Manage blockchain investigation workspaces, linked wallets, evidence, and PDF reports"
    >
      <div className="space-y-6">
        {/* Header Bar */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033] sm:flex-row sm:items-center">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Centralized Case Management
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              Organize suspicious wallets, transaction references, fund-flow traces, relationship findings, and notes in MongoDB.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {useDemoMode && (
              <button
                type="button"
                onClick={() => setUseDemoMode(false)}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
              >
                Switch to API Mode
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadCases()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1e293b]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
            <Link
              to="/investigations/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
            >
              <Plus className="h-4 w-4" />
              Create New Case
            </Link>
          </div>
        </div>

        {/* Overview Stats Cards */}
        {loading && items.length === 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-28 rounded-xl" />
            ))}
          </div>
        ) : (
          <InvestigationStats stats={stats} />
        )}

        {/* Filter & Search Toolbar */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033] lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              aria-label="Search cases by case ID, title, or wallet address"
              placeholder="Search by Case ID (e.g. WRA-2026-0001), title, or 0x wallet..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'All' | CaseStatus);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All Statuses' : s}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as 'All' | CasePriority);
                setPage(1);
              }}
              aria-label="Filter by priority"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p === 'All' ? 'All Priorities' : `${p} Priority`}
                </option>
              ))}
            </select>

            <select
              value={sortOption}
              onChange={(e) => {
                setSortOption(
                  e.target.value as
                    | 'updatedAt:desc'
                    | 'createdAt:desc'
                    | 'createdAt:asc'
                    | 'updatedAt:asc'
                );
                setPage(1);
              }}
              aria-label="Sort cases"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="updatedAt:desc">Last Updated (Newest)</option>
              <option value="updatedAt:asc">Last Updated (Oldest)</option>
              <option value="createdAt:desc">Created Date (Newest)</option>
              <option value="createdAt:asc">Created Date (Oldest)</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-[#263449] dark:text-slate-300 dark:hover:bg-[#111827]"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Cases List */}
        {error ? (
          <ErrorState
            title="Unable to Load Investigation Cases"
            message={error}
            onRetry={() => void loadCases()}
          />
        ) : loading ? (
          <TableSkeleton rows={5} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Briefcase className="h-5 w-5" />}
            title={hasFilters ? 'No Matching Investigation Cases' : 'No Investigation Cases Yet'}
            description={
              hasFilters
                ? 'No persisted cases match your current search or filter criteria.'
                : 'Create your first investigation case to organize suspicious wallets, transaction evidence, fund-flow traces, relationship analyses, and investigation notes.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                >
                  Clear Filters
                </button>
              ) : (
                <Link
                  to="/investigations/new"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                >
                  <Plus className="h-4 w-4" />
                  Create New Case
                </Link>
              )
            }
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
            <InvestigationTable items={items} />
            <Pagination
              currentPage={page}
              totalItems={total}
              pageSize={limit}
              onPageChange={setPage}
            />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
