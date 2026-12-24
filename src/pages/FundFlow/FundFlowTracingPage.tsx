import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Download,
  GitBranch,
  History,
  Info,
  Network,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { WalletInput } from '@/components/wallet/WalletInput';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { FundFlowGraph } from '@/components/fundFlow/FundFlowGraph';
import { FundFlowWalletDetailsPanel } from '@/components/fundFlow/FundFlowWalletDetailsPanel';
import {
  FundFlowIncomingOutgoingSection,
  FundFlowMultiHopPathsSection,
  FundFlowTimelineSection,
  FundFlowUnusualMovementSection,
} from '@/components/fundFlow/FundFlowAnalysisSections';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { FundFlowTracingSkeleton } from '@/components/common/Skeleton';
import { useSettings } from '@/context/SettingsContext';
import { isApiConfigured } from '@/services/api';
import {
  deleteFundFlowTrace,
  getFundFlowById,
  getFundFlowHistory,
  traceFundFlow,
} from '@/services/fundFlowService';
import {
  BlockchainNetworkId,
  FundFlowEdge,
  FundFlowHistoryItem,
  FundFlowNode,
  FundFlowTimelineItem,
  FundFlowTraceDirection,
  FundFlowTraceResult,
} from '@/types/wallet';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { generateFundFlowPdfReport } from '@/utils/pdfReport';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { toast } from 'sonner';

