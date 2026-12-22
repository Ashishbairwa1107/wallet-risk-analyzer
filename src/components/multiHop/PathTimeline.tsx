import { ArrowDown, Clock, Info } from 'lucide-react';
import { MultiHopPath } from '@/types/multiHopInvestigation';
import { shortenAddress } from '@/utils/formatters';

interface PathTimelineProps {
  path: MultiHopPath | null;
}

export function PathTimeline({ path }: PathTimelineProps) {
  if (!path) {
    return (
      <div className="wra-card p-6 text-center text-xs text-slate-500 dark:text-slate-400">
        Select a discovered path to inspect its chronological hop timeline (UTC).
      </div>
    );
  }

  return (
    <div className="wra-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Chronological Path Timeline — {path.pathId} (UTC)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {path.chronology?.totalDurationFormatted
                ? `Total observed span: ${path.chronology.totalDurationFormatted}`
                : 'Observed span unavailable due to missing timestamps.'}
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
            path.isChronologicallyOrdered
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
          }`}
        >
          {path.isChronologicallyOrdered
            ? 'Chronologically Aligned'
            : 'Non-Chronological / Incomplete'}
        </span>
      </div>

      <div className="mt-4 space-y-2">
        {path.hops.map((hop, idx) => {
          const gap = idx > 0 ? path.chronology?.interHopGaps?.[idx - 1] : null;
          return (
            <div key={`${path.pathId}-hop-${hop.hopNumber}`}>
              {gap && (
                <div className="my-1.5 flex items-center gap-2 pl-4 text-[11px]">
                  <ArrowDown className="h-3.5 w-3.5 text-slate-400" />
                  <span
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      gap.status === 'ordered'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
                        : gap.status === 'non_chronological'
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    Δ {gap.gapFormatted ?? 'Timestamp unavailable'}
                    {gap.status === 'non_chronological' && ' (earlier than prior hop)'}
                  </span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#263654] dark:bg-[#0D1526]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded-md bg-blue-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      Hop {hop.hopNumber}
                    </span>
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {shortenAddress(hop.from)} → {shortenAddress(hop.to)}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {hop.txCount} transaction(s)
                  </span>
                </div>

                <div className="mt-2 space-y-1">
                  {hop.transactions.slice(0, 4).map((tx) => (
                    <div
                      key={tx.evidenceId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px] dark:bg-[#131E34]"
                    >
                      <span className="font-mono text-slate-700 dark:text-slate-200">
                        <strong>{tx.evidenceId}</strong> • {tx.amount ?? 'N/A'} {tx.assetSymbol}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {tx.timestampUtc ?? 'Timestamp unavailable'}
                      </span>
                    </div>
                  ))}
                  {hop.transactions.length > 4 && (
                    <p className="pl-1 text-[10px] text-slate-400">
                      +{hop.transactions.length - 4} more transaction(s) on this hop edge.
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-3 flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-500" />
        <span>
          Recorded blockchain timestamps (UTC) do not establish causality or prove that the exact same
          funds received in an earlier transaction were forwarded in a later one.
        </span>
      </p>
    </div>
  );
}
