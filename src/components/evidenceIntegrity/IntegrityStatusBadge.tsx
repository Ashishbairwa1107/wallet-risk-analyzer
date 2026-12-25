import {
  Archive,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldAlert,
} from 'lucide-react';
import {
  EvidenceVerificationStatus,
  VerificationResultStatus,
} from '@/types/evidenceIntegrity';

interface IntegrityStatusBadgeProps {
  status: EvidenceVerificationStatus | VerificationResultStatus | 'archived';
  compact?: boolean;
}

export function IntegrityStatusBadge({ status, compact = false }: IntegrityStatusBadgeProps) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300/80 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3 shrink-0" />
        {compact ? 'Verified' : 'INTEGRITY VERIFIED'}
      </span>
    );
  }

  if (status === 'mismatch') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-300/80 bg-red-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-700 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300">
        <ShieldAlert className="h-3 w-3 shrink-0" />
        {compact ? 'Mismatch' : 'INTEGRITY MISMATCH'}
      </span>
    );
  }

  if (status === 'not_found') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-300/90 bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:border-slate-600 dark:bg-slate-700/40 dark:text-slate-300">
        <HelpCircle className="h-3 w-3 shrink-0" />
        {compact ? 'Not Found' : 'EVIDENCE NOT FOUND'}
      </span>
    );
  }

  if (status === 'archived') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">
        <Archive className="h-3 w-3 shrink-0" />
        Archived
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/90 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
      <Clock className="h-3 w-3 shrink-0" />
      {compact ? 'Pending' : 'PENDING VERIFICATION'}
    </span>
  );
}
