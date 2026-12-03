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

  const sourceLabel =
    dataSource === 'demo'
      ? 'Illustrative Demo Dataset'
      : analysisSource === 'live'
        ? 'Live Blockchain & ML Pipeline'
        : 'Backend API';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[#38BDF8]" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Risk Assessment
          </h2>
        </div>
        <RiskBadge category={category} size="md" />
      </div>

      <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
        {/* Circular Gauge with Precision Track */}
        <div className="relative flex h-40 w-40 shrink-0 items-center justify-center">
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
              strokeWidth="1"
              strokeDasharray="2 6"
              fill="none"
              className="stroke-slate-300/70 dark:stroke-[#263449]"
            />
            <circle
              cx="72"
              cy="72"
              r={radius}
              strokeWidth="11"
              fill="none"
              className="stroke-slate-200 dark:stroke-[#263449]"
            />
            <circle
              cx="72"
              cy="72"
              r={radius}
              strokeWidth="11"
              fill="none"
              stroke={color}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 0.6s ease' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-[#F8FAFC]">
              {clamped}
            </span>
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              / 100 Score
            </span>
          </div>
        </div>

        {/* Details */}
        <div className="flex-1 space-y-3 text-sm">
          <p className="leading-relaxed text-slate-600 dark:text-slate-300">{summaryNote}</p>

          <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827] sm:grid-cols-2">
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8]">Analysis Timestamp</span>
              <p className="mt-0.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
                {formatDateTime(analyzedAt)}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8]">Model Confidence</span>
              <p className="mt-0.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
                {typeof modelConfidence === 'number'
                  ? `${(modelConfidence * 100).toFixed(1)}% (Calibrated)`
                  : dataSource === 'demo'
                    ? 'Not reported in demo mode'
                    : 'Not reported by model'}
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8]">Model Version</span>
              <p className="mt-0.5 flex items-center gap-1.5 font-mono font-medium text-slate-900 dark:text-[#F8FAFC]">
                <Cpu className="h-3 w-3 text-[#38BDF8]" />
                <span className="truncate">
                  {modelVersion || (dataSource === 'demo' ? 'Demo Profile' : 'Not specified')}
                </span>
              </p>
            </div>
            <div>
              <span className="text-slate-500 dark:text-[#94A3B8]">Analysis Source</span>
              <p className="mt-0.5 font-medium text-slate-900 dark:text-[#F8FAFC]">
                {sourceLabel}
                {mlStatus ? ` (${mlStatus})` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-[#94A3B8]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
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
