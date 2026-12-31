import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  Download,
  ExternalLink,
  Filter,
  Loader2,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { CopyButton } from '@/components/common/CopyButton';
import { RiskBadge } from '@/components/common/RiskBadge';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { NotificationsSkeleton } from '@/components/common/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { useNotifications } from '@/context/NotificationContext';
import { isApiConfigured } from '@/services/api';
import { listNotifications } from '@/services/notificationService';
import { downloadWalletReportPdf } from '@/services/walletService';
import { AppNotification, NotificationType } from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import {
  formatRelativeTime,
  getNotificationTargetRoute,
  NOTIFICATION_CATEGORY_META,
} from '@/components/notifications/notificationHelpers';
import { toast } from 'sonner';

type ReadStatusFilter = 'all' | 'unread' | 'read';
type TypeFilter = 'all' | NotificationType;

const PAGE_SIZE = 15;

const VALID_NOTIFICATION_TYPES: NotificationType[] = [
  'analysis_completed',
  'high_risk',
  'report_generated',
  'contract_analysis_completed',
  'contract_high_risk',
  'contract_findings_changed',
  'contract_report_generated',
  'xai_explanation_generated',
  'relationship_alert',
];

function parseFilterParam(
  filterRaw: string | null,
  statusRaw: string | null
): { value: ReadStatusFilter; valid: boolean } {
  const raw = filterRaw ?? statusRaw;
  if (!raw) return { value: 'all', valid: true };
  const norm = raw.trim().toLowerCase();
  if (norm === 'all' || norm === 'unread' || norm === 'read') {
    return { value: norm, valid: true };
  }
  return { value: 'all', valid: false };
}

