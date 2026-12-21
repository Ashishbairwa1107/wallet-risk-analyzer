import {
  AlertCircle,
  Check,
  LayoutGrid,
  Loader2,
  PanelRightOpen,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';

interface DashboardLayoutControlsProps {
  isCustomizing: boolean;
  hasPendingChanges: boolean;
  saving: boolean;
  resetting: boolean;
  hiddenCount: number;
  loadError: string | null;
  saveError: string | null;
  onCustomize: () => void;
  onDone: () => void;
  onOpenPanel: () => void;
  onSave: () => void;
  onDiscard: () => void;
  onRequestReset: () => void;
  onRetryLoad: () => void;
}

export function DashboardLayoutControls({
  isCustomizing,
  hasPendingChanges,
  saving,
  resetting,
  hiddenCount,
  loadError,
  saveError,
  onCustomize,
  onDone,
  onOpenPanel,
  onSave,
  onDiscard,
  onRequestReset,
  onRetryLoad,
}: DashboardLayoutControlsProps) {
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 bg-white/90 px-4 py-3 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]/90">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <LayoutGrid className="h-4 w-4 text-amber-500" />
            <span>Workspace Layout</span>
          </div>

          {isCustomizing ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/90 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-300"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
              Customization Mode
            </span>
          ) : (
            hiddenCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400">
                {hiddenCount} hidden widget{hiddenCount === 1 ? '' : 's'}
              </span>
            )
          )}

          {isCustomizing && hasPendingChanges && (
            <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300">
              Unsaved changes
            </span>
          )}

          {isCustomizing && (
            <p className="hidden text-[11px] text-slate-500 dark:text-slate-400 xl:block">
              Drag cards using the grip handle or use widget menus to reorder, resize, or hide.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCustomizing ? (
            <>
              <button
                type="button"
                onClick={onCustomize}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/90 bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-900 shadow-sm shadow-amber-500/20 transition hover:bg-amber-300 active:scale-[0.98] dark:border-amber-400/50 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Customize Dashboard
              </button>
              <button
                type="button"
                onClick={onRequestReset}
                disabled={resetting}
                className="wra-btn-secondary py-2"
              >
                {resetting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                Reset Layout
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenPanel}
                className="wra-btn-secondary py-2"
              >
                <PanelRightOpen className="h-3.5 w-3.5 text-amber-500" />
                Manage Widgets
                {hiddenCount > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                    {hiddenCount}
                  </span>
                )}
              </button>

              {hasPendingChanges && (
                <>
                  <button
                    type="button"
                    onClick={onDiscard}
                    disabled={saving}
                    className="wra-btn-secondary py-2"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    Discard
                  </button>
                  <button
                    type="button"
                    onClick={onSave}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-emerald-500/20 transition hover:from-emerald-500 hover:to-teal-400 active:scale-[0.98] disabled:opacity-60"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {saving ? 'Saving...' : 'Save Layout'}
                  </button>
                </>
              )}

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
                onClick={onDone}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:border-[#39507A] dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                {hasPendingChanges ? <X className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                Done
              </button>
            </>
          )}
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            Using default layout because saved preferences could not be loaded: {loadError}
          </span>
          <button
            type="button"
            onClick={onRetryLoad}
            className="font-semibold underline underline-offset-2 hover:opacity-80"
          >
            Retry
          </button>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-300/80 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            {saveError}
          </span>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="font-semibold underline underline-offset-2 hover:opacity-80"
          >
            Retry Save
          </button>
        </div>
      )}
    </div>
  );
}
