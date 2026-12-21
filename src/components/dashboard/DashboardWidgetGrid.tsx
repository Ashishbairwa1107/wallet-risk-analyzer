import React, { useState } from 'react';
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { GripVertical } from 'lucide-react';
import {
  DASHBOARD_WIDGET_CATEGORY_LABELS,
  DASHBOARD_WIDGET_MAP,
  DASHBOARD_WIDGET_SIZE_LABELS,
  DashboardWidgetConfig,
  DashboardWidgetId,
  DashboardWidgetSize,
} from '@/types/dashboard';
import { DashboardWidget } from './DashboardWidget';

interface DashboardWidgetGridProps {
  items: DashboardWidgetConfig[];
  gridClassName: string;
  isCustomizing: boolean;
  onReorder: (activeId: DashboardWidgetId, overId: DashboardWidgetId) => void;
  onMoveUp: (widgetId: DashboardWidgetId) => void;
  onMoveDown: (widgetId: DashboardWidgetId) => void;
  onResize: (widgetId: DashboardWidgetId, size: DashboardWidgetSize) => void;
  onHide: (widgetId: DashboardWidgetId) => void;
  renderWidget: (config: DashboardWidgetConfig) => React.ReactNode;
}

export function DashboardWidgetGrid({
  items,
  gridClassName,
  isCustomizing,
  onReorder,
  onMoveUp,
  onMoveDown,
  onResize,
  onHide,
  renderWidget,
}: DashboardWidgetGridProps) {
  const [activeId, setActiveId] = useState<DashboardWidgetId | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as DashboardWidgetId);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (over && active.id !== over.id) {
      onReorder(active.id as DashboardWidgetId, over.id as DashboardWidgetId);
    }
  };

  const handleDragCancel = () => {
    setActiveId(null);
  };

  if (items.length === 0) return null;

  const activeConfig = activeId ? items.find((i) => i.widgetId === activeId) : null;
  const activeMeta = activeId ? DASHBOARD_WIDGET_MAP.get(activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <SortableContext
        items={items.map((item) => item.widgetId)}
        strategy={rectSortingStrategy}
      >
        <div className={gridClassName}>
          {items.map((config, idx) => {
            const meta = DASHBOARD_WIDGET_MAP.get(config.widgetId);
            if (!meta) return null;

            return (
              <DashboardWidget
                key={config.widgetId}
                config={config}
                meta={meta}
                isCustomizing={isCustomizing}
                canMoveUp={idx > 0}
                canMoveDown={idx < items.length - 1}
                onMoveUp={() => onMoveUp(config.widgetId)}
                onMoveDown={() => onMoveDown(config.widgetId)}
                onResize={(size) => onResize(config.widgetId, size)}
                onHide={() => onHide(config.widgetId)}
              >
                {renderWidget(config)}
              </DashboardWidget>
            );
          })}
        </div>
      </SortableContext>

      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
        {activeConfig && activeMeta ? (
          <div className="flex items-center gap-3 rounded-2xl border-2 border-amber-400 bg-white/95 px-4 py-3 shadow-2xl backdrop-blur-sm dark:border-amber-400 dark:bg-[#0D1526]/95">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
              <GripVertical className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-slate-900 dark:text-white">
                {activeMeta.name}
              </p>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {DASHBOARD_WIDGET_CATEGORY_LABELS[activeMeta.category]}
                {activeMeta.allowedSizes.length > 1
                  ? ` · ${DASHBOARD_WIDGET_SIZE_LABELS[activeConfig.size].label}`
                  : ''}
              </p>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
