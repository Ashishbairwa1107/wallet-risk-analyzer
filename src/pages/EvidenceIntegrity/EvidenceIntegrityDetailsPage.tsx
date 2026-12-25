import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Clock,
  Download,
  FileText,
  Hash,
  History,
  Loader2,
  Lock,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ErrorState } from '@/components/common/ErrorState';
import { CopyButton } from '@/components/common/CopyButton';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { useSettings } from '@/context/SettingsContext';
import {
  EvidenceAuditEntry,
  EvidenceIntegrityRecord,
  EvidenceVerificationEntry,
  EvidenceVerificationResponse,
} from '@/types/evidenceIntegrity';
import {
  archiveEvidenceById,
  downloadEvidenceFile,
  fetchEvidenceDetails,
  formatAuditEventLabel,
  formatEvidenceSize,
  shortenHash,
} from '@/services/evidenceIntegrityService';
import { IntegrityStatusBadge } from '@/components/evidenceIntegrity/IntegrityStatusBadge';
import { VerifyEvidencePanel } from '@/components/evidenceIntegrity/VerifyEvidencePanel';
import { HashComparisonPanel } from '@/components/evidenceIntegrity/HashComparisonPanel';
import { formatDateTime } from '@/utils/formatters';

export function EvidenceIntegrityDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { useDemoMode, setUseDemoMode } = useSettings();

  const [record, setRecord] = useState<EvidenceIntegrityRecord | null>(null);
  const [history, setHistory] = useState<EvidenceVerificationEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<EvidenceAuditEntry[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [auditDisclaimer, setAuditDisclaimer] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState(false);
  const [latestResult, setLatestResult] = useState<EvidenceVerificationResponse | null>(null);
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const loadDetails = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchEvidenceDetails(id, { useDemoMode });
      setRecord(data.evidence);
      setHistory(data.verificationHistory || []);
      setAuditLogs(data.auditLogs || []);
      setDisclaimer(data.disclaimer || '');
      setAuditDisclaimer(data.auditDisclaimer || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load evidence record details.');
    } finally {
      setLoading(false);
    }
  }, [id, useDemoMode]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const handleDownload = async () => {
    if (!record) return;
    setDownloading(true);
    try {
      const fileName = await downloadEvidenceFile(record.evidenceId, record.fileName, {
        useDemoMode,
      });
      toast.success(`Downloaded ${fileName}`);
      loadDetails(); // Refresh audit log with download event
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to download original file.');
    } finally {
      setDownloading(false);
    }
  };

  const handleArchive = async () => {
    if (!record) return;
    setArchiving(true);
    try {
      await archiveEvidenceById(record.evidenceId, 'Archived via Evidence Details page', {
        useDemoMode,
      });
      toast.success('Evidence record archived. Original hash and audit history preserved.');
      setArchiveModalOpen(false);
      loadDetails();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to archive evidence record.');
    } finally {
      setArchiving(false);
    }
  };

  return (
    <DashboardLayout
      title={record ? `Evidence ${record.evidenceId}` : 'Evidence Integrity Details'}
      subtitle="Cryptographic baseline digest, verification history, and append-only activity log"
    >
      <div className="space-y-6 rounded-2xl bg-[#F5F6F8] p-1 dark:bg-transparent sm:p-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link to="/evidence-integrity" className="wra-btn-secondary">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Evidence Integrity
          </Link>

          {record && (
            <div className="flex flex-wrap items-center gap-2">
              <CopyButton
                value={record.originalHash}
                label="Copy SHA-256 Hash"
                toastMessage="Original SHA-256 hash copied"
                showText
                className="px-3 py-2"
              />
              <button
                type="button"
                onClick={handleDownload}
                disabled={downloading}
                className="wra-btn-secondary"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Download Original File
              </button>
              <button
                type="button"
                onClick={() => setVerifyModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FFC400] px-4 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-[#FFBF00]"
              >
                <ShieldCheck className="h-4 w-4" />
                Verify Again
              </button>
              <a href="#verification-history-section" className="wra-btn-secondary">
                <History className="h-3.5 w-3.5" />
                View History
              </a>
              {!record.isArchived && (
                <button
                  type="button"
                  onClick={() => setArchiveModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-red-300 hover:text-red-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300"
                >
                  <Archive className="h-3.5 w-3.5" />
                  Archive
                </button>
              )}
            </div>
          )}
        </div>

        {loading && (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 dark:border-[#1E2D47] dark:bg-[#131E34]">
            <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
            <span className="ml-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Loading evidence integrity record...
            </span>
          </div>
        )}

        {!loading && error && (
          <ErrorState
            message={error}
            onRetry={loadDetails}
            onUseDemo={useDemoMode ? () => setUseDemoMode(false) : undefined}
          />
        )}

        {!loading && !error && record && (
          <>
            {/* Top Summary Banner */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#FFC400] px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-950">
                      {record.evidenceId}
                    </span>
                    <IntegrityStatusBadge status={record.latestVerificationStatus} />
                    {record.isArchived && <IntegrityStatusBadge status="archived" compact />}
                    <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
                      Version {record.version}
                    </span>
                  </div>
                  <h1 className="mt-2.5 text-xl font-extrabold text-slate-900 dark:text-white">
                    {record.title}
                  </h1>
                  {record.description && (
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {record.description}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {latestResult && <HashComparisonPanel result={latestResult} />}

            {/* File Information & Cryptographic Information */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
              {/* File Information */}
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
                <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#1E2D47]">
                  <FileText className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    File Information
                  </h2>
                </div>
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <MetaBox label="Evidence ID" value={record.evidenceId} mono />
                  <MetaBox label="File Name" value={record.fileName} />
                  <MetaBox
                    label="File Type"
                    value={`${record.fileExtension.replace('.', '').toUpperCase()} (${record.mimeType})`}
                  />
                  <MetaBox label="File Size" value={formatEvidenceSize(record.fileSize)} />
                  <MetaBox label="Category" value={record.category} />
                  <MetaBox label="Uploaded By" value={record.registeredByName} />
                  <MetaBox
                    label="Upload Timestamp"
                    value={record.registeredAt ? formatDateTime(record.registeredAt) : '—'}
                  />
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Associated Case
                    </p>
                    {record.caseId ? (
                      <Link
                        to={`/investigations/${encodeURIComponent(record.caseId)}`}
                        className="mt-0.5 block font-mono text-xs font-bold text-blue-600 hover:underline dark:text-sky-400"
                      >
                        {record.caseId}
                      </Link>
                    ) : (
                      <p className="mt-0.5 text-xs font-semibold text-slate-400">None linked</p>
                    )}
                  </div>
                  {record.reportId && (
                    <MetaBox label="Linked Report ID" value={record.reportId} mono />
                  )}
                  {record.previousEvidenceId && (
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Previous Version
                      </p>
                      <Link
                        to={`/evidence-integrity/${encodeURIComponent(record.previousEvidenceId)}`}
                        className="mt-0.5 block font-mono text-xs font-bold text-blue-600 hover:underline dark:text-sky-400"
                      >
                        {record.previousEvidenceId}
                      </Link>
                    </div>
                  )}
                </div>
              </div>

              {/* Cryptographic Information */}
              <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
                <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#1E2D47]">
                  <div className="flex items-center gap-2">
                    <Hash className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Cryptographic Information
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                    <Lock className="h-3 w-3" />
                    Original Hash Immutable
                  </span>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-500/30 dark:bg-amber-950/20">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                      Original Registered Hash ({record.hashAlgorithm})
                    </span>
                    <CopyButton
                      value={record.originalHash}
                      label="Copy original SHA-256 hash"
                      toastMessage="Original SHA-256 hash copied"
                    />
                  </div>
                  <p className="mt-1.5 break-all font-mono text-xs font-bold leading-relaxed text-slate-900 dark:text-white">
                    {record.originalHash}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Latest Calculated Hash
                    </span>
                    {record.latestCalculatedHash && (
                      <CopyButton
                        value={record.latestCalculatedHash}
                        label="Copy latest calculated hash"
                        toastMessage="Latest calculated hash copied"
                      />
                    )}
                  </div>
                  {record.latestCalculatedHash ? (
                    <p
                      className={`mt-1.5 break-all font-mono text-xs font-semibold leading-relaxed ${
                        record.latestVerificationStatus === 'verified'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-red-700 dark:text-red-300'
                      }`}
                    >
                      {record.latestCalculatedHash}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs italic text-slate-400">
                      Not verified yet — click &ldquo;Verify Again&rdquo; to compare a file.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                  <MetaBox label="Hash Algorithm" value={record.hashAlgorithm} />
                  <MetaBox
                    label="Registered At"
                    value={record.registeredAt ? formatDateTime(record.registeredAt) : '—'}
                  />
                  <MetaBox
                    label="Last Verified"
                    value={record.lastVerifiedAt ? formatDateTime(record.lastVerifiedAt) : 'Never'}
                  />
                </div>
              </div>
            </div>

            {/* Verification History */}
            <section
              id="verification-history-section"
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#1E2D47]">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Verification History ({history.length})
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-slate-500">
                  Append-only records
                </span>
              </div>

              {history.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-[#263654]">
                  No verification attempts recorded for this evidence file yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="wra-table-head">
                      <tr>
                        <th className="px-3 py-2.5">Verification ID</th>
                        <th className="px-3 py-2.5">Date</th>
                        <th className="px-3 py-2.5">User</th>
                        <th className="px-3 py-2.5">Compared File</th>
                        <th className="px-3 py-2.5">Calculated Hash</th>
                        <th className="px-3 py-2.5">Result</th>
                        <th className="px-3 py-2.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
                      {history.map((h) => (
                        <tr key={h.id} className="wra-table-row">
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                            {h.verificationId}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-400">
                            {h.verifiedAt ? formatDateTime(h.verifiedAt) : '—'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[11px] text-slate-700 dark:text-slate-200">
                            {h.performedByName}
                          </td>
                          <td className="max-w-[160px] truncate px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {h.comparedFileName}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <div className="inline-flex items-center gap-1">
                              <span className="font-mono text-[11px]" title={h.calculatedHash}>
                                {shortenHash(h.calculatedHash, 8, 6)}
                              </span>
                              <CopyButton value={h.calculatedHash} label="Copy hash" />
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <IntegrityStatusBadge status={h.verificationStatus} compact />
                          </td>
                          <td className="max-w-[200px] truncate px-3 py-2.5 text-[11px] text-slate-500">
                            {h.notes || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Chain of Custody / Activity Log */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#1E2D47]">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Evidence Chain of Custody (Activity Log)
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500">{auditLogs.length} event(s)</span>
              </div>

              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500">No activity events recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526] sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-slate-500">
                            {log.eventId}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {formatAuditEventLabel(log.eventType)}
                          </span>
                          {log.verificationResult && (
                            <IntegrityStatusBadge status={log.verificationResult} compact />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          By <strong className="text-slate-800 dark:text-slate-200">{log.performedByName}</strong>
                          {log.caseId ? ` · Case ${log.caseId}` : ''}
                          {log.relevantHash ? (
                            <>
                              {' · '}
                              <span className="font-mono" title={log.relevantHash}>
                                {shortenHash(log.relevantHash, 8, 6)}
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>
                      <span className="whitespace-nowrap font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {log.timestamp ? formatDateTime(log.timestamp) : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <p className="rounded-xl border border-amber-200/70 bg-amber-50/50 px-3 py-2 text-[11px] text-slate-600 dark:border-amber-500/20 dark:bg-amber-950/10 dark:text-slate-400">
                {auditDisclaimer}
              </p>
            </section>

            {/* Disclaimer */}
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200/90 bg-white p-4 text-xs text-slate-600 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34] dark:text-slate-400">
              <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="leading-relaxed">{disclaimer}</p>
            </div>

            {/* Verify Again Modal */}
            {verifyModalOpen && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
                role="dialog"
                aria-modal="true"
              >
                <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1E2D47]">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      Verify Evidence {record.evidenceId}
                    </span>
                    <button
                      type="button"
                      onClick={() => setVerifyModalOpen(false)}
                      aria-label="Close verify dialog"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1E2D47]"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                  <div className="p-4">
                    <VerifyEvidencePanel
                      records={[record]}
                      useDemoMode={useDemoMode}
                      preselectedEvidenceId={record.evidenceId}
                      onVerified={(res) => {
                        setLatestResult(res);
                        loadDetails();
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            <ConfirmationModal
              open={archiveModalOpen}
              title="Archive Evidence Record?"
              description="Archiving hides this record from the default active view while permanently preserving the original file, SHA-256 hash, verification history, and append-only audit log."
              confirmLabel={archiving ? 'Archiving...' : 'Archive Record'}
              onConfirm={handleArchive}
              onCancel={() => {
                if (!archiving) setArchiveModalOpen(false);
              }}
            />
          </>
        )}
      </div>
    </DashboardLayout>
  );
}

function MetaBox({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p
        className={`mt-0.5 break-all text-xs font-semibold text-slate-900 dark:text-white ${
          mono ? 'font-mono text-[11px]' : ''
        }`}
      >
        {value}
      </p>
    </div>
  );
}
