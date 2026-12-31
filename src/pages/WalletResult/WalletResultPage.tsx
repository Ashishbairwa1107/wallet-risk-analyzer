import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  Brain,
  CalendarClock,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Fingerprint,
  GitBranch,
  Info,
  Layers,
  PlusCircle,
  Scale,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DemoBanner } from '@/components/common/DemoBanner';
import { ErrorState } from '@/components/common/ErrorState';
import { WalletAnalysisSkeleton } from '@/components/common/Skeleton';
import { RiskScoreCard } from '@/components/wallet/RiskScoreCard';
import { InsightCard } from '@/components/wallet/InsightCard';
import { BehavioralTimeline } from '@/components/charts/BehavioralTimeline';
import { TransactionTable } from '@/components/wallet/TransactionTable';
import { WalletNetworkGraph } from '@/components/wallet/WalletNetworkGraph';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import { useNotifications } from '@/context/NotificationContext';
import {
  downloadWalletReportPdf,
  getWalletAnalysisById,
  saveAnalysisLocally,
} from '@/services/walletService';
import { recordDemoReportNotification } from '@/services/notificationService';
import { WalletAnalysisResult } from '@/types/wallet';
import {
  classifyRiskScore,
  copyToClipboard,
  exportTransactionsCsv,
  formatDateShort,
  formatEth,
} from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import { toast } from 'sonner';

const FACTOR_STATUS_BADGE = {
  normal: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  elevated: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  high_attention: 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400',
};

const FACTOR_STATUS_LABEL = {
  normal: 'Typical Pattern',
  elevated: 'Elevated Signal',
  high_attention: 'High-Attention Signal',
};