function parseTypeParam(raw: string | null): { value: TypeFilter; valid: boolean } {
  if (!raw) return { value: 'all', valid: true };
  const norm = raw.trim() as NotificationType;
  if (norm === ('all' as NotificationType) || VALID_NOTIFICATION_TYPES.includes(norm)) {
    return { value: norm, valid: true };
  }
  return { value: 'all', valid: false };
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isAuthenticated, isDemoSession } = useAuth();
  const { useDemoMode, settings } = useSettings();
  const {
    unreadCount,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearAllNotifications,
    refreshNotifications: refreshGlobalNotifications,
  } = useNotifications();

  const effectiveDemoMode = useDemoMode || (!isAuthenticated && isDemoSession) || !isApiConfigured();

  const [statusFilter, setStatusFilter] = useState<ReadStatusFilter>(
    () => parseFilterParam(searchParams.get('filter'), searchParams.get('status')).value
  );
  const [typeFilter, setTypeFilter] = useState<TypeFilter>(
    () => parseTypeParam(searchParams.get('type')).value
  );
  const [items, setItems] = useState<AppNotification[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);

  useEffect(() => {
    const rawFilter = searchParams.get('filter');
    const rawStatus = searchParams.get('status');
    const rawType = searchParams.get('type');

    const filterParsed = parseFilterParam(rawFilter, rawStatus);
    const typeParsed = parseTypeParam(rawType);

    setStatusFilter(filterParsed.value);
    setTypeFilter(typeParsed.value);

    if (
      ((rawFilter !== null || rawStatus !== null) && !filterParsed.valid) ||
      (rawType !== null && !typeParsed.valid)
    ) {
      const next = new URLSearchParams(searchParams);
      if (!filterParsed.valid) {
        next.delete('filter');
        next.delete('status');
      }
      if (!typeParsed.valid) {
        next.delete('type');
      }
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const updateStatusFilter = (nextStatus: ReadStatusFilter) => {
    setStatusFilter(nextStatus);
    const next = new URLSearchParams(searchParams);
    next.delete('status');
    if (nextStatus === 'all') next.delete('filter');
    else next.set('filter', nextStatus);
    setSearchParams(next);
  };

  const updateTypeFilter = (nextType: TypeFilter) => {
    setTypeFilter(nextType);
    const next = new URLSearchParams(searchParams);
    if (nextType === 'all') next.delete('type');
    else next.set('type', nextType);
    setSearchParams(next);
  };

  const resetFilters = () => {
    setStatusFilter('all');
    setTypeFilter('all');
    const next = new URLSearchParams(searchParams);
    next.delete('filter');
    next.delete('status');
    next.delete('type');
    setSearchParams(next);
  };

  const fetchPage = useCallback(
    async (targetPage: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await listNotifications(
          {
            page: targetPage,
            limit: PAGE_SIZE,
            status: statusFilter,
            type: typeFilter,
          },
          { useDemoMode: effectiveDemoMode }
        );
        setItems((prev) => (append ? [...prev, ...res.notifications] : res.notifications));
        setTotal(res.total);
        setPage(res.page);
        setHasMore(res.hasMore);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load notifications.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [statusFilter, typeFilter, effectiveDemoMode]
  );

  useEffect(() => {
    fetchPage(1, false);
  }, [fetchPage]);

  const handleOpenNotification = async (notification: AppNotification) => {
    if (!notification.isRead) {
      try {
        await markAsRead(notification.id);
        setItems((prev) =>
          prev
            .map((n) => (n.id === notification.id ? { ...n, isRead: true } : n))
            .filter((n) => (statusFilter === 'unread' ? !n.isRead : true))
        );
      } catch {
        // proceed with navigation
      }
    }
    navigate(getNotificationTargetRoute(notification));
  };

  const handleMarkSingleRead = async (
    e: React.MouseEvent,
    notification: AppNotification
  ) => {
    e.stopPropagation();
    if (notification.isRead) return;
    setBusyId(notification.id);
    try {
      await markAsRead(notification.id);
      setItems((prev) => {
        const updated = prev.map((n) =>
          n.id === notification.id ? { ...n, isRead: true } : n
        );
        return statusFilter === 'unread' ? updated.filter((n) => !n.isRead) : updated;
      });
      if (statusFilter === 'unread') {
        setTotal((t) => Math.max(0, t - 1));
      }
      toast.success('Notification marked as read');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to mark notification as read');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSingle = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setBusyId(id);
    try {
      await deleteNotification(id);
      setItems((prev) => prev.filter((n) => n.id !== id));
      setTotal((t) => Math.max(0, t - 1));
      toast.success('Notification deleted');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete notification');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await markAllAsRead();
      if (statusFilter === 'unread') {
        setItems([]);
        setTotal(0);
        setHasMore(false);
      } else {
        setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      }
      toast.success('All notifications marked as read');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to mark all as read');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleConfirmClearAll = async () => {
    setClearModalOpen(false);
    try {
      await clearAllNotifications();
      setItems([]);
      setTotal(0);
      setHasMore(false);
      toast.success('All notifications cleared');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clear notifications');
    }
  };

  const handleDownloadReport = async (
    e: React.MouseEvent,
    notification: AppNotification
  ) => {
    e.stopPropagation();
    const analysisId = notification.analysisId || notification.metadata?.analysisId;
    if (!analysisId) {
      navigate('/reports');
      return;
    }

    setDownloadingId(notification.id);
    try {
      if (!notification.isRead) {
        await markAsRead(notification.id);
        setItems((prev) =>
          prev.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n))
        );
      }
      await downloadWalletReportPdf(String(analysisId), {
        useDemoMode: effectiveDemoMode,
        thresholds: settings.riskThresholds,
      });
      await refreshGlobalNotifications();
      toast.success('PDF report downloaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to download report');
    } finally {
      setDownloadingId(null);
    }
  };

  const hasFiltersActive = statusFilter !== 'all' || typeFilter !== 'all';

  return (
    <DashboardLayout
      title="Notifications"
      subtitle="Stay informed on completed wallet analyses, high-risk indicators, and generated PDF reports"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <ModuleHeader
          icon={Bell}
          badge="Notification Center"
          title="Alerts, Risk Signals & Report Events"
          description="Stay informed on completed wallet analyses, high-risk indicators, smart contract alerts, and generated PDF reports."
          accent="amber"
        />

        {/* Top Action & Filter Bar */}
        <div className="wra-card p-4">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            {/* Status Filter Tabs */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-[#263449] dark:bg-[#111827]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unread', label: `Unread${unreadCount > 0 ? ` (${unreadCount})` : ''}` },
                    { id: 'read', label: 'Read' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => updateStatusFilter(tab.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      statusFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#38BDF8]'
                        : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Category Filter */}
              <div className="relative flex items-center">
                <Filter className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
                <select
                  aria-label="Filter notifications by category"
                  value={typeFilter}
                  onChange={(e) => updateTypeFilter(e.target.value as TypeFilter)}
                  className="rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                >
                  <option value="all">All Categories</option>
                  <option value="analysis_completed">Analysis Completed</option>
                  <option value="high_risk">High-Risk Alerts</option>
                  <option value="report_generated">Report Generated</option>
                  <option value="contract_analysis_completed">Contract Analysis Completed</option>
                  <option value="contract_high_risk">High/Critical Contract Risk</option>
                  <option value="contract_findings_changed">Contract Findings Changed</option>
                  <option value="contract_report_generated">Contract Report Generated</option>
                  <option value="xai_explanation_generated">XAI Explanation Ready</option>
                  <option value="relationship_alert">Relationship Alert</option>
                  <option value="investigation_updated">Investigation Updated</option>
                </select>
              </div>
            </div>

            {/* Bulk Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={unreadCount === 0 || markingAll}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-[#38BDF8] hover:text-[#0284C7] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200 dark:hover:text-[#38BDF8]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                {markingAll ? 'Updating...' : 'Mark all as read'}
              </button>

              <button
                type="button"
                disabled={items.length === 0 && unreadCount === 0}
                onClick={() => setClearModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-500/15 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear all
              </button>
            </div>
          </div>
        </div>

        {/* Notifications List */}
        {error ? (
          <ErrorState message={error} onRetry={() => fetchPage(1, false)} />
        ) : loading ? (
          <NotificationsSkeleton items={5} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title={hasFiltersActive ? 'No matching notifications' : 'No notifications yet'}
            description={
              hasFiltersActive
                ? 'Try clearing your status or category filters to view all notifications.'
                : 'No notifications yet. Important wallet analysis updates will appear here.'
            }
            action={
              hasFiltersActive ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                >
                  Reset Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/analyze')}
                  className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                >
                  Analyze a Wallet
                </button>
              )
            }
          />
        ) : (
          <div className="space-y-3">
            {items.map((notification) => {
              const meta =
                NOTIFICATION_CATEGORY_META[notification.type] ||
                NOTIFICATION_CATEGORY_META.analysis_completed;
              const Icon = meta.icon;
              const networkMeta = notification.blockchain
                ? getNetworkMeta(notification.blockchain)
                : null;
              const indicators = Array.isArray(notification.metadata?.indicators)
                ? notification.metadata.indicators
                : [];
              const indicatorTitles = Array.isArray(notification.metadata?.indicatorTitles)
                ? notification.metadata.indicatorTitles
                : [];

              return (
                <div
                  key={notification.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleOpenNotification(notification)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenNotification(notification);
                    }
                  }}
                  className={`group cursor-pointer rounded-2xl border p-4 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-400/70 hover:shadow-card-hover dark:shadow-card-dark ${
                    !notification.isRead
                      ? 'border-l-4 border-l-amber-500 border-amber-200/80 bg-gradient-to-r from-amber-50/60 via-white to-white dark:border-amber-500/35 dark:border-l-amber-400 dark:from-amber-950/20 dark:via-[#131E34] dark:to-[#131E34]'
                      : 'border-slate-200/90 bg-white dark:border-[#1E2D47] dark:bg-[#131E34]/90'
                  }`}
                >
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <div
                        className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${meta.iconWrapperClass}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-2">
                        {/* Title + Type + Unread indicator */}
                        <div className="flex flex-wrap items-center gap-2">
                          {!notification.isRead && (
                            <span
                              title="Unread notification"
                              className="h-2 w-2 rounded-full bg-[#38BDF8]"
                            />
                          )}
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                            {notification.title}
                          </h3>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="text-[11px] text-slate-400 dark:text-[#94A3B8]">
                            {formatRelativeTime(notification.createdAt)} ·{' '}
                            {formatDateTime(notification.createdAt)}
                          </span>
                        </div>

                        {/* Message */}
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {notification.message}
                        </p>

                        {/* Structured Metadata Chips */}
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                          {notification.walletAddress && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                            >
                              <span>{shortenAddress(notification.walletAddress, 8, 6)}</span>
                              <CopyButton
                                value={notification.walletAddress}
                                label="Copy wallet address"
                                toastMessage="Wallet address copied"
                              />
                            </div>
                          )}

                          {networkMeta && (
                            <span className="rounded-lg border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-2 py-1 font-medium text-[#14B8A6]">
                              {networkMeta.name}
                            </span>
                          )}

                          {notification.metadata?.riskCategory && (
                            <RiskBadge
                              category={notification.metadata.riskCategory}
                              score={
                                typeof notification.metadata.riskScore === 'number'
                                  ? notification.metadata.riskScore
                                  : undefined
                              }
                            />
                          )}

                          {notification.type === 'report_generated' &&
                            notification.metadata?.reportType && (
                              <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 font-mono uppercase text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300">
                                {String(notification.metadata.reportType)} Report
                              </span>
                            )}
                        </div>

                        {/* High-Risk Indicators Breakdown */}
                        {notification.type === 'high_risk' &&
                          (indicators.length > 0 || indicatorTitles.length > 0) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {(indicators.length > 0
                                ? indicators.map((ind) => ind.title)
                                : indicatorTitles
                              ).map((title) => (
                                <span
                                  key={title}
                                  className="inline-flex items-center gap-1 rounded-md border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[11px] font-medium text-orange-600 dark:text-orange-300"
                                >
                                  <AlertTriangle className="h-3 w-3" />
                                  {title}
                                </span>
                              ))}
                            </div>
                          )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                      {notification.type === 'report_generated' &&
                        (notification.analysisId || notification.metadata?.analysisId) && (
                          <button
                            type="button"
                            disabled={downloadingId === notification.id}
                            onClick={(e) => handleDownloadReport(e, notification)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8] px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
                          >
                            {downloadingId === notification.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )}
                            Download
                          </button>
                        )}

                      {(notification.analysisId ||
                        notification.contractAnalysisId ||
                        notification.relationshipAnalysisId ||
                        notification.caseId ||
                        notification.metadata?.link) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenNotification(notification);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          View
                        </button>
                      )}

                      {!notification.isRead && (
                        <button
                          type="button"
                          disabled={busyId === notification.id}
                          onClick={(e) => handleMarkSingleRead(e, notification)}
                          title="Mark as read"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#14B8A6] hover:text-[#14B8A6] disabled:opacity-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Read
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busyId === notification.id}
                        onClick={(e) => handleDeleteSingle(e, notification.id)}
                        aria-label="Delete notification"
                        title="Delete notification"
                        className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Pagination / Load More */}
            <div className="flex flex-col items-center justify-between gap-3 pt-2 text-xs text-slate-500 dark:text-[#94A3B8] sm:flex-row">
              <span>
                Showing <strong className="text-slate-900 dark:text-[#F8FAFC]">{items.length}</strong>{' '}
                of <strong className="text-slate-900 dark:text-[#F8FAFC]">{total}</strong>{' '}
                notifications
              </span>

              {hasMore && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchPage(page + 1, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] disabled:opacity-60 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
                >
                  {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {loadingMore ? 'Loading...' : 'Load More Notifications'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <ConfirmationModal
        open={clearModalOpen}
        title="Clear All Notifications"
        description="Are you sure you want to permanently delete all of your notifications? This action cannot be undone."
        confirmLabel="Clear All"
        variant="danger"
        onConfirm={handleConfirmClearAll}
        onCancel={() => setClearModalOpen(false)}
      />
    </DashboardLayout>
  );
}
