import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  onUseDemo?: () => void;
}

export function ErrorState({
  title = 'Unable to Load Data',
  message,
  onRetry,
  onUseDemo,
}: ErrorStateProps) {
  return (
    <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-6">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 rounded-lg bg-red-500/10 p-2 text-red-500">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
            {message}
          </p>
          {(onRetry || onUseDemo) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC] dark:hover:bg-[#1e293b]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Request
                </button>
              )}
              {onUseDemo && (
                <button
                  type="button"
                  onClick={onUseDemo}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                >
                  Load Illustrative Demo Data
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