export function WalletResultPage() {
  const { analysisId = 'demo-anl-001' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { settings, useDemoMode, setUseDemoMode } = useSettings();
  const { findWatchedEntry } = useWatchlist();
  const { refreshNotifications } = useNotifications();

  const stateResult = (location.state as { result?: WalletAnalysisResult } | null)?.result;

  const [result, setResult] = useState<WalletAnalysisResult | null>(stateResult ?? null);
  const [loading, setLoading] = useState(!stateResult);
  const [error, setError] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [saved, setSaved] = useState(false);
  const [watchlistModalOpen, setWatchlistModalOpen] = useState(false);

  const loadResult = async () => {
    setLoading(true);
    setError(null);
    try {
      const fetched = await getWalletAnalysisById(analysisId, {
        useDemoMode,
        thresholds: settings.riskThresholds,
      });
      setResult(fetched);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analysis result.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (stateResult && stateResult.analysisId === analysisId) {
      setResult({
        ...stateResult,
        riskCategory: classifyRiskScore(stateResult.riskScore, settings.riskThresholds),
      });
      setLoading(false);
      return;
    }
    loadResult();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisId, useDemoMode, settings.riskThresholds]);

  const handleCopyAddress = async () => {
    if (!result) return;
    const ok = await copyToClipboard(result.walletAddress);
    if (ok) {
      setCopiedAddr(true);
      toast.success('Wallet address copied to clipboard');
      setTimeout(() => setCopiedAddr(false), 1800);
    }
  };

  const handleDownloadPdf = async () => {
    if (!result) return;
    try {
      const demoRun = result.dataSource === 'demo' || useDemoMode;
      await downloadWalletReportPdf(result.analysisId, {
        useDemoMode: demoRun,
        thresholds: settings.riskThresholds,
      });
      if (demoRun) {
        recordDemoReportNotification(result);
      }
      await refreshNotifications();
      toast.success('PDF report generated and downloaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to generate PDF report');
    }
  };

  const handleExportCsv = () => {
    if (!result) return;
    exportTransactionsCsv(result.walletAddress, result.transactions);
    toast.success('Transaction history exported as CSV');
  };

  const handleSaveAnalysis = async () => {
    if (!result) return;
    if (result.dataSource === 'backend') {
      setSaved(true);
      toast.info('Live analysis is already persisted in MongoDB.');
      return;
    }
    await saveAnalysisLocally(result);
    setSaved(true);
    toast.success('Demo analysis saved to local history');
  };

  if (loading) {
    return (
      <DashboardLayout
        title="Wallet Analysis Result"
        subtitle="Loading behavioral risk profile and transaction intelligence"
      >
        <WalletAnalysisSkeleton />
      </DashboardLayout>
    );
  }

  if (error || !result) {
    return (
      <DashboardLayout title="Wallet Analysis Result">
        <ErrorState
          title="Analysis Record Unavailable"
          message={error ?? 'Could not find the requested wallet analysis.'}
          onRetry={loadResult}
          onUseDemo={() => {
            setUseDemoMode(true);
            navigate('/results/demo-anl-001');
          }}
        />
      </DashboardLayout>
    );
  }

  const network = getNetworkMeta(result.chain);
  const isDemo = result.dataSource === 'demo';
  const effectiveCategory = classifyRiskScore(result.riskScore, settings.riskThresholds);
  const watchedEntry = findWatchedEntry(result.walletAddress, result.chain);
  const watched = Boolean(watchedEntry);

  const handleWatchlistClick = () => {
    if (watchedEntry) {
      navigate(`/watchlist/${watchedEntry.id}`);
    } else {
      setWatchlistModalOpen(true);
    }
  };

  return (
    <DashboardLayout
      title="Wallet Analysis Result"
      subtitle={`Detailed behavioral risk profile and transaction intelligence (${network.name})`}
    >
      <div className="space-y-6">
        {/* Demo Mode Notice */}
        {isDemo && <DemoBanner />}

        {/* I. Report Actions Bar */}
        <div className="wra-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="rounded-lg bg-blue-500/10 px-2.5 py-1 font-mono font-bold text-blue-700 dark:bg-sky-500/15 dark:text-sky-300">
              ID: {result.analysisId}
            </span>
            <span>•</span>
            <span>
              Source:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {isDemo ? 'Illustrative Demo Dataset' : result.analysisSource || 'Backend ML API'}
              </strong>
            </span>
            {result.modelVersion && (
              <>
                <span>•</span>
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
                  {result.modelVersion}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleDownloadPdf} className="wra-btn-primary">
              <Download className="h-3.5 w-3.5" />
              Download PDF Report
            </button>

            <button type="button" onClick={handleExportCsv} className="wra-btn-secondary">
              <FileSpreadsheet className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
              Export CSV
            </button>

            <button
              type="button"
              onClick={handleWatchlistClick}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                watched
                  ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#38BDF8] hover:text-[#0284C7] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200 dark:hover:text-[#38BDF8]'
              }`}
            >
              {watched ? (
                <BookmarkCheck className="h-3.5 w-3.5" />
              ) : (
                <BookmarkPlus className="h-3.5 w-3.5 text-[#14B8A6]" />
              )}
              {watched ? 'On Watchlist' : 'Add to Watchlist'}
            </button>

            <button
              type="button"
              onClick={handleSaveAnalysis}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1e293b]"
            >
              <BookmarkCheck className="h-3.5 w-3.5 text-[#14B8A6]" />
              {saved ? 'Saved' : 'Save History'}
            </button>

            <button
              type="button"
              onClick={() => navigate(`/xai/${result.analysisId}`)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/20 dark:text-violet-300"
            >
              <Brain className="h-3.5 w-3.5" />
              Explain This Risk Score
            </button>

            <Link
              to={`/ai-investigation-assistant?wallet=${encodeURIComponent(result.walletAddress)}&chain=${result.chain}&analysisId=${encodeURIComponent(result.analysisId)}&source=wallet_analysis`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/70 bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-300"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask AI Assistant
            </Link>

            <Link
              to={`/intelligence-profile?address=${encodeURIComponent(result.walletAddress)}&chain=${result.chain}&analysisId=${encodeURIComponent(result.analysisId)}&autorun=1`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-3 py-2 text-xs font-semibold text-[#0F766E] transition hover:bg-[#14B8A6]/20 dark:text-[#14B8A6]"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Intelligence Profile
            </Link>

            <Link
              to={`/wallet-behavioral-fingerprinting?address=${encodeURIComponent(result.walletAddress)}&chain=${result.chain}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
            >
              <Fingerprint className="h-3.5 w-3.5" />
              Behavioral Fingerprint
            </Link>

            <Link
              to={`/transaction-timeline?address=${encodeURIComponent(result.walletAddress)}&chain=${result.chain}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-300"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              Transaction Timeline
            </Link>

            <Link
              to={`/fund-flow?source=${encodeURIComponent(result.walletAddress)}&chain=${result.chain}&autorun=1`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-500/20 dark:text-indigo-300"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Trace Fund Flow
            </Link>

            <Link
              to="/analyze"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-[#1e293b]"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Analyze Another
            </Link>
          </div>
        </div>

        {/* A. Wallet Overview + B. Risk Assessment Card */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* A. Wallet Overview */}
          <div className="wra-card p-6 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Wallet Overview
              </h2>
              <span className="rounded-full border border-cyan-200 bg-cyan-500/12 px-2.5 py-0.5 text-xs font-semibold text-cyan-700 dark:border-cyan-500/30 dark:text-cyan-300">
                {network.name}
              </span>
            </div>

            <div className="wra-surface-muted mt-4 p-3.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Public Wallet Address
              </span>
              <div className="mt-1 flex items-center justify-between gap-2">
                <p className="break-all font-mono text-xs font-bold text-slate-900 dark:text-white">
                  {result.walletAddress}
                </p>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    title="Copy wallet address"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:text-slate-900 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300"
                  >
                    {copiedAddr ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {!isDemo && (
                    <a
                      href={`${network.explorerBaseUrl}/address/${result.walletAddress}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open in Explorer"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-blue-600 dark:border-[#263654] dark:bg-[#131E34] dark:text-sky-400"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70">
                <dt className="text-slate-500 dark:text-slate-400">First Transaction</dt>
                <dd className="mt-1 font-bold text-slate-900 dark:text-white">
                  {formatDateShort(result.firstTransactionDate)}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70">
                <dt className="text-slate-500 dark:text-slate-400">Last Transaction</dt>
                <dd className="mt-1 font-bold text-slate-900 dark:text-white">
                  {formatDateShort(result.lastTransactionDate)}
                </dd>
              </div>
              <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 p-3 dark:border-blue-500/25 dark:bg-blue-950/25">
                <dt className="text-blue-700 dark:text-sky-300">Total Transactions</dt>
                <dd className="mt-1 text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
                  {result.totalTransactions}
                </dd>
              </div>
              <div className="rounded-xl border border-cyan-200/80 bg-cyan-50/60 p-3 dark:border-cyan-500/25 dark:bg-cyan-950/25">
                <dt className="text-cyan-700 dark:text-cyan-300">Unique Counterparties</dt>
                <dd className="mt-1 text-lg font-extrabold text-slate-900 tabular-nums dark:text-white">
                  {result.uniqueCounterparties}
                </dd>
              </div>
            </dl>
          </div>

          {/* B. Risk Assessment Card */}
          <div className="lg:col-span-7">
            <RiskScoreCard
              score={result.riskScore}
              category={effectiveCategory}
              analyzedAt={result.analyzedAt}
              modelConfidence={result.modelConfidence}
              modelVersion={result.modelVersion}
              analysisSource={result.analysisSource}
              mlStatus={result.mlStatus}
              summaryNote={result.summaryNote}
              thresholds={settings.riskThresholds}
              dataSource={result.dataSource}
            />
          </div>
        </div>

        {/* D. Transaction Statistics */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 to-white p-4 shadow-card dark:border-emerald-500/25 dark:from-emerald-950/30 dark:to-[#131E34]">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <span>Incoming Tx</span>
              <ArrowDownLeft className="h-4 w-4" />
            </div>
            <p className="mt-2 text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {result.statistics.totalIncomingTx}
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/80 to-white p-4 shadow-card dark:border-amber-500/25 dark:from-amber-950/30 dark:to-[#131E34]">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-700 dark:text-amber-300">
              <span>Outgoing Tx</span>
              <ArrowUpRight className="h-4 w-4" />
            </div>
            <p className="mt-2 text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {result.statistics.totalOutgoingTx}
            </p>
          </div>

          <div className="rounded-2xl border border-cyan-200/80 bg-gradient-to-br from-cyan-50/80 to-white p-4 shadow-card dark:border-cyan-500/25 dark:from-cyan-950/30 dark:to-[#131E34]">
            <span className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">Incoming Value</span>
            <p className="mt-2 text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {formatEth(result.statistics.totalIncomingValueEth, 2)}{' '}
              <span className="text-xs font-medium text-slate-500">{network.symbol}</span>
            </p>
          </div>

          <div className="rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50/80 to-white p-4 shadow-card dark:border-orange-500/25 dark:from-orange-950/30 dark:to-[#131E34]">
            <span className="text-xs font-semibold text-orange-700 dark:text-orange-300">Outgoing Value</span>
            <p className="mt-2 text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {formatEth(result.statistics.totalOutgoingValueEth, 2)}{' '}
              <span className="text-xs font-medium text-slate-500">{network.symbol}</span>
            </p>
          </div>

          <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 to-white p-4 shadow-card dark:border-blue-500/25 dark:from-blue-950/30 dark:to-[#131E34]">
            <div className="flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-sky-300">
              <span>Avg Tx Value</span>
              <Layers className="h-4 w-4" />
            </div>
            <p className="mt-2 text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {formatEth(result.statistics.averageTxValueEth, 2)}{' '}
              <span className="text-xs font-medium text-slate-500">{network.symbol}</span>
            </p>
          </div>

          <div className="rounded-2xl border border-pink-200/80 bg-gradient-to-br from-pink-50/80 to-white p-4 shadow-card dark:border-pink-500/25 dark:from-pink-950/30 dark:to-[#131E34]">
            <div className="flex items-center justify-between text-xs font-semibold text-pink-700 dark:text-pink-300">
              <span>Interactions</span>
              <Users className="h-4 w-4" />
            </div>
            <p className="mt-2 text-xl font-extrabold text-slate-900 tabular-nums dark:text-white">
              {result.statistics.uniqueCounterparties}
            </p>
          </div>
        </div>

        {/* C. Key Risk Insights */}
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Key Risk Insights
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Evidence-backed behavioral indicators observed during analysis
              </p>
            </div>
            {isDemo && (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
                Illustrative Sample Insights
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {result.insights.map((insight) => (
              <InsightCard key={insight.id} insight={insight} isDemo={isDemo} />
            ))}
          </div>
        </section>

        {/* E. Behavioral Timeline */}
        <BehavioralTimeline
          analysisId={result.analysisId}
          walletAddress={result.walletAddress}
          transactions={result.transactions}
          chain={result.chain}
          dataSource={result.dataSource}
        />

        {/* G. Wallet Network Graph */}
        <WalletNetworkGraph
          nodes={result.networkGraph.nodes}
          edges={result.networkGraph.edges}
          chain={result.chain}
          symbol={network.symbol}
          isDemo={isDemo}
        />

        {/* H. Risk Breakdown */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4 dark:border-[#263449]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Risk Factor Breakdown
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                Behavioral and graph features evaluated by the analysis pipeline (qualitative /
                evidence-based findings)
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              <Info className="h-3.5 w-3.5 text-[#38BDF8]" />
              <span>Model explanations only — no synthetic percentage attribution</span>
            </div>
          </div>

          <div className="mt-4 divide-y divide-slate-200 dark:divide-[#263449]">
            {result.riskBreakdown.map((item) => (
              <div
                key={item.factor}
                className="flex flex-col justify-between gap-3 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-start"
              >
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      {item.factor}
                    </h3>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-[#111827] dark:text-[#94A3B8]">
                      {item.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#0284C7] dark:text-[#38BDF8]">
                    Observed: {item.observation}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    {item.explanation}
                  </p>
                </div>

                <span
                  className={`shrink-0 self-start rounded-full border px-2.5 py-0.5 text-xs font-medium ${FACTOR_STATUS_BADGE[item.status]}`}
                >
                  {FACTOR_STATUS_LABEL[item.status]}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* F. Transaction History Table */}
        <TransactionTable
          transactions={result.transactions}
          chain={result.chain}
          isDemo={isDemo}
        />

        {/* Data Coverage & Limitations */}
        {!isDemo && (result.dataCoverage || (result.dataLimitations && result.dataLimitations.length > 0)) && (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-slate-900 dark:text-[#F8FAFC]">
                Data Coverage &amp; Methodology Transparency
              </strong>
              {result.dataCoverage && (
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Provider: {result.dataCoverage.provider} · Sample: {result.dataCoverage.sampleSize} native {result.dataCoverage.assetUnit} tx(s)
                  {result.dataCoverage.truncated ? ' (capped)' : ''}
                </span>
              )}
            </div>
            {result.riskMethodology?.note && (
              <p className="mt-1.5 leading-relaxed">{result.riskMethodology.note}</p>
            )}
            {result.dataLimitations && result.dataLimitations.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-4 leading-relaxed">
                {result.dataLimitations.map((lim, idx) => (
                  <li key={idx}>{lim}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Academic Disclaimer */}
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
          <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <p className="leading-relaxed">
            <strong className="text-slate-900 dark:text-[#F8FAFC]">
              Responsible Interpretation Notice:
            </strong>{' '}
            Wallet Risk Analyzer is an academic machine learning project. Automated risk scores and
            suspicious activity indicators represent statistical and structural patterns in public
            transaction data and do not constitute proof of wrongdoing, fraud, or criminal intent.
          </p>
        </div>
      </div>

      <AddToWatchlistModal
        open={watchlistModalOpen}
        onClose={() => setWatchlistModalOpen(false)}
        initialAddress={result.walletAddress}
        initialChain={result.chain}
      />
    </DashboardLayout>
  );
}
