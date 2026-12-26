import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Download, FileSpreadsheet, FileText, Loader2, ShieldCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { ExportPdfResponse, HeatmapFilterState } from '@/types/riskHeatmap';
import { exportHeatmapCsv, exportHeatmapPdf } from '@/services/riskHeatmapService';
import { downloadReportFile } from '@/services/reportCenterService';

interface HeatmapExportModalProps {
  open: boolean;
  onClose: () => void;
  filters: HeatmapFilterState;
}

type ExportSection = 'summary' | 'time' | 'volume' | 'wallets' | 'clusters' | 'anomalies';

const SECTION_OPTIONS: { id: ExportSection; label: string; desc: string }[] = [
  { id: 'summary', label: 'Complete Risk Heatmap Summary', desc: 'Includes all 5 heatmap views, KPIs, legend & methodology.' },
  { id: 'time', label: 'Time-Based Risk Heatmap', desc: 'Period buckets, incoming/outgoing counts, risk scores & anomalies.' },
  { id: 'volume', label: 'Transaction Volume Heatmap', desc: 'Asset-separated volumes, baseline rules & spike flags.' },
  { id: 'wallets', label: 'Wallet Risk Heatmap', desc: 'Individual analyzed wallet scores, counts & cluster refs.' },
  { id: 'clusters', label: 'Relationship Cluster Heatmap', desc: 'Cluster density, unique txs, member stats & disclaimer.' },
  { id: 'anomalies', label: 'Suspicious Activity Intensity', desc: 'Category breakdown tagged by ML-based vs rule-based method.' },
];

export function HeatmapExportModal({ open, onClose, filters }: HeatmapExportModalProps) {
  const [section, setSection] = useState<ExportSection>('summary');
  const [registerIntegrity, setRegisterIntegrity] = useState(true);
  const [caseId, setCaseId] = useState('');
  const [busy, setBusy] = useState<'csv' | 'pdf' | null>(null);
  const [lastPdf, setLastPdf] = useState<ExportPdfResponse | null>(null);

  if (!open) return null;

  const handleCsv = async () => {
    setBusy('csv');
    try {
      const fileName = await exportHeatmapCsv(filters, section);
      toast.success(`Exported ${fileName}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'CSV export failed.');
    } finally {
      setBusy(null);
    }
  };

  const handlePdf = async () => {
    setBusy('pdf');
    setLastPdf(null);
    try {
      const result = await exportHeatmapPdf(filters, {
        section,
        registerIntegrity,
        caseId: caseId.trim() || undefined,
      });
      setLastPdf(result);
      toast.success(
        result.evidenceId
          ? `PDF generated & registered as ${result.evidenceId}`
          : `PDF generated (${result.report.reportId})`
      );
      // Automatically download the generated PDF via Report Center endpoint
      await downloadReportFile(result.report.id, result.fileName);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Export Risk Heatmap Report"
    >
      <div className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-[#1E2D47] dark:bg-[#0D1526]">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#1E2D47]">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Export Risk Heatmap Intelligence
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Includes active filters, legend, methodology, coverage notes &amp; SHA-256 verification.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A2640]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Select Export Scope
            </label>
            <div className="space-y-1.5">
              {SECTION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSection(opt.id)}
                  className={`flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                    section === opt.id
                      ? 'border-amber-400 bg-amber-50/80 dark:border-amber-400/50 dark:bg-amber-500/15'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-[#1E2D47] dark:hover:bg-[#131E34]'
                  }`}
                >
                  <span
                    className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full border ${
                      section === opt.id
                        ? 'border-amber-600 bg-amber-500'
                        : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-transparent'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{opt.label}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-[#1E2D47] dark:bg-[#131E34]">
            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={registerIntegrity}
                onChange={(e) => setRegisterIntegrity(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-400"
              />
              <span>
                <strong className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-500" />
                  Register exported PDF in Evidence Integrity Verification (SHA-256)
                </strong>
                <span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
                  Stores the generated PDF in Report Center with its immutable SHA-256 digest.
                </span>
              </span>
            </label>

            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-slate-500">
                Optional Investigation Case ID
              </label>
              <input
                type="text"
                value={caseId}
                onChange={(e) => setCaseId(e.target.value)}
                placeholder="e.g. CASE-2026-0001"
                className="wra-input py-1.5 font-mono text-xs"
              />
            </div>
          </div>

          {lastPdf && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/25 dark:text-emerald-200">
              <p className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Report Saved &amp; Downloaded: {lastPdf.report.reportId}
              </p>
              <p className="mt-1 break-all font-mono text-[10px]">
                SHA-256: {lastPdf.sha256Hash}
              </p>
              <div className="mt-2 flex flex-wrap gap-2 text-[10px] font-semibold">
                <Link to="/report-center" className="underline">
                  View in Report Center
                </Link>
                {lastPdf.evidenceId && (
                  <Link
                    to={`/evidence-integrity/${encodeURIComponent(lastPdf.evidenceId)}`}
                    className="underline"
                  >
                    Verify Evidence ({lastPdf.evidenceId})
                  </Link>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy !== null}
              onClick={handleCsv}
              className="wra-btn-secondary"
            >
              {busy === 'csv' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              )}
              Export CSV
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={handlePdf}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:from-amber-400 hover:to-yellow-300 disabled:opacity-55"
            >
              {busy === 'pdf' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              <Download className="h-3.5 w-3.5" />
              Export PDF Report
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
