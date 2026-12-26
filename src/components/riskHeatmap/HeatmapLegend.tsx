import { Info } from 'lucide-react';
import { INTENSITY_STYLES } from './heatmapStyles';

interface HeatmapLegendProps {
  compact?: boolean;
  showUnavailable?: boolean;
  scaleNote?: string;
}

export function HeatmapLegend({
  compact = false,
  showUnavailable = true,
  scaleNote = 'Color represents descriptive activity or risk indicator intensity — never confirmed criminal activity.',
}: HeatmapLegendProps) {
  const items: Array<keyof typeof INTENSITY_STYLES> = [
    'low',
    'moderate',
    'elevated',
    'high',
    ...(showUnavailable ? (['unavailable'] as const) : []),
  ];

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-[11px] dark:border-[#1E2D47] dark:bg-[#0D1526]/80 ${
        compact ? 'py-2' : ''
      }`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Intensity Scale
        </span>
        {items.map((level) => {
          const s = INTENSITY_STYLES[level];
          const rangeText =
            level === 'low'
              ? '0–24'
              : level === 'moderate'
                ? '25–49'
                : level === 'elevated'
                  ? '50–74'
                  : level === 'high'
                    ? '75–100'
                    : 'Missing';
          return (
            <span key={level} className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
              <span
                aria-hidden="true"
                className={`inline-block h-3.5 w-3.5 rounded border ${s.bg} ${s.border}`}
              />
              <span>
                {s.label} <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">({rangeText})</span>
              </span>
            </span>
          );
        })}
      </div>

      {!compact && (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Info className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span>{scaleNote}</span>
        </span>
      )}
    </div>
  );
}
