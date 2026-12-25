import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ReportCenterRecord,
  ReportVerificationResult,
} from '@/types/reportCenter';
import {
  deleteReportById,
  formatFileSize,
  regenerateReportVersion,
  REPORT_TYPE_META,
  verifyReportHash,
} from '@/services/reportCenterService';
import { ReportStatusBadge } from './ReportStatusBadge';
import { ReportDownloadButton } from './ReportDownloadButton';
import { EvidenceTable } from './EvidenceTable';
import { CopyButton } from '@/components/common/CopyButton';
import { TableSkeleton } from '@/components/common/Skeleton';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface ReportHistoryProps {
  reports: ReportCenterRecord[];
  loading: boolean;
  useDemoMode: boolean;
  search: string;
  onSearchChange: (v: string) => void;
  typeFilter: string;
  onTypeFilterChange: (v: string) => void;
  statusFilter: string;
  onStatusFilterChange: (v: string) => void;
  onRefresh: () => void;
}

export function ReportHistory({
  reports,
  loading,
  useDemoMode,
  search,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  statusFilter,
  onStatusFilterChange,
  onRefresh,
}: ReportHistoryProps) {
  const [selectedReport, setSelectedReport] = useState<ReportCenterRecord | null>(null);
  const [verification, setVerification] = useState<ReportVerificationResult | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleVerify = async (report: ReportCenterRecord) => {
    setVerifyingId(report.id);
    try {
      const res = await verifyReportHash(report.id, { useDemoMode });
      setVerification(res);
      setSelectedReport(report);
      if (res.verified) {
        toast.success(`Integrity verified: ${report.reportId} matches SHA-256 baseline.`);
      } else {
        toast.error(res.note);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Integrity verification failed.');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleRegenerate = async (report: ReportCenterRecord) => {
    setRegeneratingId(report.id);
    try {
      const next = await regenerateReportVersion(report.id, { useDemoMode });
      toast.success(
        `Regenerated as ${next.reportId} (v${next.version}). Previous version preserved.`
      );
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to regenerate report.');
    } finally {
      setRegeneratingId(null);
    }
  };

  const handleDelete = async (report: ReportCenterRecord) => {
    setDeletingId(report.id);
    try {
      await deleteReportById(report.id, { useDemoMode });
      toast.success(`Deleted ${report.reportId}`);
      if (selectedReport?.id === report.id) {
        setSelectedReport(null);
        setVerification(null);
      }
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete report.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34] sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search report ID, title, wallet, or case..."
            className="wra-input pl-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => onTypeFilterChange(e.target.value)}
            aria-label="Filter by report type"
            className="wra-select"
          >
            <option value="">All Report Types</option>
            <option value="wallet_analysis">Wallet Analysis</option>
            <option value="transaction_analysis">Transaction Analysis</option>
            <option value="fund_flow">Fund Flow Investigation</option>
            <option value="complete_investigation">Complete Investigation</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            aria-label="Filter by report status"
            className="wra-select"
          >
            <option value="">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="generating">Generating</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </select>
          <button
            type="button"
            onClick={onRefresh}
            className="wra-btn-secondary"
            title="Refresh report history"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <TableSkeleton rows={5} />
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-[#263654] dark:bg-[#131E34]">
          <p className="text-sm font-bold text-slate-900 dark:text-white">No reports generated yet</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Select one of the four report cards above to launch the Report Generation Wizard.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="wra-table-head">
                <tr>
                  <th className="px-4 py-3">Report ID</th>
                  <th className="px-4 py-3">Title &amp; Version</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Target Ref</th>
                  <th className="px-4 py-3">Generated Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
                {reports.map((report) => {
                  const meta = REPORT_TYPE_META[report.reportType] || {
                    shortLabel: report.reportType,
                    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  const target =
                    report.caseId ||
                    (report.transactionHash ? shortenAddress(report.transactionHash, 6, 4) : null) ||
                    (report.walletAddress ? shortenAddress(report.walletAddress, 6, 4) : null) ||
                    '—';

                  return (
                    <tr key={report.id} className="wra-table-row">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                        {report.reportId}
                      </td>
                      <td className="max-w-[210px] px-4 py-3">
                        <p className="truncate font-semibold text-slate-900 dark:text-white" title={report.reportTitle}>
                          {report.reportTitle}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          v{report.version}
                          {report.previousReportId ? ` · from ${report.previousReportId}` : ''}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {target}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-600 dark:text-slate-400">
                        {report.generatedAt ? formatDateTime(report.generatedAt) : 'Unavailable'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <ReportStatusBadge status={report.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                        {formatFileSize(report.fileSizeBytes)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedReport(report);
                              setVerification(null);
                            }}
                            title="Inspect metadata & evidence"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-amber-400 hover:text-amber-700 dark:border-[#263654] dark:text-slate-300"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVerify(report)}
                            disabled={verifyingId === report.id || report.status !== 'completed'}
                            title="Verify SHA-256 integrity"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-40 dark:border-[#263654] dark:text-slate-300"
                          >
                            {verifyingId === report.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRegenerate(report)}
                            disabled={regeneratingId === report.id}
                            title="Regenerate new version (preserves history)"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-blue-400 hover:text-blue-700 disabled:opacity-40 dark:border-[#263654] dark:text-slate-300"
                          >
                            {regeneratingId === report.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <ReportDownloadButton
                            reportId={report.id}
                            fileName={report.fileName}
                            disabled={report.status !== 'completed'}
                            label="PDF"
                            variant="compact"
                            useDemoMode={useDemoMode}
                          />
                          <button
                            type="button"
                            onClick={() => handleDelete(report)}
                            disabled={deletingId === report.id}
                            title="Delete report"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-500 transition hover:border-red-400 hover:text-red-600 disabled:opacity-40 dark:border-[#263654] dark:text-slate-400"
                          >
                            {deletingId === report.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Report Metadata & Integrity Modal */}
      {selectedReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#1E2D47] dark:bg-[#131E34]">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5 dark:border-[#1E2D47]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#FFC400] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-950">
                    {selectedReport.reportId}
                  </span>
                  <ReportStatusBadge status={selectedReport.status} />
                  <span className="text-[11px] font-semibold text-slate-500">
                    Version {selectedReport.version}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                  {selectedReport.reportTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedReport(null);
                  setVerification(null);
                }}
                aria-label="Close report metadata dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1E2D47]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 p-5">
              {/* Integrity Check Result */}
              {verification && (
                <div
                  className={`flex items-start gap-3 rounded-xl border p-4 text-xs ${
                    verification.verified
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/25 dark:text-emerald-200'
                      : 'border-red-300 bg-red-50 text-red-900 dark:border-red-500/40 dark:bg-red-950/25 dark:text-red-200'
                  }`}
                >
                  {verification.verified ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
                  )}
                  <div className="min-w-0 space-y-1">
                    <p className="font-bold">
                      {verification.verified
                        ? 'SHA-256 File Integrity Verified'
                        : `Integrity Verification Status: ${verification.status}`}
                    </p>
                    <p className="opacity-90">{verification.note}</p>
                    {verification.computedHash && (
                      <p className="break-all font-mono text-[10px]">
                        Computed: {verification.computedHash}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <MetaItem label="Report Type" value={REPORT_TYPE_META[selectedReport.reportType]?.label || selectedReport.reportType} />
                <MetaItem label="Generated At" value={selectedReport.generatedAt ? formatDateTime(selectedReport.generatedAt) : 'Unavailable'} />
                <MetaItem label="File Size" value={formatFileSize(selectedReport.fileSizeBytes)} />
                <MetaItem label="Network" value={selectedReport.blockchain ? selectedReport.blockchain.toUpperCase() : 'Unavailable'} />
                <MetaItem label="Source Record ID" value={selectedReport.sourceId || 'Unavailable'} mono />
                <MetaItem label="Sections Included" value={`${selectedReport.selectedSections.length} section(s)`} />
              </div>

              {/* Stored SHA-256 Hash */}
              {selectedReport.sha256Hash && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Stored File Digest ({selectedReport.hashAlgorithm || 'SHA-256'})
                      </span>
                      {selectedReport.evidenceId && (
                        <Link
                          to={`/evidence-integrity/${encodeURIComponent(selectedReport.evidenceId)}`}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-800 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-300"
                        >
                          {selectedReport.evidenceId}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </Link>
                      )}
                    </div>
                    <CopyButton
                      value={selectedReport.sha256Hash}
                      label="Copy SHA-256 hash"
                      toastMessage="SHA-256 hash copied"
                    />
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    {selectedReport.sha256Hash}
                  </p>
                </div>
              )}

              {selectedReport.errorMessage && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700 dark:border-red-500/40 dark:bg-red-950/25 dark:text-red-300">
                  <strong>Failure Reason:</strong> {selectedReport.errorMessage}
                </div>
              )}

              {/* Evidence List */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Recorded Evidence Items ({selectedReport.evidenceItems?.length || 0})
                </h4>
                <EvidenceTable items={selectedReport.evidenceItems || []} maxRows={25} />
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-[#1E2D47]">
                <button
                  type="button"
                  onClick={() => handleVerify(selectedReport)}
                  disabled={verifyingId === selectedReport.id || selectedReport.status !== 'completed'}
                  className="wra-btn-secondary"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verify Hash
                </button>
                <button
                  type="button"
                  onClick={() => handleRegenerate(selectedReport)}
                  disabled={regeneratingId === selectedReport.id}
                  className="wra-btn-secondary"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Regenerate Version
                </button>
                <ReportDownloadButton
                  reportId={selectedReport.id}
                  fileName={selectedReport.fileName}
                  disabled={selectedReport.status !== 'completed'}
                  useDemoMode={useDemoMode}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetaItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 dark:border-[#1E2D47] dark:bg-[#0D1526]">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </p>
      <p className={`mt-0.5 break-all text-xs font-semibold text-slate-900 dark:text-white ${mono ? 'font-mono text-[11px]' : ''}`}>
        {value}
      </p>
    </div>
  );
}
