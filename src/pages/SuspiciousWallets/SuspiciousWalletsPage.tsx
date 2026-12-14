import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  History,
  Info,
  Network,
  Play,
  RefreshCw,
  Repeat,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { StatCard } from '@/components/dashboard/StatCard';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { Skeleton } from '@/components/common/Skeleton';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { SuspiciousWalletGraph } from '@/components/suspiciousWallets/SuspiciousWalletGraph';
import { RelationshipInspectorPanel } from '@/components/suspiciousWallets/RelationshipInspectorPanel';
import {
  ConnectedWalletRiskTableSection,
  InteractionPatternsSection,
  InvestigationSummarySection,
  RepeatedRelationshipsSection,
  SharedCounterpartiesSection,
} from '@/components/suspiciousWallets/RelationshipAnalysisSections';
import { useAuth } from '@/context/AuthContext';
import { useSettings } from '@/context/SettingsContext';
import { isApiConfigured } from '@/services/api';
import {
  analyzeWalletRelationships,
  deleteRelationshipAnalysis,
  getRelationshipAnalysisById,
  getRelationshipHistory,
} from '@/services/walletRelationshipService';
import {
  BlockchainNetworkId,
  RelationshipEdge,
  RelationshipHistoryItem,
  RelationshipNode,
  RelationshipThresholds,
  WalletRelationshipAnalysisResult,
} from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

const DEFAULT_THRESHOLDS: RelationshipThresholds = {
  repeatedMinCount: 3,
  shortIntervalMinutes: 60,
  highFrequencyDailyMultiplier: 3,
  concentrationThresholdRatio: 0.5,
  smallValueEthThreshold: 0.01,
  smallValueTokenThreshold: 10,
  minReciprocalCount: 1,
  sequentialWindowMinutes: 120,
};

