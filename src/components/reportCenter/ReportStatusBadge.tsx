import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { ReportLifecycleStatus } from '@/types/reportCenter';

interface ReportStatusBadgeProps {
  status: ReportLifecycleStatus | string;
}

const STATUS_STYLES: Record<
  string,
  { label: string; className: string; icon: typeof CheckCircle2; spin?: boolean }
> = {
  pending: {
    label: 'Pending',
    className:
      'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300',
    icon: Clock,
  },
  generating: {
    label: 'Generating',
    className:
      'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300',
    icon: Loader2,
    spin: true,
  },
  completed: {
    label: 'Completed',
    className:
      'border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300',
    icon: CheckCircle2,
  },
  failed: {
    label: 'Failed',
    className:
      'border-red-300 bg-red-100 text-red-700 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300',
    icon: AlertCircle,
  },
};

export function ReportStatusBadge({ status }: ReportStatusBadgeProps) {
  const cfg = STATUS_STYLES[String(status || '').toLowerCase()] || STATUS_STYLES.pending;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.className}`}
    >
      <Icon className={`h-3 w-3 ${cfg.spin ? 'animate-spin' : ''}`} />
      <span>{cfg.label}</span>
    </span>
  );
}
