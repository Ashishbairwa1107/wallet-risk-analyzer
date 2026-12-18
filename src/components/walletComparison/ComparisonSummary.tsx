import {
  Activity,
  AlertCircle,
  GitCompare,
  Network,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { ComparisonSummaryData } from '@/types/walletComparison';
import { RiskBadge } from '@/components/common/RiskBadge';
import { shortenAddress } from '@/utils/formatters';

interface ComparisonSummaryProps {
  summary: ComparisonSummaryData;
}

export function ComparisonSummary({ summary }: ComparisonSummaryProps) {
  return (
    <section className="wra-card p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#FFC400] to-amber-500 text-slate-950 shadow-sm">
          <GitCompare className="h-4 w-4" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            Comparison Summary
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Deterministic synthesis computed from actual wallet analyses and transaction records
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Highest Risk Score */}
        <div className="rounded-xl border border-rose-200/80 bg-gradient-to-br from-rose-50/80 to-white p-4 dark:border-rose-500/25 dark:from-rose-950/25 dark:to-[#0D1526]">
          <div className="flex items-center gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
            <ShieldAlert className="h-4 w-4" />
            <span>Highest Risk Score</span>
          </div>
          {summary.highestRiskScore ? (
            <div className="mt-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  {summary.highestRiskScore.shortAddress}
                </span>
                <RiskBadge
                  category={summary.highestRiskScore.riskCategory}
                  score={summary.highestRiskScore.riskScore}
                  size="sm"
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {summary.highestRiskScore.note}
              </p>
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              No analyzed wallets available to rank risk scores.
            </p>
          )}
        </div>

        {/* Highest Transaction Activity */}
        <div className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 to-white p-4 dark:border-blue-500/25 dark:from-blue-950/25 dark:to-[#0D1526]">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-700 dark:text-sky-300">
            <Activity className="h-4 w-4" />
            <span>Highest Transaction Activity</span>
          </div>
          {summary.highestTransactionActivity ? (
            <div className="mt-2.5">
              <p className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                {summary.highestTransactionActivity.shortAddress}{' '}
                <span className="text-xs font-semibold text-blue-600 dark:text-sky-400">
                  ({summary.highestTransactionActivity.totalTransactions} tx)
                </span>
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {summary.highestTransactionActivity.note}
              </p>
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              Insufficient transaction records to rank activity.
            </p>
          )}
        </div>

        {/* Most Common Counterparties */}
        <div className="rounded-xl border border-purple-200/80 bg-gradient-to-br from-purple-50/80 to-white p-4 dark:border-purple-500/25 dark:from-purple-950/25 dark:to-[#0D1526]">
          <div className="flex items-center gap-2 text-xs font-bold text-purple-700 dark:text-purple-300">
            <Network className="h-4 w-4" />
            <span>Most Common Counterparties</span>
          </div>
          <div className="mt-2.5">
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {summary.mostCommonCounterparties.totalCommonCounterparties} Shared Counterparties
            </p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {summary.mostCommonCounterparties.note}
            </p>
          </div>
        </div>
      </div>

      {/* Behavioral Differences & Shared Risk Indicators */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526]/80">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
            <TrendingUp className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <span>Behavioral Differences</span>
          </div>
          {summary.behavioralDifferences.length > 0 ? (
            <ul className="mt-2.5 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {summary.behavioralDifferences.map((diff, i) => (
                <li key={i} className="flex items-start gap-2 leading-relaxed">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-500" />
                  <span>{diff}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              Insufficient comparative transaction activity to compute measurable behavioral differences.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526]/80">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
            <AlertCircle className="h-4 w-4 text-amber-500" />
            <span>Shared Risk Indicators</span>
          </div>
          {summary.sharedRiskIndicators.length > 0 ? (
            <div className="mt-2.5 space-y-2">
              {summary.sharedRiskIndicators.map((ind) => (
                <div
                  key={ind.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/70 bg-white px-3 py-2 text-xs dark:border-amber-500/25 dark:bg-[#131E34]"
                >
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {ind.name}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    {ind.count} wallets (
                    {ind.walletAddresses.map((a) => shortenAddress(a, 4, 3)).join(', ')})
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
              No risk indicators were simultaneously detected across two or more selected wallets.
            </p>
          )}
        </div>
      </div>

      <p className="mt-4 text-[11px] text-slate-500 dark:text-slate-400">
        {summary.disclaimer}
      </p>
    </section>
  );
}
