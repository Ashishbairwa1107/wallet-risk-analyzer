import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  DASHBOARD_WIDGET_CATEGORY_LABELS,
  DASHBOARD_WIDGET_MAP,
  DASHBOARD_WIDGET_SIZE_LABELS,
  DashboardWidgetCategory,
  DashboardWidgetConfig,
  DashboardWidgetId,
  DashboardWidgetSize,
} from '@/types/dashboard';
import { AvailableWidgets } from './AvailableWidgets';

interface DashboardCustomizationPanelProps {
  open: boolean;
  visibleWidgets: DashboardWidgetConfig[];
  hiddenWidgets: DashboardWidgetConfig[];
  hasPendingChanges: boolean;
  saving: boolean;
  resetting: boolean;
  onClose: () => void;
  onShowWidget: (widgetId: DashboardWidgetId) => void;
  onHideWidget: (widgetId: DashboardWidgetId) => void;
  onResizeWidget: (widgetId: DashboardWidgetId, size: DashboardWidgetSize) => void;
  onMoveWidget: (
    widgetId: DashboardWidgetId,
    direction: 'up' | 'down',
    category: DashboardWidgetCategory
  ) => void;
  onSave: () => void;
  onRequestReset: () => void;
}

type PanelTab = 'available' | 'visible';

export function DashboardCustomizationPanel({
  open,
  visibleWidgets,
  hiddenWidgets,
  hasPendingChanges,
  saving,
  resetting,
  onClose,
  onShowWidget,
  onHideWidget,
  onResizeWidget,
  onMoveWidget,
  onSave,
  onRequestReset,
}: DashboardCustomizationPanelProps) {
  const [tab, setTab] = useState<PanelTab>(hiddenWidgets.length > 0 ? 'available' : 'visible');

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const visibleStats = visibleWidgets.filter(
    (w) => DASHBOARD_WIDGET_MAP.get(w.widgetId)?.category === 'stat'
  );
  const visibleContent = visibleWidgets.filter(
    (w) => DASHBOARD_WIDGET_MAP.get(w.widgetId)?.category !== 'stat'
  );

  const renderVisibleGroup = (
    title: string,
    group: DashboardWidgetConfig[],
    moveCategory: DashboardWidgetCategory
  ) => {
    if (group.length === 0) return null;
    return (
      <div className="space-y-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          {title} ({group.length})
        </p>
        {group.map((item, idx) => {
          const meta = DASHBOARD_WIDGET_MAP.get(item.widgetId);
          if (!meta) return null;
          const canResize = meta.allowedSizes.length > 1;
          return (
            <div
              key={item.widgetId}
              className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{meta.name}</p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <Eye className="h-2.5 w-2.5" />
                      Visible
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {DASHBOARD_WIDGET_CATEGORY_LABELS[meta.category]} · {meta.description}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveWidget(item.widgetId, 'up', moveCategory)}
                    aria-label={`Move ${meta.name} up`}
                    className="rounded-lg border border-slate-200 p-1 text-slate-500 transition hover:bg-slate-100 disabled:opacity-35 dark:border-[#263654] dark:text-slate-400 dark:hover:bg-[#1A2640]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === group.length - 1}
                    onClick={() => onMoveWidget(item.widgetId, 'down', moveCategory)}
                    aria-label={`Move ${meta.name} down`}
                    className="rounded-lg border border-slate-200 p-1 text-slate-500 transition hover:bg-slate-100 disabled:opacity-35 dark:border-[#263654] dark:text-slate-400 dark:hover:bg-[#1A2640]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onHideWidget(item.widgetId)}
                    aria-label={`Hide ${meta.name}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-600 transition hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400 dark:hover:bg-red-500/20"
                  >
                    <EyeOff className="h-3 w-3" />
                    Hide
                  </button>
                </div>
              </div>

              {canResize && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 dark:border-[#1E2D47]">
                  <span className="text-[10px] font-semibold text-slate-400">Size:</span>
                  {meta.allowedSizes.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => onResizeWidget(item.widgetId, size)}
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                        item.size === size
                          ? 'border-amber-400 bg-amber-400/25 text-amber-900 dark:border-amber-400/60 dark:bg-amber-500/20 dark:text-amber-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400'
                      }`}
                    >
                      {DASHBOARD_WIDGET_SIZE_LABELS[size].label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Dashboard customization panel"
    >
      <div
        className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-[#F5F6F8] shadow-2xl dark:border-[#1E2D47] dark:bg-[#0A1120]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-4 dark:border-[#1E2D47] dark:bg-[#0D1526]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-slate-950 shadow-sm">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Customization Panel
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Add, hide, reorder, or resize dashboard widgets
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close customization panel"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A2640] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
          <button
            type="button"
            onClick={() => setTab('available')}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              tab === 'available'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#131E34] dark:text-slate-300 dark:hover:bg-[#1A2640]'
            }`}
          >
            Available Widgets
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">
              {hiddenWidgets.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('visible')}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              tab === 'visible'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#131E34] dark:text-slate-300 dark:hover:bg-[#1A2640]'
            }`}
          >
            Visible Widgets
            <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[10px]">
              {visibleWidgets.length}
            </span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {tab === 'available' ? (
            <div>
              <p className="mb-2.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Hidden widgets retain their saved size and position preferences. Click Add to restore one to your dashboard.
              </p>
              <AvailableWidgets hiddenWidgets={hiddenWidgets} onAddWidget={onShowWidget} />
            </div>
          ) : (
            <div className="space-y-5">
              {visibleWidgets.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center dark:border-[#263654] dark:bg-[#131E34]">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    No widgets currently visible
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Open Available Widgets to add cards, charts, or panels back.
                  </p>
                </div>
              ) : (
                <>
                  {renderVisibleGroup('Statistic Cards', visibleStats, 'stat')}
                  {renderVisibleGroup('Charts & Activity Panels', visibleContent, 'panel')}
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-5 py-3.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
          <button
            type="button"
            onClick={onRequestReset}
            disabled={resetting || saving}
            className="wra-btn-secondary py-2"
          >
            {resetting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            Reset Layout
          </button>

          <button
            type="button"
            onClick={onSave}
            disabled={!hasPendingChanges || saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:from-emerald-500 hover:to-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? 'Saving...' : 'Save Layout'}
          </button>
        </div>
      </aside>
    </div>
  );
}
