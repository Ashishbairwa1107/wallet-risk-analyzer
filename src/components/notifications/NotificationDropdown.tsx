import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, ChevronRight, Inbox, RefreshCw, X } from 'lucide-react';
import { useNotifications } from '@/context/NotificationContext';
import { AppNotification } from '@/types/wallet';
import {
  formatRelativeTime,
  getNotificationTargetRoute,
  NOTIFICATION_CATEGORY_META,
} from './notificationHelpers';
import { toast } from 'sonner';

export function NotificationDropdown() {
  const [open, setOpen] = useState(false);
  const [busyAll, setBusyAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const {
    notifications,
    unreadCount,
    loading,
    error,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    if (open) {
      document.addEventListener('mousedown', handleOutsideClick);
      document.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleToggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      refreshNotifications();
    }
  };

  const handleNotificationClick = async (notification: AppNotification) => {
    if (!notification.isRead) {
      try {
        await markAsRead(notification.id);
      } catch {
        // Still allow navigation even if read update failed transiently
      }
    }
    setOpen(false);
    navigate(getNotificationTargetRoute(notification));
  };

  const handleMarkAllRead = async () => {
    setBusyAll(true);
    try {
      await markAllAsRead();
      toast.success('All notifications marked as read');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to mark notifications as read');
    } finally {
      setBusyAll(false);
    }
  };

  const latestItems = notifications.slice(0, 8);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8] dark:hover:bg-[#1e293b] dark:hover:text-[#F8FAFC]"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            data-testid="navbar-unread-badge"
            className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#38BDF8] px-1 text-[10px] font-bold leading-none text-slate-950 shadow-sm"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notification Center"
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-[#263449] dark:bg-[#172033] sm:w-96"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#263449]">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[#38BDF8]/15 px-2 py-0.5 text-[10px] font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                  {unreadCount} unread
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={busyAll}
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0284C7] transition hover:underline disabled:opacity-50 dark:text-[#38BDF8]"
                >
                  <CheckCheck className="h-3 w-3" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications panel"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-[#111827] dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-[#263449]">
            {loading && latestItems.length === 0 ? (
              <div className="space-y-2.5 p-4">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 animate-pulse rounded-lg bg-slate-100 dark:bg-[#111827]"
                  />
                ))}
              </div>
            ) : error ? (
              <div className="p-4 text-center text-xs">
                <p className="text-red-500">{error}</p>
                <button
                  type="button"
                  onClick={refreshNotifications}
                  className="mt-2 inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#263449] dark:text-slate-200 dark:hover:bg-[#111827]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              </div>
            ) : latestItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
                <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-[#111827] dark:text-[#94A3B8]">
                  <Inbox className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  No notifications yet.
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Important wallet analysis updates will appear here.
                </p>
              </div>
            ) : (
              latestItems.map((item) => {
                const meta =
                  NOTIFICATION_CATEGORY_META[item.type] ||
                  NOTIFICATION_CATEGORY_META.analysis_completed;
                const Icon = meta.icon;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-[#111827]/70 ${
                      !item.isRead
                        ? 'bg-[#38BDF8]/[0.06] dark:bg-[#38BDF8]/[0.07]'
                        : ''
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${meta.iconWrapperClass}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                          {item.title}
                        </p>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[10px] text-slate-400 dark:text-[#94A3B8]">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                          {!item.isRead && (
                            <span
                              aria-label="Unread"
                              className="h-2 w-2 rounded-full bg-[#38BDF8]"
                            />
                          )}
                        </div>
                      </div>

                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                        {item.message}
                      </p>

                      <div className="mt-1.5 flex items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                        {item.metadata?.riskCategory && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              item.metadata.riskCategory === 'Critical'
                                ? 'bg-red-500/15 text-red-500'
                                : item.metadata.riskCategory === 'High'
                                  ? 'bg-orange-500/15 text-orange-400'
                                  : item.metadata.riskCategory === 'Medium'
                                    ? 'bg-amber-500/15 text-amber-400'
                                    : 'bg-emerald-500/15 text-emerald-400'
                            }`}
                          >
                            {item.metadata.riskCategory} Risk
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-[#263449] dark:bg-[#111827]">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/notifications');
              }}
              className="flex w-full items-center justify-center gap-1 text-xs font-semibold text-[#0284C7] transition hover:text-[#38BDF8] dark:text-[#38BDF8]"
            >
              <span>View All Notifications</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
