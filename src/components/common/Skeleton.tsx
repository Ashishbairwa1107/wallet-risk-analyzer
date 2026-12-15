interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl bg-slate-200/80 dark:bg-[#1A2640]/80 ${className}`}
    />
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard analytics">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="wra-card min-h-[150px] rounded-[20px] p-5">
            <div className="flex items-start justify-between">
              <div className="space-y-2.5">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-8 w-16" />
              </div>
              <Skeleton className="h-11 w-11 rounded-xl" />
            </div>
            <Skeleton className="mt-6 h-3 w-36" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="wra-card min-h-[150px] rounded-[20px] p-5">
            <div className="flex items-start justify-between">
              <div className="space-y-2.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-8 w-14" />
              </div>
              <Skeleton className="h-11 w-11 rounded-xl" />
            </div>
            <Skeleton className="mt-6 h-3 w-32" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {[1, 2, 3].map((i) => (
          <div key={i} className="wra-card p-5 lg:col-span-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-1.5 h-3 w-28" />
            <Skeleton className="mt-4 h-56 w-full" />
          </div>
        ))}
      </div>

      <div className="wra-card p-5">
        <Skeleton className="h-5 w-48" />
        <div className="mt-4 space-y-3">
          {[1, 2, 3, 4, 5].map((r) => (
            <Skeleton key={r} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading records" className="wra-card p-5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-[#1E2D47]">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-7 w-32" />
      </div>
      <div className="mt-4 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <Skeleton key={idx} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
