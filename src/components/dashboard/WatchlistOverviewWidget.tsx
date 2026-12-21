import { Link } from 'react-router-dom';
import { ArrowRight, Bookmark, ShieldAlert } from 'lucide-react';
import { useWatchlist } from '@/context/WatchlistContext';
import { RiskBadge } from '@/components/common/RiskBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { CopyButton } from '@/components/common/CopyButton';
import { shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

export function WatchlistOverviewWidget() {
  const { items, summary, loading, error } = useWatchlist();
  const topItems = items.slice(0, 4);

  return (
    <div className="wra-card flex h-full flex-col p-5">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 pb-3.5 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
            <Bookmark className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Watchlist Overview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saved wallets &amp; latest risk status
            </p>
          </div>
        </div>
        <Link
          to="/watchlist"
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 transition hover:underline dark:text-emerald-400"
        >
          View All
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-3.5 grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/75 px-3 py-2 dark:border-[#1E2D47] dark:bg-[#0D1526]/80">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Saved
          </p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
            {summary.totalSaved}
          </p>
        </div>
        <div className="rounded-xl border border-red-200/70 bg-red-50/60 px-3 py-2 dark:border-red-500/25 dark:bg-red-950/20">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-red-600 dark:text-red-400">
            <ShieldAlert className="h-3 w-3" />
            High Risk
          </p>
          <p className="mt-0.5 text-lg font-extrabold text-red-700 tabular-nums dark:text-red-300">
            {summary.highCriticalRisk}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/75 px-3 py-2 dark:border-[#1E2D47] dark:bg-[#0D1526]/80">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Pending
          </p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
            {summary.notAnalyzed}
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex-1">
        {loading && items.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-[#0D1526]"
              />
            ))}
          </div>
        ) : error && items.length === 0 ? (
          <EmptyState title="Watchlist unavailable" description={error} />
        ) : topItems.length === 0 ? (
          <EmptyState
            title="Watchlist is empty"
            description="Bookmark wallets from analysis results or the dashboard to monitor them here."
            action={
              <Link to="/watchlist" className="wra-btn-secondary">
                Open Watchlist
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {topItems.map((entry) => {
              const net = getNetworkMeta(entry.chain);
              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 transition hover:border-emerald-300 dark:border-[#1E2D47] dark:bg-[#0D1526]/80 dark:hover:border-emerald-500/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/watchlist/${entry.id}`}
                        className="truncate text-xs font-bold text-slate-900 hover:text-emerald-600 dark:text-white dark:hover:text-emerald-400"
                      >
                        {entry.label || shortenAddress(entry.walletAddress, 8, 6)}
                      </Link>
                      <CopyButton
                        value={entry.walletAddress}
                        label="Copy wallet address"
                        toastMessage="Wallet address copied"
                      />
                    </div>
                    <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {shortenAddress(entry.walletAddress, 6, 4)} · {net.name}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {entry.latestRiskCategory && entry.latestRiskScore !== null ? (
                      <RiskBadge
                        category={entry.latestRiskCategory}
                        score={entry.latestRiskScore}
                      />
                    ) : (
                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-400">
                        Not analyzed
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
