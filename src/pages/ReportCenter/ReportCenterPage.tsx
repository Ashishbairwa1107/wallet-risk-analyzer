import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileSearch,
  FileStack,
  FileText,
  GitBranch,
  Plus,
  Scale,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ErrorState } from '@/components/common/ErrorState';
import { DemoBanner } from '@/components/common/DemoBanner';
import { useSettings } from '@/context/SettingsContext';
import {
  fetchReportSources,
  listReportCenterReports,
} from '@/services/reportCenterService';
import {
  CenterReportType,
  ReportCenterRecord,
  ReportCenterStats,
  ReportSourcesResponse,
} from '@/types/reportCenter';
import { ReportTypeCard } from '@/components/reportCenter/ReportTypeCard';
import { ReportGenerationWizard } from '@/components/reportCenter/ReportGenerationWizard';
import { ReportHistory } from '@/components/reportCenter/ReportHistory';

const EMPTY_STATS: ReportCenterStats = {
  total: 0,
  completed: 0,
  failed: 0,
  generating: 0,
  walletReports: 0,
  txReports: 0,
  fundFlowReports: 0,
  investigationReports: 0,
};

export function ReportCenterPage() {
  const { useDemoMode, setUseDemoMode } = useSettings();
  const [reports, setReports] = useState<ReportCenterRecord[]>([]);
  const [stats, setStats] = useState<ReportCenterStats>(EMPTY_STATS);
  const [sources, setSources] = useState<ReportSourcesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardInitialType, setWizardInitialType] = useState<CenterReportType>('wallet_analysis');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reportsRes, sourcesRes] = await Promise.all([
        listReportCenterReports(
          {
            search: search.trim() || undefined,
            reportType: typeFilter || undefined,
            status: statusFilter || undefined,
          },
          { useDemoMode }
        ),
        fetchReportSources({ useDemoMode }),
      ]);
      setReports(reportsRes.items || []);
      setStats(reportsRes.stats || EMPTY_STATS);
      setSources(sourcesRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Report Center data.');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, statusFilter, useDemoMode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openWizardFor = (type: CenterReportType) => {
    setWizardInitialType(type);
    setWizardOpen(true);
    setTimeout(() => {
      const el = document.getElementById('report-wizard-anchor');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleReportGenerated = (created: ReportCenterRecord) => {
    setWizardOpen(false);
    setReports((prev) => [created, ...prev]);
    setStats((prev) => ({
      ...prev,
      total: prev.total + 1,
      completed: created.status === 'completed' ? prev.completed + 1 : prev.completed,
    }));
    loadData();
  };

  return (
    <DashboardLayout
      title="Advanced Report Center"
      subtitle="Generate, preview, verify, and download evidence-based PDF investigation reports"
    >
      <div className="min-h-full space-y-6 rounded-2xl bg-[#F5F6F8] p-1 dark:bg-transparent sm:p-2">
        {/* Hero Header Banner with Yellow/Amber Brand Accent */}
        <div className="relative overflow-hidden rounded-2xl border border-amber-300/80 bg-gradient-to-r from-[#FFC400] via-[#FFCB1A] to-amber-300 p-6 text-slate-950 shadow-sm dark:border-amber-500/40 dark:from-amber-950/60 dark:via-[#131E34] dark:to-[#131E34] dark:text-white">
          <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-[#FFC400] shadow-md dark:bg-[#FFC400] dark:text-slate-950">
                <FileText className="h-6 w-6" />
              </div>
              <div>
                <span className="inline-flex items-center rounded-full bg-slate-950/10 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-900 dark:bg-[#FFC400]/20 dark:text-amber-300">
                  Evidence-Based PDF Suite
                </span>
                <h1 className="mt-1.5 text-xl font-extrabold tracking-tight sm:text-2xl">
                  Advanced Report Center
                </h1>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-800 dark:text-slate-300">
                  Transform wallet analyses, transactions, fund-flow traces, and investigation cases
                  into traceable, versioned, SHA-256 checksummed PDF reports with charts and
                  explicit analytical limitations.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openWizardFor('wallet_analysis')}
              disabled={!sources || Boolean(error)}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-[#FFC400] shadow-md transition hover:bg-slate-800 disabled:opacity-50 dark:bg-[#FFC400] dark:text-slate-950 dark:hover:bg-[#FFBF00]"
            >
              <Plus className="h-4 w-4" />
              New Report
            </button>
          </div>
        </div>

        {useDemoMode && (
          <DemoBanner text="DEMO MODE ACTIVE — Advanced Report Center strictly uses real persisted MongoDB records. Switch to API Mode to generate verifiable PDF reports." />
        )}

        {/* Colourful Statistic Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            label="Total Reports"
            value={stats.total}
            gradient="from-blue-600 to-cyan-500"
            icon={FileStack}
          />
          <StatTile
            label="Completed PDFs"
            value={stats.completed}
            gradient="from-emerald-600 to-green-500"
            icon={CheckCircle2}
          />
          <StatTile
            label="Wallet & Tx Reports"
            value={stats.walletReports + stats.txReports}
            gradient="from-amber-500 to-yellow-500"
            icon={Wallet}
            darkText
          />
          <StatTile
            label="Flow & Case Dossiers"
            value={stats.fundFlowReports + stats.investigationReports}
            gradient="from-purple-600 to-pink-500"
            icon={ShieldAlert}
          />
        </div>

        {error && (
          <ErrorState
            message={error}
            onRetry={loadData}
            onUseDemo={useDemoMode ? () => setUseDemoMode(false) : undefined}
          />
        )}

        {/* Four Report-Type Cards */}
        {!error && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Select Report Type
              </h2>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Server-side PDFKit rendering · A4 multi-page layout
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              <ReportTypeCard
                type="wallet_analysis"
                title="Wallet Analysis Report"
                description="Individual wallet risk assessment with verifiable transaction statistics and behavioral patterns."
                features={[
                  'Individual wallet risk score & category',
                  'Transaction activity & volume charts',
                  'Risk indicators & optional XAI',
                  'Counterparty breakdown & graph',
                ]}
                icon={Wallet}
                accent="amber"
                availableCount={sources?.walletAnalyses.length}
                countLabel="analyses"
                selected={wizardOpen && wizardInitialType === 'wallet_analysis'}
                onSelect={openWizardFor}
              />

              <ReportTypeCard
                type="transaction_analysis"
                title="Transaction Analysis Report"
                description="Factual single-transaction dossier with sender/receiver flow diagram and explorer links."
                features={[
                  'Transaction details, block & fees',
                  'Sender → Receiver flow diagram',
                  'Associated wallet risk indicators',
                  'Surrounding stored activity',
                ]}
                icon={FileSearch}
                accent="blue"
                availableCount={sources?.transactions.length}
                countLabel="tx records"
                selected={wizardOpen && wizardInitialType === 'transaction_analysis'}
                onSelect={openWizardFor}
              />

              <ReportTypeCard
                type="fund_flow"
                title="Fund Flow Investigation Report"
                description="Detailed multi-hop fund flow tracing report with deduplicated edge accounting."
                features={[
                  'Source & destination overview',
                  'Multi-hop fund-flow path tables',
                  'Layered directional flow graph',
                  'Repeated counterparty observations',
                ]}
                icon={GitBranch}
                accent="orange"
                availableCount={sources?.fundFlowTraces.length}
                countLabel="traces"
                selected={wizardOpen && wizardInitialType === 'fund_flow'}
                onSelect={openWizardFor}
              />

              <ReportTypeCard
                type="complete_investigation"
                title="Complete Investigation Report"
                description="Comprehensive investigation case dossier uniting wallets, evidence, graphs, and notes."
                features={[
                  'Cover page & Table of Contents',
                  'Multi-wallet risk comparison',
                  'Evidence table & relationship graph',
                  'Investigator notes & limitations',
                ]}
                icon={ShieldAlert}
                accent="purple"
                availableCount={sources?.investigationCases.length}
                countLabel="cases"
                selected={wizardOpen && wizardInitialType === 'complete_investigation'}
                onSelect={openWizardFor}
              />
            </div>
          </section>
        )}

        {/* 4-Step Generation Wizard */}
        <div id="report-wizard-anchor">
          {wizardOpen && sources && (
            <ReportGenerationWizard
              initialType={wizardInitialType}
              sources={sources}
              useDemoMode={useDemoMode}
              onClose={() => setWizardOpen(false)}
              onReportGenerated={handleReportGenerated}
            />
          )}
        </div>

        {/* Report History */}
        {!error && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Report History &amp; Version Archive
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Regenerating a report always creates a new version and preserves prior snapshots.
                </p>
              </div>
              <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-700 shadow-sm dark:bg-[#131E34] dark:text-slate-200">
                {reports.length} shown · {stats.total} total
              </span>
            </div>

            <ReportHistory
              reports={reports}
              loading={loading}
              useDemoMode={useDemoMode}
              search={search}
              onSearchChange={setSearch}
              typeFilter={typeFilter}
              onTypeFilterChange={setTypeFilter}
              statusFilter={statusFilter}
              onStatusFilterChange={setStatusFilter}
              onRefresh={loadData}
            />
          </section>
        )}

        {/* Academic Governance Footer */}
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200/90 bg-white p-4 text-xs text-slate-600 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34] dark:text-slate-400">
          <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p className="leading-relaxed">
            <strong className="text-slate-900 dark:text-white">
              Evidence Integrity &amp; Academic Disclaimer:
            </strong>{' '}
            Every report generated by the Advanced Report Center is backed by persisted database
            records and computes a SHA-256 digest to detect post-generation file tampering. File
            hashes do not independently prove authenticity of upstream data, and generated PDFs are
            academic investigation prototype outputs — not legally certified or court-admissible
            documents.
          </p>
        </div>
      </div>
    </DashboardLayout>
  );
}

function StatTile({
  label,
  value,
  gradient,
  icon: Icon,
  darkText = false,
}: {
  label: string;
  value: number;
  gradient: string;
  icon: typeof FileStack;
  darkText?: boolean;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-br p-4 shadow-sm ${gradient} ${
        darkText ? 'text-slate-950' : 'text-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p
            className={`text-[10px] font-bold uppercase tracking-wider ${
              darkText ? 'text-slate-900/75' : 'text-white/80'
            }`}
          >
            {label}
          </p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
        </div>
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-xl ${
            darkText ? 'bg-slate-950/10' : 'bg-white/20'
          }`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}
