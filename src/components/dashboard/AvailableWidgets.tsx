import { CheckCircle2, Plus } from 'lucide-react';
import {
  DASHBOARD_WIDGET_CATEGORY_LABELS,
  DASHBOARD_WIDGET_MAP,
  DashboardWidgetConfig,
  DashboardWidgetId,
} from '@/types/dashboard';

interface AvailableWidgetsProps {
  hiddenWidgets: DashboardWidgetConfig[];
  onAddWidget: (widgetId: DashboardWidgetId) => void;
}

const CATEGORY_BADGE_CLASS: Record<string, string> = {
  stat: 'border-blue-200/80 bg-blue-50 text-blue-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
  chart: 'border-purple-200/80 bg-purple-50 text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300',
  panel: 'border-amber-200/80 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
};

export function AvailableWidgets({ hiddenWidgets, onAddWidget }: AvailableWidgetsProps) {
  if (hiddenWidgets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center dark:border-[#263654] dark:bg-[#0D1526]/60">
        <CheckCircle2 className="h-8 w-8 text-emerald-500" />
        <p className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
          All widgets are visible
        </p>
        <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
          Hide any card, chart, or panel from your dashboard to store it here without losing its settings.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {hiddenWidgets.map((item) => {
        const meta = DASHBOARD_WIDGET_MAP.get(item.widgetId);
        if (!meta) return null;

        return (
          <div
            key={item.widgetId}
            className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition hover:border-amber-300/90 dark:border-[#1E2D47] dark:bg-[#131E34] dark:hover:border-amber-500/40"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold text-slate-900 dark:text-white">{meta.name}</p>
                <span
                  className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${CATEGORY_BADGE_CLASS[meta.category]}`}
                >
                  {DASHBOARD_WIDGET_CATEGORY_LABELS[meta.category]}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {meta.description}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onAddWidget(item.widgetId)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300/90 bg-amber-400/90 px-2.5 py-1.5 text-[11px] font-bold text-slate-900 transition hover:bg-amber-300 dark:border-amber-400/40 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        );
      })}
    </div>
  );
}
