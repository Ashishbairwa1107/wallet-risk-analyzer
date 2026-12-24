import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  BookmarkPlus,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  ExternalLink,
  Info,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import {
  EvidenceReference,
  InvestigationMessageItem,
  TransactionEvidenceCardItem,
} from '@/types/aiInvestigation';
import { TransactionEvidenceCard } from './TransactionEvidenceCard';
import { copyToClipboard, formatDateTime, shortenAddress } from '@/utils/formatters';
import { toast } from 'sonner';

interface AssistantMessageCardProps {
  message: InvestigationMessageItem;
  isLatest: boolean;
  canSaveToCase: boolean;
  onFollowUpClick: (question: string) => void;
  onRetry?: () => void;
  onSaveSummaryToCase?: (message: InvestigationMessageItem) => void;
  onInspectTransaction: (tx: TransactionEvidenceCardItem) => void;
}

const EVIDENCE_TYPE_BADGE: Record<string, string> = {
  wallet_analysis: 'bg-blue-500/10 text-blue-700 border-blue-200 dark:border-blue-500/30 dark:text-sky-300',
  transaction: 'bg-amber-500/10 text-amber-800 border-amber-300/80 dark:border-amber-500/30 dark:text-amber-300',
  xai_explanation: 'bg-purple-500/10 text-purple-700 border-purple-200 dark:border-purple-500/30 dark:text-purple-300',
  anomaly_record: 'bg-red-500/10 text-red-700 border-red-200 dark:border-red-500/30 dark:text-red-300',
  fund_flow_trace: 'bg-orange-500/10 text-orange-700 border-orange-200 dark:border-orange-500/30 dark:text-orange-300',
  fund_flow_path: 'bg-orange-500/10 text-orange-700 border-orange-200 dark:border-orange-500/30 dark:text-orange-300',
  relationship_analysis: 'bg-pink-500/10 text-pink-700 border-pink-200 dark:border-pink-500/30 dark:text-pink-300',
  contract_analysis: 'bg-cyan-500/10 text-cyan-800 border-cyan-200 dark:border-cyan-500/30 dark:text-cyan-300',
  intelligence_profile: 'bg-teal-500/10 text-teal-700 border-teal-200 dark:border-teal-500/30 dark:text-teal-300',
  investigation_case: 'bg-yellow-500/15 text-yellow-900 border-yellow-300 dark:border-yellow-500/30 dark:text-yellow-300',
  investigation_note: 'bg-slate-500/10 text-slate-700 border-slate-300 dark:border-slate-500/30 dark:text-slate-300',
  case_evidence: 'bg-emerald-500/10 text-emerald-700 border-emerald-200 dark:border-emerald-500/30 dark:text-emerald-300',
  report: 'bg-indigo-500/10 text-indigo-700 border-indigo-200 dark:border-indigo-500/30 dark:text-indigo-300',
};

const CATEGORY_LABELS: Record<string, string> = {
  wallet_risk: 'Wallet Risk',
  transaction: 'Transactions',
  fund_flow: 'Fund Flow',
  network_relationship: 'Relationships',
  investigation: 'Investigation Case',
  smart_contract: 'Smart Contract',
  comparison: 'Comparison',
  general: 'General',
};

function renderFormattedInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-bold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-800 dark:bg-[#0D1526] dark:text-amber-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function FormattedAnswer({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed text-slate-800 dark:text-slate-200">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1.5" />;
        }
        if (/^#{1,3}\s+/.test(line)) {
          return (
            <h4
              key={idx}
              className="pt-1 text-xs font-extrabold uppercase tracking-wide text-slate-900 dark:text-amber-300"
            >
              {line.replace(/^#{1,3}\s+/, '')}
            </h4>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
              <p className="min-w-0 flex-1">{renderFormattedInline(line.replace(/^[-*•]\s+/, ''))}</p>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-100 text-[10px] font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                {numMatch[1]}
              </span>
              <p className="min-w-0 flex-1">{renderFormattedInline(numMatch[2])}</p>
            </div>
          );
        }
        return <p key={idx}>{renderFormattedInline(line)}</p>;
      })}
    </div>
  );
}

