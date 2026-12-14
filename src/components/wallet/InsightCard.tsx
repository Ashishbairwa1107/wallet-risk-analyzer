import { RiskInsight } from '@/types/wallet';
import { getSeverityLabel } from '@/utils/formatters';
import { AlertTriangle, Clock, FileSearch } from 'lucide-react';

interface InsightCardProps {
  insight: RiskInsight;
  isDemo?: boolean;
}

const SEVERITY_STYLE = {
  low: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
  medium: 'border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300',
  high: 'border-orange-500/30 bg-orange-500/12 text-orange-700 dark:text-orange-300',
  critical: 'border-red-500/30 bg-red-500/12 text-red-700 dark:text-red-300',
};

const CARD_ACCENT = {
  low: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 via-white to-white dark:border-emerald-500/20 dark:from-emerald-950/20 dark:via-[#131E34] dark:to-[#131E34]',
  medium: 'border-amber-200/80 bg-gradient-to-br from-amber-50/50 via-white to-white dark:border-amber-500/20 dark:from-amber-950/20 dark:via-[#131E34] dark:to-[#131E34]',
  high: 'border-orange-200/80 bg-gradient-to-br from-orange-50/50 via-white to-white dark:border-orange-500/20 dark:from-orange-950/20 dark:via-[#131E34] dark:to-[#131E34]',
  critical: 'border-red-200/80 bg-gradient-to-br from-red-50/55 via-white to-white dark:border-red-500/25 dark:from-red-950/25 dark:via-[#131E34] dark:to-[#131E34]',
};

export function InsightCard({ insight, isDemo = false }: InsightCardProps) {
  return (
    <div
      className={`rounded-2xl border p-5 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover dark:shadow-card-dark ${CARD_ACCENT[insight.severity]}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              insight.severity === 'critical'
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : insight.severity === 'high'
                  ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                  : insight.severity === 'medium'
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            <AlertTriangle className="h-4 w-4" />
          </span>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {insight.title}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {isDemo && (
            <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400">
              Illustrative
            </span>
          )}
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${SEVERITY_STYLE[insight.severity]}`}
          >
            {getSeverityLabel(insight.severity)}
          </span>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
        {insight.description}
      </p>

      <div className="mt-4 space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/85 p-3.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526]/85">
        <div className="flex items-start gap-2 text-slate-700 dark:text-slate-200">
          <FileSearch className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-sky-400" />
          <div>
            <span className="font-semibold text-slate-900 dark:text-white">
              Supporting Evidence:{' '}
            </span>
            <span>{insight.evidence}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>Observed Period: {insight.observedPeriod}</span>
        </div>
      </div>
    </div>
  );
}
