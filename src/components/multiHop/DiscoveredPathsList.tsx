import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  Clock,
  GitCompare,
  Search,
  Share2,
  Square,
} from 'lucide-react';
import { MultiHopPath } from '@/types/multiHopInvestigation';
import { Pagination } from '@/components/common/Pagination';
import { shortenAddress } from '@/utils/formatters';

interface DiscoveredPathsListProps {
  paths: MultiHopPath[];
  highlightedPathId: string | null;
  comparedPathIds: string[];
  onHighlightPath: (pathId: string) => void;
  onToggleCompare: (pathId: string) => void;
  onCompareNow: () => void;
  comparing?: boolean;
}

const PAGE_SIZE = 8;

export function DiscoveredPathsList({
  paths,
  highlightedPathId,
  comparedPathIds,
  onHighlightPath,
  onToggleCompare,
  onCompareNow,
  comparing = false,
}: DiscoveredPathsListProps) {
  const [search, setSearch] = useState('');
  const [hopFilter, setHopFilter] = useState<string>('all');
  const [chronologicalOnly, setChronologicalOnly] = useState(false);
  const [sharedOnly, setSharedOnly] = useState(false);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return paths.filter((p) => {
      if (hopFilter !== 'all' && p.hopCount !== Number(hopFilter)) return false;
      if (chronologicalOnly && !p.isChronologicallyOrdered) return false;
      if (sharedOnly && (p.sharedIntermediaryAddresses?.length || 0) === 0) return false;
      if (q) {
        const hit =
          p.pathId.toLowerCase().includes(q) ||
          p.wallets.some((w) => w.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [paths, search, hopFilter, chronologicalOnly, sharedOnly]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="wra-card flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3.5 dark:border-[#1E2D47]">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Discovered Paths ({filtered.length})
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Click a path to highlight on the graph, or check 2+ paths to compare side by side.
          </p>
        </div>

        <button
          type="button"
          disabled={comparedPathIds.length < 2 || comparing}
          onClick={onCompareNow}
          className="wra-btn-primary px-3 py-1.5 text-[11px]"
        >
          <GitCompare className="h-3.5 w-3.5" />
          {comparing
            ? 'Comparing…'
            : `Compare Selected (${comparedPathIds.length})`}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/70 bg-slate-50/70 px-4 py-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by Path ID or address…"
            className="wra-input py-1.5 pl-8 text-[11px]"
          />
        </div>

        <select
          value={hopFilter}
          onChange={(e) => {
            setHopFilter(e.target.value);
            setPage(1);
          }}
          className="wra-select py-1.5 text-[11px]"
        >
          <option value="all">All Hops</option>
          {[1, 2, 3, 4, 5].map((h) => (
            <option key={h} value={h}>
              {h} Hop{h > 1 ? 's' : ''}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => {
            setChronologicalOnly((v) => !v);
            setPage(1);
          }}
          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
            chronologicalOnly
              ? 'border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'border-slate-200 bg-white text-slate-600 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300'
          }`}
        >
          Chronological Only
        </button>

        <button
          type="button"
          onClick={() => {
            setSharedOnly((v) => !v);
            setPage(1);
          }}
          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
            sharedOnly
              ? 'border-purple-400 bg-purple-50 text-purple-700 dark:border-purple-500/40 dark:bg-purple-500/15 dark:text-purple-300'
              : 'border-slate-200 bg-white text-slate-600 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300'
          }`}
        >
          With Shared Wallet
        </button>
      </div>

      {/* Path List */}
      <div className="divide-y divide-slate-200/70 dark:divide-[#1E2D47]">
        {pageItems.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No paths match the current filters.
          </p>
        ) : (
          pageItems.map((path) => {
            const isHighlighted = highlightedPathId === path.pathId;
            const isChecked = comparedPathIds.includes(path.pathId);
            const sharedSet = new Set(path.sharedIntermediaryAddresses || []);

            return (
              <div
                key={path.pathId}
                onClick={() => onHighlightPath(path.pathId)}
                className={`cursor-pointer px-4 py-3 transition ${
                  isHighlighted
                    ? 'bg-blue-50/80 dark:bg-sky-500/10'
                    : 'hover:bg-slate-50 dark:hover:bg-[#192642]/60'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCompare(path.pathId);
                      }}
                      aria-label={`Select ${path.pathId} for comparison`}
                      className="mt-0.5 text-slate-400 transition hover:text-blue-600"
                    >
                      {isChecked ? (
                        <CheckSquare className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                      ) : (
                        <Square className="h-4 w-4" />
                      )}
                    </button>

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-extrabold text-slate-900 dark:text-white">
                          {path.pathId}
                        </span>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                          {path.hopCount} Hop{path.hopCount > 1 ? 's' : ''}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-[#1A2640] dark:text-slate-300">
                          {path.intermediateWalletCount} mid • {path.transactionCount} tx(s)
                        </span>
                        {path.isChronologicallyOrdered ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <Clock className="h-2.5 w-2.5" /> Ordered
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-700/60 dark:text-slate-300">
                            Non-chronological
                          </span>
                        )}
                        {sharedSet.size > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-500/15 dark:text-purple-300">
                            <Share2 className="h-2.5 w-2.5" /> {sharedSet.size} Shared
                          </span>
                        )}
                        {!path.evidenceComplete && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                            Incomplete Evidence
                          </span>
                        )}
                      </div>

                      {/* Wallet sequence */}
                      <div className="flex flex-wrap items-center gap-1 font-mono text-[11px]">
                        {path.wallets.map((w, idx) => {
                          const isSrc = idx === 0;
                          const isDst = idx === path.wallets.length - 1;
                          const isShared = sharedSet.has(w);
                          return (
                            <span key={`${path.pathId}-${w}-${idx}`} className="inline-flex items-center gap-1">
                              <span
                                className={`rounded px-1.5 py-0.5 ${
                                  isSrc
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                                    : isDst
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                                      : isShared
                                        ? 'bg-purple-100 font-bold text-purple-800 dark:bg-purple-500/20 dark:text-purple-300'
                                        : 'bg-slate-100 text-slate-700 dark:bg-[#1A2640] dark:text-slate-300'
                                }`}
                              >
                                {shortenAddress(w)}
                              </span>
                              {idx < path.wallets.length - 1 && (
                                <ArrowRight className="h-3 w-3 text-slate-400" />
                              )}
                            </span>
                          );
                        })}
                      </div>

                      {/* Timestamps */}
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        UTC Range:{' '}
                        {path.firstTransactionTimestamp
                          ? `${path.firstTransactionTimestamp.replace('T', ' ').slice(0, 19)} UTC`
                          : 'Unavailable'}{' '}
                        →{' '}
                        {path.lastTransactionTimestamp
                          ? `${path.lastTransactionTimestamp.replace('T', ' ').slice(0, 19)} UTC`
                          : 'Unavailable'}
                        {path.chronology?.totalDurationFormatted && (
                          <span className="ml-2 font-semibold text-slate-600 dark:text-slate-300">
                            (Δ {path.chronology.totalDurationFormatted})
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {totalPages > 1 && (
        <Pagination
          currentPage={safePage}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