function EvidenceChip({ item }: { item: EvidenceReference }) {
  const badgeClass =
    EVIDENCE_TYPE_BADGE[item.evidenceType] ||
    'bg-slate-100 text-slate-700 border-slate-200 dark:border-[#263654] dark:text-slate-300';

  const content = (
    <div
      className={`group flex items-start justify-between gap-2 rounded-xl border px-2.5 py-2 text-[11px] transition hover:shadow-sm ${badgeClass}`}
      title={item.summary}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {item.citedByAssistant && (
            <ShieldCheck className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <span className="truncate font-semibold">{item.label}</span>
        </div>
        <p className="mt-0.5 truncate font-mono text-[10px] opacity-80">
          {shortenAddress(item.refId, 16, 8)}
        </p>
      </div>
      {item.route && (
        <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 opacity-60 transition group-hover:opacity-100" />
      )}
    </div>
  );

  if (item.route) {
    return (
      <Link to={item.route} className="block">
        {content}
      </Link>
    );
  }
  return content;
}

export function AssistantMessageCard({
  message,
  isLatest,
  canSaveToCase,
  onFollowUpClick,
  onRetry,
  onSaveSummaryToCase,
  onInspectTransaction,
}: AssistantMessageCardProps) {
  const [copied, setCopied] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [showAllEvidence, setShowAllEvidence] = useState(false);

  if (message.role === 'user') {
    return (
      <div className="flex justify-end gap-2.5">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm border border-amber-300/80 bg-amber-400 px-4 py-3 text-slate-950 shadow-sm dark:border-amber-500/40 dark:bg-amber-500/90 dark:text-slate-950 sm:max-w-[75%]">
          <p className="whitespace-pre-wrap text-[13px] font-medium leading-relaxed">
            {message.content}
          </p>
          {message.createdAt && (
            <p className="mt-1.5 text-right text-[10px] font-semibold text-slate-900/65">
              {formatDateTime(message.createdAt)}
            </p>
          )}
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-amber-400 shadow-sm dark:bg-amber-400 dark:text-slate-950">
          <User className="h-4 w-4" />
        </div>
      </div>
    );
  }

  const handleCopy = async () => {
    const ok = await copyToClipboard(message.content);
    if (ok) {
      setCopied(true);
      toast.success('Response copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const isError = message.status === 'error';
  const isUnconfigured = message.status === 'provider_unavailable';
  const isInsufficient = message.status === 'insufficient_evidence';

  const hasBreakdown =
    message.observedFacts.length > 0 ||
    message.interpretations.length > 0 ||
    message.missingDataNotices.length > 0;

  const visibleEvidence = showAllEvidence
    ? message.evidenceReferences
    : message.evidenceReferences.slice(0, 6);

  return (
    <div className="flex items-start gap-2.5">
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-sm ${
          isError || isUnconfigured
            ? 'bg-red-500/15 text-red-600 dark:text-red-400'
            : 'bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950'
        }`}
      >
        {isError || isUnconfigured ? (
          <AlertTriangle className="h-4 w-4" />
        ) : (
          <Bot className="h-4 w-4" />
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-3">
        <div
          className={`rounded-2xl rounded-tl-sm border bg-white p-4 shadow-sm dark:bg-[#131E34] ${
            isError
              ? 'border-red-300 dark:border-red-500/40'
              : isUnconfigured
                ? 'border-amber-300 bg-amber-50/40 dark:border-amber-500/40 dark:bg-amber-950/20'
                : 'border-slate-200/90 dark:border-[#1E2D47]'
          }`}
        >
          {/* Header badges */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-[#1E2D47]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                <Sparkles className="h-2.5 w-2.5" />
                {message.isAiGenerated ? 'AI-Generated · Evidence Grounded' : 'System Notice'}
              </span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                {CATEGORY_LABELS[message.questionCategory] || 'General'}
              </span>
              {isInsufficient && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] font-bold text-orange-700 dark:text-orange-300">
                  <AlertCircle className="h-2.5 w-2.5" />
                  Insufficient Evidence
                </span>
              )}
              {isUnconfigured && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-300">
                  LLM Setup Required
                </span>
              )}
              {(message.groundingMetadata?.strippedUnverifiedRefs?.length || 0) > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-[#1E2D47] dark:text-slate-300">
                  {message.groundingMetadata.strippedUnverifiedRefs?.length} unverified ref(s) removed
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopy}
                title="Copy response"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1E2D47] dark:hover:text-white"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copied' : 'Copy'}
              </button>

              {canSaveToCase && message.isAiGenerated && onSaveSummaryToCase && (
                <button
                  type="button"
                  onClick={() => onSaveSummaryToCase(message)}
                  title="Save AI-generated summary to investigation case notes"
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300/80 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  Save to Case Note
                </button>
              )}

              {(isError || isUnconfigured) && onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              )}
            </div>
          </div>

          {/* Main answer text */}
          <FormattedAnswer content={message.content} />

          {/* Observed Facts vs Analytical Interpretations vs Missing Data */}
          {hasBreakdown && (
            <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-[#1E2D47]">
              <button
                type="button"
                onClick={() => setShowBreakdown((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 transition hover:text-amber-700 dark:text-slate-300 dark:hover:text-amber-300"
              >
                <Info className="h-3.5 w-3.5 text-amber-500" />
                Facts vs. Interpretations &amp; Data Limitations
                {showBreakdown ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showBreakdown && (
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 md:grid-cols-3">
                  {message.observedFacts.length > 0 && (
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-2.5 dark:border-emerald-500/25 dark:bg-emerald-950/20">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                        Observed Facts
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-emerald-950 dark:text-emerald-100">
                        {message.observedFacts.map((fact, idx) => (
                          <li key={idx}>• {fact}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {message.interpretations.length > 0 && (
                    <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-2.5 dark:border-amber-500/25 dark:bg-amber-950/20">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        AI Interpretations
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-amber-950 dark:text-amber-100">
                        {message.interpretations.map((item, idx) => (
                          <li key={idx}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {message.missingDataNotices.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-[#263654] dark:bg-[#0D1526]">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        Missing Data &amp; Caveats
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                        {message.missingDataNotices.map((item, idx) => (
                          <li key={idx}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Structured Transaction Cards */}
          {message.transactionCards.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-[#1E2D47]">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Supporting Transactions ({message.transactionCards.length})
              </p>
              <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
                {message.transactionCards.slice(0, 6).map((tx) => (
                  <TransactionEvidenceCard
                    key={tx.transactionHash}
                    tx={tx}
                    onInspect={onInspectTransaction}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Supporting Evidence References */}
          {message.evidenceReferences.length > 0 && (
            <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-[#1E2D47]">
              <div className="flex items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  <Database className="h-3.5 w-3.5 text-amber-500" />
                  Supporting Evidence ({message.evidenceReferences.length})
                </p>
                {message.evidenceReferences.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllEvidence((v) => !v)}
                    className="text-[11px] font-semibold text-amber-700 hover:underline dark:text-amber-300"
                  >
                    {showAllEvidence
                      ? 'Show fewer'
                      : `Show all ${message.evidenceReferences.length}`}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {visibleEvidence.map((item) => (
                  <EvidenceChip key={item.refId} item={item} />
                ))}
              </div>
            </div>
          )}

          {/* Metadata Footer */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 dark:text-slate-500">
            <span>
              {message.groundingMetadata?.model
                ? `${message.groundingMetadata.provider || 'LLM'} · ${message.groundingMetadata.model}`
                : 'Evidence Retrieval Engine'}
              {message.groundingMetadata?.llmLatencyMs
                ? ` · ${(message.groundingMetadata.llmLatencyMs / 1000).toFixed(1)}s`
                : ''}
            </span>
            <span>{message.createdAt ? formatDateTime(message.createdAt) : ''}</span>
          </div>
        </div>

        {/* Suggested Follow-Up Questions */}
        {isLatest && message.suggestedFollowUps.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Follow up:
            </span>
            {message.suggestedFollowUps.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onFollowUpClick(q)}
                className="rounded-full border border-amber-300/90 bg-amber-50/90 px-3 py-1 text-[11px] font-medium text-amber-950 transition hover:border-amber-500 hover:bg-amber-200/70 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20"
              >
                {q}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
