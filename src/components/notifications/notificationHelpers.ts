import { CheckCircle2, FileText, ShieldAlert } from 'lucide-react';
import { AppNotification, NotificationType } from '@/types/wallet';

export const NOTIFICATION_CATEGORY_META: Record<
  NotificationType,
  {
    label: string;
    shortLabel: string;
    icon: typeof CheckCircle2;
    iconWrapperClass: string;
    badgeClass: string;
  }
> = {
  analysis_completed: {
    label: 'Analysis Completed',
    shortLabel: 'Analysis',
    icon: CheckCircle2,
    iconWrapperClass: 'border-emerald-500/30 bg-emerald-500/15 text-[#22C55E]',
    badgeClass:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  },
  high_risk: {
    label: 'High-Risk Alert',
    shortLabel: 'High Risk',
    icon: ShieldAlert,
    iconWrapperClass: 'border-red-500/30 bg-red-500/15 text-[#EF4444]',
    badgeClass: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
  },
  report_generated: {
    label: 'Report Generated',
    shortLabel: 'Report',
    icon: FileText,
    iconWrapperClass: 'border-[#38BDF8]/30 bg-[#38BDF8]/15 text-[#38BDF8]',
    badgeClass: 'border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]',
  },
};

export function formatRelativeTime(isoString: string): string {
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return isoString;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(isoString).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function getNotificationTargetRoute(notification: AppNotification): string {
  if (notification.metadata?.link && typeof notification.metadata.link === 'string') {
    return notification.metadata.link;
  }
  if (notification.analysisId) {
    return `/results/${notification.analysisId}`;
  }
  if (notification.type === 'report_generated') {
    return '/reports';
  }
  return '/notifications';
}
