import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  History,
  Info,
  RefreshCw,
  Scale,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { RiskBadge } from '@/components/common/RiskBadge';
import { CopyButton } from '@/components/common/CopyButton';
import { DemoBanner } from '@/components/common/DemoBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { Skeleton } from '@/components/common/Skeleton';
import { XaiFeatureContributionChart } from '@/components/xai/XaiFeatureContributionChart';
import { XaiComparisonSection } from '@/components/xai/XaiComparisonSection';
import { XaiGlobalIntelligenceSection } from '@/components/xai/XaiGlobalIntelligenceSection';
import { useSettings } from '@/context/SettingsContext';
import { getAnalysisHistory, getWalletAnalysisById } from '@/services/walletService';
import {
  generateWalletExplanation,
  getGlobalModelIntelligence,
  getXaiExplanationByAnalysisId,
  getXaiHistory,
} from '@/services/xaiService';
import {
  AnalysisHistoryItem,
  BlockchainNetworkId,
  GlobalModelIntelligence,
  XAIExplanationResult,
  XAIFeatureContribution,
  XAIHistoryItem,
} from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

function ExpandableFactorCard({
  item,
  variant,
}: {
  item: XAIFeatureContribution;
  variant: 'increasing' | 'reducing';
}) {
  const [expanded, setExpanded] = useState(false);
  const isInc = variant === 'increasing';

  return (
    <div
      className={`rounded-lg border p-3.5 text-xs transition ${
        isInc
          ? 'border-red-500/25 bg-red-500/5 dark:bg-red-500/10'
          : 'border-emerald-500/25 bg-emerald-500/5 dark:bg-emerald-500/10'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {item.displayName}
            </span>
            <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-[#0B1120] dark:text-[#94A3B8]">
              {item.featureName}
            </span>
          </div>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            Observed Value:{' '}
            <strong className="font-mono text-slate-900 dark:text-[#F8FAFC]">
              {String(item.featureValue)}
            </strong>{' '}
            · Relative Share:{' '}
            <strong className="font-mono">{(item.relativeImportance * 100).toFixed(1)}%</strong>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
              isInc
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {isInc ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            {item.contributionValue > 0 ? '+' : ''}
            {item.contributionValue}
          </span>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label="Toggle feature explanation details"
            className="rounded p-1 text-slate-500 hover:bg-white/60 dark:text-[#94A3B8] dark:hover:bg-[#0B1120]"
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {expanded && (
        <p className="mt-2.5 border-t border-slate-200/70 pt-2 leading-relaxed text-slate-700 dark:border-[#263449] dark:text-slate-300">
          {item.explanation}
        </p>
      )}
    </div>
  );
}

export function ExplainableAIPage() {
  const { analysisId: routeAnalysisId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, useDemoMode, setUseDemoMode } = useSettings();

  const [historyItems, setHistoryItems] = useState<AnalysisHistoryItem[]>([]);
  const [xaiHistory, setXaiHistory] = useState<XAIHistoryItem[]>([]);
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string>(routeAnalysisId ?? '');
  const [walletAddress, setWalletAddress] = useState<string>(searchParams.get('address') ?? '');
  const [chain, setChain] = useState<BlockchainNetworkId>(
    (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain
  );
  const [refreshAnalysis, setRefreshAnalysis] = useState(false);
  const [validationError, setValidationError] = useState<string | undefined>();

  const [explanation, setExplanation] = useState<XAIExplanationResult | null>(null);
  const [globalIntelligence, setGlobalIntelligence] = useState<GlobalModelIntelligence | null>(null);
  const [loading, setLoading] = useState(false);
  const [globalLoading, setGlobalLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAllRanking, setShowAllRanking] = useState(false);
  const historySectionRef = useRef<HTMLElement | null>(null);
  const viewHistoryMode =
    searchParams.get('view') === 'history' || searchParams.get('section') === 'history';

  const loadSideData = useCallback(async () => {
    setGlobalLoading(true);
    try {
      const [analyses, history, globalData] = await Promise.all([
        getAnalysisHistory({ useDemoMode, thresholds: settings.riskThresholds }).catch(() => []),
        getXaiHistory({ useDemoMode }).catch(() => []),
        getGlobalModelIntelligence('ethereum_wallet', { useDemoMode }).catch(() => null),
      ]);
      setHistoryItems(analyses);
      setXaiHistory(history);
      setGlobalIntelligence(globalData);
    } finally {
      setGlobalLoading(false);
    }
  }, [useDemoMode, settings.riskThresholds]);

  useEffect(() => {
    void loadSideData();
  }, [loadSideData]);

  useEffect(() => {
    if (viewHistoryMode && !globalLoading && historySectionRef.current) {
      historySectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [viewHistoryMode, globalLoading]);

  const runExplanation = useCallback(
    async (opts?: {
      walletAnalysisId?: string;
      walletAddress?: string;
      blockchain?: BlockchainNetworkId;
      refresh?: boolean;
      forceRegenerate?: boolean;
    }) => {
      const targetId = opts?.walletAnalysisId ?? selectedAnalysisId;
      const targetAddr = (opts?.walletAddress ?? walletAddress).trim();
      const targetChain = opts?.blockchain ?? chain;
      const shouldRefresh = opts?.refresh ?? refreshAnalysis;

      if (!targetId && !targetAddr) {
        setValidationError('Select a previous wallet analysis or enter a valid wallet address.');
        return;
      }

      if (!targetId && targetAddr) {
        const check = validateWalletAddress(targetAddr, targetChain);
        if (!check.valid) {
          setValidationError(check.error);
          return;
        }
      }

      setValidationError(undefined);
      setError(null);
      setLoading(true);

      try {
        const result = await generateWalletExplanation(
          {
            walletAnalysisId: targetId || undefined,
            walletAddress: targetAddr || undefined,
            blockchain: targetChain,
            refreshAnalysis: shouldRefresh,
            forceRegenerate: opts?.forceRegenerate,
          },
          { useDemoMode }
        );
        setExplanation(result);
        setSelectedAnalysisId(result.analysisId);
        setWalletAddress(result.walletAddress);
        setChain(result.blockchain);
        const updatedHistory = await getXaiHistory({ useDemoMode }).catch(() => []);
        setXaiHistory(updatedHistory);
        toast.success('Wallet risk explanation generated');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to generate XAI explanation.';
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [selectedAnalysisId, walletAddress, chain, refreshAnalysis, useDemoMode]
  );

  // Auto-load when opened via /xai/:analysisId or ?address=...&autorun=1
  useEffect(() => {
    if (routeAnalysisId) {
      setSelectedAnalysisId(routeAnalysisId);
      setLoading(true);
      setError(null);
      getXaiExplanationByAnalysisId(routeAnalysisId, { useDemoMode })
        .then((existing) => {
          setExplanation(existing);
          setWalletAddress(existing.walletAddress);
          setChain(existing.blockchain);
          setLoading(false);
        })
        .catch(async () => {
          // Explanation not persisted yet — load analysis metadata and generate from saved record
          try {
            const anl = await getWalletAnalysisById(routeAnalysisId, {
              useDemoMode,
              thresholds: settings.riskThresholds,
            });
            setWalletAddress(anl.walletAddress);
            setChain(anl.chain);
          } catch {
            // handled by runExplanation
          }
          await runExplanation({ walletAnalysisId: routeAnalysisId, refresh: false });
        });
      return;
    }

    const qAddr = searchParams.get('address');
    const qChain = (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain;
    if (qAddr) {
      setWalletAddress(qAddr);
      setChain(qChain);
      if (searchParams.get('autorun') === '1') {
        void runExplanation({ walletAddress: qAddr, blockchain: qChain, refresh: false });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeAnalysisId, useDemoMode]);

  const handleSelectPrevious = (analysisId: string) => {
    setSelectedAnalysisId(analysisId);
    setValidationError(undefined);
    const match = historyItems.find((h) => h.analysisId === analysisId);
    if (match) {
      setWalletAddress(match.walletAddress);
      setChain(match.chain);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runExplanation();
  };

  const netMeta = getNetworkMeta(explanation?.blockchain || chain);
  const deltaExplained =
    explanation && typeof explanation.modelOutput === 'number' && typeof explanation.baseValue === 'number'
      ? Number((explanation.modelOutput - explanation.baseValue).toFixed(6))
      : null;

  const rankingRows = showAllRanking
    ? explanation?.featureContributions || []
    : (explanation?.featureContributions || []).slice(0, 10);

  return (
    <DashboardLayout
      title="Explainable AI / Risk Explanation"
      subtitle="Transparent SHAP and model-feature attribution explaining how wallet risk predictions are derived"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={Brain}
          badge="Explainable AI (XAI)"
          title="Feature Attribution & Model Decision Transparency"
          description="Inspect local SHAP contributions, risk-increasing vs risk-reducing signals, and global ML model intelligence."
          accent="purple"
        />

        {(useDemoMode || explanation?.dataSource === 'demo') && (
          <DemoBanner text="DEMO DATA — Explanations are computed deterministically from sample transactions. Connect backend and trained Scikit-learn ML models for live SHAP explanations." />
        )}

        {/* 1. Wallet Analysis Selector & Input Section */}
        <form onSubmit={handleSubmit} className="wra-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
            <div className="flex items-center gap-2">
              <Brain className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Select Wallet Analysis to Explain
              </h2>
            </div>
            <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
              Reuses persisted analysis data unless fresh blockchain fetch is requested
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <label
                htmlFor="xai-select-analysis"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Select Previous Wallet Analysis
              </label>
              <select
                id="xai-select-analysis"
                value={selectedAnalysisId}
                onChange={(e) => handleSelectPrevious(e.target.value)}
                disabled={loading}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                <option value="">-- Choose saved analysis ({historyItems.length}) --</option>
                {historyItems.map((item) => (
                  <option key={item.analysisId} value={item.analysisId}>
                    {shortenAddress(item.walletAddress, 8, 6)} · {item.riskScore}/100 ({item.riskCategory}) · {item.chain}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-5">
              <WalletInput
                id="xai-wallet-address"
                label="Wallet Address"
                value={walletAddress}
                onChange={(val) => {
                  setWalletAddress(val);
                  if (selectedAnalysisId) setSelectedAnalysisId('');
                  if (validationError) setValidationError(undefined);
                }}
                error={validationError}
                disabled={loading}
              />
            </div>

            <div className="lg:col-span-3">
              <BlockchainSelector
                id="xai-blockchain"
                label="Blockchain Network"
                value={chain}
                onChange={setChain}
                disabled={loading}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-lg bg-[#38BDF8] px-5 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                {loading ? 'Generating Explanation...' : 'Generate Explanation'}
              </button>

              {explanation && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void runExplanation({ forceRegenerate: true })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Recompute
                </button>
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-[#94A3B8]">
              <input
                type="checkbox"
                checked={refreshAnalysis}
                onChange={(e) => setRefreshAnalysis(e.target.checked)}
                className="rounded border-slate-300 text-[#38BDF8] focus:ring-[#38BDF8]"
              />
              <span>Fetch fresh blockchain transactions before explaining</span>
            </label>
          </div>
        </form>

        {/* Loading / Error / Empty States */}
        {loading && (
          <div className="space-y-4">
            <Skeleton className="h-36 w-full rounded-xl" />
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Skeleton className="h-56 w-full rounded-xl" />
              <Skeleton className="h-56 w-full rounded-xl" />
            </div>
            <Skeleton className="h-80 w-full rounded-xl" />
          </div>
        )}

        {error && !loading && (
          <ErrorState
            title="Explanation Generation Failed"
            message={error}
            onRetry={() => void runExplanation()}
            onUseDemo={() => {
              setUseDemoMode(true);
              toast.info('Switched to Demo Mode');
            }}
          />
        )}

        {!loading && !error && !explanation && (
          <EmptyState
            title="Select a wallet analysis to inspect its risk explanation"
            description="Choose a previously analyzed wallet from the dropdown or enter a wallet address above to inspect feature contributions, baseline comparisons, and model intelligence."
          />
        )}

        {/* Main Explanation Content */}
        {!loading && !error && explanation && (
          <>
            {/* 2. Risk Score & Metadata Overview */}
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-[#263449]">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[#14B8A6]/30 bg-[#14B8A6]/10 px-2.5 py-0.5 text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                      {netMeta.name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        explanation.mlModelAvailable
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {explanation.mlModelAvailable ? (
                        <CheckCircle2 className="h-3 w-3" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" />
                      )}
                      {explanation.explanationMethod}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <p className="break-all font-mono text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {explanation.walletAddress}
                    </p>
                    <CopyButton
                      value={explanation.walletAddress}
                      label="Copy wallet address"
                      toastMessage="Wallet address copied"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
                      Risk Score
                    </span>
                    <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                      {explanation.riskScore} <span className="text-xs font-normal text-slate-400">/ 100</span>
                    </p>
                  </div>
                  <RiskBadge category={explanation.riskCategory} size="md" />
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4 lg:grid-cols-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Analysis ID</dt>
                  <dd className="mt-1 truncate font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {explanation.analysisId}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">ML Model Name</dt>
                  <dd className="mt-1 truncate font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {explanation.modelName}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Model Version</dt>
                  <dd className="mt-1 truncate font-mono text-slate-900 dark:text-[#F8FAFC]">
                    {explanation.modelVersion}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Schema Version</dt>
                  <dd className="mt-1 truncate font-mono text-slate-900 dark:text-[#F8FAFC]">
                    {explanation.featureSchemaVersion}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Explanation Status</dt>
                  <dd className="mt-1 font-semibold capitalize text-slate-900 dark:text-[#F8FAFC]">
                    {explanation.explanationStatus.replace(/_/g, ' ')}
                  </dd>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]">
                  <dt className="text-slate-500 dark:text-[#94A3B8]">Analysis Timestamp</dt>
                  <dd className="mt-1 text-slate-900 dark:text-[#F8FAFC]">
                    {explanation.analysisTimestamp
                      ? formatDateTime(explanation.analysisTimestamp)
                      : formatDateTime(explanation.generatedAt)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* 3. Model Baseline vs Wallet Prediction + Coverage Summary */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
                <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                  Model Baseline Output
                </span>
                <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                  {explanation.baseValue !== null ? explanation.baseValue : 'N/A'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Space: {explanation.outputSpace || 'model_output'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
                <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                  Wallet Model Output
                </span>
                <p className="mt-1.5 font-mono text-2xl font-bold text-[#0284C7] tabular-nums dark:text-[#38BDF8]">
                  {explanation.modelOutput !== null ? explanation.modelOutput : 'N/A'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Explained class:{' '}
                  <strong>
                    {explanation.explainedClass !== null && explanation.explainedClass !== undefined
                      ? String(explanation.explainedClass)
                      : explanation.riskCategory}
                  </strong>
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
                <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                  Difference Explained
                </span>
                <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                  {deltaExplained !== null
                    ? `${deltaExplained >= 0 ? '+' : ''}${deltaExplained}`
                    : 'N/A'}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {explanation.additivityVerified
                    ? 'Additivity verified (base + Σφ ≈ output)'
                    : 'Not directly additive to 0–100 score'}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#263449] dark:bg-[#172033]">
                <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                  Feature Coverage
                </span>
                <p className="mt-1.5 font-mono text-2xl font-bold text-[#0F766E] tabular-nums dark:text-[#14B8A6]">
                  {explanation.explanationCoverage.providedFeatures} /{' '}
                  {explanation.explanationCoverage.expectedFeatures}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  {(explanation.explanationCoverage.coverageRatio * 100).toFixed(0)}% schema coverage ·{' '}
                  {explanation.topRiskFactors.length} risk-increasing /{' '}
                  {explanation.riskReducingFactors.length} risk-reducing
                </p>
              </div>
            </div>

            {/* 4. Individual Wallet Explanation Narrative */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
                <Activity className="h-4 w-4 text-[#38BDF8]" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Why This Wallet Received Its Risk Score
                </h2>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {explanation.narrativeSummary}
              </p>
              <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-[#94A3B8]">
                {explanation.narrativeDetails.map((line, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#38BDF8]" />
                    <span className="leading-relaxed text-slate-700 dark:text-slate-300">{line}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* 5. Top Risk-Increasing & Risk-Reducing Factors */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-red-500" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      Risk Increasing Factors
                    </h2>
                  </div>
                  <span className="rounded-full bg-red-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-600 dark:text-red-400">
                    {explanation.topRiskFactors.length}
                  </span>
                </div>
                <div className="mt-4 space-y-2.5">
                  {explanation.topRiskFactors.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      No features pushed the model output toward a higher-risk classification.
                    </p>
                  ) : (
                    explanation.topRiskFactors.map((item) => (
                      <ExpandableFactorCard
                        key={item.featureName}
                        item={item}
                        variant="increasing"
                      />
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      {explanation.mlModelAvailable
                        ? 'Risk Reducing Factors'
                        : 'Baseline / Non-Escalating Factors'}
                    </h2>
                  </div>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {explanation.riskReducingFactors.length}
                  </span>
                </div>
                <div className="mt-4 space-y-2.5">
                  {explanation.riskReducingFactors.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                      No risk-reducing feature attributions were observed for this prediction.
                    </p>
                  ) : (
                    explanation.riskReducingFactors.map((item) => (
                      <ExpandableFactorCard
                        key={item.featureName}
                        item={item}
                        variant="reducing"
                      />
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* 6. Feature Contribution Bar Chart */}
            <XaiFeatureContributionChart
              contributions={explanation.featureContributions}
              outputSpace={explanation.outputSpace}
              explainedClass={explanation.explainedClass}
            />

            {/* 7. Local Feature Contribution Ranking Table */}
            <div className="rounded-xl border border-slate-200 bg-white dark:border-[#263449] dark:bg-[#172033]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-6 py-4 dark:border-[#263449]">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    Local Feature Contribution Ranking
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
                    Ranked local contributions for this specific wallet prediction (distinct from global dataset feature importance below)
                  </p>
                </div>
                {explanation.featureContributions.length > 10 && (
                  <button
                    type="button"
                    onClick={() => setShowAllRanking((v) => !v)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                  >
                    {showAllRanking
                      ? 'Show Top 10'
                      : `Show All (${explanation.featureContributions.length})`}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
                    <tr>
                      <th className="px-4 py-3">Rank</th>
                      <th className="px-4 py-3">Feature</th>
                      <th className="px-4 py-3">Actual Value</th>
                      <th className="px-4 py-3">Contribution</th>
                      <th className="px-4 py-3">Relative Importance</th>
                      <th className="px-4 py-3">Direction</th>
                      <th className="px-4 py-3">Explanation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
                    {rankingRows.map((row) => (
                      <tr key={row.featureName} className="hover:bg-slate-50/70 dark:hover:bg-[#111827]/50">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-500">#{row.rank}</td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                            {row.displayName}
                          </p>
                          <p className="font-mono text-[10px] text-slate-400">{row.featureName}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-800 dark:text-slate-200">
                          {String(row.featureValue)}
                        </td>
                        <td
                          className={`px-4 py-3 font-mono font-bold ${
                            row.contributionValue > 0
                              ? 'text-red-500'
                              : row.contributionValue < 0
                                ? 'text-emerald-500'
                                : 'text-slate-400'
                          }`}
                        >
                          {row.contributionValue > 0 ? '+' : ''}
                          {row.contributionValue}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                          {(row.relativeImportance * 100).toFixed(1)}%
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              row.direction === 'risk_increasing'
                                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                                : row.direction === 'risk_reducing'
                                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                  : 'bg-slate-100 text-slate-500 dark:bg-[#111827] dark:text-[#94A3B8]'
                            }`}
                          >
                            {row.direction === 'risk_increasing'
                              ? 'Risk Increasing'
                              : row.direction === 'risk_reducing'
                                ? 'Risk Reducing'
                                : 'Neutral'}
                          </span>
                        </td>
                        <td className="max-w-sm px-4 py-3 text-slate-600 dark:text-[#94A3B8]">
                          {row.explanation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* 8. Global Model Intelligence */}
        <XaiGlobalIntelligenceSection globalData={globalIntelligence} loading={globalLoading} />

        {/* 9. High-Risk vs Low-Risk Comparison */}
        <XaiComparisonSection historyItems={historyItems} />

        {/* 10. Recent XAI Explanation History & Completed Analyses */}
        {(xaiHistory.length > 0 || (viewHistoryMode && historyItems.length > 0)) && (
          <section
            ref={historySectionRef}
            className={`rounded-xl border bg-white p-6 dark:bg-[#172033] ${
              viewHistoryMode
                ? 'border-purple-400/80 ring-2 ring-purple-500/20 dark:border-purple-500/50'
                : 'border-slate-200 dark:border-[#263449]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Completed Analyses &amp; Explanation History
                </h2>
              </div>
              <span className="rounded-full bg-purple-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                {xaiHistory.length > 0 ? `${xaiHistory.length} XAI Explanations` : `${historyItems.length} Completed Analyses`}
              </span>
            </div>

            {xaiHistory.length > 0 ? (
              <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {xaiHistory.slice(0, 9).map((h) => (
                  <button
                    key={h.explanationId}
                    type="button"
                    onClick={() => navigate(`/xai/${h.analysisId}`)}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-left text-xs transition hover:border-purple-400 dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono font-semibold text-purple-700 dark:text-purple-300">
                        {shortenAddress(h.walletAddress, 8, 6)}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {h.explanationMethod} · {h.modelVersion}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {formatDateTime(h.generatedAt)}
                      </p>
                    </div>
                    <RiskBadge category={h.riskCategory} score={h.riskScore} />
                  </button>
                ))}
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {historyItems.slice(0, 9).map((item) => (
                  <button
                    key={item.analysisId}
                    type="button"
                    onClick={() => navigate(`/xai/${item.analysisId}`)}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-left text-xs transition hover:border-purple-400 dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono font-semibold text-purple-700 dark:text-purple-300">
                        {shortenAddress(item.walletAddress, 8, 6)}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {getNetworkMeta(item.chain).name} · {item.totalTransactions} txs
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {formatDateTime(item.analyzedAt)}
                      </p>
                    </div>
                    <RiskBadge category={item.riskCategory} score={item.riskScore} />
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Model Limitations & Trust Disclaimer */}
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100/70 p-4 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
          <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Explainable AI Limitations &amp; Responsible Interpretation Notice
            </p>
            <p>
              Feature contributions explain how the model arrived at its prediction. They do not
              prove that a wallet is fraudulent or establish real-world intent.
            </p>
            {explanation?.limitations && explanation.limitations.length > 0 && (
              <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
                {explanation.limitations.map((lim) => (
                  <li key={lim}>{lim}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <Cpu className="h-3 w-3 text-[#38BDF8]" />
                Model Version: <code className="font-mono">{explanation?.modelVersion || 'N/A'}</code>
              </span>
              <span>·</span>
              <span>
                Method: <code className="font-mono">{explanation?.explanationMethod || 'N/A'}</code>
              </span>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
