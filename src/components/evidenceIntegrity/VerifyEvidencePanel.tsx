import { FormEvent, useEffect, useState } from 'react';
import { Loader2, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  EvidenceIntegrityRecord,
  EvidenceVerificationResponse,
} from '@/types/evidenceIntegrity';
import {
  DEFAULT_MAX_FILE_BYTES,
  shortenHash,
  verifyEvidenceById,
  verifyEvidenceByLookup,
} from '@/services/evidenceIntegrityService';
import { FileDropzone } from './FileDropzone';
import { HashComparisonPanel } from './HashComparisonPanel';

interface VerifyEvidencePanelProps {
  records: EvidenceIntegrityRecord[];
  useDemoMode: boolean;
  preselectedEvidenceId?: string;
  maxFileBytes?: number;
  onVerified: (result: EvidenceVerificationResponse) => void;
}

export function VerifyEvidencePanel({
  records,
  useDemoMode,
  preselectedEvidenceId = '',
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  onVerified,
}: VerifyEvidencePanelProps) {
  const [mode, setMode] = useState<'targeted' | 'lookup'>(
    preselectedEvidenceId ? 'targeted' : 'targeted'
  );
  const [selectedEvidenceId, setSelectedEvidenceId] = useState(preselectedEvidenceId);
  const [manualEvidenceId, setManualEvidenceId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');

  const [verifying, setVerifying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<EvidenceVerificationResponse | null>(null);

  useEffect(() => {
    if (preselectedEvidenceId) {
      setMode('targeted');
      setSelectedEvidenceId(preselectedEvidenceId);
    }
  }, [preselectedEvidenceId]);

  const targetId = selectedEvidenceId || manualEvidenceId.trim();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResult(null);

    if (!file) {
      setErrorMsg('Please upload a file to verify.');
      return;
    }
    if (mode === 'targeted' && !targetId) {
      setErrorMsg('Select a registered evidence record or switch to Hash Lookup mode.');
      return;
    }

    setVerifying(true);
    setProgress(0);
    try {
      const verification =
        mode === 'targeted'
          ? await verifyEvidenceById(
              targetId,
              file,
              notes.trim() || undefined,
              (pct) => setProgress(pct),
              { useDemoMode }
            )
          : await verifyEvidenceByLookup(
              file,
              notes.trim() || undefined,
              (pct) => setProgress(pct),
              { useDemoMode }
            );

      setResult(verification);
      if (verification.status === 'verified') {
        toast.success('INTEGRITY VERIFIED — SHA-256 hash matches registered baseline.');
      } else if (verification.status === 'mismatch') {
        toast.error('INTEGRITY MISMATCH — File content differs from registered baseline!');
      } else {
        toast.warning('EVIDENCE NOT FOUND — No matching registered record exists.');
      }
      onVerified(verification);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Integrity verification failed.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setVerifying(false);
      setProgress(0);
    }
  };

  return (
    <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#1E2D47]">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="h-3 w-3" />
            Constant-Time SHA-256 Verification
          </span>
          <h2 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white">
            Verify File Integrity
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Upload a candidate file to recompute its SHA-256 digest on the server and compare it
            against the immutable registered hash using <code>crypto.timingSafeEqual()</code>.
          </p>
        </div>

        {/* Mode Toggle */}
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-[#263654] dark:bg-[#0D1526]">
          <button
            type="button"
            onClick={() => {
              setMode('targeted');
              setResult(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'targeted'
                ? 'bg-[#FFC400] text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Compare Against Record
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('lookup');
              setResult(null);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'lookup'
                ? 'bg-[#FFC400] text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            Lookup by File Content
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {mode === 'targeted' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="ver-select"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Select Registered Evidence Record
              </label>
              <select
                id="ver-select"
                value={selectedEvidenceId}
                onChange={(e) => {
                  setSelectedEvidenceId(e.target.value);
                  if (e.target.value) setManualEvidenceId('');
                  setResult(null);
                }}
                disabled={verifying}
                className="wra-select w-full"
              >
                <option value="">— Choose a registered record —</option>
                {records.map((rec) => (
                  <option key={rec.evidenceId} value={rec.evidenceId}>
                    {rec.evidenceId} · {rec.fileName} ({shortenHash(rec.originalHash, 6, 6)})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="ver-manual-id"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Or Enter Evidence ID Directly
              </label>
              <input
                id="ver-manual-id"
                type="text"
                value={manualEvidenceId}
                onChange={(e) => {
                  setManualEvidenceId(e.target.value);
                  if (e.target.value.trim()) setSelectedEvidenceId('');
                  setResult(null);
                }}
                disabled={verifying}
                placeholder="e.g., EVID-20261225-A1B2C3D4"
                className="wra-input font-mono"
              />
            </div>
          </div>
        )}

        {mode === 'lookup' && (
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900 dark:border-sky-500/30 dark:bg-sky-950/20 dark:text-sky-200">
            <Search className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-sky-400" />
            <span>
              Upload any file to compute its SHA-256 hash and search your registered evidence
              records. Unrecognized files will return <strong>EVIDENCE NOT FOUND</strong> and will
              never be automatically registered.
            </span>
          </div>
        )}

        <FileDropzone
          selectedFile={file}
          onFileSelect={(f) => {
            setFile(f);
            setResult(null);
            setErrorMsg(null);
          }}
          onValidationError={(msg) => setErrorMsg(msg || null)}
          disabled={verifying}
          label="Drop the file you want to verify"
          helperText="The uploaded verification copy is hashed on the server and discarded immediately — original registered hashes are never modified"
          maxFileBytes={maxFileBytes}
          strictExtensionCheck={false}
        />

        <div className="space-y-1.5">
          <label
            htmlFor="ver-notes"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            Verification Notes <span className="text-slate-400">(optional)</span>
          </label>
          <input
            id="ver-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={1000}
            disabled={verifying}
            placeholder="e.g., Routine audit check before sharing case dossier"
            className="wra-input"
          />
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/25 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {verifying && (
          <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/70 p-4 dark:border-sky-500/30 dark:bg-sky-950/20">
            <div className="flex items-center justify-between text-xs font-semibold text-blue-900 dark:text-sky-200">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                {progress < 100
                  ? `Streaming file to verification engine (${progress}%)...`
                  : 'Comparing SHA-256 digest using constant-time verification...'}
              </span>
              <span className="font-mono">{progress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-blue-200/70 dark:bg-sky-900/40">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-200 dark:bg-sky-400"
                style={{ width: `${Math.max(progress, 8)}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4 dark:border-[#1E2D47]">
          <button
            type="submit"
            disabled={verifying || !file || (mode === 'targeted' && !targetId)}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-2.5 text-xs font-bold text-[#FFC400] shadow-md transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#FFC400] dark:text-slate-950 dark:hover:bg-[#FFBF00]"
          >
            {verifying ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            {verifying ? 'Verifying File Integrity...' : 'Run SHA-256 Integrity Verification'}
          </button>
        </div>
      </form>

      {result && <HashComparisonPanel result={result} />}
    </div>
  );
}
