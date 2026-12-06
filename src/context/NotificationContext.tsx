import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppNotification, NotificationPreferences } from '@/types/wallet';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { isApiConfigured } from '@/services/api';
import {
  clearAllNotifications as clearAllNotificationsApi,
  deleteNotificationById,
  getNotificationPreferences,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  updateNotificationPreferences,
} from '@/services/notificationService';

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  preferences: NotificationPreferences;
  preferencesLoading: boolean;
  refreshNotifications: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  clearAllNotifications: () => Promise<void>;
  savePreferences: (partial: Partial<NotificationPreferences>) => Promise<NotificationPreferences>;
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  analysisCompleted: true,
  highRisk: true,
  reportGenerated: true,
};

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

const POLL_INTERVAL_MS = 30000;

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isDemoSession } = useAuth();
  const { useDemoMode } = useSettings();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_PREFERENCES);
  const [preferencesLoading, setPreferencesLoading] = useState<boolean>(false);

  const effectiveDemoMode = useDemoMode || (!isAuthenticated && isDemoSession) || !isApiConfigured();
  const canQuery = isAuthenticated || effectiveDemoMode;
  const unreadRef = useRef<number>(unreadCount);
  unreadRef.current = unreadCount;

  const refreshNotifications = useCallback(async () => {
    if (!canQuery) {
      setNotifications([]);
      setUnreadCount(0);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await listNotifications(
        { page: 1, limit: 15 },
        { useDemoMode: effectiveDemoMode }
      );
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [canQuery, effectiveDemoMode]);

  const refreshUnreadCount = useCallback(async () => {
    if (!canQuery) {
      setUnreadCount(0);
      return;
    }
    try {
      const count = await getUnreadNotificationCount({ useDemoMode: effectiveDemoMode });
      const prev = unreadRef.current;
      setUnreadCount(count);
      if (count !== prev) {
        const res = await listNotifications(
          { page: 1, limit: 15 },
          { useDemoMode: effectiveDemoMode }
        );
        setNotifications(res.notifications);
      }
    } catch {
      // keep lightweight count polling silent on transient network blips
    }
  }, [canQuery, effectiveDemoMode]);

  const loadPreferences = useCallback(async () => {
    if (!canQuery) {
      setPreferences(DEFAULT_PREFERENCES);
      return;
    }
    setPreferencesLoading(true);
    try {
      const prefs = await getNotificationPreferences({ useDemoMode: effectiveDemoMode });
      setPreferences(prefs);
    } catch {
      // retain defaults if preferences cannot be fetched yet
    } finally {
      setPreferencesLoading(false);
    }
  }, [canQuery, effectiveDemoMode]);

  useEffect(() => {
    refreshNotifications();
    loadPreferences();
  }, [refreshNotifications, loadPreferences]);

  // Lightweight periodic unread-count polling only when authenticated in live API mode and tab is visible
  useEffect(() => {
    if (!isAuthenticated || effectiveDemoMode) {
      return undefined;
    }

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshUnreadCount();
      }
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [isAuthenticated, effectiveDemoMode, refreshUnreadCount]);

  const markAsRead = useCallback(
    async (id: string) => {
      const { notification, unreadCount: nextUnread } = await markNotificationAsRead(id, {
        useDemoMode: effectiveDemoMode,
      });
      setNotifications((prev) => prev.map((n) => (n.id === id ? notification : n)));
      setUnreadCount(nextUnread);
    },
    [effectiveDemoMode]
  );

  const markAllAsRead = useCallback(async () => {
    const { unreadCount: nextUnread } = await markAllNotificationsAsRead({
      useDemoMode: effectiveDemoMode,
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(nextUnread);
  }, [effectiveDemoMode]);

  const deleteNotification = useCallback(
    async (id: string) => {
      const { unreadCount: nextUnread } = await deleteNotificationById(id, {
        useDemoMode: effectiveDemoMode,
      });
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      setUnreadCount(nextUnread);
    },
    [effectiveDemoMode]
  );

  const clearAllNotifications = useCallback(async () => {
    await clearAllNotificationsApi({ useDemoMode: effectiveDemoMode });
    setNotifications([]);
    setUnreadCount(0);
  }, [effectiveDemoMode]);

  const savePreferences = useCallback(
    async (partial: Partial<NotificationPreferences>): Promise<NotificationPreferences> => {
      const updated = await updateNotificationPreferences(partial, {
        useDemoMode: effectiveDemoMode,
      });
      setPreferences(updated);
      return updated;
    },
    [effectiveDemoMode]
  );

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        error,
        preferences,
        preferencesLoading,
        refreshNotifications,
        refreshUnreadCount,
        markAsRead,
        markAllAsRead,
        deleteNotification,
        clearAllNotifications,
        savePreferences,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within NotificationProvider');
  }
  return ctx;
}
