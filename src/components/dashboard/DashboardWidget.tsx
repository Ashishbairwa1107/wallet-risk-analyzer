import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical } from 'lucide-react';
import {
  DASHBOARD_WIDGET_SIZE_LABELS,
  DashboardWidgetConfig,
  DashboardWidgetMeta,
  DashboardWidgetSize,
} from '@/types/dashboard';
import { WidgetSettingsMenu } from './WidgetSettingsMenu';

interface DashboardWidgetProps {
  config: DashboardWidgetConfig;
  meta: DashboardWidgetMeta;
  isCustomizing: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onResize: (size: DashboardWidgetSize) => void;
  onHide: () => void;
  className?: string;
  children: React.ReactNode;
}

export function getWidgetSpanClasses(
  meta: DashboardWidgetMeta,
  size: DashboardWidgetSize
): string {
  if (meta.category === 'stat') {
    return 'col-span-1';
  }
  switch (size) {
    case 'small':
      return 'col-span-1 md:col-span-1 lg:col-span-4';
    case 'medium':
      return 'col-span-1 md:col-span-2 lg:col-span-6';
    case 'large':
    default:
      return 'col-span-1 md:col-span-2 lg:col-span-12';
  }
}

export function DashboardWidget({
  config,
  meta,
  isCustomizing,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onResize,
  onHide,
  className = '',
  children,
}: DashboardWidgetProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({
    id: config.widgetId,
    disabled: !isCustomizing,
  });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  const spanClasses = getWidgetSpanClasses(meta, config.size);
  const sizeLabel = DASHBOARD_WIDGET_SIZE_LABELS[config.size]?.label;

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-widget-id={config.widgetId}
      className={`group/widget relative min-w-0 ${spanClasses} ${
        isDragging ? 'z-20 opacity-40' : 'opacity-100'
      } ${className}`}
    >
      {/* Drop target highlight ring */}
      {isCustomizing && isOver && !isDragging && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 z-20 rounded-[22px] border-2 border-dashed border-amber-400 bg-amber-400/[0.06]"
        />
      )}

      {/* Customization Frame & Controls */}
      {isCustomizing && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-[20px] border-2 border-dashed border-amber-400/55 transition-colors group-hover/widget:border-amber-400 dark:border-amber-400/45 dark:group-hover/widget:border-amber-400"
        />
      )}

      {isCustomizing && (
        <div className="absolute right-2.5 top-2.5 z-30 flex items-center gap-1 rounded-xl border border-amber-300/90 bg-white/95 p-1 shadow-md backdrop-blur-sm dark:border-amber-500/40 dark:bg-[#0D1526]/95">
          {meta.allowedSizes.length > 1 && (
            <span className="hidden px-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 sm:inline">
              {sizeLabel}
            </span>
          )}

          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Drag ${meta.name}`}
            title="Drag to reorder"
            className="flex h-7 w-7 cursor-grab items-center justify-center rounded-lg border border-amber-200/90 bg-amber-50 text-amber-700 transition hover:bg-amber-100 active:cursor-grabbing dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
            style={{ touchAction: 'none' }}
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>

          <WidgetSettingsMenu
            widgetName={meta.name}
            currentSize={config.size}
            allowedSizes={meta.allowedSizes}
            canMoveUp={canMoveUp}
            canMoveDown={canMoveDown}
            onMoveUp={onMoveUp}
            onMoveDown={onMoveDown}
            onResize={onResize}
            onHide={onHide}
          />
        </div>
      )}

      {/* Widget Content (disable accidental navigation on KPI cards during edit mode) */}
      <div
        className={`h-full min-w-0 ${
          isCustomizing && meta.category === 'stat' ? 'pointer-events-none select-none' : ''
        }`}
      >
        {children}
      </div>
    </div>
  );
}
