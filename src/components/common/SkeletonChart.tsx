import { Skeleton, SkeletonAnimation, SkeletonTheme } from './SkeletonBase';

export type SkeletonChartVariant =
  | 'bar'
  | 'line'
  | 'area'
  | 'donut'
  | 'horizontal-bar'
  | 'scatter';

export interface SkeletonChartProps {
  variant?: SkeletonChartVariant;
  heightClass?: string;
  showHeader?: boolean;
  showLegend?: boolean;
  showControls?: boolean;
  animation?: SkeletonAnimation;
  theme?: SkeletonTheme;
  className?: string;
}

const BAR_HEIGHTS = ['42%', '74%', '56%', '88%', '64%', '48%', '79%', '61%'];
const HORIZONTAL_WIDTHS = ['86%', '72%', '64%', '52%', '44%', '34%'];

/**
 * Chart-shaped skeleton placeholders matching Recharts containers (donut, area, line, bar, horizontal bar, scatter).
 */
export function SkeletonChart({
  variant = 'bar',
  heightClass = 'h-64',
  showHeader = true,
  showLegend = true,
  showControls = false,
  animation = 'shimmer',
  theme,
  className = '',
}: SkeletonChartProps) {
  return (
    <div aria-hidden="true" className={`wra-card p-5 ${className}`.trim()}>
      {showHeader && (
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-slate-200/75 pb-3 dark:border-[#1E2D47]">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton height={14} width={164} borderRadius={6} animation={animation} theme={theme} />
            <Skeleton height={11} width={128} borderRadius={6} animation={animation} theme={theme} />
          </div>
          {showControls ? (
            <div className="flex items-center gap-1.5">
              <Skeleton height={28} width={68} borderRadius={8} animation={animation} theme={theme} />
              <Skeleton height={28} width={68} borderRadius={8} animation={animation} theme={theme} />
            </div>
          ) : (
            <Skeleton
              width={32}
              height={32}
              borderRadius={12}
              animation={animation}
              theme={theme}
              className="shrink-0"
            />
          )}
        </div>
      )}

      {variant === 'donut' && (
        <div className="flex flex-col justify-between">
          <div className="relative flex h-52 w-full items-center justify-center">
            <div className="relative flex h-40 w-40 items-center justify-center">
              <Skeleton
                width={160}
                height={160}
                borderRadius={9999}
                animation={animation}
                theme={theme}
              />
              <div className="absolute flex h-24 w-24 flex-col items-center justify-center gap-1.5 rounded-full bg-white dark:bg-[#131E34]">
                <Skeleton height={22} width={44} borderRadius={6} animation={animation} theme={theme} />
                <Skeleton height={9} width={52} borderRadius={4} animation={animation} theme={theme} />
              </div>
            </div>
          </div>

          {showLegend && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-[#1E2D47] dark:bg-[#0D1526]/70"
                >
                  <div className="flex items-center gap-2">
                    <Skeleton
                      width={10}
                      height={10}
                      borderRadius={9999}
                      animation={animation}
                      theme={theme}
                    />
                    <Skeleton
                      height={11}
                      width={42}
                      borderRadius={4}
                      animation={animation}
                      theme={theme}
                    />
                  </div>
                  <Skeleton
                    height={11}
                    width={36}
                    borderRadius={4}
                    animation={animation}
                    theme={theme}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {variant === 'bar' && (
        <div className={`flex flex-col justify-between ${heightClass}`}>
          <div className="relative flex flex-1 items-end gap-2.5 border-b border-l border-slate-200/80 px-4 pb-2 pt-6 dark:border-[#1E2D47]">
            {/* Horizontal grid lines */}
            <div className="pointer-events-none absolute inset-x-0 top-6 flex h-[calc(100%-2rem)] flex-col justify-between">
              {[0, 1, 2, 3].map((g) => (
                <div
                  key={g}
                  className="h-px w-full border-t border-dashed border-slate-200/70 dark:border-[#1E2D47]"
                />
              ))}
            </div>

            {BAR_HEIGHTS.map((h, idx) => (
              <div key={idx} className="relative z-10 flex h-full flex-1 items-end justify-center">
                <Skeleton
                  width="100%"
                  height={h}
                  borderRadius="6px 6px 2px 2px"
                  animation={animation}
                  theme={theme}
                  className="max-w-[32px]"
                />
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 px-4">
            {BAR_HEIGHTS.map((_, idx) => (
              <Skeleton
                key={idx}
                height={9}
                width={22}
                borderRadius={4}
                animation={animation}
                theme={theme}
              />
            ))}
          </div>

          {showLegend && (
            <div className="mt-3 flex items-center justify-center gap-4">
              <Skeleton height={10} width={86} borderRadius={9999} animation={animation} theme={theme} />
            </div>
          )}
        </div>
      )}

      {(variant === 'area' || variant === 'line') && (
        <div className={`flex flex-col justify-between ${heightClass}`}>
          <div className="relative flex-1 overflow-hidden border-b border-l border-slate-200/80 p-4 dark:border-[#1E2D47]">
            <div className="flex h-full flex-col justify-between">
              {[0, 1, 2, 3].map((g) => (
                <div
                  key={g}
                  className="h-px w-full border-t border-dashed border-slate-200/70 dark:border-[#1E2D47]"
                />
              ))}
            </div>
            {/* Wave / Trend shape */}
            <div className="absolute inset-x-4 bottom-2 top-8 flex items-end">
              <svg
                viewBox="0 0 320 120"
                preserveAspectRatio="none"
                className="h-full w-full overflow-visible"
              >
                {variant === 'area' && (
                  <path
                    d="M0,92 C40,76 68,42 104,54 C140,66 168,26 208,38 C248,50 276,20 320,30 L320,120 L0,120 Z"
                    fill="var(--skeleton-base)"
                    fillOpacity="0.45"
                  />
                )}
                <path
                  d="M0,92 C40,76 68,42 104,54 C140,66 168,26 208,38 C248,50 276,20 320,30"
                  fill="none"
                  stroke="var(--skeleton-base)"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d="M0,104 C48,98 84,80 128,86 C172,92 200,66 244,72 C276,76 298,58 320,64"
                  fill="none"
                  stroke="var(--skeleton-highlight)"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 px-3">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <Skeleton
                key={idx}
                height={9}
                width={28}
                borderRadius={4}
                animation={animation}
                theme={theme}
              />
            ))}
          </div>

          {showLegend && (
            <div className="mt-3 flex items-center justify-center gap-4">
              <Skeleton height={10} width={92} borderRadius={9999} animation={animation} theme={theme} />
              <Skeleton height={10} width={92} borderRadius={9999} animation={animation} theme={theme} />
            </div>
          )}
        </div>
      )}

      {variant === 'horizontal-bar' && (
        <div className={`flex flex-col justify-between gap-3 py-2 ${heightClass}`}>
          {HORIZONTAL_WIDTHS.map((w, idx) => (
            <div key={idx} className="flex items-center gap-3">
              <Skeleton
                height={11}
                width={110}
                borderRadius={6}
                animation={animation}
                theme={theme}
                className="shrink-0"
              />
              <div className="flex-1">
                <Skeleton
                  height={18}
                  width={w}
                  borderRadius="0 6px 6px 0"
                  animation={animation}
                  theme={theme}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {variant === 'scatter' && (
        <div className={`relative flex flex-col justify-between ${heightClass}`}>
          <div className="relative flex-1 border-b border-l border-slate-200/80 p-4 dark:border-[#1E2D47]">
            <div className="flex h-full flex-col justify-between">
              {[0, 1, 2, 3].map((g) => (
                <div
                  key={g}
                  className="h-px w-full border-t border-dashed border-slate-200/70 dark:border-[#1E2D47]"
                />
              ))}
            </div>
            {[
              { left: '16%', top: '65%', size: 12 },
              { left: '28%', top: '46%', size: 16 },
              { left: '38%', top: '70%', size: 10 },
              { left: '52%', top: '34%', size: 18 },
              { left: '62%', top: '54%', size: 14 },
              { left: '74%', top: '24%', size: 15 },
              { left: '84%', top: '44%', size: 11 },
            ].map((dot, idx) => (
              <div
                key={idx}
                className="absolute"
                style={{ left: dot.left, top: dot.top }}
              >
                <Skeleton
                  width={dot.size}
                  height={dot.size}
                  borderRadius={9999}
                  animation={animation}
                  theme={theme}
                />
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex items-center justify-between px-4">
            {[0, 1, 2, 3, 4].map((idx) => (
              <Skeleton
                key={idx}
                height={9}
                width={32}
                borderRadius={4}
                animation={animation}
                theme={theme}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
