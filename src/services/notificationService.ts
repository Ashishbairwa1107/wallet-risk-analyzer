import { apiClient, ApiError, isApiConfigured } from './api';
import {
  AppNotification,
  NotificationListResponse,
  NotificationPreferences,
  NotificationType,
  WalletAnalysisResult,
} from '@/types/wallet';
import { shortenAddress } from '@/utils/formatters';

export interface NotificationQueryParams {
  page?: number;
  limit?: number;
  status?: 'all' | 'unread' | 'read';
  type?: 'all' | NotificationType;
}

export interface NotificationServiceOptions {
  useDemoMode?: boolean;
}

const DEMO_NOTIFICATIONS_KEY = 'wra_demo_notifications';
const DEMO_PREFS_KEY = 'wra_demo_notification_prefs';

const DEFAULT_PREFERENCES: NotificationPreferences = {
  analysisCompleted: true,
  highRisk: true,
  reportGenerated: true,
};

function requireApiOrDemo(options: NotificationServiceOptions): boolean {
  if (!options.useDemoMode && isApiConfigured()) {
    return true;
  }
  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode or configure your backend server.',
      { isNotConfigured: true }
    );
  }
  return false;
}

function loadDemoNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(DEMO_NOTIFICATIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppNotification[];
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function saveDemoNotifications(items: AppNotification[]): void {
  try {
    localStorage.setItem(DEMO_NOTIFICATIONS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

function loadDemoPreferences(): NotificationPreferences {
  try {
    const raw = localStorage.getItem(DEMO_PREFS_KEY);
    if (raw) {
      return { ...DEFAULT_PREFERENCES, ...JSON.parse(raw) };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_PREFERENCES };
}

function saveDemoPreferences(prefs: NotificationPreferences): void {
  try {
    localStorage.setItem(DEMO_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function recordDemoAnalysisNotifications(result: WalletAnalysisResult): void {
  const prefs = loadDemoPreferences();
  const existing = loadDemoNotifications();
  const now = new Date().toISOString();
  const shortAddr = shortenAddress(result.walletAddress);
  const created: AppNotification[] = [];

  if (
    prefs.analysisCompleted &&
    !existing.some((n) => n.type === 'analysis_completed' && n.analysisId === result.analysisId)
  ) {
    created.push({
      id: `demo-notif-ac-${result.analysisId}-${Date.now()}`,
      userId: 'demo-researcher',
      type: 'analysis_completed',
      title: 'Wallet Analysis Completed',
      message: `Analysis of wallet ${shortAddr} has been completed. Risk Score: ${result.riskScore}/100 – ${result.riskCategory} Risk.`,
      walletAddress: result.walletAddress,
      blockchain: result.chain,
      analysisId: result.analysisId,
      metadata: {
        walletAddress: result.walletAddress,
        blockchain: result.chain,
        riskScore: result.riskScore,
        riskCategory: result.riskCategory,
        totalTransactions: result.totalTransactions,
        link: `/results/${result.analysisId}`,
      },
      isRead: false,
      createdAt: now,
    });
  }

  const isHighOrCritical = result.riskCategory === 'High' || result.riskCategory === 'Critical';
  if (
    prefs.highRisk &&
    isHighOrCritical &&
    !existing.some((n) => n.type === 'high_risk' && n.analysisId === result.analysisId)
  ) {
    const actualIndicators = (result.insights || []).filter(
      (ind) => ind.id !== 'ind-baseline-normal' && ind.id !== 'ind-no-activity'
    );
    created.push({
      id: `demo-notif-hr-${result.analysisId}-${Date.now() + 1}`,
      userId: 'demo-researcher',
      type: 'high_risk',
      title: 'High-Risk Indicators Detected',
      message:
        actualIndicators.length > 1
          ? `Multiple suspicious transaction patterns were identified in wallet ${shortAddr} (${result.riskCategory} Risk, Score: ${result.riskScore}/100).`
          : `High-risk activity profile detected in wallet ${shortAddr} (${result.riskCategory} Risk, Score: ${result.riskScore}/100).`,
      walletAddress: result.walletAddress,
      blockchain: result.chain,
      analysisId: result.analysisId,
      metadata: {
        walletAddress: result.walletAddress,
        blockchain: result.chain,
        riskScore: result.riskScore,
        riskCategory: result.riskCategory,
        indicators: actualIndicators.map((ind) => ({
          id: ind.id,
          title: ind.title,
          severity: ind.severity,
          evidence: ind.evidence,
        })),
        indicatorTitles: actualIndicators.map((ind) => ind.title),
        link: `/results/${result.analysisId}`,
      },
      isRead: false,
      createdAt: now,
    });
  }

  if (created.length > 0) {
    saveDemoNotifications([...created, ...existing]);
  }
}

export function recordDemoReportNotification(result: WalletAnalysisResult): void {
  const prefs = loadDemoPreferences();
  if (!prefs.reportGenerated) return;
  const existing = loadDemoNotifications();
  if (existing.some((n) => n.type === 'report_generated' && n.analysisId === result.analysisId)) {
    return;
  }

  const now = new Date().toISOString();
  const shortAddr = shortenAddress(result.walletAddress);
  const notif: AppNotification = {
    id: `demo-notif-rep-${result.analysisId}-${Date.now()}`,
    userId: 'demo-researcher',
    type: 'report_generated',
    title: 'Report Generated Successfully',
    message: `Your PDF analysis report for wallet ${shortAddr} is ready.`,
    walletAddress: result.walletAddress,
    blockchain: result.chain,
    analysisId: result.analysisId,
    reportId: `rep-${result.analysisId}`,
    metadata: {
      walletAddress: result.walletAddress,
      blockchain: result.chain,
      reportType: 'pdf',
      generatedAt: now,
      analysisId: result.analysisId,
      link: `/results/${result.analysisId}`,
    },
    isRead: false,
    createdAt: now,
  };

  saveDemoNotifications([notif, ...existing]);
}

export async function listNotifications(
  params: NotificationQueryParams = {},
  options: NotificationServiceOptions = {}
): Promise<NotificationListResponse> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.get<NotificationListResponse>('/api/notifications', {
      params,
    });
    return data;
  }

  const page = Math.max(params.page ?? 1, 1);
  const limit = Math.max(params.limit ?? 20, 1);
  const all = loadDemoNotifications().sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const unreadCount = all.filter((n) => !n.isRead).length;

  const filtered = all.filter((n) => {
    if (params.status === 'unread' && n.isRead) return false;
    if (params.status === 'read' && !n.isRead) return false;
    if (params.type && params.type !== 'all' && n.type !== params.type) return false;
    return true;
  });

  const start = (page - 1) * limit;
  const sliced = filtered.slice(start, start + limit);

  return {
    success: true,
    total: filtered.length,
    unreadCount,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
    hasMore: start + limit < filtered.length,
    notifications: sliced,
  };
}

export async function getUnreadNotificationCount(
  options: NotificationServiceOptions = {}
): Promise<number> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.get<{ success: boolean; unreadCount: number }>(
      '/api/notifications/unread-count'
    );
    return data.unreadCount;
  }

  return loadDemoNotifications().filter((n) => !n.isRead).length;
}

export async function markNotificationAsRead(
  id: string,
  options: NotificationServiceOptions = {}
): Promise<{ notification: AppNotification; unreadCount: number }> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.patch<{
      success: boolean;
      notification: AppNotification;
      unreadCount: number;
    }>(`/api/notifications/${id}/read`);
    return { notification: data.notification, unreadCount: data.unreadCount };
  }

  const all = loadDemoNotifications();
  let updated: AppNotification | undefined;
  const next = all.map((n) => {
    if (n.id === id) {
      updated = { ...n, isRead: true };
      return updated;
    }
    return n;
  });
  if (!updated) {
    throw new ApiError('Notification not found.', { status: 404 });
  }
  saveDemoNotifications(next);
  return { notification: updated, unreadCount: next.filter((n) => !n.isRead).length };
}

export async function markAllNotificationsAsRead(
  options: NotificationServiceOptions = {}
): Promise<{ modifiedCount: number; unreadCount: number }> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.patch<{
      success: boolean;
      modifiedCount: number;
      unreadCount: number;
    }>('/api/notifications/mark-all-read');
    return { modifiedCount: data.modifiedCount, unreadCount: data.unreadCount };
  }

  const all = loadDemoNotifications();
  const modifiedCount = all.filter((n) => !n.isRead).length;
  const next = all.map((n) => ({ ...n, isRead: true }));
  saveDemoNotifications(next);
  return { modifiedCount, unreadCount: 0 };
}

