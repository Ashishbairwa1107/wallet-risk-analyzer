import { Skeleton, SkeletonAnimation, SkeletonTheme } from './SkeletonBase';

export type SkeletonStatAccent =
  | 'orange'
  | 'green'
  | 'yellow'
  | 'amber'
  | 'red'
  | 'purple'
  | 'blue'
  | 'pink'
  | 'cyan';

const STAT_ACCENT_STYLES: Record<
  SkeletonStatAccent,
  { card: string; topBar: string }
> = {
  orange: {
    card: 'border-orange-200/90 bg-gradient-to-br from-orange-50/90 via-white to-amber-50/40 dark:border-orange-500/25 dark:from-orange-950/30 dark:via-[#131E34] dark:to-amber-950/20',
    topBar: 'from-orange-500 via-orange-400 to-amber-400',
  },
  green: {
    card: 'border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 via-white to-green-50/40 dark:border-emerald-500/25 dark:from-emerald-950/30 dark:via-[#131E34] dark:to-green-950/20',
    topBar: 'from-emerald-600 via-emerald-500 to-green-400',
  },
  yellow: {
    card: 'border-amber-200/90 bg-gradient-to-br from-yellow-50/90 via-white to-amber-50/50 dark:border-amber-500/25 dark:from-amber-950/30 dark:via-[#131E34] dark:to-yellow-950/20',
    topBar: 'from-amber-500 via-yellow-400 to-amber-300',
  },
  amber: {
    card: 'border-amber-200/90 bg-gradient-to-br from-amber-50/90 via-white to-yellow-50/40 dark:border-amber-500/25 dark:from-amber-950/30 dark:via-[#131E34] dark:to-yellow-950/20',
    topBar: 'from-amber-500 to-yellow-400',
  },
  red: {
    card: 'border-red-200/90 bg-gradient-to-br from-red-50/90 via-white to-rose-50/40 dark:border-red-500/25 dark:from-red-950/30 dark:via-[#131E34] dark:to-rose-950/20',
    topBar: 'from-red-600 via-red-500 to-rose-400',
  },
  purple: {
    card: 'border-purple-200/90 bg-gradient-to-br from-purple-50/90 via-white to-violet-50/40 dark:border-purple-500/25 dark:from-purple-950/30 dark:via-[#131E34] dark:to-violet-950/20',
    topBar: 'from-purple-600 via-purple-500 to-violet-400',
  },
  blue: {
    card: 'border-blue-200/90 bg-gradient-to-br from-blue-50/90 via-white to-sky-50/40 dark:border-blue-500/25 dark:from-blue-950/30 dark:via-[#131E34] dark:to-sky-950/20',
    topBar: 'from-blue-600 via-blue-500 to-sky-400',
  },
  pink: {
    card: 'border-pink-200/90 bg-gradient-to-br from-pink-50/90 via-white to-rose-50/40 dark:border-pink-500/25 dark:from-pink-950/30 dark:via-[#131E34] dark:to-rose-950/20',
    topBar: 'from-pink-600 via-pink-500 to-rose-400',
  },
  cyan: {
    card: 'border-cyan-200/90 bg-gradient-to-br from-cyan-50/90 via-white to-teal-50/40 dark:border-cyan-500/25 dark:from-cyan-950/30 dark:via-[#131E34] dark:to-teal-950/20',
    topBar: 'from-cyan-600 via-cyan-500 to-teal-400',
  },
};

export interface SkeletonStatCardProps {
  accent?: SkeletonStatAccent;
  /** InteractiveStatCard uses min-h-[150px] and rounded-[20px]; compact uses StatCard sizing. */
  variant?: 'interactive' | 'standard' | 'compact';
  showBadge?: boolean;
  animation?: SkeletonAnimation;
  theme?: SkeletonTheme;
  className?: string;
}

/**
 * Colourful KPI metric card skeleton matching `InteractiveStatCard` and `StatCard` dimensions.
 */
export function SkeletonStatCard({
  accent = 'blue',
  variant = 'interactive',
  showBadge = true,
  animation = 'shimmer',
  theme,
  className = '',
}: SkeletonStatCardProps) {
  const style = STAT_ACCENT_STYLES[accent];
  const minHClass =
    variant === 'interactive'
      ? 'min-h-[150px] rounded-[20px] p-5'
      : variant === 'compact'
        ? 'min-h-[104px] rounded-2xl p-4'
        : 'min-h-[132px] rounded-2xl p-5';

  return (
    <div
      aria-hidden="true"
      className={`relative flex h-full flex-col justify-between overflow-hidden border shadow-card dark:shadow-card-dark ${style.card} ${minHClass} ${className}`.trim()}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${style.topBar} opacity-55`}
      />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2.5">
          <Skeleton height={11} width="72%" borderRadius={6} animation={animation} theme={theme} />
          <Skeleton
            height={variant === 'compact' ? 24 : 30}
            width="42%"
            borderRadius={8}
            animation={animation}
            theme={theme}
          />
        </div>
        <Skeleton
          width={variant === 'compact' ? 32 : 44}
          height={variant === 'compact' ? 32 : 44}
          borderRadius={12}
          animation={animation}
          theme={theme}
          className="shrink-0"
        />
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-200/65 pt-2.5 dark:border-white/[0.06]">
        <Skeleton height={11} width="58%" borderRadius={6} animation={animation} theme={theme} />
        {showBadge && (
          <Skeleton
            height={18}
            width={48}
            borderRadius={9999}
            animation={animation}
            theme={theme}
            className="shrink-0"
          />
        )}
      </div>
    </div>
  );
}
