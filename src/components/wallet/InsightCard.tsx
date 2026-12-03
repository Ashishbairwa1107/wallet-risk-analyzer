import { RiskInsight } from '@/types/wallet';
import { getSeverityLabel } from '@/utils/formatters';
import { AlertTriangle, Clock, FileSearch } from 'lucide-react';

interface InsightCardProps {
  insight: RiskInsight;
  isDemo?: boolean;
}

const SEVERITY_STYLE = {
  low: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  medium: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  high: 'border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400',
  critical: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
};

export function InsightCard({ insight, isDemo = false }: InsightCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-[#263449] dark:bg-[#172033] dark:hover:border-slate-600">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <AlertTriangle
            className={`h-4 w-4 shrink-0 ${
              insight.severity === 'critical'
                ? 'text-[#EF4444]'
                : insight.severity === 'high'
                  ? 'text-orange-500'
                  : insight.severity === 'medium'
                    ? 'text-[#F59E0B]'
                    : 'text-[#22C55E]'
            }`}
          />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {insight.title}
          </h3>
        </div>

        <div className="flex items-center gap-2">
          {isDemo && (
            <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
              Illustrative
            </span>
          )}
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${SEVERITY_STYLE[insight.severity]}`}
          >
            {getSeverityLabel(insight.severity)}
          </span>
        </div>
      </div>

      <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        {insight.description}
      </p>

      <div className="mt-4 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827]">
        <div className="flex items-start gap-2 text-slate-700 dark:text-slate-300">
          <FileSearch className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
          <div>
            <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Supporting Evidence:{' '}
            </span>
            <span>{insight.evidence}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 text-slate-500 dark:text-[#94A3B8]">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>Observed Period: {insight.observedPeriod}</span>
        </div>
      </div>
    </div>
  );
}