export async function deleteNotificationById(
  id: string,
  options: NotificationServiceOptions = {}
): Promise<{ id: string; unreadCount: number }> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.delete<{
      success: boolean;
      id: string;
      unreadCount: number;
    }>(`/api/notifications/${id}`);
    return { id: data.id, unreadCount: data.unreadCount };
  }

  const all = loadDemoNotifications();
  const next = all.filter((n) => n.id !== id);
  saveDemoNotifications(next);
  return { id, unreadCount: next.filter((n) => !n.isRead).length };
}

export async function clearAllNotifications(
  options: NotificationServiceOptions = {}
): Promise<{ deletedCount: number; unreadCount: number }> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.delete<{
      success: boolean;
      deletedCount: number;
      unreadCount: number;
    }>('/api/notifications');
    return { deletedCount: data.deletedCount, unreadCount: data.unreadCount };
  }

  const count = loadDemoNotifications().length;
  saveDemoNotifications([]);
  return { deletedCount: count, unreadCount: 0 };
}

export async function getNotificationPreferences(
  options: NotificationServiceOptions = {}
): Promise<NotificationPreferences> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.get<{
      success: boolean;
      preferences: NotificationPreferences;
    }>('/api/notifications/preferences');
    return data.preferences;
  }

  return loadDemoPreferences();
}

export async function updateNotificationPreferences(
  prefs: Partial<NotificationPreferences>,
  options: NotificationServiceOptions = {}
): Promise<NotificationPreferences> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.put<{
      success: boolean;
      preferences: NotificationPreferences;
    }>('/api/notifications/preferences', prefs);
    return data.preferences;
  }

  const next = { ...loadDemoPreferences(), ...prefs };
  saveDemoPreferences(next);
  return next;
}
