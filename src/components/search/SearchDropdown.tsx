import { useEffect, useRef } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Lock,
  RefreshCw,
  Search,
  SearchX,
} from 'lucide-react';
import { Skeleton } from '@/components/common/Skeleton';
import { FlattenedSearchEntry, GlobalSearchStatus } from '@/hooks/useGlobalSearch';
import { GlobalSearchResponse } from '@/types/search';
import { SearchResultItem } from './SearchResultItem';

interface SearchDropdownProps {
  isOpen: boolean;
  query: string;
  isTyping: boolean;
  status: GlobalSearchStatus;
  data: GlobalSearchResponse | null;
  error: string | null;
  isDemoBlocked: boolean;
  activeIndex: number;
  flattenedItems: FlattenedSearchEntry[];
  onHoverIndex: (index: number) => void;
  onSelectResult: (route: string) => void;
  onViewAll: () => void;
  onRetry: () => void;
  onSwitchToApiMode: () => void;
  onSignIn: () => void;
}

export function SearchDropdown({
  isOpen,
  query,
  isTyping,
  status,
  data,
  error,
  isDemoBlocked,
  activeIndex,
  flattenedItems,
  onHoverIndex,
  onSelectResult,
  onViewAll,
  onRetry,
  onSwitchToApiMode,
  onSignIn,
}: SearchDropdownProps) {
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (activeIndex >= 0 && itemRefs.current[activeIndex]) {
      itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  if (!isOpen) return null;

  const trimmed = query.trim();
  const showLoadingSkeleton = status === 'loading' || (trimmed.length >= 2 && isTyping && status === 'idle');

  const wallets = data?.results.wallets.slice(0, 5) ?? [];
  const transactions = data?.results.transactions.slice(0, 5) ?? [];
  const cases = data?.results.cases.slice(0, 5) ?? [];
  const analyses = data?.results.analyses.slice(0, 5) ?? [];

  let runningIndex = 0;

  return (
    <div
      id="global-search-listbox"
      role="listbox"
      aria-label="Global search results"
      className="absolute right-0 top-full z-50 mt-2 w-[min(92vw,560px)] overflow-hidden rounded-2xl border border-slate-200/95 bg-white shadow-2xl ring-1 ring-slate-900/5 dark:border-[#263654] dark:bg-[#131E34] dark:ring-white/5"
    >
      {/* Initial State */}
      {trimmed.length < 2 && status === 'idle' && (
        <div className="flex flex-col items-center justify-center px-5 py-7 text-center">
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/20 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300">
            <Search className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            Search wallets, transactions, cases and analyses.
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Enter at least 2 characters to search across your workspace records.
          </p>
        </div>
      )}

      {/* Loading State */}
      {showLoadingSkeleton && (
        <div className="space-y-3 p-4" aria-busy="true" aria-label="Searching records">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="flex items-start gap-3 rounded-xl border border-slate-100 p-2.5 dark:border-[#1E2D47]"
            >
              <Skeleton width={32} height={32} borderRadius="0.75rem" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton width="52%" height={13} />
                  <Skeleton width={76} height={18} borderRadius="9999px" />
                </div>
                <Skeleton width="75%" height={11} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Unauthorized State */}
      {!showLoadingSkeleton && status === 'unauthorized' && (
        <div className="flex flex-col items-center justify-center px-5 py-7 text-center">
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Lock className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            Sign in required
          </p>
          <p className="mt-1 max-w-xs text-[11px] text-slate-500 dark:text-slate-400">
            {error ?? 'Please sign in to search your saved wallets, transactions, cases, and analyses.'}
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="wra-btn-primary mt-3"
          >
            Sign In
          </button>
        </div>
      )}

      {/* Error State */}
      {!showLoadingSkeleton && status === 'error' && (
        <div className="flex flex-col items-center justify-center px-5 py-7 text-center">
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/10 text-red-600 dark:text-red-400">
            <AlertCircle className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            Unable to search right now
          </p>
          <p className="mt-1 max-w-sm text-[11px] text-slate-500 dark:text-slate-400">
            {error ?? 'An error occurred while fetching search results.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {isDemoBlocked ? (
              <button
                type="button"
                onClick={onSwitchToApiMode}
                className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/25 dark:text-amber-300"
              >
                Switch to API Mode
              </button>
            ) : (
              <button type="button" onClick={onRetry} className="wra-btn-secondary">
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {/* No Results State */}
      {!showLoadingSkeleton && status === 'empty' && (
        <div className="flex flex-col items-center justify-center px-5 py-7 text-center">
          <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400 dark:bg-[#0D1526] dark:text-slate-400">
            <SearchX className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            No matching records found.
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Try a different wallet address, transaction hash, case ID, or analysis keyword.
          </p>
        </div>
      )}

      {/* Results Found State */}
      {!showLoadingSkeleton && status === 'success' && data && (
        <>
          <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto p-2 dark:divide-[#1E2D47]">
            {wallets.length > 0 && (
              <section aria-label="Wallet Addresses" className="pb-2 pt-1 first:pt-0">
                <div className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Wallet Addresses
                  </span>
                  <span className="rounded-full bg-blue-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-blue-600 dark:text-sky-400">
                    {data.counts.wallets}
                  </span>
                </div>
                <div className="space-y-0.5">
                  {wallets.map((item) => {
                    const idx = runningIndex++;
                    return (
                      <SearchResultItem
                        key={`wallet-${item.id}`}
                        category="wallet"
                        item={item}
                        query={trimmed}
                        isActive={idx === activeIndex}
                        onHover={() => onHoverIndex(idx)}
                        onSelect={onSelectResult}
                        itemRef={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                      />
                    );
                  })}
                </div>
              </section>
            )}

            {transactions.length > 0 && (
              <section aria-label="Transaction Hashes" className="py-2 first:pt-0">
                <div className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Transaction Hashes
                  </span>
                  <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                    {data.counts.transactions}
                  </span>
                </div>
                <div className="space-y-0.5">
                  {transactions.map((item) => {
                    const idx = runningIndex++;
                    return (
                      <SearchResultItem
                        key={`tx-${item.id}`}
                        category="transaction"
                        item={item}
                        query={trimmed}
                        isActive={idx === activeIndex}
                        onHover={() => onHoverIndex(idx)}
                        onSelect={onSelectResult}
                        itemRef={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                      />
                    );
                  })}
                </div>
              </section>
            )}

            {cases.length > 0 && (
              <section aria-label="Investigation Cases" className="py-2 first:pt-0">
                <div className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Investigation Cases
                  </span>
                  <span className="rounded-full bg-pink-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-pink-700 dark:text-pink-300">
                    {data.counts.cases}
                  </span>
                </div>
                <div className="space-y-0.5">
                  {cases.map((item) => {
                    const idx = runningIndex++;
                    return (
                      <SearchResultItem
                        key={`case-${item.id}`}
                        category="case"
                        item={item}
                        query={trimmed}
                        isActive={idx === activeIndex}
                        onHover={() => onHoverIndex(idx)}
                        onSelect={onSelectResult}
                        itemRef={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                      />
                    );
                  })}
                </div>
              </section>
            )}

            {analyses.length > 0 && (
              <section aria-label="Analysis History" className="pt-2 first:pt-0">
                <div className="flex items-center justify-between px-3 py-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Analysis History
                  </span>
                  <span className="rounded-full bg-purple-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                    {data.counts.analyses}
                  </span>
                </div>
                <div className="space-y-0.5">
                  {analyses.map((item) => {
                    const idx = runningIndex++;
                    return (
                      <SearchResultItem
                        key={`analysis-${item.id}`}
                        category="analysis"
                        item={item}
                        query={trimmed}
                        isActive={idx === activeIndex}
                        onHover={() => onHoverIndex(idx)}
                        onSelect={onSelectResult}
                        itemRef={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                      />
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          {/* Footer: View All Results + keyboard hint */}
          <div className="flex items-center justify-between border-t border-slate-200/80 bg-slate-50/90 px-4 py-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
            <span className="hidden text-[11px] text-slate-400 sm:inline">
              {flattenedItems.length > 0
                ? '↑↓ Navigate · Enter Open · Esc Close'
                : ''}
            </span>
            <button
              type="button"
              onClick={onViewAll}
              className="ml-auto inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 transition hover:text-blue-500 dark:text-sky-400 dark:hover:text-sky-300"
            >
              <span>View All Results ({data.counts.all})</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
