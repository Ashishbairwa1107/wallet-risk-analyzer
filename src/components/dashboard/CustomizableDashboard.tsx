import React, { useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import {
  DashboardWidgetCategory,
  DashboardWidgetConfig,
  DashboardWidgetId,
  DashboardWidgetSize,
} from '@/types/dashboard';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { DashboardLayoutControls } from './DashboardLayoutControls';
import { DashboardWidgetGrid } from './DashboardWidgetGrid';
import { DashboardCustomizationPanel } from './DashboardCustomizationPanel';

interface CustomizableDashboardProps {
  visibleWidgets: DashboardWidgetConfig[];
  hiddenWidgets: DashboardWidgetConfig[];
  visibleStatWidgets: DashboardWidgetConfig[];
  visibleContentWidgets: DashboardWidgetConfig[];
  isCustomizing: boolean;
  isPanelOpen: boolean;
  hasPendingChanges: boolean;
  saving: boolean;
  resetting: boolean;
  loadError: string | null;
  saveError: string | null;
  onEnterCustomization: () => void;
  onExitCustomization: () => void;
  onSetPanelOpen: (open: boolean) => void;
  onSave: () => Promise<boolean> | void;
  onDiscard: () => void;
  onReset: () => Promise<boolean> | void;
  onRetryLoad: () => void;
  onHideWidget: (widgetId: DashboardWidgetId) => void;
  onShowWidget: (widgetId: DashboardWidgetId) => void;
  onResizeWidget: (widgetId: DashboardWidgetId, size: DashboardWidgetSize) => void;
  onReorderWidget: (activeId: DashboardWidgetId, overId: DashboardWidgetId) => void;
  onMoveWidgetByOffset: (
    widgetId: DashboardWidgetId,
    direction: 'up' | 'down',
    category: DashboardWidgetCategory
  ) => void;
  renderWidget: (config: DashboardWidgetConfig) => React.ReactNode;
}

export function CustomizableDashboard({
  visibleWidgets,
  hiddenWidgets,
  visibleStatWidgets,
  visibleContentWidgets,
  isCustomizing,
  isPanelOpen,
  hasPendingChanges,
  saving,
  resetting,
  loadError,
  saveError,
  onEnterCustomization,
  onExitCustomization,
  onSetPanelOpen,
  onSave,
  onDiscard,
  onReset,
  onRetryLoad,
  onHideWidget,
  onShowWidget,
  onResizeWidget,
  onReorderWidget,
  onMoveWidgetByOffset,
  renderWidget,
}: CustomizableDashboardProps) {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const handleConfirmReset = async () => {
    setConfirmResetOpen(false);
    await onReset();
  };

  return (
    <div className="space-y-6">
      <DashboardLayoutControls
        isCustomizing={isCustomizing}
        hasPendingChanges={hasPendingChanges}
        saving={saving}
        resetting={resetting}
        hiddenCount={hiddenWidgets.length}
        loadError={loadError}
        saveError={saveError}
        onCustomize={onEnterCustomization}
        onDone={onExitCustomization}
        onOpenPanel={() => onSetPanelOpen(true)}
        onSave={onSave}
        onDiscard={onDiscard}
        onRequestReset={() => setConfirmResetOpen(true)}
        onRetryLoad={onRetryLoad}
      />

      {visibleWidgets.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white/80 px-6 py-16 text-center dark:border-[#263654] dark:bg-[#131E34]/60">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-600 dark:text-amber-300">
            <LayoutGrid className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
            Your dashboard canvas is empty
          </h3>
          <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            All widgets are currently hidden. Open the Customization Panel to add cards, charts, or panels back, or reset to the default layout.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isCustomizing) onEnterCustomization();
                onSetPanelOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
            >
              Browse Available Widgets
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="wra-btn-secondary"
            >
              Reset to Default
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI Statistic Cards Grid */}
          {visibleStatWidgets.length > 0 && (
            <DashboardWidgetGrid
              items={visibleStatWidgets}
              gridClassName="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              isCustomizing={isCustomizing}
              onReorder={onReorderWidget}
              onMoveUp={(id) => onMoveWidgetByOffset(id, 'up', 'stat')}
              onMoveDown={(id) => onMoveWidgetByOffset(id, 'down', 'stat')}
              onResize={onResizeWidget}
              onHide={onHideWidget}
              renderWidget={renderWidget}
            />
          )}

          {/* Charts & Activity Panels 12-Column Responsive Grid */}
          {visibleContentWidgets.length > 0 && (
            <DashboardWidgetGrid
              items={visibleContentWidgets}
              gridClassName="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-12"
              isCustomizing={isCustomizing}
              onReorder={onReorderWidget}
              onMoveUp={(id) => onMoveWidgetByOffset(id, 'up', 'panel')}
              onMoveDown={(id) => onMoveWidgetByOffset(id, 'down', 'panel')}
              onResize={onResizeWidget}
              onHide={onHideWidget}
              renderWidget={renderWidget}
            />
          )}
        </div>
      )}

      <DashboardCustomizationPanel
        open={isPanelOpen}
        visibleWidgets={visibleWidgets}
        hiddenWidgets={hiddenWidgets}
        hasPendingChanges={hasPendingChanges}
        saving={saving}
        resetting={resetting}
        onClose={() => onSetPanelOpen(false)}
        onShowWidget={onShowWidget}
        onHideWidget={onHideWidget}
        onResizeWidget={onResizeWidget}
        onMoveWidget={onMoveWidgetByOffset}
        onSave={onSave}
        onRequestReset={() => setConfirmResetOpen(true)}
      />

      <ConfirmationModal
        open={confirmResetOpen}
        title="Reset Dashboard Layout?"
        description="This will restore all dashboard statistic cards, charts, and widget panels back to their default order, visibility, and sizes. Your underlying analysis data will not be affected."
        confirmLabel="Reset Layout"
        variant="primary"
        onConfirm={handleConfirmReset}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
