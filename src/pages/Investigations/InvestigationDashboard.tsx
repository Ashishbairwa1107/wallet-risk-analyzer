import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Briefcase, Filter, Plus, RefreshCw, Search, X } from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { InvestigationStats } from '@/components/investigations/InvestigationStats';
import { InvestigationTable } from '@/components/investigations/InvestigationTable';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { Pagination } from '@/components/common/Pagination';
import { InvestigationDashboardSkeleton, SkeletonStatCard } from '@/components/common/Skeleton';
import { useSettings } from '@/context/SettingsContext';
import { useAuth } from '@/context/AuthContext';
import { listInvestigationCases } from '@/services/investigationService';
import {
  CasePriority,
  CaseStatus,
  InvestigationListItem,
  InvestigationStats as InvestigationStatsData,
} from '@/types/investigation';

type StatusFilter = 'All' | 'Active' | CaseStatus;

const STATUS_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'All', label: 'All Statuses' },
  { value: 'Active', label: 'Active (Open & In Progress)' },
  { value: 'Open', label: 'Open' },
  { value: 'In Progress', label: 'In Progress' },
  { value: 'Under Review', label: 'Under Review' },
  { value: 'Closed', label: 'Closed' },
  { value: 'Archived', label: 'Archived' },
];

const PRIORITY_OPTIONS: Array<'All' | CasePriority> = [
  'All',
  'Low',
  'Medium',
  'High',
  'Critical',
];

function parseStatusParam(raw: string | null): { value: StatusFilter; valid: boolean } {
  if (!raw) return { value: 'All', valid: true };
  switch (raw.trim().toLowerCase()) {
    case 'all':
      return { value: 'All', valid: true };
    case 'active':
      return { value: 'Active', valid: true };
    case 'open':
      return { value: 'Open', valid: true };
    case 'in-progress':
    case 'in progress':
    case 'in_progress':
      return { value: 'In Progress', valid: true };
    case 'under-review':
    case 'under review':
    case 'under_review':
      return { value: 'Under Review', valid: true };
    case 'closed':
      return { value: 'Closed', valid: true };
    case 'archived':
      return { value: 'Archived', valid: true };
    default:
      return { value: 'All', valid: false };
  }
}

function statusFilterToParam(status: StatusFilter): string | null {
  switch (status) {
    case 'Active':
      return 'active';
    case 'Open':
      return 'open';
    case 'In Progress':
      return 'in-progress';
    case 'Under Review':
      return 'under-review';
    case 'Closed':
      return 'closed';
    case 'Archived':
      return 'archived';
    default:
      return null;
  }
}

