import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Coins,
  Scale,
} from 'lucide-react';
import { TimelineSummary } from '@/types/transactionTimeline';
import { formatDateShort, formatEth, formatNumber } from '@/utils/formatters';

interface TimelineStatsGridProps {
  summary: TimelineSummary;
}

export function TimelineStatsGrid({ summary }: TimelineStatsGridProps) {
  const { nativeSymbol } = summary;
  const hasNative = summary.nativeTxCount > 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {/* Total Displayed */}
        <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/90 via-white to-white p-4 shadow-card dark:border-amber-500/25 dark:from-amber-950/35 dark:via-[#131E34] dark:to-[#131E34]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Total Displayed
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Activity className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
            {formatNumber(summary.totalTransactions)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            of {formatNumber(summary.totalAvailableTransactions)} retrieved
          </p>
        </div>

        {/* Incoming Count */}
        <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 via-white to-white p-4 shadow-card dark:border-emerald-500/25 dark:from-emerald-950/35 dark:via-[#131E34] dark:to-[#131E34]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Incoming
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <ArrowDownLeft className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700 tabular-nums dark:text-emerald-400">
            {formatNumber(summary.incomingCount)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {hasNative && summary.nativeIncomingVolume !== null
              ? `${formatEth(summary.nativeIncomingVolume, 4)} ${nativeSymbol}`
              : 'Native volume unavailable'}
          </p>
        </div>

        {/* Outgoing Count */}
        <div className="rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50/90 via-white to-white p-4 shadow-card dark:border-orange-500/25 dark:from-orange-950/35 dark:via-[#131E34] dark:to-[#131E34]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300">
              Outgoing
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-400">
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-orange-600 tabular-nums dark:text-orange-400">
            {formatNumber(summary.outgoingCount)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {hasNative && summary.nativeOutgoingVolume !== null
              ? `${formatEth(summary.nativeOutgoingVolume, 4)} ${nativeSymbol}`
              : 'Native volume unavailable'}
          </p>
        </div>

        {/* Native Total Volume */}
        <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/90 via-white to-white p-4 shadow-card dark:border-blue-500/25 dark:from-blue-950/35 dark:via-[#131E34] dark:to-[#131E34]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-300">
              {nativeSymbol} Volume
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/15 text-blue-600 dark:text-sky-400">
              <Coins className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
            {hasNative && summary.nativeTotalVolume !== null ? (
              <>
                {formatEth(summary.nativeTotalVolume, 4)}{' '}
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {nativeSymbol}
                </span>
              </>
            ) : (
              <span className="text-sm font-semibold text-slate-400">Unavailable</span>
            )}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {formatNumber(summary.nativeTxCount)} native transfer{summary.nativeTxCount === 1 ? '' : 's'}
          </p>
        </div>

        {/* Average Native Tx Value */}
        <div className="rounded-2xl border border-purple-200/80 bg-gradient-to-br from-purple-50/90 via-white to-white p-4 shadow-card dark:border-purple-500/25 dark:from-purple-950/35 dark:via-[#131E34] dark:to-[#131E34]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
              Avg {nativeSymbol} Value
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-purple-500/15 text-purple-600 dark:text-purple-400">
              <Scale className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
            {hasNative && summary.nativeAverageValue !== null ? (
              <>
                {formatEth(summary.nativeAverageValue, 4)}{' '}
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {nativeSymbol}
                </span>
              </>
            ) : (
              <span className="text-sm font-semibold text-slate-400">N/A</span>
            )}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Excludes ERC-20 tokens
          </p>
        </div>

        {/* Date Span */}
        <div className="rounded-2xl border border-cyan-200/80 bg-gradient-to-br from-cyan-50/90 via-white to-white p-4 shadow-card dark:border-cyan-500/25 dark:from-cyan-950/35 dark:via-[#131E34] dark:to-[#131E34]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-800 dark:text-cyan-300">
              Active Span
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
              <Calendar className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 space-y-0.5 text-xs">
            <p className="truncate font-semibold text-slate-900 dark:text-white">
              {summary.firstTransactionDate
                ? formatDateShort(summary.firstTransactionDate)
                : 'Unavailable'}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              to{' '}
              {summary.lastTransactionDate
                ? formatDateShort(summary.lastTransactionDate)
                : 'Unavailable'}
            </p>
          </div>
        </div>
      </div>

      {/* Separated ERC-20 Token Volumes */}
      {summary.tokenVolumes.length > 0 && (
        <div className="wra-card p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Token Transfer Volumes (Separated by Asset Unit)
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Never combined with native {nativeSymbol} totals
            </span>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {summary.tokenVolumes.map((tok) => (
              <div
                key={`${tok.symbol}-${tok.tokenAddress ?? 'unknown'}`}
                className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs dark:border-[#263654] dark:bg-[#0D1526]"
              >
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">
                    {tok.symbol}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {tok.txCount} tx{tok.txCount === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-3 font-mono text-[11px] tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400">
                    +{formatEth(tok.incomingVolume, 4)} in
                  </span>
                  <span className="text-orange-600 dark:text-orange-400">
                    -{formatEth(tok.outgoingVolume, 4)} out
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
