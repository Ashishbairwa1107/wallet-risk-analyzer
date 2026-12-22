import {
  Activity,
  AlertTriangle,
  FileText,
  GitBranch,
  Layers,
  Share2,
  Users,
} from 'lucide-react';
import {
  InvestigationSummary,
  MultiHopDataCoverage,
} from '@/types/multiHopInvestigation';

interface PathDiscoverySummaryProps {
  summary: InvestigationSummary;
  dataCoverage: MultiHopDataCoverage;
  performanceWarnings: string[];
  elapsedMs?: number;
}

export function PathDiscoverySummary({
  summary,
  dataCoverage,
  performanceWarnings,
  elapsedMs,
}: PathDiscoverySummaryProps) {
  const stats = [
    {
      label: 'Paths Discovered',
      value: summary.totalPathsDiscovered,
      sub:
        summary.shortestHopCount !== null
          ? `Range: ${summary.shortestHopCount}–${summary.longestHopCount} hop(s)`
          : 'No connecting paths',
      icon: GitBranch,
      style:
        'border-blue-200/80 bg-gradient-to-br from-blue-50 to-white dark:border-blue-500/25 dark:from-blue-950/35 dark:to-[#131E34]',
      iconBg: 'bg-blue-600 text-white shadow-blue-500/25',
    },
    {
      label: 'Unique Wallets',
      value: summary.totalUniqueWallets,
      sub: `${summary.totalIntermediaryWallets} intermediary`,
      icon: Users,
      style:
        'border-cyan-200/80 bg-gradient-to-br from-cyan-50 to-white dark:border-cyan-500/25 dark:from-cyan-950/35 dark:to-[#131E34]',
      iconBg: 'bg-cyan-600 text-white shadow-cyan-500/25',
    },
    {
      label: 'Shared Intermediaries',
      value: summary.sharedIntermediaryCount,
      sub: 'Appear in 2+ paths',
      icon: Share2,
      style:
        'border-purple-200/80 bg-gradient-to-br from-purple-50 to-white dark:border-purple-500/25 dark:from-purple-950/35 dark:to-[#131E34]',
      iconBg: 'bg-purple-600 text-white shadow-purple-500/25',
    },
    {
      label: 'Supporting Txs',
      value: summary.totalSupportingTransactions,
      sub: 'Unique evidence refs',
      icon: FileText,
      style:
        'border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-white dark:border-emerald-500/25 dark:from-emerald-950/35 dark:to-[#131E34]',
      iconBg: 'bg-emerald-600 text-white shadow-emerald-500/25',
    },
    {
      label: 'Search Depth',
      value: `${summary.searchDepth} Hop${summary.searchDepth > 1 ? 's' : ''}`,
      sub: elapsedMs !== undefined ? `Computed in ${elapsedMs}ms` : 'Bounded BFS',
      icon: Layers,
      style:
        'border-amber-200/80 bg-gradient-to-br from-amber-50 to-white dark:border-amber-500/25 dark:from-amber-950/35 dark:to-[#131E34]',
      iconBg: 'bg-amber-500 text-slate-950 shadow-amber-500/25',
    },
    {
      label: 'Chronological Paths',
      value: summary.chronologicalPathCount,
      sub: `of ${summary.totalPathsDiscovered} total`,
      icon: Activity,
      style:
        'border-orange-200/80 bg-gradient-to-br from-orange-50 to-white dark:border-orange-500/25 dark:from-orange-950/35 dark:to-[#131E34]',
      iconBg: 'bg-orange-500 text-white shadow-orange-500/25',
    },
  ];

  const hopEntries = Object.entries(summary.hopDistribution || {}).sort(
    ([a], [b]) => Number(a) - Number(b)
  );
  const maxHopCount = Math.max(1, ...hopEntries.map(([, c]) => c));

  const riskEntries: { label: string; count: number; color: string }[] = [
    { label: 'Critical', count: summary.riskDistribution?.Critical || 0, color: 'bg-red-600' },
    { label: 'High', count: summary.riskDistribution?.High || 0, color: 'bg-orange-500' },
    { label: 'Medium', count: summary.riskDistribution?.Medium || 0, color: 'bg-amber-400' },
    { label: 'Low', count: summary.riskDistribution?.Low || 0, color: 'bg-emerald-500' },
    { label: 'Unknown', count: summary.riskDistribution?.Unknown || 0, color: 'bg-slate-400' },
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          B. Investigation Summary
        </h2>
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Provider: <strong className="uppercase">{dataCoverage.provider || 'unknown'}</strong> •{' '}
          {dataCoverage.walletsQueriedCount} wallet(s) queried
        </span>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className={`rounded-2xl border p-3.5 shadow-card transition dark:shadow-card-dark ${s.style}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {s.label}
                </p>
                <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-sm ${s.iconBg}`}>
                  <Icon className="h-3.5 w-3.5" />
                </div>
              </div>
              <p className="mt-2 font-mono text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                {s.value}
              </p>
              <p className="mt-0.5 truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {s.sub}
              </p>
            </div>
          );
        })}
      </div>

      {/* Narrative + Distributions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="wra-card p-4 lg:col-span-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Factual Findings Summary
          </p>
          <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
            {summary.narrative}
          </p>
          <p className="mt-2.5 rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-[11px] leading-snug text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
            Connectivity does not prove identical funds moved across every wallet or establish
            ownership/intent.
          </p>
        </div>

        <div className="wra-card p-4 lg:col-span-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Path Distribution by Hop Depth
          </p>
          <div className="mt-3 space-y-2">
            {hopEntries.map(([hop, count]) => (
              <div key={hop} className="flex items-center gap-2.5 text-xs">
                <span className="w-14 font-semibold text-slate-600 dark:text-slate-300">
                  {hop} Hop{Number(hop) > 1 ? 's' : ''}
                </span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-[#1A2640]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 to-blue-600 transition-all"
                    style={{ width: `${count === 0 ? 0 : Math.max(8, (count / maxHopCount) * 100)}%` }}
                  />
                </div>
                <span className="w-7 text-right font-mono text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                  {count}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="wra-card p-4 lg:col-span-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Wallet Risk Distribution
          </p>
          <div className="mt-3 space-y-2">
            {riskEntries.map((entry) => (
              <div key={entry.label} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className={`h-2.5 w-2.5 rounded-full ${entry.color}`} />
                  {entry.label}
                </span>
                <span className="font-mono text-[11px] font-bold tabular-nums text-slate-800 dark:text-slate-100">
                  {entry.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Warnings / Partial Data */}
      {(dataCoverage.partialHistory || performanceWarnings.length > 0) && (
        <div className="rounded-2xl border border-amber-300/80 bg-amber-50/90 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            Data Coverage & Safeguard Notices
          </div>
          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] leading-relaxed">
            {dataCoverage.reasons?.map((reason, idx) => (
              <li key={`cov-${idx}`}>{reason}</li>
            ))}
            {performanceWarnings.map((warn, idx) => (
              <li key={`perf-${idx}`}>{warn}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
