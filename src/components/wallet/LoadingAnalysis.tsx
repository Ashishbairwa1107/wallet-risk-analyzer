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
    <div className="wra-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Running Wallet Risk Pipeline
          </h3>
          <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
            Target: {walletAddress}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-500/10 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-sky-500/30 dark:text-sky-300">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Processing
        </span>
      </div>

      <div className="mt-5 space-y-2.5">
        {ANALYSIS_STAGES.map((stage, idx) => {
          const isDone = idx < currentStage;
          const isActive = idx === currentStage;

          return (
            <div
              key={stage}
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm transition ${
                isActive
                  ? 'border-blue-300 bg-blue-50/75 text-slate-900 shadow-sm dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-white'
                  : isDone
                    ? 'border-emerald-200 bg-emerald-50/60 text-slate-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-slate-200'
                    : 'border-slate-200/70 bg-slate-50/60 text-slate-400 dark:border-[#1E2D47] dark:bg-[#0D1526]/60 dark:text-slate-500'
              }`}
            >
              <div className="flex items-center gap-3">
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : isActive ? (
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-sky-400" />
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] font-bold dark:border-slate-600">
                    {idx + 1}
                  </span>
                )}
                <span className={isActive ? 'font-semibold' : ''}>{stage}</span>
              </div>

              <span className="text-xs font-semibold">
                {isDone ? 'Completed' : isActive ? 'In progress' : 'Pending'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
