import { Brain, Briefcase, CheckCircle2, FileCode2, FileText, GitCompare, ShieldAlert } from 'lucide-react';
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
  contract_analysis_completed: {
    label: 'Contract Analysis Completed',
    shortLabel: 'Contract',
    icon: FileCode2,
    iconWrapperClass: 'border-[#14B8A6]/30 bg-[#14B8A6]/15 text-[#14B8A6]',
    badgeClass: 'border-[#14B8A6]/30 bg-[#14B8A6]/10 text-[#0F766E] dark:text-[#14B8A6]',
  },
  contract_high_risk: {
    label: 'High/Critical Contract Risk',
    shortLabel: 'Contract Risk',
    icon: ShieldAlert,
    iconWrapperClass: 'border-red-500/30 bg-red-500/15 text-[#EF4444]',
    badgeClass: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
  },
  contract_findings_changed: {
    label: 'Contract Findings Changed',
    shortLabel: 'Contract Diff',
    icon: GitCompare,
    iconWrapperClass: 'border-amber-500/30 bg-amber-500/15 text-amber-500',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300',
  },
  contract_report_generated: {
    label: 'Contract Report Generated',
    shortLabel: 'Contract PDF',
    icon: FileText,
    iconWrapperClass: 'border-[#38BDF8]/30 bg-[#38BDF8]/15 text-[#38BDF8]',
    badgeClass: 'border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]',
  },
  xai_explanation_generated: {
    label: 'XAI Explanation Ready',
    shortLabel: 'XAI',
    icon: Brain,
    iconWrapperClass: 'border-violet-500/30 bg-violet-500/15 text-violet-500',
    badgeClass: 'border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-300',
  },
  relationship_alert: {
    label: 'Relationship Alert',
    shortLabel: 'Relationship',
    icon: ShieldAlert,
    iconWrapperClass: 'border-orange-500/30 bg-orange-500/15 text-orange-500',
    badgeClass: 'border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-300',
  },
  investigation_updated: {
    label: 'Investigation Updated',
    shortLabel: 'Case',
    icon: Briefcase,
    iconWrapperClass: 'border-indigo-500/30 bg-indigo-500/15 text-indigo-500',
    badgeClass: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300',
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
  const link = notification.metadata?.link;
  if (typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')) {
    return link;
  }
  if (notification.caseId) {
    return `/investigations/${encodeURIComponent(notification.caseId)}`;
  }
  if (notification.relationshipAnalysisId) {
    return `/suspicious-wallets/${notification.relationshipAnalysisId}`;
  }
  if (notification.contractAnalysisId) {
    return `/contracts/${notification.contractAnalysisId}`;
  }
  if (notification.analysisId) {
    return `/results/${notification.analysisId}`;
  }
  if (notification.type === 'report_generated') {
    return '/report-center';
  }
  return '/notifications';
}