export function FundFlowTracingPage() {
  const { traceId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, useDemoMode, setUseDemoMode } = useSettings();

  // Form / Filter states
  const [sourceWallet, setSourceWallet] = useState(
    searchParams.get('source') ?? searchParams.get('address') ?? ''
  );
  const [destinationWallet, setDestinationWallet] = useState(
    searchParams.get('destination') ?? ''
  );
  const [chain, setChain] = useState<BlockchainNetworkId>(
    (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain
  );
  const [maxHops, setMaxHops] = useState<number>(3);
  const [traceDirection, setTraceDirection] = useState<FundFlowTraceDirection>('both');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minimumValue, setMinimumValue] = useState('');

  const [sourceError, setSourceError] = useState<string | undefined>();
  const [destError, setDestError] = useState<string | undefined>();
  const [filterError, setFilterError] = useState<string | undefined>();

  // Trace result & interactive states
  const [traceResult, setTraceResult] = useState<FundFlowTraceResult | null>(null);
  const [historyItems, setHistoryItems] = useState<FundFlowHistoryItem[]>([]);
  const [showHistoryPanel, setShowHistoryPanel] = useState(false);
  const [loading, setLoading] = useState(Boolean(traceId));
  const [tracing, setTracing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [highlightedPathId, setHighlightedPathId] = useState<string | null>(null);

  const apiConfigured = isApiConfigured();

  const loadHistory = useCallback(async () => {
    try {
      const items = await getFundFlowHistory(undefined, { useDemoMode });
      setHistoryItems(items);
    } catch {
      setHistoryItems([]);
    }
  }, [useDemoMode]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const executeTrace = useCallback(
    async (overrides?: {
      src?: string;
      dst?: string;
      targetChain?: BlockchainNetworkId;
      hops?: number;
      direction?: FundFlowTraceDirection;
    }) => {
      const srcVal = (overrides?.src ?? sourceWallet).trim();
      const dstVal = (overrides?.dst ?? destinationWallet).trim();
      const activeChain = overrides?.targetChain ?? chain;
      const activeHops = overrides?.hops ?? maxHops;
      const activeDir = overrides?.direction ?? traceDirection;

      // Validate source wallet & network compatibility
      const srcCheck = validateWalletAddress(srcVal, activeChain);
      if (!srcCheck.valid) {
        setSourceError(srcCheck.error);
        return;
      }
      setSourceError(undefined);

      // Validate optional destination wallet
      if (dstVal) {
        const dstCheck = validateWalletAddress(dstVal, activeChain);
        if (!dstCheck.valid) {
          setDestError(dstCheck.error);
          return;
        }
        if (srcVal.toLowerCase() === dstVal.toLowerCase()) {
          setDestError('Destination wallet must be different from source wallet.');
          return;
        }
      }
      setDestError(undefined);

      const activeNetwork = getNetworkMeta(activeChain);
      if (!activeNetwork.active) {
        setFilterError(
          `Live fund flow tracing is currently active for Ethereum Mainnet only; ${activeNetwork.name} is not connected to a live provider.`
        );
        return;
      }

      if (startDate && endDate && startDate > endDate) {
        setFilterError('Start date cannot be after end date.');
        return;
      }

      const parsedMin = minimumValue.trim() !== '' ? Number(minimumValue) : 0;
      if (Number.isNaN(parsedMin) || parsedMin < 0) {
        setFilterError('Minimum transaction value must be a non-negative number.');
        return;
      }
      setFilterError(undefined);

      setError(null);
      setTracing(true);

      try {
        const result = await traceFundFlow(
          {
            sourceWallet: srcVal,
            destinationWallet: dstVal || null,
            blockchain: activeChain,
            maxHops: activeHops,
            startDate: startDate || null,
            endDate: endDate || null,
            minimumValue: parsedMin,
            traceDirection: activeDir,
          },
          { useDemoMode }
        );

        setTraceResult(result);
        setSelectedNodeId(result.sourceWallet);
        setSelectedEdgeId(null);
        setHighlightedPathId(result.paths[0]?.pathId ?? null);
        await loadHistory();
        toast.success('Fund flow trace completed');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to execute fund flow trace.';
        setError(msg);
        toast.error(msg);
      } finally {
        setTracing(false);
      }
    },
    [
      sourceWallet,
      destinationWallet,
      chain,
      maxHops,
      traceDirection,
      startDate,
      endDate,
      minimumValue,
      useDemoMode,
      loadHistory,
    ]
  );

  // Load saved trace by ID or handle URL autorun params
  useEffect(() => {
    if (traceId) {
      let active = true;
      setLoading(true);
      setError(null);
      getFundFlowById(traceId, { useDemoMode })
        .then((loaded) => {
          if (!active) return;
          setTraceResult(loaded);
          setSourceWallet(loaded.sourceWallet);
          setDestinationWallet(loaded.destinationWallet || '');
          setChain(loaded.blockchain);
          setMaxHops(loaded.filters.maxHops);
          setTraceDirection(loaded.filters.traceDirection);
          setStartDate(loaded.filters.startDate ? loaded.filters.startDate.slice(0, 10) : '');
          setEndDate(loaded.filters.endDate ? loaded.filters.endDate.slice(0, 10) : '');
          setMinimumValue(
            loaded.filters.minimumValue > 0 ? String(loaded.filters.minimumValue) : ''
          );
          setSelectedNodeId(loaded.sourceWallet);
          setHighlightedPathId(loaded.paths[0]?.pathId ?? null);
        })
        .catch((err) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : 'Unable to load saved fund flow trace.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }

    const qSource = searchParams.get('source') ?? searchParams.get('address');
    const qChain = (searchParams.get('chain') as BlockchainNetworkId) || settings.defaultChain;
    const autorun = searchParams.get('autorun');
    if (qSource && autorun === '1') {
      setSourceWallet(qSource);
      setChain(qChain);
      void executeTrace({ src: qSource, targetChain: qChain });
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traceId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (traceId) {
      navigate('/fund-flow');
    }
    void executeTrace();
  };

  const handleResetFilters = () => {
    setSourceWallet('');
    setDestinationWallet('');
    setChain(settings.defaultChain);
    setMaxHops(3);
    setTraceDirection('both');
    setStartDate('');
    setEndDate('');
    setMinimumValue('');
    setSourceError(undefined);
    setDestError(undefined);
    setFilterError(undefined);
    setError(null);
    setTraceResult(null);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setHighlightedPathId(null);
    if (traceId) navigate('/fund-flow');
  };

  const handleRefreshTrace = () => {
    const src = traceResult?.sourceWallet || sourceWallet;
    if (!src.trim()) return;
    void executeTrace({
      src,
      dst: traceResult?.destinationWallet ?? destinationWallet,
      targetChain: traceResult?.blockchain || chain,
    });
  };

  const handleExportPdf = () => {
    if (!traceResult) return;
    generateFundFlowPdfReport(traceResult);
    toast.success('Fund Flow Investigation Report exported as PDF');
  };

  const handleDeleteTrace = async (idToDelete: string) => {
    try {
      await deleteFundFlowTrace(idToDelete, { useDemoMode });
      setHistoryItems((prev) => prev.filter((item) => item.traceId !== idToDelete));
      toast.success('Saved investigation deleted');
      if (traceResult?.traceId === idToDelete && traceId) {
        navigate('/fund-flow');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete saved trace');
    }
  };

  const selectedNode = useMemo<FundFlowNode | null>(() => {
    if (!traceResult) return null;
    return (
      traceResult.nodes.find((n) => n.id === selectedNodeId) ??
      traceResult.nodes.find((n) => n.role === 'source') ??
      null
    );
  }, [traceResult, selectedNodeId]);

  const selectedEdge = useMemo<FundFlowEdge | null>(() => {
    if (!traceResult || !selectedEdgeId) return null;
    return traceResult.edges.find((e) => e.id === selectedEdgeId) ?? null;
  }, [traceResult, selectedEdgeId]);

  const handleSelectWalletByAddress = (addr: string) => {
    const normalized = addr.toLowerCase();
    const match = traceResult?.nodes.find((n) => n.id === normalized);
    if (match) {
      setSelectedNodeId(match.id);
    }
  };

  const handleSelectTimelineEvent = (item: FundFlowTimelineItem) => {
    if (item.edgeId) {
      setHighlightedPathId(null);
      setSelectedEdgeId(item.edgeId);
      setSelectedNodeId(item.from);
      toast.info(`Highlighted Hop ${item.hopNumber ?? 1} transaction in graph`);
    } else {
      toast.info('Failed or out-of-graph transactions do not have an active transfer edge.');
    }
  };

  const handlePivotSourceWallet = (newSource: string) => {
    setSourceWallet(newSource);
    setDestinationWallet('');
    void executeTrace({ src: newSource, dst: '' });
  };

  return (
    <DashboardLayout
      title="Fund Flow Tracing"
      subtitle="Interactive multi-hop transaction investigator, flow analysis, timeline, and unusual movement detection"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={GitBranch}
          badge="Fund Flow Tracing"
          title="Multi-Hop On-Chain Fund Flow Investigator"
          description="Trace incoming, outgoing, and source-to-destination transaction paths across multi-hop blockchain graphs."
          accent="orange"
        />

        {/* Live API / Demo Mode Warning Banner */}
        {(useDemoMode || !apiConfigured) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <p className="font-semibold">Live Blockchain Data Required</p>
                <p className="mt-0.5 opacity-90">
                  {!apiConfigured
                    ? 'VITE_API_BASE_URL is not configured. Fund Flow Tracing connects to the backend and configured blockchain provider (Etherscan / Alchemy) rather than fabricating sample nodes or transactions.'
                    : 'Demo Mode is active. Switch to API Mode to trace real on-chain multi-hop fund movements.'}
                </p>
              </div>
            </div>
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
          </div>
        )}

        {/* 1. Investigation Input & Filter Form */}
        <form onSubmit={handleSubmit} className="wra-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Trace Parameters &amp; Filters
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Trace outgoing, incoming, or source-to-destination multi-hop transaction paths across real on-chain records
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHistoryPanel((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
              >
                <History className="h-3.5 w-3.5 text-[#38BDF8]" />
                Saved Traces ({historyItems.length})
              </button>

              {traceResult && (
                <>
                  <button
                    type="button"
                    onClick={handleRefreshTrace}
                    disabled={tracing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${tracing ? 'animate-spin' : ''}`} />
                    Refresh Trace
                  </button>

                  <Link
                    to={`/ai-investigation-assistant?wallet=${encodeURIComponent(traceResult.sourceWallet)}&chain=${traceResult.blockchain}&source=fund_flow`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Ask AI Assistant
                  </Link>

                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-teal-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Investigation Report
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <WalletInput
                id="source-wallet-input"
                label="Source Wallet Address *"
                value={sourceWallet}
                onChange={(val) => {
                  setSourceWallet(val);
                  if (sourceError) setSourceError(undefined);
                }}
                error={sourceError}
                disabled={tracing}
                placeholder="0x... (Source Wallet A)"
              />
            </div>

            <div className="lg:col-span-4">
              <WalletInput
                id="destination-wallet-input"
                label="Destination Wallet Address (Optional)"
                value={destinationWallet}
                onChange={(val) => {
                  setDestinationWallet(val);
                  if (destError) setDestError(undefined);
                }}
                error={destError}
                disabled={tracing}
                placeholder="0x... (Optional Target Wallet C)"
              />
            </div>

            <div className="lg:col-span-4">
              <BlockchainSelector
                value={chain}
                onChange={setChain}
                disabled={tracing}
                label="Blockchain Network"
              />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label
                htmlFor="max-hops-select"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Maximum Hop Depth (1–5)
              </label>
              <select
                id="max-hops-select"
                value={maxHops}
                disabled={tracing}
                onChange={(e) => setMaxHops(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                {[1, 2, 3, 4, 5].map((h) => (
                  <option key={h} value={h}>
                    {h} Hop{h > 1 ? 's' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="trace-direction-select"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Trace Direction
              </label>
              <select
                id="trace-direction-select"
                value={traceDirection}
                disabled={tracing}
                onChange={(e) => setTraceDirection(e.target.value as FundFlowTraceDirection)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              >
                <option value="both">Both (Out &amp; In)</option>
                <option value="outgoing">Outgoing Multi-Hop</option>
                <option value="incoming">Incoming Multi-Hop</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="trace-start-date"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Start Date
              </label>
              <input
                id="trace-start-date"
                type="date"
                value={startDate}
                disabled={tracing}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div>
              <label
                htmlFor="trace-end-date"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                End Date
              </label>
              <input
                id="trace-end-date"
                type="date"
                value={endDate}
                disabled={tracing}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>

            <div>
              <label
                htmlFor="min-value-input"
                className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Min Tx Value
              </label>
              <input
                id="min-value-input"
                type="number"
                min="0"
                step="any"
                value={minimumValue}
                disabled={tracing}
                onChange={(e) => setMinimumValue(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]"
              />
            </div>
          </div>

          {filterError && (
            <p className="mt-3 text-xs font-medium text-red-500">{filterError}</p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={tracing}
              className="inline-flex items-center gap-2 rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {tracing ? 'Tracing Funds...' : 'Trace Funds'}
            </button>

            <button
              type="button"
              onClick={handleResetFilters}
              disabled={tracing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          </div>
        </form>

        {/* Saved Investigation History Drawer */}
        {showHistoryPanel && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#263449] dark:bg-[#172033]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263449]">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Saved Fund Flow Investigations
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
                No saved fund flow traces found for your account yet.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {historyItems.map((item) => (
                  <div
                    key={item.traceId}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowHistoryPanel(false);
                        navigate(`/fund-flow/${item.traceId}`);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-mono font-semibold text-[#0284C7] dark:text-[#38BDF8]">
                        {shortenAddress(item.sourceWallet, 6, 4)}
                        {item.destinationWallet
                          ? ` → ${shortenAddress(item.destinationWallet, 6, 4)}`
                          : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {item.nodeCount} nodes · {item.edgeCount} edges · {item.pathCount} path(s)
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {formatDateTime(item.generatedAt)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTrace(item.traceId)}
                      title="Delete saved trace"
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

        {/* Loading / Error / Empty States */}
        {(loading || tracing) && <FundFlowTracingSkeleton />}

        {error && !loading && !tracing && (
          <ErrorState
            title="Fund Flow Trace Unavailable"
            message={error}
            onRetry={sourceWallet.trim() ? () => void executeTrace() : undefined}
          />
        )}

        {!loading && !tracing && !error && !traceResult && (
          <EmptyState
            icon={<Network className="h-5 w-5" />}
            title="Start a Multi-Hop Fund Flow Investigation"
            description="Enter a source wallet address (and optional destination wallet) above to retrieve real on-chain transfers, visualize multi-hop paths, analyze inflows/outflows, and detect unusual movement patterns."
          />
        )}

        {/* Main Trace Results */}
        {!loading && !tracing && !error && traceResult && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="space-y-6"
          >
            {/* 2. Investigation Summary Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-orange-200/80 bg-gradient-to-br from-orange-50/80 via-white to-white p-4 shadow-card dark:border-orange-500/25 dark:from-orange-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                <p className="text-xs font-semibold text-orange-700 dark:text-orange-300">
                  Traced Wallets &amp; Edges
                </p>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
                  {traceResult.nodes.length}{' '}
                  <span className="text-sm font-medium text-slate-500">
                    nodes / {traceResult.edges.length} edges
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Max Depth: {traceResult.filters.maxHops} hop(s)
                </p>
              </div>

              <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 via-white to-white p-4 shadow-card dark:border-blue-500/25 dark:from-blue-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-blue-700 dark:text-sky-300">
                    Connected Paths
                  </p>
                  <GitBranch className="h-4 w-4 text-blue-600 dark:text-sky-400" />
                </div>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
                  {traceResult.paths.length}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {traceResult.destinationWallet
                    ? `Target: ${shortenAddress(traceResult.destinationWallet)}`
                    : 'All reachable paths'}
                </p>
              </div>

              <div className="rounded-2xl border border-red-200/80 bg-gradient-to-br from-red-50/80 via-white to-white p-4 shadow-card dark:border-red-500/25 dark:from-red-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                    Unusual Patterns
                  </p>
                  <ShieldAlert className="h-4 w-4 text-red-500" />
                </div>
                <p className="mt-1.5 text-2xl font-extrabold text-slate-900 tabular-nums dark:text-white">
                  {traceResult.unusualMovements.findings.length}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Rule-based indicators
                </p>
              </div>

              <div className="rounded-2xl border border-cyan-200/80 bg-gradient-to-br from-cyan-50/80 via-white to-white p-4 shadow-card dark:border-cyan-500/25 dark:from-cyan-950/30 dark:via-[#131E34] dark:to-[#131E34]">
                <p className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                  Data Coverage &amp; Source
                </p>
                <p className="mt-1.5 text-lg font-extrabold capitalize text-slate-900 dark:text-white">
                  {traceResult.dataCoverage.provider}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {traceResult.dataCoverage.partialHistory
                    ? `Partial (${traceResult.dataCoverage.walletsQueriedCount} wallet(s) queried)`
                    : `Complete window (${traceResult.dataCoverage.confirmedTransactionsCount} confirmed txs)`}
                </p>
              </div>
            </div>

            {/* Data Coverage / Partial History Notice */}
            {(traceResult.dataCoverage.partialHistory ||
              traceResult.dataCoverage.failedTransactionsCount > 0 ||
              traceResult.dataCoverage.reasons.length > 0) && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
                  <span>
                    {traceResult.dataCoverage.partialHistory
                      ? 'Partial Trace & API Coverage Limitations'
                      : 'Data Coverage Notes'}
                  </span>
                </div>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[11px]">
                  {traceResult.dataCoverage.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                  {traceResult.dataCoverage.failedTransactionsCount > 0 && (
                    <li>
                      {traceResult.dataCoverage.failedTransactionsCount} failed/reverted transaction(s) were excluded from fund-flow paths and volume totals.
                    </li>
                  )}
                  {traceResult.dataCoverage.duplicatesSkipped > 0 && (
                    <li>
                      {traceResult.dataCoverage.duplicatesSkipped} duplicate transaction record(s) across overlapping wallets were deduplicated.
                    </li>
                  )}
                </ul>
              </div>
            )}

            {/* 3 & 8. Interactive Fund Flow Graph + Selected Wallet Details Panel */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
              <div className="xl:col-span-8">
                <FundFlowGraph
                  nodes={traceResult.nodes}
                  edges={traceResult.edges}
                  paths={traceResult.paths}
                  blockchain={traceResult.blockchain}
                  selectedNodeId={selectedNode?.id ?? null}
                  selectedEdgeId={selectedEdgeId}
                  highlightedPathId={highlightedPathId}
                  onSelectNode={(n) => setSelectedNodeId(n.id)}
                  onSelectEdge={(e) => {
                    setSelectedEdgeId(e.id);
                    setSelectedNodeId(e.source);
                  }}
                  onClearHighlight={() => {
                    setHighlightedPathId(null);
                    setSelectedEdgeId(null);
                  }}
                />
              </div>

              <div className="xl:col-span-4">
                <FundFlowWalletDetailsPanel
                  node={selectedNode}
                  selectedEdge={selectedEdge}
                  blockchain={traceResult.blockchain}
                  paths={traceResult.paths}
                  onSelectWalletByAddress={handleSelectWalletByAddress}
                  onHighlightPath={(pid) => {
                    setSelectedEdgeId(null);
                    setHighlightedPathId(pid);
                  }}
                  onPivotSourceWallet={handlePivotSourceWallet}
                />
              </div>
            </div>

            {/* 4. Incoming vs Outgoing Analysis */}
            <FundFlowIncomingOutgoingSection
              incomingSummary={traceResult.incomingSummary}
              outgoingSummary={traceResult.outgoingSummary}
              blockchain={traceResult.blockchain}
              onSelectWallet={handleSelectWalletByAddress}
            />

            {/* 5. Multi-Hop Paths */}
            <FundFlowMultiHopPathsSection
              paths={traceResult.paths}
              highlightedPathId={highlightedPathId}
              blockchain={traceResult.blockchain}
              onHighlightPath={(pid) => {
                setSelectedEdgeId(null);
                setHighlightedPathId(pid === highlightedPathId ? null : pid);
              }}
              onSelectWallet={handleSelectWalletByAddress}
            />

            {/* 6. Chronological Transaction Timeline */}
            <FundFlowTimelineSection
              timeline={traceResult.timeline}
              blockchain={traceResult.blockchain}
              selectedEdgeId={selectedEdgeId}
              onSelectTimelineEvent={handleSelectTimelineEvent}
              onSelectWallet={handleSelectWalletByAddress}
            />

            {/* 7. Unusual Fund Movement Detection */}
            <FundFlowUnusualMovementSection
              unusualMovements={traceResult.unusualMovements}
              blockchain={traceResult.blockchain}
              onSelectWallet={handleSelectWalletByAddress}
            />
          </motion.div>
        )}
      </div>
    </DashboardLayout>
  );
}
