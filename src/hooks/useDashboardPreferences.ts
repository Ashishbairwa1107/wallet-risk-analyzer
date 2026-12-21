import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DASHBOARD_WIDGET_MAP,
  DashboardWidgetCategory,
  DashboardWidgetConfig,
  DashboardWidgetId,
  DashboardWidgetSize,
  getDefaultDashboardLayout,
} from '@/types/dashboard';
import {
  getDashboardPreferences,
  resetDashboardPreferences,
  saveDashboardPreferences,
} from '@/services/dashboardService';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { toast } from 'sonner';

function reindex(items: DashboardWidgetConfig[]): DashboardWidgetConfig[] {
  return items.map((item, idx) => ({
    ...item,
    order: idx + 1,
  }));
}

function areLayoutsEqual(a: DashboardWidgetConfig[], b: DashboardWidgetConfig[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (
      a[i].widgetId !== b[i].widgetId ||
      a[i].visible !== b[i].visible ||
      a[i].order !== b[i].order ||
      a[i].size !== b[i].size
    ) {
      return false;
    }
  }
  return true;
}

export function useDashboardPreferences() {
  const { user, isAuthenticated, isDemoSession } = useAuth();
  const { useDemoMode } = useSettings();

  const [savedLayout, setSavedLayout] = useState<DashboardWidgetConfig[]>(() =>
    getDefaultDashboardLayout()
  );
  const [draftLayout, setDraftLayout] = useState<DashboardWidgetConfig[]>(() =>
    getDefaultDashboardLayout()
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isDefault, setIsDefault] = useState<boolean>(true);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isCustomizing, setIsCustomizing] = useState<boolean>(false);
  const [isPanelOpen, setIsPanelOpen] = useState<boolean>(false);

  const effectiveDemoMode = useDemoMode || (!isAuthenticated && isDemoSession);
  const userId = user?.id ?? (effectiveDemoMode ? 'demo' : null);

  const loadPreferences = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getDashboardPreferences({
        useDemoMode: effectiveDemoMode,
        userId,
      });
      setSavedLayout(res.layout);
      setDraftLayout(res.layout);
      setIsDefault(res.isDefault);
      setUpdatedAt(res.updatedAt);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to load saved dashboard preferences.';
      setLoadError(message);
      const fallback = getDefaultDashboardLayout();
      setSavedLayout(fallback);
      setDraftLayout(fallback);
      setIsDefault(true);
    } finally {
      setLoading(false);
    }
  }, [effectiveDemoMode, userId]);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  const activeLayout = isCustomizing ? draftLayout : savedLayout;

  const hasPendingChanges = useMemo(
    () => !areLayoutsEqual(savedLayout, draftLayout),
    [savedLayout, draftLayout]
  );

  const toggleWidgetVisibility = useCallback((widgetId: DashboardWidgetId, nextVisible?: boolean) => {
    setSaveError(null);
    setDraftLayout((prev) =>
      reindex(
        prev.map((item) => {
          if (item.widgetId !== widgetId) return item;
          return {
            ...item,
            visible: nextVisible !== undefined ? nextVisible : !item.visible,
          };
        })
      )
    );
  }, []);

  const hideWidget = useCallback(
    (widgetId: DashboardWidgetId) => toggleWidgetVisibility(widgetId, false),
    [toggleWidgetVisibility]
  );

  const showWidget = useCallback(
    (widgetId: DashboardWidgetId) => toggleWidgetVisibility(widgetId, true),
    [toggleWidgetVisibility]
  );

  const resizeWidget = useCallback((widgetId: DashboardWidgetId, nextSize: DashboardWidgetSize) => {
    const meta = DASHBOARD_WIDGET_MAP.get(widgetId);
    if (!meta || !meta.allowedSizes.includes(nextSize)) return;
    setSaveError(null);
    setDraftLayout((prev) =>
      reindex(
        prev.map((item) => (item.widgetId === widgetId ? { ...item, size: nextSize } : item))
      )
    );
  }, []);

  const reorderWithinCategory = useCallback(
    (activeId: DashboardWidgetId, overId: DashboardWidgetId) => {
      if (activeId === overId) return;
      setSaveError(null);
      setDraftLayout((prev) => {
        const fromIdx = prev.findIndex((i) => i.widgetId === activeId);
        const toIdx = prev.findIndex((i) => i.widgetId === overId);
        if (fromIdx === -1 || toIdx === -1) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(toIdx, 0, moved);
        return reindex(copy);
      });
    },
    []
  );

  const moveWidgetByOffset = useCallback(
    (widgetId: DashboardWidgetId, direction: 'up' | 'down', category?: DashboardWidgetCategory) => {
      setSaveError(null);
      setDraftLayout((prev) => {
        const matchIndices = prev
          .map((item, idx) => ({ item, idx }))
          .filter(({ item }) => {
            if (!item.visible) return false;
            if (!category) return true;
            const meta = DASHBOARD_WIDGET_MAP.get(item.widgetId);
            if (!meta) return false;
            return category === 'stat' ? meta.category === 'stat' : meta.category !== 'stat';
          });

        const pos = matchIndices.findIndex((x) => x.item.widgetId === widgetId);
        if (pos === -1) return prev;
        const swapPos = direction === 'up' ? pos - 1 : pos + 1;
        if (swapPos < 0 || swapPos >= matchIndices.length) return prev;

        const idxA = matchIndices[pos].idx;
        const idxB = matchIndices[swapPos].idx;
        const copy = [...prev];
        const temp = copy[idxA];
        copy[idxA] = copy[idxB];
        copy[idxB] = temp;
        return reindex(copy);
      });
    },
    []
  );

  const enterCustomization = useCallback(() => {
    setDraftLayout(savedLayout);
    setSaveError(null);
    setIsCustomizing(true);
    setIsPanelOpen(true);
  }, [savedLayout]);

  const exitCustomization = useCallback(() => {
    setIsCustomizing(false);
    setIsPanelOpen(false);
    setSaveError(null);
  }, []);

  const discardChanges = useCallback(() => {
    setDraftLayout(savedLayout);
    setSaveError(null);
    toast.info('Unsaved layout changes discarded');
  }, [savedLayout]);

  const saveLayout = useCallback(async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const res = await saveDashboardPreferences(draftLayout, {
        useDemoMode: effectiveDemoMode,
        userId,
      });
      setSavedLayout(res.layout);
      setDraftLayout(res.layout);
      setIsDefault(res.isDefault);
      setUpdatedAt(res.updatedAt);
      toast.success('Dashboard layout saved');
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save dashboard layout. Please try again.';
      setSaveError(message);
      toast.error(message);
      return false;
    } finally {
      setSaving(false);
    }
  }, [draftLayout, effectiveDemoMode, userId]);

  const resetLayout = useCallback(async () => {
    setResetting(true);
    setSaveError(null);
    try {
      const res = await resetDashboardPreferences({
        useDemoMode: effectiveDemoMode,
        userId,
      });
      setSavedLayout(res.layout);
      setDraftLayout(res.layout);
      setIsDefault(true);
      setUpdatedAt(res.updatedAt);
      toast.success('Dashboard layout reset to default');
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to reset dashboard layout.';
      setSaveError(message);
      toast.error(message);
      return false;
    } finally {
      setResetting(false);
    }
  }, [effectiveDemoMode, userId]);

  const visibleWidgets = useMemo(
    () => activeLayout.filter((item) => item.visible),
    [activeLayout]
  );

  const hiddenWidgets = useMemo(
    () => activeLayout.filter((item) => !item.visible),
    [activeLayout]
  );

  const visibleStatWidgets = useMemo(
    () =>
      visibleWidgets.filter((item) => DASHBOARD_WIDGET_MAP.get(item.widgetId)?.category === 'stat'),
    [visibleWidgets]
  );

  const visibleContentWidgets = useMemo(
    () =>
      visibleWidgets.filter((item) => DASHBOARD_WIDGET_MAP.get(item.widgetId)?.category !== 'stat'),
    [visibleWidgets]
  );

  return {
    layout: activeLayout,
    savedLayout,
    draftLayout,
    visibleWidgets,
    hiddenWidgets,
    visibleStatWidgets,
    visibleContentWidgets,
    loading,
    saving,
    resetting,
    loadError,
    saveError,
    isDefault,
    updatedAt,
    isCustomizing,
    isPanelOpen,
    setIsPanelOpen,
    hasPendingChanges,
    loadPreferences,
    enterCustomization,
    exitCustomization,
    discardChanges,
    saveLayout,
    resetLayout,
    hideWidget,
    showWidget,
    toggleWidgetVisibility,
    resizeWidget,
    reorderWithinCategory,
    moveWidgetByOffset,
  };
}
