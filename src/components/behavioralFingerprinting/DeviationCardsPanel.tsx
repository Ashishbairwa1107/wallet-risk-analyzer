import { useState } from 'react';
import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileSearch,
  GitCommitHorizontal,
  Sigma,
} from 'lucide-react';
import { BehavioralDeviationRecord } from '@/types/behavioralFingerprinting';
import { formatDateTime } from '@/utils/formatters';

interface DeviationCardsPanelProps {
  deviations: BehavioralDeviationRecord[];
  onInspectEvidence: (record: BehavioralDeviationRecord) => void;
  onAttachToCase: (record: BehavioralDeviationRecord) => void;
}

const SEVERITY_STYLES: Record<string, string> = {
  critical: 'border-red-300 bg-red-100 text-red-800 dark:border-red-500/40 dark:bg-red-500/20 dark:text-red-300',
  high: 'border-orange-300 bg-orange-100 text-orange-800 dark:border-orange-500/40 dark:bg-orange-500/20 dark:text-orange-300',
  medium: 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-300',
  low: 'border-sky-300 bg-sky-100 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/20 dark:text-sky-300',
};

const METHOD_META: Record<string, { label: string; icon: typeof Sigma; className: string }> = {
  statistical: {
    label: 'Statistical',
    icon: Sigma,
    className: 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300',
  },
  rule_based: {
    label: 'Rule-Based',
    icon: GitCommitHorizontal,
    className: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300',
  },
  ml_based: {
    label: 'ML-Based',
    icon: Cpu,
    className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
  },
};

export function DeviationCardsPanel({
  deviations,
  onInspectEvidence,
  onAttachToCase,
}: DeviationCardsPanelProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const safeDeviations = Array.isArray(deviations) ? deviations : [];

  if (safeDeviations.length === 0) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center dark:border-emerald-500/30 dark:bg-emerald-950/20">
        <p className="text-sm font-bold text-emerald-900 dark:text-emerald-300">
          No Behavioral Changes Detected
        </p>
        <p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-200/70">
          Current observed activity remained within documented thresholds relative to this wallet’s historical baseline.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {safeDeviations.map((dev) => {
        const isOpen = expandedIds.has(dev.detectionId);
        const methodInfo = METHOD_META[dev.methodology] || METHOD_META.rule_based;
        const MethodIcon = methodInfo.icon;
        const supportingHashes = Array.isArray(dev.supportingTxHashes) ? dev.supportingTxHashes : [];

        return (
          <div
            key={dev.detectionId}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition hover:border-amber-300 dark:border-[#1E2D47] dark:bg-[#131E34]"
          >
            <button
              type="button"
              onClick={() => toggle(dev.detectionId)}
              className="flex w-full items-start justify-between gap-3 p-4 text-left"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    {dev.detectionId}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${methodInfo.className}`}>
                    <MethodIcon className="h-3 w-3" />
                    {methodInfo.label}
                  </span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${SEVERITY_STYLES[dev.severity] || SEVERITY_STYLES.low}`}>
                    {dev.severity}
                  </span>
                  {dev.asset && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-[#1A2640] dark:text-slate-200">
                      {dev.asset}
                    </span>
                  )}
                </div>
                <h4 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  {dev.title}
                </h4>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-mono">{String(dev.historicalValue ?? '—')}</span>
                  {' → '}
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {String(dev.currentValue ?? '—')}
                  </span>
                  {dev.deviationValue !== null && dev.deviationValue !== undefined && (
                    <span className="ml-2 font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                      ({String(dev.deviationValue)})
                    </span>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-slate-400">
                <span className="hidden text-[11px] sm:inline">{formatDateTime(dev.detectedAt)}</span>
                {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </div>
            </button>

            {isOpen && (
              <div className="space-y-3 border-t border-slate-100 bg-slate-50/70 p-4 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526]/60">
                <p className="leading-relaxed text-slate-700 dark:text-slate-300">{dev.explanation}</p>
                {dev.ruleReference && (
                  <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#131E34] dark:text-slate-300">
                    <span className="font-bold text-slate-800 dark:text-white">Methodology / Rule: </span>
                    {dev.ruleReference}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Supporting transactions: <strong>{supportingHashes.length}</strong> · Investigation signal only (not proof of fraud)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectEvidence(dev)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:border-amber-400 dark:border-[#1E2D47] dark:bg-[#131E34] dark:text-slate-200"
                    >
                      <FileSearch className="h-3.5 w-3.5 text-amber-500" />
                      Inspect Evidence
                    </button>
                    <button
                      type="button"
                      onClick={() => onAttachToCase(dev)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-amber-300"
                    >
                      <Briefcase className="h-3.5 w-3.5" />
                      Attach to Case
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
