import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Scale,
  Search,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { RiskBadge } from '@/components/common/RiskBadge';
import { DemoBanner } from '@/components/common/DemoBanner';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { CopyButton } from '@/components/common/CopyButton';
import { TableSkeleton } from '@/components/common/Skeleton';
import { useSettings } from '@/context/SettingsContext';
import { useNotifications } from '@/context/NotificationContext';
import {
  downloadWalletReportPdf,
  getReportsList,
  getWalletAnalysisById,
} from '@/services/walletService';
import { recordDemoReportNotification } from '@/services/notificationService';
import { ReportRecord, RiskCategory } from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { toast } from 'sonner';

const REPORT_SECTIONS = [
  'Project Title & Assessment Metadata',
  'Wallet Overview & Network Identifier',
  'Risk Score Gauge & Configurable Tier',
  'Evidence-Backed Suspicious Activity Insights',
  'Transaction Statistics & Activity Timeline',
  'Academic Limitations & Disclaimer',
];

export function ReportsPage() {
  const { useDemoMode, setUseDemoMode, settings } = useSettings();
  const { refreshNotifications } = useNotifications();
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskCategory>('All');
  const navigate = useNavigate();

  const loadReports = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await getReportsList({
        useDemoMode,
        thresholds: settings.riskThresholds,
      });
      setReports(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useDemoMode, settings.riskThresholds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (riskFilter !== 'All' && r.riskCategory !== riskFilter) return false;
      if (!q) return true;
      return (
        r.walletAddress.toLowerCase().includes(q) ||
        r.reportName.toLowerCase().includes(q)
      );
    });
  }, [reports, search, riskFilter]);

  const handleDownload = async (report: ReportRecord) => {
    setDownloadingId(report.reportId);
    try {
      const demoRun = report.dataSource === 'demo' || useDemoMode;
      await downloadWalletReportPdf(report.analysisId, {
        useDemoMode: demoRun,
        thresholds: settings.riskThresholds,
      });
      if (demoRun) {
        const analysis = await getWalletAnalysisById(report.analysisId, {
          useDemoMode: true,
          thresholds: settings.riskThresholds,
        });
        recordDemoReportNotification(analysis);
      }
      await refreshNotifications();
      toast.success(`Downloaded PDF for ${shortenAddress(report.walletAddress)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <DashboardLayout
      title="Reports"
      subtitle="Generate, filter, and export audit-ready PDF risk assessment reports"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={FileText}
          badge="Audit PDF Reports"
          title="Exportable Risk Assessment Reports"
          description="Generate, preview, and download structured PDF risk reports with transaction summaries and research disclaimers."
          accent="cyan"
          actions={
            <button
              type="button"
              onClick={() => navigate('/report-center')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC400] px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-[#FFBF00]"
            >
              Open Advanced Report Center
            </button>
          }
        />

        {useDemoMode && (
          <DemoBanner text="DEMO DATA — Exported PDFs include an explicit illustrative demo banner and academic research disclaimer." />
        )}

        {/* PDF Structure Card */}
        <div className="wra-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#38BDF8]" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Included PDF Report Specification
              </h2>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              jsPDF + AutoTable (Client) / PDFKit (Backend)
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {REPORT_SECTIONS.map((sec) => (
              <div
                key={sec}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#22C55E]" />
                <span>{sec}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033] sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Filter reports by wallet address or name"
              placeholder="Search report or wallet address..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value as 'All' | RiskCategory)}
              aria-label="Filter reports by risk level"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="All">All Risk Categories</option>
              <option value="Low">Low Risk</option>
              <option value="Medium">Medium Risk</option>
              <option value="High">High Risk</option>
              <option value="Critical">Critical Risk</option>
            </select>
          </div>
        </div>

        {/* Reports Table */}
        {error ? (
          <ErrorState
            message={error}
            onRetry={loadReports}
            onUseDemo={() => setUseDemoMode(true)}
          />
        ) : loading ? (
          <TableSkeleton rows={5} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No matching reports"
            description="Adjust your search filter or run a wallet analysis first to generate downloadable PDF reports."
          />
        ) : (
          <div className="wra-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="wra-table-head">
                  <tr>
                    <th className="px-4 py-3.5">Report Name</th>
                    <th className="px-4 py-3.5">Wallet Address</th>
                    <th className="px-4 py-3.5">Source</th>
                    <th className="px-4 py-3.5">Analysis Date</th>
                    <th className="px-4 py-3.5">Risk Category</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E2D47]">
                  {filtered.map((report) => (
                    <tr key={report.reportId} className="wra-table-row">
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-[#F8FAFC]">
                        {report.reportName}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-1.5">
                          <span>{shortenAddress(report.walletAddress, 8, 6)}</span>
                          <CopyButton
                            value={report.walletAddress}
                            label="Copy wallet address"
                            toastMessage="Wallet address copied"
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            report.dataSource === 'demo'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {report.dataSource === 'demo' ? 'Demo' : 'Live API'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-[#94A3B8]">
                        {formatDateTime(report.analyzedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <RiskBadge category={report.riskCategory} score={report.riskScore} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/results/${report.analysisId}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View Result
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === report.reportId}
                            onClick={() => handleDownload(report)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
                          >
                            <Download className="h-3.5 w-3.5" />
                            {downloadingId === report.reportId ? 'Exporting...' : 'Download PDF'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Academic Limitations Footer Notice */}
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
          <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <p className="leading-relaxed">
            <strong className="text-slate-900 dark:text-[#F8FAFC]">
              Report Limitations &amp; Disclaimer:
            </strong>{' '}
            Exported PDF reports summarize statistical indicators derived from public blockchain
            transactions and do not represent legal determinations or proof of illicit conduct.
          </p>
        </div>
      </div>
    </DashboardLayout>
  );
}
