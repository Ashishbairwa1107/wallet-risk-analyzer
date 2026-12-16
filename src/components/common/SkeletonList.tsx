import { Skeleton, SkeletonAnimation, SkeletonTheme } from './SkeletonBase';

export type SkeletonListVariant =
  | 'notification'
  | 'case'
  | 'timeline'
  | 'insight'
  | 'compact';

export interface SkeletonListProps {
  items?: number;
  variant?: SkeletonListVariant;
  showHeader?: boolean;
  compact?: boolean;
  animation?: SkeletonAnimation;
  theme?: SkeletonTheme;
  className?: string;
}

/**
 * Reusable list skeleton for notifications, investigation cases, timelines, and insight items.
 */
export function SkeletonList({
  items = 4,
  variant = 'notification',
  showHeader = false,
  compact = false,
  animation = 'shimmer',
  theme,
  className = '',
}: SkeletonListProps) {
  if (variant === 'timeline') {
    return (
      <div
        aria-hidden="true"
        className={`wra-card p-5 ${className}`.trim()}
      >
        {showHeader && (
          <div className="mb-4 flex items-center justify-between border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
            <div className="space-y-1.5">
              <Skeleton height={15} width={190} borderRadius={6} animation={animation} theme={theme} />
              <Skeleton height={11} width={280} borderRadius={6} animation={animation} theme={theme} />
            </div>
            <Skeleton height={22} width={110} borderRadius={9999} animation={animation} theme={theme} />
          </div>
        )}

        <div className="relative ml-3 space-y-5 border-l border-slate-200/90 pl-5 dark:border-[#1E2D47]">
          {Array.from({ length: items }).map((_, idx) => (
            <div key={idx} className="relative space-y-2">
              <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full bg-[var(--skeleton-base)] ring-4 ring-white dark:ring-[#131E34]" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Skeleton height={20} width={112} borderRadius={6} animation={animation} theme={theme} />
                  <Skeleton height={12} width={78} borderRadius={6} animation={animation} theme={theme} />
                </div>
                <Skeleton height={11} width={110} borderRadius={6} animation={animation} theme={theme} />
              </div>
              <Skeleton height={12} width="92%" borderRadius={6} animation={animation} theme={theme} />
              <Skeleton height={10} width="46%" borderRadius={6} animation={animation} theme={theme} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className={`space-y-2.5 ${className}`.trim()}>
      {Array.from({ length: items }).map((_, idx) => {
        if (variant === 'case') {
          return (
            <div
              key={idx}
              className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200/85 bg-slate-50/75 p-3.5 dark:border-[#1E2D47] dark:bg-[#0D1526]/80 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <Skeleton height={14} width={96} borderRadius={6} animation={animation} theme={theme} />
                  <Skeleton height={18} width={64} borderRadius={9999} animation={animation} theme={theme} />
                  <Skeleton height={18} width={56} borderRadius={9999} animation={animation} theme={theme} />
                </div>
                <Skeleton height={13} width="72%" borderRadius={6} animation={animation} theme={theme} />
              </div>
              <div className="flex items-center gap-2">
                <Skeleton height={12} width={64} borderRadius={6} animation={animation} theme={theme} />
                <Skeleton height={12} width={52} borderRadius={6} animation={animation} theme={theme} />
              </div>
            </div>
          );
        }

        if (variant === 'insight') {
          return (
            <div
              key={idx}
              className="rounded-xl border border-slate-200/85 bg-slate-50/75 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526]/80"
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton height={14} width="54%" borderRadius={6} animation={animation} theme={theme} />
                <Skeleton height={20} width={84} borderRadius={9999} animation={animation} theme={theme} />
              </div>
              <Skeleton height={11} width="95%" borderRadius={6} animation={animation} theme={theme} className="mt-2.5" />
              <Skeleton height={11} width="74%" borderRadius={6} animation={animation} theme={theme} className="mt-1.5" />
            </div>
          );
        }

        if (variant === 'compact' || compact) {
          return (
            <div
              key={idx}
              className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70"
            >
              <Skeleton
                width={32}
                height={32}
                borderRadius={10}
                animation={animation}
                theme={theme}
                className="shrink-0"
              />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton height={12} width="60%" borderRadius={5} animation={animation} theme={theme} />
                  <Skeleton height={10} width={44} borderRadius={5} animation={animation} theme={theme} />
                </div>
                <Skeleton height={10} width="88%" borderRadius={5} animation={animation} theme={theme} />
                <div className="flex items-center gap-1.5 pt-0.5">
                  <Skeleton height={16} width={64} borderRadius={9999} animation={animation} theme={theme} />
                  <Skeleton height={16} width={58} borderRadius={9999} animation={animation} theme={theme} />
                </div>
              </div>
            </div>
          );
        }

        // Default: full notification card matching NotificationsPage
        return (
          <div
            key={idx}
            className="wra-card p-4"
          >
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="flex min-w-0 flex-1 items-start gap-3.5">
                <Skeleton
                  width={40}
                  height={40}
                  borderRadius={12}
                  animation={animation}
                  theme={theme}
                  className="shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Skeleton height={14} width={196} borderRadius={6} animation={animation} theme={theme} />
                    <Skeleton height={18} width={88} borderRadius={9999} animation={animation} theme={theme} />
                    <Skeleton height={11} width={112} borderRadius={6} animation={animation} theme={theme} />
                  </div>
                  <Skeleton height={12} width="86%" borderRadius={6} animation={animation} theme={theme} />
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <Skeleton height={22} width={124} borderRadius={8} animation={animation} theme={theme} />
                    <Skeleton height={22} width={92} borderRadius={8} animation={animation} theme={theme} />
                    <Skeleton height={22} width={76} borderRadius={9999} animation={animation} theme={theme} />
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Skeleton height={28} width={62} borderRadius={8} animation={animation} theme={theme} />
                <Skeleton height={28} width={58} borderRadius={8} animation={animation} theme={theme} />
                <Skeleton height={28} width={28} borderRadius={8} animation={animation} theme={theme} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
