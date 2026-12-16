import { Skeleton, SkeletonAnimation, SkeletonTheme } from './SkeletonBase';

export interface SkeletonCardProps {
  hasHeader?: boolean;
  hasIcon?: boolean;
  hasBadge?: boolean;
  lines?: number;
  hasFooter?: boolean;
  animation?: SkeletonAnimation;
  theme?: SkeletonTheme;
  className?: string;
}

/**
 * Reusable generic card skeleton matching `wra-card` container spacing and rounded corners.
 */
export function SkeletonCard({
  hasHeader = true,
  hasIcon = true,
  hasBadge = false,
  lines = 3,
  hasFooter = false,
  animation = 'shimmer',
  theme,
  className = '',
}: SkeletonCardProps) {
  const lineWidths = ['100%', '88%', '72%', '94%', '64%'];

  return (
    <div aria-hidden="true" className={`wra-card p-5 ${className}`.trim()}>
      {hasHeader && (
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/75 pb-3.5 dark:border-[#1E2D47]">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {hasIcon && (
              <Skeleton
                width={36}
                height={36}
                borderRadius={10}
                animation={animation}
                theme={theme}
                className="shrink-0"
              />
            )}
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton
                height={14}
                width="46%"
                borderRadius={6}
                animation={animation}
                theme={theme}
              />
              <Skeleton
                height={11}
                width="68%"
                borderRadius={6}
                animation={animation}
                theme={theme}
              />
            </div>
          </div>

          {hasBadge && (
            <Skeleton
              width={64}
              height={22}
              borderRadius={9999}
              animation={animation}
              theme={theme}
              className="shrink-0"
            />
          )}
        </div>
      )}

      {lines > 0 && (
        <div className={`${hasHeader ? 'mt-4' : ''} space-y-2.5`}>
          {Array.from({ length: lines }).map((_, idx) => (
            <Skeleton
              key={idx}
              height={12}
              width={lineWidths[idx % lineWidths.length]}
              borderRadius={6}
              animation={animation}
              theme={theme}
            />
          ))}
        </div>
      )}

      {hasFooter && (
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-200/75 pt-3 dark:border-[#1E2D47]">
          <Skeleton height={11} width="38%" borderRadius={6} animation={animation} theme={theme} />
          <Skeleton height={24} width={76} borderRadius={8} animation={animation} theme={theme} />
        </div>
      )}
    </div>
  );
}
