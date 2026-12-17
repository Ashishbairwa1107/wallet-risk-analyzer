import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import {
  ArrowLeftRight,
  ArrowRight,
  Briefcase,
  Filter,
  History,
  Lock,
  RefreshCw,
  Search,
  SearchX,
  Wallet,
  X,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { Pagination } from '@/components/common/Pagination';
import { ErrorState } from '@/components/common/ErrorState';
import { Skeleton } from '@/components/common/Skeleton';
import { SearchResultItem } from '@/components/search/SearchResultItem';
import { ApiError } from '@/services/api';
import { searchGlobal } from '@/services/searchService';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { GlobalSearchResponse, GlobalSearchType } from '@/types/search';
import { BlockchainNetworkId, RiskCategory } from '@/types/wallet';

const CATEGORY_TABS: Array<{
  id: GlobalSearchType;
  label: string;
  countKey: keyof GlobalSearchResponse['counts'];
  icon: typeof Search;
  badgeClass: string;
}> = [
  {
    id: 'all',
    label: 'All',
    countKey: 'all',
    icon: Search,
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  {
    id: 'wallet',
    label: 'Wallets',
    countKey: 'wallets',
    icon: Wallet,
    badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-sky-300',
  },
  {
    id: 'transaction',
    label: 'Transactions',
    countKey: 'transactions',
    icon: ArrowLeftRight,
    badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
  },
  {
    id: 'case',
    label: 'Cases',
    countKey: 'cases',
    icon: Briefcase,
    badgeClass: 'bg-pink-500/15 text-pink-700 dark:text-pink-300',
  },
  {
    id: 'analysis',
    label: 'Analyses',
    countKey: 'analyses',
    icon: History,
    badgeClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
  },
];

function parseTypeParam(raw: string | null): GlobalSearchType {
  switch ((raw || '').trim().toLowerCase()) {
    case 'wallet':
    case 'transaction':
    case 'case':
    case 'analysis':
      return raw!.trim().toLowerCase() as GlobalSearchType;
    default:
      return 'all';
  }
}

export function SearchResultsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();
  const { useDemoMode, setUseDemoMode } = useSettings();

  const urlQuery = searchParams.get('q') ?? '';
  const activeType = parseTypeParam(searchParams.get('type'));
  const urlPage = Math.max(Number.parseInt(searchParams.get('page') ?? '1', 10) || 1, 1);
  const urlChain = (searchParams.get('chain') ?? 'all') as BlockchainNetworkId | 'all';
  const urlRisk = (searchParams.get('risk') ?? 'all') as RiskCategory | 'all';
  const urlStatus = searchParams.get('status') ?? 'all';

  const [inputValue, setInputValue] = useState(urlQuery);
  const [data, setData] = useState<GlobalSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [isDemoBlocked, setIsDemoBlocked] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const pageSize = activeType === 'all' ? 5 : 15;

  useEffect(() => {
    setInputValue(urlQuery);
  }, [urlQuery]);

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, value] of Object.entries(updates)) {
        if (!value || value === 'all' || (key === 'page' && value === '1')) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      setSearchParams(next);
    },
    [searchParams, setSearchParams]
  );

  useEffect(() => {
    const trimmed = urlQuery.trim();
    if (trimmed.length < 2) {
      setData(null);
      setLoading(false);
      setError(null);
      setUnauthorized(false);
      setIsDemoBlocked(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    setLoading(true);
    setError(null);
    setUnauthorized(false);
    setIsDemoBlocked(false);

    searchGlobal(
      {
        q: trimmed,
        type: activeType,
        page: activeType === 'all' ? 1 : urlPage,
        limit: pageSize,
        chain: urlChain,
        riskCategory: urlRisk,
        status: urlStatus,
      },
      {
        useDemoMode,
        signal: controller.signal,
      }
    )
      .then((res) => {
        if (cancelled) return;
        setData(res);
      })
      .catch((err: unknown) => {
        if (cancelled || axios.isCancel(err)) return;
        if (err instanceof Error && err.name === 'CanceledError') return;

        setData(null);
        if (err instanceof ApiError && err.status === 401) {
          setUnauthorized(true);
          setError(err.message);
          return;
        }
        if (err instanceof ApiError && err.isNotConfigured) {
          setIsDemoBlocked(useDemoMode);
        }
        setError(
          err instanceof Error ? err.message : 'Unable to fetch search results. Please retry.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    urlQuery,
    activeType,
    urlPage,
    urlChain,
    urlRisk,
    urlStatus,
    pageSize,
    useDemoMode,
    isAuthenticated,
    reloadNonce,
  ]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputValue.trim();
    updateParams({
      q: trimmed || null,
      page: '1',
    });
  };

  const handleTabChange = (nextType: GlobalSearchType) => {
    updateParams({
      type: nextType === 'all' ? null : nextType,
      status: null,
      page: '1',
    });
  };

  const trimmedQuery = urlQuery.trim();
  const counts = data?.counts ?? {
    all: 0,
    wallets: 0,
    transactions: 0,
    cases: 0,
    analyses: 0,
  };

  const hasResults =
    Boolean(data) &&
    ((data?.results.wallets.length ?? 0) > 0 ||
      (data?.results.transactions.length ?? 0) > 0 ||
      (data?.results.cases.length ?? 0) > 0 ||
      (data?.results.analyses.length ?? 0) > 0);

  return (
    <DashboardLayout
      title="Global Search"
      subtitle="Search across your wallet addresses, transaction hashes, investigation cases, and saved analyses"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={Search}
          badge="Global Search"
          title={
            trimmedQuery.length >= 2
              ? `Search results for "${trimmedQuery}"`
              : 'Search Workspace Intelligence'
          }
          description="Locate wallet addresses, transaction hashes, investigation cases, and historical risk analyses from one unified search index."
          accent="amber"
          actions={
            useDemoMode ? (
              <button
                type="button"
                onClick={() => {
                  setUseDemoMode(false);
                  setReloadNonce((n) => n + 1);
                }}
                className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/25 dark:text-amber-300"
              >
                Switch to API Mode
              </button>
            ) : undefined
          }
        />

        {/* Search Input + Filters Card */}
        <div className="wra-card p-4 sm:p-5">
          <form onSubmit={handleSubmitSearch} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                aria-label="Search query"
                placeholder="Search wallets, transactions, cases..."
                className="wra-input py-2.5 pl-10 pr-9 text-xs"
              />
              {inputValue && (
                <button
                  type="button"
                  onClick={() => {
                    setInputValue('');
                    updateParams({ q: null, page: '1' });
                  }}
                  aria-label="Clear search query"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A2640]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button type="submit" className="wra-btn-primary shrink-0 px-5">
              <Search className="h-3.5 w-3.5" />
              Search
            </button>
          </form>

          {/* Category Tabs */}
          <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
            {CATEGORY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeType === tab.id;
              const count = counts[tab.countKey];
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-amber-400 bg-amber-400/20 text-slate-900 shadow-sm dark:border-amber-400/60 dark:bg-amber-400/15 dark:text-amber-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300 dark:hover:bg-[#192642]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  {trimmedQuery.length >= 2 && data && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${tab.badgeClass}`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Contextual Filters */}
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Filter className="h-3 w-3" />
              Filters
            </span>

            <select
              aria-label="Filter by blockchain network"
              value={urlChain}
              onChange={(e) => updateParams({ chain: e.target.value, page: '1' })}
              className="wra-select py-1.5 text-xs"
            >
              <option value="all">All Networks</option>
              <option value="ethereum">Ethereum</option>
              <option value="polygon">Polygon</option>
              <option value="arbitrum">Arbitrum</option>
              <option value="bsc">BNB Smart Chain</option>
            </select>

            {(activeType === 'all' || activeType === 'wallet' || activeType === 'analysis') && (
              <select
                aria-label="Filter by risk category"
                value={urlRisk}
                onChange={(e) => updateParams({ risk: e.target.value, page: '1' })}
                className="wra-select py-1.5 text-xs"
              >
                <option value="all">All Risk Categories</option>
                <option value="Low">Low Risk</option>
                <option value="Medium">Medium Risk</option>
                <option value="High">High Risk</option>
                <option value="Critical">Critical Risk</option>
              </select>
            )}

            {activeType === 'case' && (
              <select
                aria-label="Filter by case status"
                value={urlStatus}
                onChange={(e) => updateParams({ status: e.target.value, page: '1' })}
                className="wra-select py-1.5 text-xs"
              >
                <option value="all">All Case Statuses</option>
                <option value="Open">Open</option>
                <option value="In Progress">In Progress</option>
                <option value="Under Review">Under Review</option>
                <option value="Closed">Closed</option>
                <option value="Archived">Archived</option>
              </select>
            )}

            {activeType === 'transaction' && (
              <select
                aria-label="Filter by transaction status"
                value={urlStatus}
                onChange={(e) => updateParams({ status: e.target.value, page: '1' })}
                className="wra-select py-1.5 text-xs"
              >
                <option value="all">All Tx Statuses</option>
                <option value="confirmed">Confirmed</option>
                <option value="failed">Failed</option>
                <option value="unavailable">Reference Only</option>
              </select>
            )}

            {(urlChain !== 'all' || urlRisk !== 'all' || urlStatus !== 'all') && (
              <button
                type="button"
                onClick={() =>
                  updateParams({ chain: null, risk: null, status: null, page: '1' })
                }
                className="text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>

        {/* Initial State */}
        {trimmedQuery.length < 2 && (
          <div className="wra-card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300">
              <Search className="h-6 w-6" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Search wallets, transactions, cases and analyses.
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              Enter at least 2 characters above (or press Ctrl+K / ⌘K anywhere in the workspace) to
              search across all your saved records.
            </p>
          </div>
        )}

        {/* Loading State */}
        {trimmedQuery.length >= 2 && loading && (
          <div className="space-y-4">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div key={idx} className="wra-card flex items-start gap-3 p-4">
                <Skeleton width={36} height={36} borderRadius="0.75rem" />
                <div className="flex-1 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <Skeleton width="42%" height={14} />
                    <Skeleton width={88} height={20} borderRadius="9999px" />
                  </div>
                  <Skeleton width="68%" height={12} />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Unauthorized State */}
        {trimmedQuery.length >= 2 && !loading && unauthorized && (
          <div className="wra-card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Lock className="h-6 w-6" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Authentication Required
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              {error ?? 'Please sign in to search your saved wallets, transactions, cases, and analyses.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="wra-btn-primary mt-4"
            >
              Go to Sign In
            </button>
          </div>
        )}

        {/* Error State */}
        {trimmedQuery.length >= 2 && !loading && !unauthorized && error && (
          <div className="space-y-3">
            <ErrorState
              title="Search Request Failed"
              message={error}
              onRetry={
                isDemoBlocked
                  ? () => {
                      setUseDemoMode(false);
                      setReloadNonce((n) => n + 1);
                    }
                  : () => setReloadNonce((n) => n + 1)
              }
            />
            {isDemoBlocked && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setUseDemoMode(false);
                    setReloadNonce((n) => n + 1);
                  }}
                  className="wra-btn-primary"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Switch to API Mode &amp; Retry
                </button>
              </div>
            )}
          </div>
        )}

        {/* No Results State */}
        {trimmedQuery.length >= 2 && !loading && !unauthorized && !error && data && !hasResults && (
          <div className="wra-card flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-[#0D1526] dark:text-slate-400">
              <SearchX className="h-6 w-6" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              No matching records found.
            </h2>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
              No records matched &ldquo;{trimmedQuery}&rdquo; with the current category or filters.
            </p>
          </div>
        )}

        {/* Results Found State */}
        {trimmedQuery.length >= 2 && !loading && !unauthorized && !error && data && hasResults && (
          <div className="space-y-6">
            {data.results.wallets.length > 0 && (
              <section className="wra-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/80 px-5 py-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                  <div className="flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                      Wallet Addresses ({counts.wallets})
                    </h2>
                  </div>
                  {activeType === 'all' && counts.wallets > data.results.wallets.length && (
                    <button
                      type="button"
                      onClick={() => handleTabChange('wallet')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                    >
                      View all {counts.wallets}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-100 p-2 dark:divide-[#1E2D47]">
                  {data.results.wallets.map((item) => (
                    <SearchResultItem
                      key={`res-wallet-${item.id}`}
                      category="wallet"
                      item={item}
                      query={trimmedQuery}
                      compact={false}
                      onSelect={(route) => navigate(route)}
                    />
                  ))}
                </div>
              </section>
            )}

            {data.results.transactions.length > 0 && (
              <section className="wra-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/80 px-5 py-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                  <div className="flex items-center gap-2">
                    <ArrowLeftRight className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                      Transaction Hashes ({counts.transactions})
                    </h2>
                  </div>
                  {activeType === 'all' && counts.transactions > data.results.transactions.length && (
                    <button
                      type="button"
                      onClick={() => handleTabChange('transaction')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                    >
                      View all {counts.transactions}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-100 p-2 dark:divide-[#1E2D47]">
                  {data.results.transactions.map((item) => (
                    <SearchResultItem
                      key={`res-tx-${item.id}`}
                      category="transaction"
                      item={item}
                      query={trimmedQuery}
                      compact={false}
                      onSelect={(route) => navigate(route)}
                    />
                  ))}
                </div>
              </section>
            )}

            {data.results.cases.length > 0 && (
              <section className="wra-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/80 px-5 py-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                  <div className="flex items-center gap-2">
                    <Briefcase className="h-4 w-4 text-pink-600 dark:text-pink-400" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                      Investigation Cases ({counts.cases})
                    </h2>
                  </div>
                  {activeType === 'all' && counts.cases > data.results.cases.length && (
                    <button
                      type="button"
                      onClick={() => handleTabChange('case')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                    >
                      View all {counts.cases}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-100 p-2 dark:divide-[#1E2D47]">
                  {data.results.cases.map((item) => (
                    <SearchResultItem
                      key={`res-case-${item.id}`}
                      category="case"
                      item={item}
                      query={trimmedQuery}
                      compact={false}
                      onSelect={(route) => navigate(route)}
                    />
                  ))}
                </div>
              </section>
            )}

            {data.results.analyses.length > 0 && (
              <section className="wra-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/80 px-5 py-3 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                      Analysis History ({counts.analyses})
                    </h2>
                  </div>
                  {activeType === 'all' && counts.analyses > data.results.analyses.length && (
                    <button
                      type="button"
                      onClick={() => handleTabChange('analysis')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
                    >
                      View all {counts.analyses}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="divide-y divide-slate-100 p-2 dark:divide-[#1E2D47]">
                  {data.results.analyses.map((item) => (
                    <SearchResultItem
                      key={`res-analysis-${item.id}`}
                      category="analysis"
                      item={item}
                      query={trimmedQuery}
                      compact={false}
                      onSelect={(route) => navigate(route)}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Pagination for individual category tabs */}
            {activeType !== 'all' && data.pagination.totalItems > pageSize && (
              <Pagination
                currentPage={data.pagination.page}
                totalItems={data.pagination.totalItems}
                pageSize={pageSize}
                onPageChange={(nextPage) => updateParams({ page: String(nextPage) })}
              />
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
