import { CasePriority, CaseStatus } from '@/types/investigation';

const STATUS_STYLE: Record<CaseStatus, string> = {
  Open: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  'In Progress': 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
  'Under Review': 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  Closed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  Archived: 'border-slate-400/40 bg-slate-500/10 text-slate-600 dark:text-slate-400',
};

const PRIORITY_STYLE: Record<CasePriority, string> = {
  Low: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  Medium: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  High: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  Critical: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
};

export function CaseStatusBadge({ status }: { status: CaseStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[status]}`}
    >
      {status}
    </span>
  );
}

export function CasePriorityBadge({ priority }: { priority: CasePriority }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${PRIORITY_STYLE[priority]}`}
    >
      {priority}
    </span>
  );
}
