import { RiskCategory, RiskThresholds } from '@/types/wallet';
import { formatDateTime, getRiskColorHex } from '@/utils/formatters';
import { RiskBadge } from '@/components/common/RiskBadge';
import { Cpu, Info, ShieldAlert } from 'lucide-react';

interface RiskScoreCardProps {
  score: number;
  category: RiskCategory;
  analyzedAt: string;
  modelConfidence?: number | null;
  modelVersion?: string;
  analysisSource?: string;
  mlStatus?: string;
  summaryNote: string;
  thresholds: RiskThresholds;
  dataSource: 'backend' | 'demo';
}

const CATEGORY_PANEL_THEME: Record<RiskCategory, string> = {
  Low: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/75 via-white to-teal-50/40 dark:border-emerald-500/25 dark:from-emerald-950/25 dark:via-[#131E34] dark:to-teal-950/15',
  Medium: 'border-amber-200/80 bg-gradient-to-br from-amber-50/75 via-white to-yellow-50/40 dark:border-amber-500/25 dark:from-amber-950/25 dark:via-[#131E34] dark:to-yellow-950/15',
  High: 'border-orange-200/80 bg-gradient-to-br from-orange-50/75 via-white to-amber-50/40 dark:border-orange-500/25 dark:from-orange-950/25 dark:via-[#131E34] dark:to-amber-950/15',
  Critical: 'border-red-200/80 bg-gradient-to-br from-red-50/75 via-white to-rose-50/40 dark:border-red-500/25 dark:from-red-950/25 dark:via-[#131E34] dark:to-rose-950/15',
};

export function RiskScoreCard({
  score,
  category,
  analyzedAt,
  modelConfidence,
  modelVersion,
  analysisSource,
  mlStatus,
  summaryNote,
  thresholds,
  dataSource,
}: RiskScoreCardProps) {
  const clamped = Math.max(0, Math.min(100, score));
  const color = getRiskColorHex(category);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const isRuleBased =
    dataSource !== 'demo' &&
    (!mlStatus || mlStatus !== 'trained_model');

  const sourceLabel =
    dataSource === 'demo'
      ? 'Illustrative Demo Dataset'
      : mlStatus === 'trained_model'
        ? 'Live Blockchain & Trained ML Model'
        : analysisSource === 'live'
          ? 'Live Blockchain (Rule-Based Baseline)'
          : 'Backend API';

  return (
    <div
      className={`rounded-2xl border p-6 shadow-card dark:shadow-card-dark ${CATEGORY_PANEL_THEME[category]}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-4 dark:border-white/[0.07]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:bg-sky-500/15 dark:text-sky-400">
            <ShieldAlert className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Risk Assessment
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Composite score calibrated against behavioral &amp; ML risk signals
            </p>
          </div>
        </div>
        <RiskBadge category={category} size="md" />
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
        {/* Circular Gauge with Precision Track */}
        <div className="relative flex h-44 w-44 shrink-0 items-center justify-center rounded-2xl border border-slate-200/80 bg-white/80 p-2 shadow-sm dark:border-[#263654] dark:bg-[#0D1526]/85">
          <svg
            className="h-40 w-40 -rotate-90"
            viewBox="0 0 144 144"
            role="img"
            aria-label={`Wallet risk score ${clamped} out of 100 (${category} Risk)`}
          >
            {/* Outer subtle reference ticks */}
            <circle
              cx="72"
              cy="72"
              r={65}
              strokeWidth="1.25"
              strokeDasharray="2 6"
              fill="none"
              className="stroke-slate-300/80 dark:stroke-[#263654]"
            />
            <circle
              cx="72"
              cy="72"
              r={radius}
              strokeWidth="12"
              fill="none"
              className="stroke-slate-200/90 dark:stroke-[#1E2D47]"
            />
            <circle
              cx="72"
              cy="72"
              r={radius}
              strokeWidth="12"
              fill="none"
              stroke={color}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{
                transition: 'stroke-dashoffset 0.6s ease',
                filter: `drop-shadow(0 0 6px ${color}55)`,
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums dark:text-white">
              {clamped}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              / 100 Score
            </span>
          </div>
        </div>

        {/* Details */}
        <div className="flex-1 space-y-3.5 text-sm">
          <p className="leading-relaxed text-slate-700 dark:text-slate-200">{summaryNote}</p>

          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200/80 bg-white/80 p-3.5 text-xs dark:border-[#263654] dark:bg-[#0D1526]/85 sm:grid-cols-2">
            <div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Analysis Timestamp
              </span>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {formatDateTime(analyzedAt)}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Model Confidence
              </span>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {typeof modelConfidence === 'number'
                  ? `${(modelConfidence * 100).toFixed(1)}% (Calibrated)`
                  : dataSource === 'demo'
                    ? 'Not reported in demo mode'
                    : isRuleBased
                      ? 'N/A (rule-based indicator)'
                      : 'Uncalibrated model output'}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Model Version
              </span>
              <p className="mt-0.5 flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-white">
                <Cpu className="h-3.5 w-3.5 text-purple-500 dark:text-purple-400" />
                <span className="truncate">
                  {modelVersion || (dataSource === 'demo' ? 'Demo Profile' : 'Not specified')}
                </span>
              </p>
            </div>
            <div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Analysis Source
              </span>
              <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                {sourceLabel}
                {mlStatus ? ` (${mlStatus})` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-500 dark:text-sky-400" />
            <span>
              Configurable thresholds: Low (0–{thresholds.lowMax}), Medium (
              {thresholds.lowMax + 1}–{thresholds.mediumMax}), High (
              {thresholds.mediumMax + 1}–{thresholds.highMax}), Critical (
              {thresholds.highMax + 1}–100). Automated risk indicators are not proof of wrongdoing.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
