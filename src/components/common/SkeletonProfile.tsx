import { Skeleton, SkeletonAnimation, SkeletonTheme } from './SkeletonBase';

export interface SkeletonProfileProps {
  variant?: 'wallet' | 'intelligence' | 'contract' | 'watchlist';
  showActions?: boolean;
  animation?: SkeletonAnimation;
  theme?: SkeletonTheme;
  className?: string;
}

/**
 * Reusable profile header & identity skeleton for Wallet Overview,
 * Wallet Intelligence Profile, Smart Contract Metadata, and Watchlist Details.
 */
export function SkeletonProfile({
  variant = 'wallet',
  showActions = true,
  animation = 'shimmer',
  theme,
  className = '',
}: SkeletonProfileProps) {
  if (variant === 'intelligence') {
    return (
      <div
        aria-hidden="true"
        className={`wra-card p-5 ${className}`.trim()}
      >
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton height={22} width={112} borderRadius={9999} animation={animation} theme={theme} />
              <Skeleton height={22} width={96} borderRadius={9999} animation={animation} theme={theme} />
              <Skeleton height={12} width={140} borderRadius={6} animation={animation} theme={theme} />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton height={18} width={340} borderRadius={6} animation={animation} theme={theme} className="max-w-full" />
              <Skeleton height={24} width={24} borderRadius={6} animation={animation} theme={theme} />
            </div>
          </div>

          {showActions && (
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton height={32} width={128} borderRadius={8} animation={animation} theme={theme} />
              <Skeleton height={32} width={120} borderRadius={8} animation={animation} theme={theme} />
              <Skeleton height={32} width={126} borderRadius={8} animation={animation} theme={theme} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className={`wra-card p-6 ${className}`.trim()}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton height={16} width={180} borderRadius={6} animation={animation} theme={theme} />
          {variant === 'contract' && (
            <Skeleton height={11} width={260} borderRadius={6} animation={animation} theme={theme} />
          )}
        </div>
        <Skeleton height={24} width={132} borderRadius={9999} animation={animation} theme={theme} />
      </div>

      {/* Address Box */}
      <div className="wra-surface-muted mt-4 flex items-center justify-between gap-3 p-3.5">
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton height={10} width={140} borderRadius={4} animation={animation} theme={theme} />
          <Skeleton height={14} width="82%" borderRadius={6} animation={animation} theme={theme} />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Skeleton height={28} width={28} borderRadius={8} animation={animation} theme={theme} />
          <Skeleton height={28} width={28} borderRadius={8} animation={animation} theme={theme} />
        </div>
      </div>

      {/* Metadata Tiles */}
      <div
        className={`mt-4 grid gap-3 ${
          variant === 'contract'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : variant === 'watchlist'
              ? 'grid-cols-1 sm:grid-cols-3'
              : 'grid-cols-2'
        }`}
      >
        {Array.from({ length: variant === 'watchlist' ? 3 : 4 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70"
          >
            <Skeleton height={10} width="64%" borderRadius={4} animation={animation} theme={theme} />
            <Skeleton height={18} width="48%" borderRadius={6} animation={animation} theme={theme} className="mt-2" />
          </div>
        ))}
      </div>
    </div>
  );
}
