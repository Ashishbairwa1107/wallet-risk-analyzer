import { Skeleton, SkeletonAnimation, SkeletonTheme } from './SkeletonBase';

export interface SkeletonGraphProps {
  heightClass?: string;
  showToolbar?: boolean;
  showSidePanel?: boolean;
  animation?: SkeletonAnimation;
  theme?: SkeletonTheme;
  className?: string;
}

const ABSTRACT_NODES = [
  { x: 50, y: 50, size: 46, isCenter: true },
  { x: 20, y: 26, size: 32 },
  { x: 80, y: 24, size: 34 },
  { x: 18, y: 74, size: 30 },
  { x: 82, y: 74, size: 32 },
  { x: 50, y: 16, size: 28 },
  { x: 50, y: 84, size: 28 },
];

/**
 * Graph visualization placeholder resembling abstract connected nodes and edges
 * without implying or fabricating real transaction relationships.
 */
export function SkeletonGraph({
  heightClass = 'h-[400px]',
  showToolbar = true,
  showSidePanel = false,
  animation = 'shimmer',
  theme,
  className = '',
}: SkeletonGraphProps) {
  const graphCard = (
    <div aria-hidden="true" className="wra-card overflow-hidden p-5">
      {/* Graph Header + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2.5">
          <Skeleton width={36} height={36} borderRadius={12} animation={animation} theme={theme} />
          <div className="space-y-1.5">
            <Skeleton height={14} width={186} borderRadius={6} animation={animation} theme={theme} />
            <Skeleton height={11} width={240} borderRadius={6} animation={animation} theme={theme} />
          </div>
        </div>

        {showToolbar && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Skeleton height={30} width={92} borderRadius={8} animation={animation} theme={theme} />
            <Skeleton height={30} width={30} borderRadius={8} animation={animation} theme={theme} />
            <Skeleton height={30} width={30} borderRadius={8} animation={animation} theme={theme} />
            <Skeleton height={30} width={30} borderRadius={8} animation={animation} theme={theme} />
          </div>
        )}
      </div>

      {/* Abstract Node-Link Canvas */}
      <div
        className={`relative mt-4 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-[#1E2D47] dark:bg-[#0D1526]/75 ${heightClass}`}
      >
        {/* Subtle dot grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-40"
          style={{
            backgroundImage: 'radial-gradient(var(--skeleton-base) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />

        {/* Abstract Connector Lines */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {ABSTRACT_NODES.slice(1).map((node, idx) => (
            <line
              key={idx}
              x1="50"
              y1="50"
              x2={node.x}
              y2={node.y}
              stroke="var(--skeleton-base)"
              strokeWidth="0.65"
              strokeDasharray="2 2"
            />
          ))}
          <line
            x1="20"
            y1="26"
            x2="50"
            y2="16"
            stroke="var(--skeleton-base)"
            strokeWidth="0.45"
            strokeDasharray="1.5 2"
          />
          <line
            x1="80"
            y1="24"
            x2="82"
            y2="74"
            stroke="var(--skeleton-base)"
            strokeWidth="0.45"
            strokeDasharray="1.5 2"
          />
        </svg>

        {/* Abstract Node Circles + Labels */}
        {ABSTRACT_NODES.map((node, idx) => (
          <div
            key={idx}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1.5"
            style={{ left: `${node.x}%`, top: `${node.y}%` }}
          >
            <Skeleton
              width={node.size}
              height={node.size}
              borderRadius={9999}
              animation={animation}
              theme={theme}
              className={node.isCenter ? 'ring-4 ring-white/80 dark:ring-[#131E34]/80' : ''}
            />
            <Skeleton
              width={node.isCenter ? 74 : 56}
              height={9}
              borderRadius={4}
              animation={animation}
              theme={theme}
            />
          </div>
        ))}
      </div>

      {/* Legend Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-1.5">
              <Skeleton width={10} height={10} borderRadius={9999} animation={animation} theme={theme} />
              <Skeleton height={10} width={58} borderRadius={4} animation={animation} theme={theme} />
            </div>
          ))}
        </div>
        <Skeleton height={10} width={116} borderRadius={4} animation={animation} theme={theme} />
      </div>
    </div>
  );

  if (!showSidePanel) {
    return <div className={className}>{graphCard}</div>;
  }

  return (
    <div className={`grid grid-cols-1 gap-6 xl:grid-cols-12 ${className}`.trim()}>
      <div className="xl:col-span-8">{graphCard}</div>
      <div aria-hidden="true" className="wra-card flex flex-col justify-between p-5 xl:col-span-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
            <div className="space-y-1.5">
              <Skeleton height={14} width={144} borderRadius={6} animation={animation} theme={theme} />
              <Skeleton height={11} width={180} borderRadius={6} animation={animation} theme={theme} />
            </div>
            <Skeleton height={22} width={64} borderRadius={9999} animation={animation} theme={theme} />
          </div>

          <div className="wra-surface-muted space-y-2 p-3.5">
            <Skeleton height={10} width={96} borderRadius={4} animation={animation} theme={theme} />
            <Skeleton height={14} width="90%" borderRadius={6} animation={animation} theme={theme} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70"
              >
                <Skeleton height={10} width="65%" borderRadius={4} animation={animation} theme={theme} />
                <Skeleton height={18} width="48%" borderRadius={6} animation={animation} theme={theme} className="mt-2" />
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-200/80 pt-4 dark:border-[#1E2D47]">
          <Skeleton height={34} width="48%" borderRadius={10} animation={animation} theme={theme} />
          <Skeleton height={34} width="48%" borderRadius={10} animation={animation} theme={theme} />
        </div>
      </div>
    </div>
  );
}
