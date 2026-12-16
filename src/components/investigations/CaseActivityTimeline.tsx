import { Clock, ShieldCheck } from 'lucide-react';
import { InvestigationActivityItem } from '@/types/investigation';
import { EmptyState } from '@/components/common/EmptyState';
import { SkeletonList, SkeletonRegion } from '@/components/common/Skeleton';
import { formatDateTime } from '@/utils/formatters';

interface CaseActivityTimelineProps {
  events: InvestigationActivityItem[];
  loading?: boolean;
}

export function CaseActivityTimeline({ events, loading = false }: CaseActivityTimelineProps) {
  if (loading) {
    return (
      <SkeletonRegion label="Loading investigation activity timeline">
        <SkeletonList items={4} variant="timeline" showHeader />
      </SkeletonRegion>
    );
  }

  if (events.length === 0) {
    return (
      <EmptyState
        icon={<Clock className="h-5 w-5" />}
        title="No Activity Events Recorded"
        description="Chronological case actions and audit events will appear here."
      />
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
      <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Investigation Activity Timeline
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Chronological append-only audit log of case modifications, evidence links, and report generation.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="h-3 w-3" />
          Append-Only Log ({events.length})
        </span>
      </div>

      <ol className="relative ml-3 space-y-5 border-l border-slate-200 pl-5 dark:border-[#263449]">
        {events.map((ev) => (
          <li key={ev.id} className="relative">
            <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#38BDF8] dark:border-[#172033]" />
            <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]">
                  {ev.eventType}
                </span>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  by {ev.user}
                </span>
              </div>
              <time className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                {formatDateTime(ev.timestamp)}
              </time>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
              {ev.description}
            </p>
            {ev.relatedEntityId && (
              <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                {ev.relatedEntityType || 'Entity'}: {ev.relatedEntityId}
              </p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
