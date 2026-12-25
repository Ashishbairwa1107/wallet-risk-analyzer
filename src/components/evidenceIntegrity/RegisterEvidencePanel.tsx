import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Hash,
  Loader2,
  ShieldPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { EvidenceIntegrityRecord } from '@/types/evidenceIntegrity';
import { InvestigationListItem } from '@/types/investigation';
import {
  EVIDENCE_CATEGORIES,
  DEFAULT_MAX_FILE_BYTES,
  ALLOWED_EVIDENCE_EXTENSIONS,
  formatEvidenceSize,
  registerEvidenceFile,
} from '@/services/evidenceIntegrityService';
import { listInvestigationCases } from '@/services/investigationService';
import { FileDropzone } from './FileDropzone';
import { CopyButton } from '@/components/common/CopyButton';
import { IntegrityStatusBadge } from './IntegrityStatusBadge';

interface RegisterEvidencePanelProps {
  useDemoMode: boolean;
  allowedExtensions?: string[];
  maxFileBytes?: number;
  initialCaseId?: string;
  onRegistered: (record: EvidenceIntegrityRecord) => void;
}

export function RegisterEvidencePanel({
  useDemoMode,
  allowedExtensions = ALLOWED_EVIDENCE_EXTENSIONS,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  initialCaseId = '',
  onRegistered,
}: RegisterEvidencePanelProps) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('Supporting Document');
  const [caseId, setCaseId] = useState(initialCaseId);
  const [cases, setCases] = useState<InvestigationListItem[]>([]);
  const [casesLoading, setCasesLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [created, setCreated] = useState<EvidenceIntegrityRecord | null>(null);

  useEffect(() => {
    if (useDemoMode) return;
    let active = true;
    setCasesLoading(true);
    listInvestigationCases({ limit: 50 }, { useDemoMode })
      .then((res) => {
        if (active) setCases(res.items || []);
      })
      .catch(() => {
        // Case selector is optional
      })
      .finally(() => {
        if (active) setCasesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [useDemoMode]);

  const handleFileSelect = (nextFile: File | null) => {
    setFile(nextFile);
    setCreated(null);
    setErrorMsg(null);
    if (nextFile && !title.trim()) {
      const stem = nextFile.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitle(stem.slice(0, 120));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setCreated(null);

    if (!file) {
      setErrorMsg('Please select an evidence file to register.');
      return;
    }
    if (title.trim().length < 2) {
      setErrorMsg('Please provide an evidence title (at least 2 characters).');
      return;
    }

    setSubmitting(true);
    setUploadProgress(0);
    try {
      const res = await registerEvidenceFile(
        {
          file,
          title: title.trim(),
          description: description.trim() || undefined,
          category,
          caseId: caseId || undefined,
        },
        (pct) => setUploadProgress(pct),
        { useDemoMode }
      );
      setCreated(res.evidence);
      setFile(null);
      setTitle('');
      setDescription('');
      toast.success(`Registered ${res.evidence.evidenceId} with SHA-256 digest.`);
      onRegistered(res.evidence);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to register evidence file.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
      setUploadProgress(0);
    }
  };

  return (
    <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#1E2D47]">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#FFC400]/25 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-900 dark:text-amber-300">
            <Hash className="h-3 w-3" />
            Server-Side SHA-256 Registration
          </span>
          <h2 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
            Register New Evidence File
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Files are streamed directly to protected backend storage while computing a canonical
            SHA-256 digest from actual file bytes. Client-supplied hashes and MIME types are never
            trusted.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <FileDropzone
          selectedFile={file}
          onFileSelect={handleFileSelect}
          onValidationError={(msg) => setErrorMsg(msg || null)}
          disabled={submitting}
          label="Drop an investigation report or evidence file"
          helperText="Supports PDF, TXT, CSV, JSON, PNG, JPG/JPEG, DOCX, and XLSX"
          allowedExtensions={allowedExtensions}
          maxFileBytes={maxFileBytes}
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="ev-title"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Evidence Title <span className="text-red-500">*</span>
            </label>
            <input
              id="ev-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              disabled={submitting}
              placeholder="e.g., Investigation Report 102 — Final PDF"
              className="wra-input"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ev-category"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Evidence Category <span className="text-red-500">*</span>
            </label>
            <select
              id="ev-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              disabled={submitting}
              className="wra-select w-full"
            >
              {EVIDENCE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="ev-case"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Associated Investigation Case <span className="text-slate-400">(optional)</span>
            </label>
            <select
              id="ev-case"
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              disabled={submitting || casesLoading}
              className="wra-select w-full"
            >
              <option value="">
                {casesLoading ? 'Loading investigation cases...' : '— No associated case —'}
              </option>
              {cases.map((c) => (
                <option key={c.caseId} value={c.caseId}>
                  {c.caseId} — {c.title} ({c.status})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ev-desc"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Description / Context <span className="text-slate-400">(optional)</span>
            </label>
            <input
              id="ev-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
              disabled={submitting}
              placeholder="Source context, export notes, or handling details..."
              className="wra-input"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/25 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {submitting && (
          <div className="space-y-2 rounded-xl border border-amber-300/70 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-950/20">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-900 dark:text-amber-200">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                {uploadProgress < 100
                  ? `Uploading file bytes (${uploadProgress}%)...`
                  : 'Computing streaming SHA-256 hash and recording evidence...'}
              </span>
              <span className="font-mono">{uploadProgress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-900/40">
              <div
                className="h-full rounded-full bg-[#FFC400] transition-all duration-200"
                style={{ width: `${Math.max(uploadProgress, 8)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-[#1E2D47]">
          <button
            type="submit"
            disabled={submitting || !file}
            className="inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-5 py-2.5 text-xs font-bold text-slate-950 shadow-sm shadow-amber-400/30 transition hover:bg-[#FFBF00] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldPlus className="h-4 w-4" />
            )}
            {submitting ? 'Generating SHA-256 & Saving...' : 'Register Evidence & Generate SHA-256'}
          </button>
        </div>
      </form>

      {/* Success Output Card */}
      {created && (
        <div className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 dark:border-emerald-500/40 dark:bg-emerald-950/25">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <span className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Evidence Registered Successfully
              </span>
              <IntegrityStatusBadge status={created.latestVerificationStatus} compact />
            </div>
            <Link
              to={`/evidence-integrity/${encodeURIComponent(created.evidenceId)}`}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-amber-50 dark:bg-[#0D1526] dark:text-white"
            >
              Open Details
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-xl bg-white/90 px-3 py-2 dark:bg-[#0D1526]">
              <span className="block text-[10px] font-semibold uppercase text-slate-500">
                Evidence ID
              </span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {created.evidenceId}
              </span>
            </div>
            <div className="rounded-xl bg-white/90 px-3 py-2 dark:bg-[#0D1526]">
              <span className="block text-[10px] font-semibold uppercase text-slate-500">
                File
              </span>
              <span className="block truncate font-semibold text-slate-900 dark:text-white">
                {created.fileName}
              </span>
            </div>
            <div className="rounded-xl bg-white/90 px-3 py-2 dark:bg-[#0D1526]">
              <span className="block text-[10px] font-semibold uppercase text-slate-500">
                Size / Algorithm
              </span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {formatEvidenceSize(created.fileSize)} · {created.hashAlgorithm}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-white p-3 dark:border-emerald-500/30 dark:bg-[#0D1526]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Original SHA-256 Digest (Immutable Baseline)
              </span>
              <CopyButton
                value={created.originalHash}
                label="Copy SHA-256 hash"
                toastMessage="SHA-256 hash copied"
              />
            </div>
            <p className="mt-1 break-all font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              {created.originalHash}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