export function SuspiciousWalletsPage() {
  const { analysisId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const { settings, useDemoMode, setUseDemoMode } = useSettings();

  const [walletAddress, setWalletAddress] = useState(
    searchParams.get('address') ?? ''
  );
  const [chain, setChain] = useState<BlockchainNetworkId>(
    (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain
  );
  const [depth, setDepth] = useState<number>(2);
  const [thresholds, setThresholds] = useState<RelationshipThresholds>(DEFAULT_THRESHOLDS);
  const [showThresholdConfig, setShowThresholdConfig] = useState(false);

  const [addressError, setAddressError] = useState<string | undefined>();
  const [networkError, setNetworkError] = useState<string | undefined>();

  const [result, setResult] = useState<WalletRelationshipAnalysisResult | null>(null);
  const [historyItems, setHistoryItems] = useState<RelationshipHistoryItem[]>([]);
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const [loading, setLoading] = useState(Boolean(analysisId));
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const [watchlistModalState, setWatchlistModalState] = useState<{
    open: boolean;
    address: string;
    isContract: boolean;
  }>({ open: false, address: '', isContract: false });

  const apiConfigured = isApiConfigured();

  const loadHistory = useCallback(async () => {
    try {
      const res = await getRelationshipHistory({ limit: 30 }, { useDemoMode });
      setHistoryItems(res.items);
    } catch {
      setHistoryItems([]);
    }
  }, [useDemoMode]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const executeAnalysis = useCallback(
    async (overrides?: {
      addr?: string;
      targetChain?: BlockchainNetworkId;
      targetDepth?: number;
      forceRefresh?: boolean;
    }) => {
      const rawAddr = (overrides?.addr ?? walletAddress).trim();
      const activeChain = overrides?.targetChain ?? chain;
      const activeDepth = overrides?.targetDepth ?? depth;

      const check = validateWalletAddress(rawAddr, activeChain);
      if (!check.valid) {
        setAddressError(check.error);
        return;
      }
      setAddressError(undefined);

      const meta = getNetworkMeta(activeChain);
      if (!meta.active) {
        setNetworkError(
          `Live relationship analysis is currently active for Ethereum Mainnet only; ${meta.name} is not yet connected to a live provider.`
        );
        return;
      }
      setNetworkError(undefined);

      setError(null);
      setAnalyzing(true);
      try {
        const data = await analyzeWalletRelationships(
          {
            walletAddress: rawAddr,
            blockchain: activeChain,
            depth: activeDepth,
            thresholds,
            forceRefresh: overrides?.forceRefresh,
          },
          { useDemoMode }
        );
        setResult(data);
        setSelectedNodeId(data.rootWalletAddress);
        setSelectedEdgeId(null);
        await loadHistory();
        toast.success('Wallet relationship analysis completed');
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to analyze wallet relationships.';
        setError(msg);
        toast.error(msg);
      } finally {
        setAnalyzing(false);
      }
    },
    [walletAddress, chain, depth, thresholds, useDemoMode, loadHistory]
  );

  useEffect(() => {
    if (analysisId) {
      let active = true;
      setLoading(true);
      setError(null);
      getRelationshipAnalysisById(analysisId, { useDemoMode })
        .then((loaded) => {
          if (!active) return;
          setResult(loaded);
          setWalletAddress(loaded.rootWalletAddress);
          setChain(loaded.blockchain);
          setDepth(loaded.analysisDepth);
          if (loaded.thresholds) {
            setThresholds({ ...DEFAULT_THRESHOLDS, ...loaded.thresholds });
          }
          setSelectedNodeId(loaded.rootWalletAddress);
          setSelectedEdgeId(null);
        })
        .catch((err) => {
          if (!active) return;
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load saved relationship analysis.'
          );
        })
        .finally(() => {
          if (active) setLoading(false);
        });

      return () => {
        active = false;
      };
    }

    const qAddr = searchParams.get('address');
    const qChain = (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain;
    const autorun = searchParams.get('autorun');
    if (qAddr && autorun === '1') {
      setWalletAddress(qAddr);
      setChain(qChain);
      void executeAnalysis({ addr: qAddr, targetChain: qChain });
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (analysisId) {
      navigate('/suspicious-wallets');
    }
    void executeAnalysis();
  };

  const handleDeleteHistory = async (idToDelete: string) => {
    try {
      await deleteRelationshipAnalysis(idToDelete, { useDemoMode });
      setHistoryItems((prev) =>
        prev.filter((item) => item.analysisId !== idToDelete)
      );
      toast.success('Relationship analysis deleted');
      if (result?.analysisId === idToDelete && analysisId) {
        navigate('/suspicious-wallets');
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to delete analysis'
      );
    }
  };

  const selectedNode = useMemo<RelationshipNode | null>(() => {
    if (!result) return null;
    return (
      result.connectedWallets.find((n) => n.id === selectedNodeId) ??
      result.connectedWallets.find((n) => n.role === 'root') ??
      null
    );
  }, [result, selectedNodeId]);

  const selectedEdge = useMemo<RelationshipEdge | null>(() => {
    if (!result || !selectedEdgeId) return null;
    return result.relationshipEdges.find((e) => e.id === selectedEdgeId) ?? null;
  }, [result, selectedEdgeId]);

  const handleSelectWalletByAddress = (addr: string) => {
    const normalized = addr.toLowerCase();
    const match = result?.connectedWallets.find((n) => n.id === normalized);
    if (match) {
      setSelectedEdgeId(null);
      setSelectedNodeId(match.id);
    }
  };

  return (
    <DashboardLayout
      title="Suspicious Wallet Relationship Detection"
      subtitle="Network-level graph intelligence, shared counterparties, repeated interactions, and evidence-based behavioral patterns"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={Network}
          badge="Relationship Intelligence"
          title="Suspicious Wallet Relationship Detection"
          description="Map multi-hop counterparty networks, detect shared third-party hubs, and surface repeated interaction bursts."
          accent="pink"
        />

        {/* Live API / Auth Requirement Notice */}
        {(useDemoMode || !apiConfigured || !isAuthenticated) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <p className="font-semibold">
                  Live Blockchain Data &amp; Authenticated Workspace Required
                </p>
                <p className="mt-0.5 opacity-90">
                  {!apiConfigured
                    ? 'VITE_API_BASE_URL is not configured. Relationship detection queries real normalized blockchain records and does not generate fake graphs.'
                    : useDemoMode
                      ? 'Demo Mode is active. Switch to API Mode and sign in to analyze real wallet relationship networks.'
                      : 'Sign in with a live user account to run and persist relationship analyses.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {apiConfigured && useDemoMode && (
                <button
                  type="button"
                  onClick={() => {
                    setUseDemoMode(false);
                    toast.success('Switched to API Mode');
                  }}
                  className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                >
                  Switch to API Mode
                </button>
              )}
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="rounded-lg border border-amber-500/40 bg-white/80 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-white dark:bg-[#111827] dark:text-amber-200"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>
        )}

        {/* Wallet Search & Analysis Controls */}
        <form onSubmit={handleSubmit} className="wra-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Network Relationship Investigation
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Analyze multi-hop counterparty graphs, shared third parties, and repeated transaction patterns from live ledger history
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowThresholdConfig((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#38BDF8]" />
                Thresholds
              </button>

              <button
                type="button"
                onClick={() => setShowHistoryPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                <History className="h-3.5 w-3.5 text-[#38BDF8]" />
                Saved Networks ({historyItems.length})
              </button>

              {result && (
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() =>
                    void executeAnalysis({
                      addr: result.rootWalletAddress,
                      targetChain: result.blockchain,
                      targetDepth: depth,
                      forceRefresh: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                  Refresh Live Scan
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <WalletInput
                id="relationship-wallet-input"
                label="Root Wallet Address *"
                value={walletAddress}
                onChange={(val) => {
                  setWalletAddress(val);
                  if (addressError) setAddressError(undefined);
                }}
                error={addressError}
                disabled={analyzing}
                placeholder="0x... (Target wallet to map relationships)"
              />
            </div>

            <div className="lg:col-span-3">
              <BlockchainSelector
                value={chain}
                onChange={(val) => {
                  setChain(val);
                  if (networkError) setNetworkError(undefined);
                }}
                disabled={analyzing}
                label="Blockchain Network"
              />
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor="relationship-depth-select"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Analysis Depth (1–3 Hops)
              </label>
              <select
                id="relationship-depth-select"
                value={depth}
                disabled={analyzing}
                onChange={(e) => setDepth(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                <option value={1}>1 Hop (Direct Counterparties)</option>
                <option value={2}>2 Hops (Shared Counterparties)</option>
                <option value={3}>3 Hops (Extended Network)</option>
              </select>
            </div>
          </div>

          {/* Configurable Detection Thresholds */}
          {showThresholdConfig && (
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-[#263449] dark:bg-[#111827] sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">
                  Min Repeated Pair Count
                </label>
                <input
                  type="number"
                  min={2}
                  max={100}
                  value={thresholds.repeatedMinCount}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      repeatedMinCount: Math.max(2, Number(e.target.value) || 3),
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">
                  Short-Period Burst (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={thresholds.shortIntervalMinutes}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      shortIntervalMinutes: Math.max(1, Number(e.target.value) || 60),
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">
                  Daily Surge Multiplier
                </label>
                <input
                  type="number"
                  min={1.5}
                  max={20}
                  step="0.5"
                  value={thresholds.highFrequencyDailyMultiplier}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      highFrequencyDailyMultiplier: Math.max(1.5, Number(e.target.value) || 3),
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600 dark:text-slate-300">
                  Concentration Ratio (0.2–0.99)
                </label>
                <input
                  type="number"
                  min={0.2}
                  max={0.99}
                  step="0.05"
                  value={thresholds.concentrationThresholdRatio}
                  onChange={(e) =>
                    setThresholds((t) => ({
                      ...t,
                      concentrationThresholdRatio: Math.min(
                        0.99,
                        Math.max(0.2, Number(e.target.value) || 0.5)
                      ),
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-900 dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
                />
              </div>
            </div>
          )}

          {networkError && (
            <p className="mt-3 text-xs font-medium text-red-500">{networkError}</p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={analyzing}
              className="inline-flex items-center gap-2 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {analyzing ? 'Analyzing Wallet Network...' : 'Start Relationship Analysis'}
            </button>
          </div>
        </form>

        {/* Saved Relationship Analyses History Drawer */}
        {showHistoryPanel && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Previously Analyzed Relationship Networks
              </h3>
              <button
                type="button"
                onClick={() => setShowHistoryPanel(false)}
                className="text-xs text-slate-500 hover:text-slate-800 dark:text-[#94A3B8]"
              >
                Close
              </button>
            </div>

            {historyItems.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-[#94A3B8]">
                No saved wallet relationship analyses found for your account yet.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {historyItems.map((item) => (
                  <div
                    key={item.analysisId}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowHistoryPanel(false);
                        navigate(`/suspicious-wallets/${item.analysisId}`);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-mono font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                        {shortenAddress(item.rootWalletAddress, 8, 6)} · {item.analysisDepth} Hop
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.overviewMetrics.connectedWallets ?? 0} connected ·{' '}
                        {item.overviewMetrics.sharedCounterparties ?? 0} shared ·{' '}
                        {item.overviewMetrics.detectedRelationshipPatterns ?? 0} patterns
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {formatDateTime(item.generatedAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistory(item.analysisId)}
                      title="Delete saved relationship analysis"
                      className="rounded p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Loading State */}
        {(loading || analyzing) && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <Skeleton key={i} className="h-24 w-full rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-[460px] w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        )}

        {/* Error State */}
        {error && !loading && !analyzing && (
          <ErrorState
            title="Relationship Analysis Unavailable"
            message={error}
            onRetry={walletAddress.trim() ? () => void executeAnalysis() : undefined}
          />
        )}

        {/* Empty State */}
        {!loading && !analyzing && !error && !result && (
          <EmptyState
            icon={<Network className="h-5 w-5" />}
            title="Inspect Wallet Relationships Across Public Transactions"
            description="Enter a blockchain wallet address above to build a multi-hop relationship graph, identify shared third-party counterparties, evaluate repeated interactions, and surface evidence-backed patterns."
          />
        )}

        {/* Main Relationship Analysis Dashboard */}
        {!loading && !analyzing && !error && result && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="space-y-6"
          >
            {/* A. Overview Cards (all values strictly from backend response) */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <StatCard
                title="Wallets Analyzed"
                value={result.overviewMetrics.totalWalletsAnalyzed}
                subtitle={`Out of ${result.connectedWallets.length} nodes`}
                icon={UserCheck}
                accent="blue"
              />
              <StatCard
                title="Connected Wallets"
                value={result.overviewMetrics.connectedWallets}
                subtitle={`${result.analysisDepth}-hop subgraph`}
                icon={Network}
                accent="pink"
              />
              <StatCard
                title="Shared Counterparties"
                value={result.overviewMetrics.sharedCounterparties}
                subtitle={`${result.sharedCounterparties.length} wallet pairs`}
                icon={Users}
                accent="cyan"
              />
              <StatCard
                title="Repeated Relationships"
                value={result.overviewMetrics.repeatedRelationships}
                subtitle="Pairs & reciprocal"
                icon={Repeat}
                accent="amber"
              />
              <StatCard
                title="High-Risk Connected"
                value={result.overviewMetrics.highRiskConnectedWallets}
                subtitle="Existing High/Critical"
                icon={ShieldAlert}
                accent="red"
              />
              <StatCard
                title="Detected Patterns"
                value={result.overviewMetrics.detectedRelationshipPatterns}
                subtitle="Deterministic rules"
                icon={Activity}
                accent="purple"
              />
            </div>

            {/* Data Coverage / Insufficient Data Banner */}
            {(result.dataCoverage.partialHistory ||
              result.dataCoverage.insufficientData ||
              result.dataCoverage.failedTransactionsCount > 0 ||
              result.dataCoverage.reasons.length > 0) && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                  <span>
                    {result.dataCoverage.insufficientData
                      ? 'Insufficient Data Retrieved'
                      : result.dataCoverage.partialHistory
                        ? 'Partial Provider Data Coverage'
                        : 'Data Coverage & Deduplication Notes'}
                  </span>
                </div>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[11px]">
                  {result.dataCoverage.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                  {result.dataCoverage.failedTransactionsCount > 0 && (
                    <li>
                      {result.dataCoverage.failedTransactionsCount} failed/reverted transaction(s) were excluded from successful-transfer relationship metrics.
                    </li>
                  )}
                  {result.dataCoverage.duplicatesSkipped > 0 && (
                    <li>
                      {result.dataCoverage.duplicatesSkipped} duplicate transaction record(s) across overlapping wallets were deduplicated.
                    </li>
                  )}
                </ul>
              </div>
            )}

            {/* Insufficient Data Placeholder when 0 confirmed txs */}
            {result.dataCoverage.insufficientData ? (
              <EmptyState
                icon={<AlertTriangle className="h-5 w-5 text-amber-500" />}
                title="Insufficient Data for Relationship Detection"
                description={result.networkSummary.narrativeSummary}
              />
            ) : (
              <>
                {/* 2. Interactive Relationship Graph + Node/Edge Inspector */}
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                  <div className="xl:col-span-8">
                    <SuspiciousWalletGraph
                      nodes={result.connectedWallets}
                      edges={result.relationshipEdges}
                      rootWalletAddress={result.rootWalletAddress}
                      analyzedDepth={result.analysisDepth}
                      selectedNodeId={selectedNode?.id ?? null}
                      selectedEdgeId={selectedEdgeId}
                      onSelectNode={(n) => {
                        setSelectedEdgeId(null);
                        setSelectedNodeId(n.id);
                      }}
                      onSelectEdge={(e) => {
                        setSelectedEdgeId(e.id);
                        setSelectedNodeId(e.source);
                      }}
                    />
                  </div>

                  <div className="xl:col-span-4">
                    <RelationshipInspectorPanel
                      node={selectedNode}
                      selectedEdge={selectedEdge}
                      rootWalletAddress={result.rootWalletAddress}
                      blockchain={result.blockchain}
                      onSelectWalletByAddress={handleSelectWalletByAddress}
                      onAddToWatchlist={(address, isContract) =>
                        setWatchlistModalState({
                          open: true,
                          address,
                          isContract,
                        })
                      }
                    />
                  </div>
                </div>

                {/* 3. Shared Counterparty Analysis */}
                <SharedCounterpartiesSection
                  sharedCounterparties={result.sharedCounterparties}
                  onSelectWallet={handleSelectWalletByAddress}
                />

                {/* 4. Repeated Transaction Relationships */}
                <RepeatedRelationshipsSection
                  repeatedRelationships={result.repeatedRelationships}
                  onSelectWallet={handleSelectWalletByAddress}
                />

                {/* 5. Common Interaction Patterns */}
                <InteractionPatternsSection
                  detectedPatterns={result.detectedPatterns}
                  blockchain={result.blockchain}
                  onSelectWallet={handleSelectWalletByAddress}
                />

                {/* 6. Connected Wallet Risk Table */}
                <ConnectedWalletRiskTableSection
                  riskIndicators={result.riskIndicators}
                  rootWalletAddress={result.rootWalletAddress}
                  blockchain={result.blockchain}
                  onSelectWallet={handleSelectWalletByAddress}
                  onAddToWatchlist={(address, isContract) =>
                    setWatchlistModalState({
                      open: true,
                      address,
                      isContract,
                    })
                  }
                />
              </>
            )}

            {/* 7. Investigation Summary */}
            <InvestigationSummarySection
              summary={result.networkSummary}
              onSelectWallet={handleSelectWalletByAddress}
            />
          </motion.div>
        )}
      </div>

      {/* Watchlist Integration Modal */}
      <AddToWatchlistModal
        open={watchlistModalState.open}
        onClose={() =>
          setWatchlistModalState({ open: false, address: '', isContract: false })
        }
        initialAddress={watchlistModalState.address}
        initialChain={result?.blockchain ?? chain}
        addressType={watchlistModalState.isContract ? 'contract' : 'wallet'}
      />
    </DashboardLayout>
  );
}