function parsePriorityParam(raw: string | null): { value: 'All' | CasePriority; valid: boolean } {
  if (!raw) return { value: 'All', valid: true };
  switch (raw.trim().toLowerCase()) {
    case 'all':
      return { value: 'All', valid: true };
    case 'low':
      return { value: 'Low', valid: true };
    case 'medium':
      return { value: 'Medium', valid: true };
    case 'high':
      return { value: 'High', valid: true };
    case 'critical':
      return { value: 'Critical', valid: true };
    default:
      return { value: 'All', valid: false };
  }
}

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
  const [searchParams, setSearchParams] = useSearchParams();

  const [items, setItems] = useState<InvestigationListItem[]>([]);
  const [stats, setStats] = useState<InvestigationStatsData>(EMPTY_STATS);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 10;

  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(() => (searchParams.get('search') ?? '').trim());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    () => parseStatusParam(searchParams.get('status')).value
  );
  const [priorityFilter, setPriorityFilter] = useState<'All' | CasePriority>(
    () => parsePriorityParam(searchParams.get('priority')).value
  );
  const [sortOption, setSortOption] = useState<'updatedAt:desc' | 'createdAt:desc' | 'createdAt:asc' | 'updatedAt:asc'>('updatedAt:desc');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const rawStatus = searchParams.get('status');
    const rawPriority = searchParams.get('priority');
    const statusParsed = parseStatusParam(rawStatus);
    const priorityParsed = parsePriorityParam(rawPriority);

    setStatusFilter(statusParsed.value);
    setPriorityFilter(priorityParsed.value);
    setPage(1);

    if (
      (rawStatus !== null && !statusParsed.valid) ||
      (rawPriority !== null && !priorityParsed.valid)
    ) {
      const next = new URLSearchParams(searchParams);
      if (rawStatus !== null && !statusParsed.valid) next.delete('status');
      if (rawPriority !== null && !priorityParsed.valid) next.delete('priority');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const updateStatusFilter = (nextStatus: StatusFilter) => {
    setStatusFilter(nextStatus);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    const paramVal = statusFilterToParam(nextStatus);
    if (paramVal) next.set('status', paramVal);
    else next.delete('status');
    setSearchParams(next);
  };

  const updatePriorityFilter = (nextPriority: 'All' | CasePriority) => {
    setPriorityFilter(nextPriority);
    setPage(1);
    const next = new URLSearchParams(searchParams);
    if (nextPriority === 'All') next.delete('priority');
    else next.set('priority', nextPriority.toLowerCase());
    setSearchParams(next);
  };

  const loadCases = async () => {
    setLoading(true);
    setError(null);
    try {
      const [sortBy, order] = sortOption.split(':') as ['createdAt' | 'updatedAt', 'asc' | 'desc'];
      if (statusFilter === 'Active') {
        const [openRes, inProgressRes] = await Promise.all([
          listInvestigationCases(
            {
              search: debouncedSearch || undefined,
              status: 'Open',
              priority: priorityFilter !== 'All' ? priorityFilter : undefined,
              sortBy,
              order,
              page: 1,
              limit: 100,
            },
            { useDemoMode }
          ),
          listInvestigationCases(
            {
              search: debouncedSearch || undefined,
              status: 'In Progress',
              priority: priorityFilter !== 'All' ? priorityFilter : undefined,
              sortBy,
              order,
              page: 1,
              limit: 100,
            },
            { useDemoMode }
          ),
        ]);
        const combined = [...(openRes.items || []), ...(inProgressRes.items || [])].sort(
          (a, b) => {
            const diff =
              new Date(a[sortBy]).getTime() - new Date(b[sortBy]).getTime();
            return order === 'asc' ? diff : -diff;
          }
        );
        const start = (page - 1) * limit;
        setItems(combined.slice(start, start + limit));
        setStats(openRes.stats || inProgressRes.stats || EMPTY_STATS);
        setTotal(combined.length);
      } else {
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
      }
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
    const next = new URLSearchParams(searchParams);
    next.delete('status');
    next.delete('priority');
    next.delete('search');
    setSearchParams(next);
  };

  return (
    <DashboardLayout
      title="Investigation Cases"
      subtitle="Manage blockchain investigation workspaces, linked wallets, evidence, and PDF reports"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={Briefcase}
          badge="Case Management"
          title="Centralized Blockchain Investigation Workspaces"
          description="Organize suspicious wallets, transaction references, fund-flow traces, relationship findings, and notes in MongoDB."
          accent="pink"
          actions={
            <>
              {useDemoMode && (
                <button
                  type="button"
                  onClick={() => setUseDemoMode(false)}
                  className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-3 py-2 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
                >
                  Switch to API Mode
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadCases()}
                className="wra-btn-secondary"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </button>
              <Link to="/investigations/new" className="wra-btn-primary">
                <Plus className="h-4 w-4" />
                Create New Case
              </Link>
            </>
          }
        />

        {/* Overview Stats Cards */}
        {loading && items.length === 0 ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading investigation statistics"
            className="wra-skeleton-container grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6"
          >
            <span className="sr-only">Loading investigation statistics</span>
            {(['pink', 'blue', 'cyan', 'amber', 'green', 'red'] as const).map((accent) => (
              <SkeletonStatCard
                key={accent}
                accent={accent}
                variant="standard"
                showBadge={false}
              />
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
              onChange={(e) => updateStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filter by status"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => updatePriorityFilter(e.target.value as 'All' | CasePriority)}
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

        {statusFilter === 'Active' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pink-200/80 bg-pink-50/70 px-4 py-2.5 text-xs dark:border-pink-500/30 dark:bg-pink-500/10">
            <div className="flex items-center gap-2 font-medium text-pink-800 dark:text-pink-200">
              <Filter className="h-3.5 w-3.5" />
              <span>
                Showing <strong>Active Cases</strong> (Open &amp; In Progress · {total}{' '}
                {total === 1 ? 'case' : 'cases'})
              </span>
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-pink-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-pink-700 transition hover:bg-pink-50 dark:border-pink-500/30 dark:bg-[#0D1526] dark:text-pink-300"
            >
              <X className="h-3 w-3" />
              Show All Cases
            </button>
          </div>
        )}

        {/* Cases List */}
        {error ? (
          <ErrorState
            title="Unable to Load Investigation Cases"
            message={error}
            onRetry={() => void loadCases()}
          />
        ) : loading ? (
          <InvestigationDashboardSkeleton includeStats={false} />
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
