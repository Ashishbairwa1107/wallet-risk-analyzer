import { Skeleton, SkeletonAnimation, SkeletonRegion, SkeletonTheme } from './SkeletonBase';

export interface SkeletonTableProps {
  rows?: number;
  columns?: number;
  showHeader?: boolean;
  showToolbar?: boolean;
  showPagination?: boolean;
  label?: string;
  animation?: SkeletonAnimation;
  theme?: SkeletonTheme;
  className?: string;
}

const COLUMN_WIDTHS = ['w-36', 'w-24', 'w-20', 'w-24', 'w-28', 'w-20', 'w-24'];

/**
 * Reusable table skeleton preserving exact `wra-card`, `wra-table-head`,
 * and `wra-table-row` structure so swapping to real tables causes zero layout jump.
 */
export function SkeletonTable({
  rows = 6,
  columns = 6,
  showHeader = true,
  showToolbar = false,
  showPagination = false,
  label = 'Loading table records',
  animation = 'shimmer',
  theme,
  className = '',
}: SkeletonTableProps) {
  const colCount = Math.max(2, Math.min(columns, 9));

  return (
    <SkeletonRegion
      label={label}
      className={`wra-card overflow-hidden ${className}`.trim()}
    >
      {showHeader && (
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 p-5 dark:border-[#1E2D47] sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <Skeleton height={16} width={176} borderRadius={6} animation={animation} theme={theme} />
            <Skeleton height={12} width={240} borderRadius={6} animation={animation} theme={theme} />
          </div>
          {showToolbar && (
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton height={34} width={180} borderRadius={10} animation={animation} theme={theme} />
              <Skeleton height={34} width={128} borderRadius={10} animation={animation} theme={theme} />
              <Skeleton height={34} width={112} borderRadius={10} animation={animation} theme={theme} />
            </div>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="wra-table-head">
            <tr>
              {Array.from({ length: colCount }).map((_, colIdx) => (
                <th
                  key={colIdx}
                  className={`px-4 py-3.5 ${colIdx === colCount - 1 ? 'text-right' : ''}`}
                >
                  <Skeleton
                    height={10}
                    width={colIdx === 0 ? 96 : colIdx === colCount - 1 ? 56 : 72}
                    borderRadius={5}
                    animation={animation}
                    theme={theme}
                    className={colIdx === colCount - 1 ? 'ml-auto' : ''}
                  />
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx} className="wra-table-row">
                {Array.from({ length: colCount }).map((__, colIdx) => {
                  const isFirst = colIdx === 0;
                  const isLast = colIdx === colCount - 1;
                  const isBadgeCol = colIdx === 3;
                  const widthCls = COLUMN_WIDTHS[colIdx % COLUMN_WIDTHS.length];

                  return (
                    <td key={colIdx} className="px-4 py-3.5">
                      {isFirst ? (
                        <div className="flex items-center gap-2">
                          <Skeleton
                            height={14}
                            width={128}
                            borderRadius={6}
                            animation={animation}
                            theme={theme}
                          />
                          <Skeleton
                            height={22}
                            width={22}
                            borderRadius={6}
                            animation={animation}
                            theme={theme}
                          />
                        </div>
                      ) : isBadgeCol ? (
                        <Skeleton
                          height={22}
                          width={76}
                          borderRadius={9999}
                          animation={animation}
                          theme={theme}
                        />
                      ) : isLast ? (
                        <div className="flex justify-end gap-1.5">
                          <Skeleton
                            height={26}
                            width={62}
                            borderRadius={8}
                            animation={animation}
                            theme={theme}
                          />
                          <Skeleton
                            height={26}
                            width={26}
                            borderRadius={8}
                            animation={animation}
                            theme={theme}
                          />
                        </div>
                      ) : (
                        <Skeleton
                          height={13}
                          borderRadius={6}
                          animation={animation}
                          theme={theme}
                          className={widthCls}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showPagination && (
        <div className="flex items-center justify-between border-t border-slate-200/80 px-5 py-3 dark:border-[#1E2D47]">
          <Skeleton height={12} width={140} borderRadius={6} animation={animation} theme={theme} />
          <div className="flex items-center gap-1.5">
            <Skeleton height={28} width={28} borderRadius={8} animation={animation} theme={theme} />
            <Skeleton height={28} width={28} borderRadius={8} animation={animation} theme={theme} />
            <Skeleton height={28} width={28} borderRadius={8} animation={animation} theme={theme} />
          </div>
        </div>
      )}
    </SkeletonRegion>
  );
}
