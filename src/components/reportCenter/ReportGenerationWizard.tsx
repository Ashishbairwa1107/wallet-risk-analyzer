import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSearch,
  GitBranch,
  Loader2,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  CenterReportType,
  ReportCenterRecord,
  ReportDateRange,
  ReportPreviewPayload,
  ReportSectionKey,
  ReportSourcesResponse,
} from '@/types/reportCenter';
import { BlockchainNetworkId } from '@/types/wallet';
import {
  generateReportPdf,
  previewReportData,
} from '@/services/reportCenterService';
import { ReportDataSelector } from './ReportDataSelector';
import { ReportSectionSelector } from './ReportSectionSelector';
import { ReportPreview } from './ReportPreview';

interface ReportGenerationWizardProps {
  initialType: CenterReportType;
  sources: ReportSourcesResponse;
  useDemoMode: boolean;
  onClose: () => void;
  onReportGenerated: (report: ReportCenterRecord) => void;
}

const STEPS = [
  { step: 1, title: 'Select Report Type' },
  { step: 2, title: 'Select Data' },
  { step: 3, title: 'Configure Sections' },
  { step: 4, title: 'Preview & Export' },
];

const TYPE_OPTIONS: Array<{
  type: CenterReportType;
  title: string;
  subtitle: string;
  icon: typeof Wallet;
}> = [
  {
    type: 'wallet_analysis',
    title: 'Wallet Analysis Report',
    subtitle: 'Risk assessment, tx stats, timeline & counterparties',
    icon: Wallet,
  },
  {
    type: 'transaction_analysis',
    title: 'Transaction Analysis Report',
    subtitle: 'Sender/receiver flow, fees, explorer & wallet risks',
    icon: FileSearch,
  },
  {
    type: 'fund_flow',
    title: 'Fund Flow Investigation Report',
    subtitle: 'Multi-hop paths, flow graph & observations',
    icon: GitBranch,
  },
  {
    type: 'complete_investigation',
    title: 'Complete Investigation Report',
    subtitle: 'Full case dossier with evidence, graphs & notes',
    icon: ShieldAlert,
  },
];

