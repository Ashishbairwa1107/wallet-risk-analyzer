export function HeatmapSkeleton({ rows = 5, cols = 10 }: { rows?: number; cols?: number }) {
  return (
    <div className="wra-card p-5" aria-busy="true" aria-label="Loading heatmap visualization">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="wra-skeleton wra-skeleton-shimmer h-4 w-48 rounded-md" />
          <div className="wra-skeleton wra-skeleton-shimmer h-3 w-72 rounded-md" />
        </div>
        <div className="wra-skeleton wra-skeleton-shimmer h-8 w-32 rounded-xl" />
      </div>

      <div className="space-y-2 overflow-hidden">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="grid gap-1.5" style={{ gridTemplateColumns: `120px repeat(${cols}, minmax(0, 1fr))` }}>
            <div className="wra-skeleton wra-skeleton-shimmer h-9 rounded-lg" />
            {Array.from({ length: cols }).map((__, c) => (
              <div key={c} className="wra-skeleton wra-skeleton-shimmer h-9 rounded-lg" />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-4 flex gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="wra-skeleton wra-skeleton-shimmer h-4 w-24 rounded-md" />
        ))}
      </div>
    </div>
  );
}
