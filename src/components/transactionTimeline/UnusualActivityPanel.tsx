import { useState } from 'react';
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronUp,
  Info,
  ShieldAlert,
} from 'lucide-react';
import {
  TimelineAnomaly,
  TimelineDetectionRule,
  TimelineMlContext,
  TimelineSeverity,
} from '@/types/transactionTimeline';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface UnusualActivityPanelProps {
  anomalies: TimelineAnomaly[];
  methodology: TimelineDetectionRule[];
  disclaimer: string;
  mlContext: TimelineMlContext;
  onSelectTxHash: (txHash: string) => void;
}

const SEVERITY_BADGE: Record<TimelineSeverity, string> = {
  low: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300',
  medium:
    'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
  high: 'border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300',
  critical:
    'border-red-300 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
};

const METHOD_LABEL: Record<string, string> = {
  rule_based: 'Rule-Based',
  persisted_risk_label: 'Stored Risk Label',
  ml_based: 'ML-Based',
};

export function UnusualActivityPanel({
  anomalies,
  methodology,
  disclaimer,
  mlContext,
  onSelectTxHash,
}: UnusualActivityPanelProps) {
  const [showMethodology, setShowMethodology] = useState(false);

  return (
    <div className="wra-card space-y-4 p-5 sm:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Unusual Activity Indicators
            </h3>
            <span className="rounded-full border border-amber-300/80 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:border-amber-500/30 dark:text-amber-300">
              {anomalies.length} detected
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Rule-based statistical indicators highlighting unusual periods in the observed transaction history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* ML Context Distinction Badge */}
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50/80 px-3 py-1.5 text-[11px] font-semibold text-purple-800 dark:border-purple-500/30 dark:bg-purple-500/10 dark:text-purple-300">
            <Brain className="h-3.5 w-3.5" />
            {mlContext.available ? (
              <span>
                Stored Analysis: {mlContext.riskScore ?? 'N/A'}/100 ({mlContext.riskCategory || 'N/A'}) ·{' '}
                {mlContext.mlStatus === 'trained_model' ? 'ML Model' : 'Rule Baseline'}
              </span>
            ) : (
              <span>ML Context: Not yet analyzed</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowMethodology((v) => !v)}
            className="wra-btn-secondary"
          >
            <Info className="h-3.5 w-3.5" />
            {showMethodology ? 'Hide Thresholds' : 'View Thresholds'}
            {showMethodology ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Disclaimer */}
      <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/20 dark:text-amber-200">
        <strong>Notice:</strong> {disclaimer}
      </div>

      {/* Documented Methodology Accordion */}
      {showMethodology && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526] md:grid-cols-2">
          {methodology.map((rule) => (
            <div
              key={rule.id}
              className="rounded-lg border border-slate-200/90 bg-white p-3 text-xs dark:border-[#263654] dark:bg-[#131E34]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900 dark:text-white">{rule.name}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                  {METHOD_LABEL[rule.method] || rule.method}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                {rule.description}
              </p>
              <p className="mt-1.5 font-mono text-[10px] text-amber-700 dark:text-amber-300">
                Threshold: {rule.threshold}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                Min baseline: {rule.minimumBaseline}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Anomaly Cards */}
      {anomalies.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-500 dark:border-[#263654] dark:bg-[#0D1526]/50 dark:text-slate-400">
          No unusual activity periods triggered the documented rule-based thresholds for the currently filtered transactions.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {anomalies.map((anom) => (
            <div
              key={anom.id}
              className={`rounded-xl border p-4 transition ${
                anom.classification === 'suspicious'
                  ? 'border-red-200/90 bg-red-50/40 dark:border-red-500/25 dark:bg-red-950/15'
                  : 'border-amber-200/90 bg-amber-50/35 dark:border-amber-500/25 dark:bg-amber-950/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {anom.classification === 'suspicious' ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  )}
                  <span className="text-[11px] font-bold text-slate-900 dark:text-white">
                    {anom.categoryLabel}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${SEVERITY_BADGE[anom.severity]}`}
                  >
                    {anom.severity}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
                    {METHOD_LABEL[anom.detectionMethod] || anom.detectionMethod}
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {anom.detectedAt ? formatDateTime(anom.detectedAt) : anom.periodLabel}
                </span>
              </div>

              <h4 className="mt-2 text-xs font-bold text-slate-900 dark:text-white">
                {anom.title}
              </h4>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                {anom.reason}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[10px]">
                {anom.comparisonBaseline && (
                  <span className="rounded-md bg-white/90 px-2 py-1 font-mono font-semibold text-slate-700 ring-1 ring-slate-200 dark:bg-[#0D1526] dark:text-slate-200 dark:ring-[#263654]">
                    Baseline: {anom.comparisonBaseline}
                  </span>
                )}
                <span className="rounded-md bg-white/90 px-2 py-1 font-mono text-slate-600 ring-1 ring-slate-200 dark:bg-[#0D1526] dark:text-slate-300 dark:ring-[#263654]">
                  {anom.relatedTxCount} related tx{anom.relatedTxCount === 1 ? '' : 's'}
                </span>
              </div>

              {anom.relatedTxHashes.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Refs:
                  </span>
                  {anom.relatedTxHashes.slice(0, 4).map((hash) => (
                    <button
                      key={hash}
                      type="button"
                      onClick={() => onSelectTxHash(hash)}
                      className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-600 transition hover:border-amber-400 hover:text-amber-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-sky-400 dark:hover:border-amber-500/50 dark:hover:text-amber-300"
                    >
                      {shortenAddress(hash, 6, 4)}
                    </button>
                  ))}
                  {anom.relatedTxHashes.length > 4 && (
                    <span className="text-[10px] text-slate-400">
                      +{anom.relatedTxHashes.length - 4} more
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
