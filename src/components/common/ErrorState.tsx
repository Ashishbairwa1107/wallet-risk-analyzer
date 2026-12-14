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
    <div className="rounded-2xl border border-red-300/80 bg-gradient-to-r from-red-50/90 via-white to-rose-50/60 p-6 shadow-card dark:border-red-500/30 dark:from-red-950/35 dark:via-[#131E34] dark:to-rose-950/20">
      <div className="flex items-start gap-3.5">
        <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-500/10 text-red-600 dark:border-red-500/30 dark:text-red-400">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {message}
          </p>
          {(onRetry || onUseDemo) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {onRetry && (
                <button type="button" onClick={onRetry} className="wra-btn-secondary">
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Request
                </button>
              )}
              {onUseDemo && (
                <button type="button" onClick={onUseDemo} className="wra-btn-primary">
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
