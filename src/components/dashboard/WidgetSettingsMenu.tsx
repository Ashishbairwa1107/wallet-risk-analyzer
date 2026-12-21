import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  EyeOff,
  Maximize2,
  MoreVertical,
} from 'lucide-react';
import {
  DASHBOARD_WIDGET_SIZE_LABELS,
  DashboardWidgetSize,
} from '@/types/dashboard';

interface WidgetSettingsMenuProps {
  widgetName: string;
  currentSize: DashboardWidgetSize;
  allowedSizes: DashboardWidgetSize[];
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onResize: (size: DashboardWidgetSize) => void;
  onHide: () => void;
}

export function WidgetSettingsMenu({
  widgetName,
  currentSize,
  allowedSizes,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onResize,
  onHide,
}: WidgetSettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const canResize = allowedSizes.length > 1;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Widget options for ${widgetName}`}
        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/90 bg-white/95 text-slate-600 shadow-sm transition hover:border-amber-300 hover:text-amber-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 dark:border-[#263654] dark:bg-[#0D1526]/95 dark:text-slate-300 dark:hover:border-amber-400/50 dark:hover:text-amber-300"
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={`Actions for ${widgetName}`}
          className="absolute right-0 top-full z-40 mt-1.5 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-[#263654] dark:bg-[#0D1526]"
        >
          <p className="truncate border-b border-slate-100 px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:border-[#1E2D47] dark:text-slate-500">
            {widgetName}
          </p>

          <div className="py-1">
            <button
              type="button"
              role="menuitem"
              disabled={!canMoveUp}
              onClick={() => {
                onMoveUp();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-[#1A2640]"
            >
              <ArrowUp className="h-3.5 w-3.5 text-slate-400" />
              Move Up
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!canMoveDown}
              onClick={() => {
                onMoveDown();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-200 dark:hover:bg-[#1A2640]"
            >
              <ArrowDown className="h-3.5 w-3.5 text-slate-400" />
              Move Down
            </button>
          </div>

          {canResize && (
            <div className="border-t border-slate-100 py-1 dark:border-[#1E2D47]">
              <p className="flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                <Maximize2 className="h-3 w-3" />
                Resize
              </p>
              {allowedSizes.map((size) => {
                const meta = DASHBOARD_WIDGET_SIZE_LABELS[size];
                const isSelected = currentSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      onResize(size);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                      isSelected
                        ? 'bg-amber-50 font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#1A2640]'
                    }`}
                  >
                    <span>
                      {meta.label}{' '}
                      <span className="text-[10px] font-normal text-slate-400">({meta.hint})</span>
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />}
                  </button>
                );
              })}
            </div>
          )}

          <div className="border-t border-slate-100 pt-1 dark:border-[#1E2D47]">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onHide();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15"
            >
              <EyeOff className="h-3.5 w-3.5" />
              Hide Widget
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
