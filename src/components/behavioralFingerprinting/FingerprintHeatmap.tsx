import { useMemo, useState } from 'react';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface FingerprintHeatmapProps {
  matrix: number[][];
  timezone: string;
}

function getCellClass(count: number, max: number): string {
  if (count <= 0 || max <= 0) {
    return 'bg-slate-100 dark:bg-[#1A2640] text-transparent';
  }
  const ratio = count / max;
  if (ratio >= 0.75) return 'bg-amber-500 text-slate-950 font-bold';
  if (ratio >= 0.5) return 'bg-amber-400 text-slate-950';
  if (ratio >= 0.25) return 'bg-amber-300/90 text-slate-900 dark:bg-amber-500/50 dark:text-white';
  return 'bg-amber-100 text-amber-900 dark:bg-amber-500/25 dark:text-amber-200';
}

export function FingerprintHeatmap({ matrix, timezone }: FingerprintHeatmapProps) {
  const [hovered, setHovered] = useState<{ day: number; hour: number; count: number } | null>(null);

  const maxCount = useMemo(() => {
    let m = 0;
    for (const row of matrix || []) {
      for (const v of row || []) {
        if (v > m) m = v;
      }
    }
    return m;
  }, [matrix]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          Distribution by weekday & hour (<span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{timezone}</span>)
        </span>
        {hovered ? (
          <span className="rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
            {DAYS[hovered.day]} {String(hovered.hour).padStart(2, '0')}:00 — {hovered.count} tx{hovered.count === 1 ? '' : 's'}
          </span>
        ) : (
          <span className="text-[11px]">Hover any cell for exact transaction count</span>
        )}
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="min-w-[660px] space-y-1">
          <div className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1 text-center font-mono text-[10px] text-slate-400">
            <div />
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h}>{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</div>
            ))}
          </div>
          {DAYS.map((dayLabel, dayIdx) => (
            <div key={dayLabel} className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] items-center gap-1">
              <span className="pr-1 text-right text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {dayLabel}
              </span>
              {Array.from({ length: 24 }, (_, hourIdx) => {
                const count = matrix?.[dayIdx]?.[hourIdx] ?? 0;
                return (
                  <button
                    key={hourIdx}
                    type="button"
                    onMouseEnter={() => setHovered({ day: dayIdx, hour: hourIdx, count })}
                    onFocus={() => setHovered({ day: dayIdx, hour: hourIdx, count })}
                    onMouseLeave={() => setHovered(null)}
                    aria-label={`${dayLabel} ${String(hourIdx).padStart(2, '0')}:00 ${count} transactions`}
                    className={`flex h-6 items-center justify-center rounded text-[10px] transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-amber-400 ${getCellClass(count, maxCount)}`}
                  >
                    {count > 0 ? count : ''}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
        <span>Less</span>
        <span className="h-3 w-3 rounded bg-slate-100 dark:bg-[#1A2640]" />
        <span className="h-3 w-3 rounded bg-amber-100 dark:bg-amber-500/25" />
        <span className="h-3 w-3 rounded bg-amber-300 dark:bg-amber-500/50" />
        <span className="h-3 w-3 rounded bg-amber-400" />
        <span className="h-3 w-3 rounded bg-amber-500" />
        <span>More ({maxCount})</span>
      </div>
    </div>
  );
}
