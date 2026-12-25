import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { EvidenceVerificationResponse } from '@/types/evidenceIntegrity';
import { IntegrityStatusBadge } from './IntegrityStatusBadge';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime } from '@/utils/formatters';
import { formatEvidenceSize } from '@/services/evidenceIntegrityService';

interface HashComparisonPanelProps {
  result: EvidenceVerificationResponse;
}

export function HashComparisonPanel({ result }: HashComparisonPanelProps) {
  const isVerified = result.status === 'verified';
  const isMismatch = result.status === 'mismatch';

  const containerStyle = isVerified
    ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-500/40 dark:bg-emerald-950/25'
    : isMismatch
      ? 'border-red-300 bg-red-50/70 dark:border-red-500/40 dark:bg-red-950/25'
      : 'border-slate-300 bg-slate-50/90 dark:border-slate-600/60 dark:bg-slate-800/40';

  return (
    <div className={`space-y-4 rounded-2xl border p-5 ${containerStyle}`}>
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              isVerified
                ? 'bg-emerald-600 text-white'
                : isMismatch
                  ? 'bg-red-600 text-white'
                  : 'bg-slate-600 text-white'
            }`}
          >
            {isVerified ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : isMismatch ? (
              <ShieldAlert className="h-5 w-5" />
            ) : (
              <HelpCircle className="h-5 w-5" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <IntegrityStatusBadge status={result.status} />
              <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-[#0D1526] dark:text-slate-300">
                {result.algorithm}
              </span>
            </div>
            <p className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
              {isVerified
                ? 'File content matches the registered SHA-256 digest.'
                : isMismatch
                  ? 'Warning: File content differs from the originally registered version.'
                  : 'No matching registered evidence record was found.'}
            </p>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{result.message}</p>
          </div>
        </div>

        {result.evidence && (
          <Link
            to={`/evidence-integrity/${encodeURIComponent(result.evidence.evidenceId)}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-amber-50 dark:bg-[#0D1526] dark:text-slate-100 dark:hover:bg-[#192642]"
          >
            View Record {result.evidence.evidenceId}
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>

      {/* Hash Comparison Side-by-Side */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Original Registered SHA-256 Hash
            </span>
            {result.originalHash && (
              <CopyButton
                value={result.originalHash}
                label="Copy original SHA-256 hash"
                toastMessage="Original SHA-256 hash copied"
              />
            )}
          </div>
          {result.originalHash ? (
            <p className="mt-1.5 break-all font-mono text-[11px] font-medium leading-relaxed text-slate-900 dark:text-slate-100">
              {result.originalHash}
            </p>
          ) : (
            <p className="mt-1.5 text-xs italic text-slate-400">
              No baseline hash available (evidence not found).
            </p>
          )}
        </div>

        <div
          className={`rounded-xl border p-3.5 dark:bg-[#0D1526] ${
            isVerified
              ? 'border-emerald-300 bg-white dark:border-emerald-500/40'
              : isMismatch
                ? 'border-red-300 bg-white dark:border-red-500/40'
                : 'border-slate-200 bg-white dark:border-[#1E2D47]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Newly Calculated SHA-256 Hash
            </span>
            <CopyButton
              value={result.calculatedHash}
              label="Copy calculated SHA-256 hash"
              toastMessage="Calculated SHA-256 hash copied"
            />
          </div>
          <p
            className={`mt-1.5 break-all font-mono text-[11px] font-medium leading-relaxed ${
              isVerified
                ? 'text-emerald-700 dark:text-emerald-300'
                : isMismatch
                  ? 'text-red-700 dark:text-red-300'
                  : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {result.calculatedHash}
          </p>
        </div>
      </div>

      {/* Verification Metadata */}
      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg bg-white/80 px-3 py-2 dark:bg-[#0D1526]/80">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Compared File
          </span>
          <span className="block truncate font-semibold text-slate-900 dark:text-white" title={result.comparedFileName}>
            {result.comparedFileName}
          </span>
        </div>
        <div className="rounded-lg bg-white/80 px-3 py-2 dark:bg-[#0D1526]/80">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            File Size
          </span>
          <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
            {formatEvidenceSize(result.comparedFileSize)}
          </span>
        </div>
        <div className="rounded-lg bg-white/80 px-3 py-2 dark:bg-[#0D1526]/80">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Verification Timestamp
          </span>
          <span className="font-semibold text-slate-900 dark:text-white">
            {formatDateTime(result.verifiedAt)}
          </span>
        </div>
        <div className="rounded-lg bg-white/80 px-3 py-2 dark:bg-[#0D1526]/80">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Verification ID
          </span>
          <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-white">
            {result.verification.verificationId}
          </span>
        </div>
      </div>

      {isMismatch && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-white/90 px-3 py-2.5 text-[11px] text-red-800 dark:border-red-500/30 dark:bg-[#0D1526] dark:text-red-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Even a single-byte modification alters the entire SHA-256 digest. The original
            registered hash has <strong>not</strong> been overwritten, and this mismatch has been
            recorded in the verification history.
          </span>
        </div>
      )}

      <div className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>{result.disclaimer}</span>
      </div>
    </div>
  );
}
