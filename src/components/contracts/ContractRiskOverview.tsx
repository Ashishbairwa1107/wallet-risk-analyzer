import { AlertCircle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ContractAnalysisResult } from '@/types/wallet';

interface ContractRiskOverviewProps {
  result: ContractAnalysisResult;
}

function getScoreTheme(score: number) {
  if (score >= 80) {
    return {
      text: 'text-red-600 dark:text-red-400',
      bar: 'bg-red-500',
      badge: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
    };
  }
  if (score >= 60) {
    return {
      text: 'text-orange-600 dark:text-orange-400',
      bar: 'bg-orange-500',
      badge: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
    };
  }
  if (score >= 40) {
    return {
      text: 'text-amber-600 dark:text-amber-300',
      bar: 'bg-amber-500',
      badge: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    };
  }
  if (score >= 20) {
    return {
      text: 'text-sky-600 dark:text-[#38BDF8]',
      bar: 'bg-[#38BDF8]',
      badge: 'border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]',
    };
  }
  return {
    text: 'text-emerald-600 dark:text-emerald-400',
    bar: 'bg-emerald-500',
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  };
}

export function ContractRiskOverview({ result }: ContractRiskOverviewProps) {
  const theme = getScoreTheme(result.riskScore);
  const sev = result.severityCounts;
  const coverage = result.analysisCoverage;

  const severityPills = [
    { label: 'Critical', count: sev.Critical || 0, cls: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30' },
    { label: 'High', count: sev.High || 0, cls: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30' },
    { label: 'Medium', count: sev.Medium || 0, cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' },
    { label: 'Low', count: sev.Low || 0, cls: 'bg-sky-500/15 text-[#0284C7] dark:text-[#38BDF8] border-sky-500/30' },
    { label: 'Info', count: sev.Informational || 0, cls: 'bg-slate-200/70 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700' },
  ];

  return (
    <section className="wra-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
            {result.riskScore >= 60 ? (
              <ShieldAlert className="h-5 w-5 text-red-500" />
            ) : (
              <ShieldCheck className="h-5 w-5" />
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              2. Overall Risk Assessment
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Heuristic severity-weighted screening score (0–100) — not a probability of exploitation
            </p>
          </div>
        </div>

        <span className={`rounded-full border px-3 py-1 text-xs font-bold ${theme.badge}`}>
          {result.riskCategory}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Score Display */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-5 dark:border-[#263449] dark:bg-[#111827] lg:col-span-4">
          <div>
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Contract Risk Score
            </span>
            <div className="mt-2 flex items-baseline gap-2">
              <span className={`text-4xl font-extrabold tabular-nums ${theme.text}`}>
                {result.riskScore}
              </span>
              <span className="text-sm font-medium text-slate-400">/ 100</span>
            </div>

            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E293B]">
              <div
                className={`h-full rounded-full transition-all ${theme.bar}`}
                style={{ width: `${Math.max(3, result.riskScore)}%` }}
              />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-xs dark:border-[#263449]">
            <span className="text-slate-500 dark:text-[#94A3B8]">Analysis Coverage</span>
            <span className="font-bold tabular-nums text-slate-900 dark:text-[#F8FAFC]">
              {coverage.coveragePercentage ?? 0}%
              {coverage.insufficientData ? ' (Limited)' : ''}
            </span>
          </div>
        </div>

        {/* Severity Distribution + Major Factors */}
        <div className="space-y-4 lg:col-span-8">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Findings by Severity ({result.vulnerabilityFindings.length} Total)
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {severityPills.map((p) => (
                <div
                  key={p.label}
                  className={`rounded-lg border px-3 py-2 text-center ${p.cls}`}
                >
                  <p className="text-[11px] font-medium">{p.label}</p>
                  <p className="mt-0.5 text-lg font-bold tabular-nums">{p.count}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#263449] dark:bg-[#111827]">
            <p className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Major Risk Score Factors
            </p>
            <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-[#94A3B8]">
              {result.majorFactors.map((factor) => (
                <li key={factor} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#38BDF8]" />
                  <span>{factor}</span>
                </li>
              ))}
            </ul>
          </div>

          {coverage.insufficientData && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>Insufficient Source Coverage:</strong> {coverage.summary}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