export function ReportGenerationWizard({
  initialType,
  sources,
  useDemoMode,
  onClose,
  onReportGenerated,
}: ReportGenerationWizardProps) {
  const [step, setStep] = useState<number>(2);
  const [reportType, setReportType] = useState<CenterReportType>(initialType);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [manualTxHash, setManualTxHash] = useState<string>('');
  const [blockchain, setBlockchain] = useState<BlockchainNetworkId>('ethereum');
  const [dateRange, setDateRange] = useState<ReportDateRange>({
    startDate: null,
    endDate: null,
  });
  const [customTitle, setCustomTitle] = useState<string>('');
  const [registerIntegrity, setRegisterIntegrity] = useState<boolean>(true);
  const [selectedSections, setSelectedSections] = useState<ReportSectionKey[]>(
    sources.defaultSectionsByType[initialType] || []
  );
  const [preview, setPreview] = useState<ReportPreviewPayload | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Reset defaults when report type changes
  useEffect(() => {
    setSelectedSections(sources.defaultSectionsByType[reportType] || []);
    setSelectedSourceId('');
    setManualTxHash('');
    setPreview(null);
    setErrorMsg(null);
  }, [reportType, sources.defaultSectionsByType]);

  const hasValidSource =
    reportType === 'transaction_analysis'
      ? Boolean(selectedSourceId || manualTxHash.trim())
      : Boolean(selectedSourceId);

  const buildPayload = () => ({
    reportType,
    sourceId: selectedSourceId || null,
    transactionHash:
      reportType === 'transaction_analysis' && manualTxHash.trim()
        ? manualTxHash.trim()
        : null,
    blockchain,
    sections: selectedSections,
    dateRange,
    customTitle: customTitle.trim() || undefined,
    registerIntegrity,
  });

  const handleLoadPreview = async () => {
    setLoadingPreview(true);
    setErrorMsg(null);
    try {
      const data = await previewReportData(buildPayload(), { useDemoMode });
      setPreview(data);
      // Sync selectedSections to exclude unavailable sections automatically
      setSelectedSections(data.selectedSections as ReportSectionKey[]);
      setStep(4);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to prepare report preview.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleGoToStep3 = async () => {
    if (!hasValidSource) {
      setErrorMsg('Please select a valid source record before continuing.');
      return;
    }
    setLoadingPreview(true);
    setErrorMsg(null);
    try {
      // Load availability map so unavailable sections are cleanly disabled in Step 3
      const data = await previewReportData(
        { ...buildPayload(), sections: undefined },
        { useDemoMode }
      );
      setPreview(data);
      const defaults = (sources.defaultSectionsByType[reportType] || []).filter(
        (k) => data.sectionAvailability[k] !== false
      );
      setSelectedSections(defaults.length > 0 ? defaults : (data.selectedSections as ReportSectionKey[]));
      setStep(3);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to validate selected source record.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleGeneratePdf = async () => {
    setGenerating(true);
    setErrorMsg(null);
    try {
      const report = await generateReportPdf(buildPayload(), { useDemoMode });
      toast.success(`Generated ${report.reportId} (v${report.version})`);
      onReportGenerated(report);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'PDF report generation failed.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-[#1E2D47]">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFC400]/25 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-900 dark:text-amber-300">
            Report Generation Wizard
          </span>
          <h2 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
            Create Evidence-Based PDF Report
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close report wizard"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1E2D47] dark:hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Step Indicator */}
      <div className="grid grid-cols-2 gap-2 border-b border-slate-200 bg-[#F5F6F8] px-5 py-3 dark:border-[#1E2D47] dark:bg-[#0D1526] sm:grid-cols-4">
        {STEPS.map((s) => {
          const active = step === s.step;
          const completed = step > s.step;
          return (
            <button
              key={s.step}
              type="button"
              onClick={() => {
                if (s.step <= step) setStep(s.step);
              }}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                active
                  ? 'bg-[#FFC400] text-slate-950 shadow-sm'
                  : completed
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-white text-slate-500 dark:bg-[#131E34] dark:text-slate-400'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  active
                    ? 'bg-slate-950 text-[#FFC400]'
                    : completed
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                }`}
              >
                {completed ? <CheckCircle2 className="h-3.5 w-3.5" /> : s.step}
              </span>
              <span className="truncate">{s.title}</span>
            </button>
          );
        })}
      </div>

      {/* Error Banner */}
      {errorMsg && (
        <div className="mx-5 mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/40 dark:bg-red-950/25 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Step Body */}
      <div className="p-5">
        {step === 1 && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TYPE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = reportType === opt.type;
              return (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => {
                    setReportType(opt.type);
                    setStep(2);
                  }}
                  className={`flex items-start gap-3 rounded-xl border p-4 text-left transition ${
                    active
                      ? 'border-[#FFC400] bg-amber-50/70 ring-2 ring-[#FFC400]/30 dark:bg-amber-950/20'
                      : 'border-slate-200 bg-white hover:border-amber-300 dark:border-[#1E2D47] dark:bg-[#0D1526]'
                  }`}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFC400] text-slate-950">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{opt.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {opt.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {step === 2 && (
          <ReportDataSelector
            reportType={reportType}
            sources={sources}
            selectedSourceId={selectedSourceId}
            onSelectSourceId={setSelectedSourceId}
            manualTxHash={manualTxHash}
            onManualTxHashChange={setManualTxHash}
            blockchain={blockchain}
            onBlockchainChange={setBlockchain}
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            customTitle={customTitle}
            onCustomTitleChange={setCustomTitle}
          />
        )}

        {step === 3 && (
          <ReportSectionSelector
            definitions={sources.sectionDefinitions}
            selectedSections={selectedSections}
            availabilityMap={preview?.sectionAvailability}
            onChange={setSelectedSections}
          />
        )}

        {step === 4 && preview && (
          <ReportPreview
            preview={preview}
            generating={generating}
            registerIntegrity={registerIntegrity}
            onRegisterIntegrityChange={setRegisterIntegrity}
            onEditSections={() => setStep(3)}
            onGeneratePdf={handleGeneratePdf}
          />
        )}
      </div>

      {/* Footer Navigation */}
      {step !== 4 && (
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4 dark:border-[#1E2D47]">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="wra-btn-secondary"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          {step === 1 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC400] px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-[#FFBF00]"
            >
              Continue to Data
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}

          {step === 2 && (
            <button
              type="button"
              disabled={!hasValidSource || loadingPreview}
              onClick={handleGoToStep3}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC400] px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-[#FFBF00] disabled:opacity-50"
            >
              {loadingPreview && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {loadingPreview ? 'Validating Data...' : 'Configure Sections'}
              {!loadingPreview && <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          )}

          {step === 3 && (
            <button
              type="button"
              disabled={selectedSections.length === 0 || loadingPreview}
              onClick={handleLoadPreview}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFC400] px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-[#FFBF00] disabled:opacity-50"
            >
              {loadingPreview && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {loadingPreview ? 'Preparing Preview...' : 'Preview Report'}
              {!loadingPreview && <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
