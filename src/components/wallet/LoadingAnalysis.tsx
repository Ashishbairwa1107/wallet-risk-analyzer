import { CheckCircle2, Loader2 } from 'lucide-react';

export const ANALYSIS_STAGES = [
  'Validating wallet address',
  'Fetching transaction history',
  'Extracting behavioral features',
  'Running ML analysis',
  'Generating risk assessment',
];

interface LoadingAnalysisProps {
  currentStage: number; // 0..4
  walletAddress: string;
}

export function LoadingAnalysis({ currentStage, walletAddress }: LoadingAnalysisProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#263449]">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Running Wallet Risk Pipeline
          </h3>
          <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
            Target: {walletAddress}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-1 text-xs font-medium text-[#38BDF8]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Processing
        </span>
      </div>

      <div className="mt-5 space-y-3">
        {ANALYSIS_STAGES.map((stage, idx) => {
          const isDone = idx < currentStage;
          const isActive = idx === currentStage;

          return (
            <div
              key={stage}
              className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm transition ${
                isActive
                  ? 'border-[#38BDF8]/50 bg-[#38BDF8]/5 text-slate-900 dark:text-[#F8FAFC]'
                  : isDone
                    ? 'border-emerald-500/20 bg-emerald-500/5 text-slate-700 dark:text-slate-300'
                    : 'border-slate-200/70 bg-slate-50/50 text-slate-400 dark:border-[#263449]/60 dark:bg-[#111827]/40 dark:text-slate-500'
              }`}
            >
              <div className="flex items-center gap-3">
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
                ) : isActive ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#38BDF8]" />
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] dark:border-slate-600">
                    {idx + 1}
                  </span>
                )}
                <span className={isActive ? 'font-medium' : ''}>{stage}</span>
              </div>

              <span className="text-xs font-medium">
                {isDone ? 'Completed' : isActive ? 'In progress' : 'Pending'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
