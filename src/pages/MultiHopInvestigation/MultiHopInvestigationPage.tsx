import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  Briefcase,
  FileDown,
  GitBranch,
  History,
  Loader2,
  Route,
  SearchX,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { FundFlowTracingSkeleton } from '@/components/common/Skeleton';
import { InvestigationConfigPanel } from '@/components/multiHop/InvestigationConfigPanel';
import { PathDiscoverySummary } from '@/components/multiHop/PathDiscoverySummary';
import { MultiHopNetworkGraph } from '@/components/multiHop/MultiHopNetworkGraph';
import { DiscoveredPathsList } from '@/components/multiHop/DiscoveredPathsList';
import { PathComparisonTable } from '@/components/multiHop/PathComparisonTable';
import { SharedIntermediaryPanel } from '@/components/multiHop/SharedIntermediaryPanel';
import { PathTimeline } from '@/components/multiHop/PathTimeline';
import { PathEvidencePanel } from '@/components/multiHop/PathEvidencePanel';
import { WalletRiskContext } from '@/components/multiHop/WalletRiskContext';
import { useSettings } from '@/context/SettingsContext';
import { getAnalysisHistory } from '@/services/walletService';
import {
  compareMultiHopPaths,
  deleteMultiHopInvestigation,
  expandMultiHopWallet,
  getMultiHopById,
  getMultiHopHistory,
  linkMultiHopToCase,
  saveMultiHopInvestigation,
  searchMultiHopInvestigation,
} from '@/services/multiHopInvestigationService';
import { listInvestigationCases } from '@/services/investigationService';
import { downloadReportFile, generateReportPdf } from '@/services/reportCenterService';
import { AnalysisHistoryItem, BlockchainNetworkId } from '@/types/wallet';
import { InvestigationListItem } from '@/types/investigation';
import {
  MultiHopEdge,
  MultiHopHistoryItem,
  MultiHopInvestigationResult,
  MultiHopNode,
  PathComparisonResult,
  TimeRangePreset,
} from '@/types/multiHopInvestigation';
import { getNetworkMeta, validateWalletAddress } from '@/utils/validators';
import { shortenAddress } from '@/utils/formatters';

export function MultiHopInvestigationPage() {
  const { investigationId: routeId } = useParams<{ investigationId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, useDemoMode } = useSettings();

  // Configuration form state
  const [sourceWallet, setSourceWallet] = useState(searchParams.get('source') ?? '');
  const [destinationWallet, setDestinationWallet] = useState(searchParams.get('destination') ?? '');
  const [network, setNetwork] = useState<BlockchainNetworkId>(
    (searchParams.get('network') as BlockchainNetworkId) || settings.defaultChain || 'ethereum'
  );
  const [maxHops, setMaxHops] = useState<number>(3);
  const [timeRangePreset, setTimeRangePreset] = useState<TimeRangePreset>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [minimumValue, setMinimumValue] = useState('');
  const [chronologicalOnly, setChronologicalOnly] = useState(false);

  const [sourceError, setSourceError] = useState<string | undefined>();
  const [destError, setDestError] = useState<string | undefined>();
  const [filterError, setFilterError] = useState<string | undefined>();

  // Investigation state
  const [result, setResult] = useState<MultiHopInvestigationResult | null>(null);
  const [recentWallets, setRecentWallets] = useState<AnalysisHistoryItem[]>([]);
  const [historyItems, setHistoryItems] = useState<MultiHopHistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const [loadingSaved, setLoadingSaved] = useState(Boolean(routeId));
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Interactive graph / selection state
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [highlightedPathId, setHighlightedPathId] = useState<string | null>(null);
  const [comparedPathIds, setComparedPathIds] = useState<string[]>([]);
  const [comparison, setComparison] = useState<PathComparisonResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [highlightedIntermediary, setHighlightedIntermediary] = useState<string | null>(null);
  const [hopFilter, setHopFilter] = useState<number | 'all'>('all');

  // Expanded neighbor nodes state
  const [expandedNodes, setExpandedNodes] = useState<MultiHopNode[]>([]);
  const [expandedEdges, setExpandedEdges] = useState<MultiHopEdge[]>([]);
  const [expandingWallet, setExpandingWallet] = useState<string | null>(null);

  // Save / Case Link / PDF states
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [saveNotes, setSaveNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [showLinkCaseModal, setShowLinkCaseModal] = useState(false);
  const [availableCases, setAvailableCases] = useState<InvestigationListItem[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [linkingCase, setLinkingCase] = useState(false);

  const [generatingPdf, setGeneratingPdf] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const items = await getMultiHopHistory({ limit: 30 }, { useDemoMode });
      setHistoryItems(items);
    } catch {
      setHistoryItems([]);
    }
  }, [useDemoMode]);

  useEffect(() => {
    void loadHistory();
    getAnalysisHistory({ useDemoMode })
      .then((res) => setRecentWallets(res.slice(0, 12)))
      .catch(() => setRecentWallets([]));
  }, [loadHistory, useDemoMode]);

  const applyLoadedResult = useCallback((loaded: MultiHopInvestigationResult) => {
    setResult(loaded);
    setSourceWallet(loaded.sourceWallet);
    setDestinationWallet(loaded.destinationWallet);
    setNetwork(loaded.blockchain);
    setMaxHops(loaded.filters.maxHops || 3);
    setTimeRangePreset(loaded.filters.timeRangePreset || 'custom');
    setStartDate(loaded.filters.startDate ? loaded.filters.startDate.slice(0, 10) : '');
    setEndDate(loaded.filters.endDate ? loaded.filters.endDate.slice(0, 10) : '');
    setMinimumValue(loaded.filters.minimumValue > 0 ? String(loaded.filters.minimumValue) : '');
    setChronologicalOnly(Boolean(loaded.filters.chronologicalOnly));
    setSelectedNodeId(loaded.sourceWallet);
    setSelectedEdgeId(null);
    setHighlightedPathId(loaded.paths[0]?.pathId ?? null);
    setComparedPathIds([]);
    setComparison(null);
    setHighlightedIntermediary(null);
    setHopFilter('all');
    setExpandedNodes([]);
    setExpandedEdges([]);
    setSaveTitle(loaded.title || '');
    setSaveNotes(loaded.notes || '');
  }, []);

  // Load saved investigation when navigated to /multi-hop-investigation/:investigationId
  useEffect(() => {
    if (!routeId) return;
    let active = true;
    setLoadingSaved(true);
    setError(null);
    getMultiHopById(routeId, { useDemoMode })
      .then((loaded) => {
        if (!active) return;
        applyLoadedResult(loaded);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load saved investigation.');
      })
      .finally(() => {
        if (active) setLoadingSaved(false);
      });
    return () => {
      active = false;
    };
  }, [routeId, useDemoMode, applyLoadedResult]);

  const handleStart = useCallback(async () => {
    const srcTrimmed = sourceWallet.trim();
    const dstTrimmed = destinationWallet.trim();

    const srcCheck = validateWalletAddress(srcTrimmed, network);
    if (!srcCheck.valid) {
      setSourceError(srcCheck.error);
      return;
    }
    setSourceError(undefined);

    const dstCheck = validateWalletAddress(dstTrimmed, network);
    if (!dstCheck.valid) {
      setDestError(dstCheck.error);
      return;
    }
    if (srcTrimmed.toLowerCase() === dstTrimmed.toLowerCase()) {
      setDestError('Destination wallet must be different from source wallet.');
      return;
    }
    setDestError(undefined);

    const meta = getNetworkMeta(network);
    if (!meta.active) {
      setFilterError(
        `Unsupported live network: ${meta.name} does not have an active blockchain provider configured yet. Select Ethereum Mainnet.`
      );
      return;
    }

    if (timeRangePreset === 'custom' && startDate && endDate && startDate > endDate) {
      setFilterError('Start date cannot be after end date.');
      return;
    }

    const parsedMin = minimumValue.trim() !== '' ? Number(minimumValue) : 0;
    if (Number.isNaN(parsedMin) || parsedMin < 0) {
      setFilterError('Minimum transaction value must be a non-negative number.');
      return;
    }
    setFilterError(undefined);

    // Abort any prior request
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsRunning(true);
    setError(null);

    try {
      const data = await searchMultiHopInvestigation(
        {
          sourceWallet: srcTrimmed,
          destinationWallet: dstTrimmed,
          network,
          maxHops,
          filters: {
            timeRangePreset,
            startDate: timeRangePreset === 'custom' && startDate ? startDate : null,
            endDate: timeRangePreset === 'custom' && endDate ? endDate : null,
            minimumValue: parsedMin,
            chronologicalOnly,
          },
        },
        { useDemoMode, signal: controller.signal }
      );

      applyLoadedResult(data);
      await loadHistory();
      toast.success(
        data.paths.length > 0
          ? `Discovered ${data.paths.length} path(s) within ${maxHops} hop(s)`
          : 'Investigation complete — no paths found within selected depth'
      );
    } catch (err) {
      const e = err as { name?: string; code?: string; message?: string };
      if (e.name === 'CanceledError' || e.name === 'AbortError' || e.code === 'ERR_CANCELED') {
        toast.info('Multi-hop investigation cancelled.');
      } else {
        const msg = e.message || 'Multi-hop investigation failed.';
        setError(msg);
        toast.error(msg);
      }
    } finally {
      setIsRunning(false);
    }
  }, [
    sourceWallet,
    destinationWallet,
    network,
    maxHops,
    timeRangePreset,
    startDate,
    endDate,
    minimumValue,
    chronologicalOnly,
    useDemoMode,
    applyLoadedResult,
    loadHistory,
  ]);

  const handleCancel = () => {
    abortControllerRef.current?.abort();
    setIsRunning(false);
  };

  const handleClearFilters = () => {
    setTimeRangePreset('all');
    setStartDate('');
    setEndDate('');
    setMinimumValue('');
    setChronologicalOnly(false);
    setMaxHops(3);
    setFilterError(undefined);
  };

  const handleReset = () => {
    abortControllerRef.current?.abort();
    setSourceWallet('');
    setDestinationWallet('');
    setSourceError(undefined);
    setDestError(undefined);
    setFilterError(undefined);
    handleClearFilters();
    setResult(null);
    setError(null);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setHighlightedPathId(null);
    setComparedPathIds([]);
    setComparison(null);
    setHighlightedIntermediary(null);
    setExpandedNodes([]);
    setExpandedEdges([]);
    if (routeId) navigate('/multi-hop-investigation');
  };

  const handleToggleCompare = (pathId: string) => {
    setComparedPathIds((prev) =>
      prev.includes(pathId) ? prev.filter((id) => id !== pathId) : [...prev, pathId]
    );
  };

  const handleCompareNow = async () => {
    if (!result || comparedPathIds.length < 2) return;
    setComparing(true);
    try {
      const res = await compareMultiHopPaths(result.investigationId, comparedPathIds, {
        useDemoMode,
      });
      setComparison(res);
      toast.success(`Comparing ${res.comparedCount} paths`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to compare selected paths.');
    } finally {
      setComparing(false);
    }
  };

  const handleExpandWallet = async (address: string) => {
    if (!result) return;
    setExpandingWallet(address);
    try {
      const data = await expandMultiHopWallet(address, result.blockchain, { useDemoMode });
      setExpandedNodes((prev) => {
        const existing = new Set([...result.nodes.map((n) => n.id), ...prev.map((n) => n.id)]);
        return [...prev, ...data.nodes.filter((n) => !existing.has(n.id))];
      });
      setExpandedEdges((prev) => {
        const existing = new Set([...result.edges.map((e) => e.id), ...prev.map((e) => e.id)]);
        return [...prev, ...data.edges.filter((e) => !existing.has(e.id))];
      });
      toast.success(
        `Expanded ${shortenAddress(address)} (${data.nodes.length} connected wallet(s))`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to expand wallet connections.');
    } finally {
      setExpandingWallet(null);
    }
  };

  const handleSave = async () => {
    if (!result) return;
    if (!saveTitle.trim() || saveTitle.trim().length < 2) {
      toast.error('Please enter an investigation title (minimum 2 characters).');
      return;
    }
    setSaving(true);
    try {
      const updated = await saveMultiHopInvestigation(
        result.investigationId,
        { title: saveTitle.trim(), notes: saveNotes.trim() },
        { useDemoMode }
      );
      setResult(updated);
      setShowSaveModal(false);
      await loadHistory();
      toast.success('Investigation saved successfully.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save investigation.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenLinkCase = async () => {
    setShowLinkCaseModal(true);
    try {
      const data = await listInvestigationCases({ limit: 50 }, { useDemoMode });
      setAvailableCases(data.items || []);
      if (data.items?.length && !selectedCaseId) {
        setSelectedCaseId(data.items[0].caseId);
      }
    } catch {
      setAvailableCases([]);
    }
  };

  const handleLinkCase = async () => {
    if (!result || !selectedCaseId) return;
    setLinkingCase(true);
    try {
      const linked = await linkMultiHopToCase(
        result.investigationId,
        { caseId: selectedCaseId },
        { useDemoMode }
      );
      setResult((prev) =>
        prev
          ? {
              ...prev,
              linkedCaseIds: prev.linkedCaseIds.includes(linked.caseId)
                ? prev.linkedCaseIds
                : [...prev.linkedCaseIds, linked.caseId],
            }
          : prev
      );
      setShowLinkCaseModal(false);
      toast.success(`Linked to case ${linked.caseId}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to link investigation to case.');
    } finally {
      setLinkingCase(false);
    }
  };

  const handleGeneratePdf = async () => {
    if (!result) return;
    setGeneratingPdf(true);
    try {
      const report = await generateReportPdf(
        {
          reportType: 'fund_flow',
          sourceId: result.traceId,
          customTitle:
            result.title ||
            `Multi-Hop Investigation ${shortenAddress(result.sourceWallet)} → ${shortenAddress(result.destinationWallet)}`,
        },
        { useDemoMode }
      );
      await downloadReportFile(report.id, report.fileName, { useDemoMode });
      toast.success('PDF report generated via Report Center and downloaded.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to generate PDF via Report Center.'
      );
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleExportEvidenceJson = () => {
    if (!result) return;
    const activePath = result.paths.find((p) => p.pathId === highlightedPathId) ?? null;
    const payload = {
      investigationId: result.investigationId,
      title: result.title,
      network: result.blockchain,
      sourceWallet: result.sourceWallet,
      destinationWallet: result.destinationWallet,
      selectedPath: activePath ? activePath.pathId : 'ALL',
      exportedAt: new Date().toISOString(),
      evidenceReferences: activePath
        ? activePath.hops.flatMap((h) => h.transactions)
        : result.evidenceReferences,
      limitations: result.limitations,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `multi-hop-evidence-${result.investigationId.slice(-6)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteHistoryItem = async (id: string) => {
    try {
      await deleteMultiHopInvestigation(id, { useDemoMode });
      setHistoryItems((prev) => prev.filter((item) => item.investigationId !== id));
      if (result?.investigationId === id) {
        setResult(null);
      }
      toast.success('Investigation deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to delete investigation.');
    }
  };

  const combinedNodes = useMemo(
    () => (result ? [...result.nodes, ...expandedNodes] : []),
    [result, expandedNodes]
  );
  const combinedEdges = useMemo(
    () => (result ? [...result.edges, ...expandedEdges] : []),
    [result, expandedEdges]
  );

  const selectedNode = useMemo(
    () => combinedNodes.find((n) => n.id === selectedNodeId) ?? null,
    [combinedNodes, selectedNodeId]
  );
  const selectedEdge = useMemo(
    () => combinedEdges.find((e) => e.id === selectedEdgeId) ?? null,
    [combinedEdges, selectedEdgeId]
  );
  const highlightedPath = useMemo(
    () => result?.paths.find((p) => p.pathId === highlightedPathId) ?? null,
    [result, highlightedPathId]
  );

  return (
    <DashboardLayout
      title="Multi-Hop Transaction Investigation"
      subtitle="Trace, compare, and inspect transaction paths across 1–5 hops with verifiable evidence"
    >
      <div className="space-y-6">
        <ModuleHeader
          icon={Route}
          badge="Multi-Hop Engine"
          title="Advanced Multi-Hop Transaction Investigation"
          description="Discover multiple transaction paths between two wallets across 1–5 hops, detect shared intermediaries, compare metrics, and verify transaction-level evidence."
          accent="amber"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                className="wra-btn-secondary"
              >
                <History className="h-3.5 w-3.5" />
                History ({historyItems.length})
              </button>
              {result && (
                <>
                  <Link
                    to={`/ai-investigation-assistant?wallet=${encodeURIComponent(result.sourceWallet)}&chain=${result.blockchain}&source=multi_hop_investigation`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 shadow-sm transition hover:bg-amber-300"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Ask AI Assistant
                  </Link>
                  <Link
                    to={`/network-visualization/${encodeURIComponent(result.sourceWallet)}?chain=${result.blockchain}`}
                    className="wra-btn-secondary"
                  >
                    Network Graph
                  </Link>
                  <Link
                    to={`/intelligence-profile?address=${encodeURIComponent(result.sourceWallet)}&chain=${result.blockchain}&autorun=1`}
                    className="wra-btn-secondary"
                  >
                    Intelligence Profile
                  </Link>
                  {Array.isArray(result.linkedCaseIds) &&
                    result.linkedCaseIds.map((cId) => (
                      <Link
                        key={cId}
                        to={`/investigations/${encodeURIComponent(cId)}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                      >
                        <Briefcase className="h-3.5 w-3.5" />
                        Case {cId}
                      </Link>
                    ))}
                  <button
                    type="button"
                    onClick={() => setShowSaveModal(true)}
                    className="wra-btn-secondary"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    {result.saved ? 'Update Saved' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenLinkCase}
                    className="wra-btn-secondary"
                  >
                    <Briefcase className="h-3.5 w-3.5" />
                    Link Case
                  </button>
                  <button
                    type="button"
                    disabled={generatingPdf}
                    onClick={handleGeneratePdf}
                    className="wra-btn-primary"
                  >
                    {generatingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileDown className="h-3.5 w-3.5" />
                    )}
                    {generatingPdf ? 'Generating PDF…' : 'Export PDF'}
                  </button>
                </>
              )}
            </div>
          }
        />

        {/* History Drawer */}
        {showHistory && (
          <div className="wra-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Saved & Recent Multi-Hop Investigations
              </h3>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {historyItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No previous multi-hop investigations found for your account.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
                {historyItems.map((item) => (
                  <div
                    key={item.investigationId}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#263654] dark:bg-[#0D1526]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowHistory(false);
                        navigate(`/multi-hop-investigation/${item.investigationId}`);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {item.title ||
                          `${shortenAddress(item.sourceWallet)} → ${shortenAddress(item.destinationWallet || '')}`}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {item.totalPaths} path(s) • {item.sharedIntermediaryCount} shared •{' '}
                        {item.maxHops} hop(s)
                      </p>
                      {item.saved && (
                        <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          Saved
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistoryItem(item.investigationId)}
                      className="text-slate-400 hover:text-red-500"
                      title="Delete investigation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Section A: Investigation Configuration */}
        <InvestigationConfigPanel
          sourceWallet={sourceWallet}
          destinationWallet={destinationWallet}
          network={network}
          maxHops={maxHops}
          timeRangePreset={timeRangePreset}
          startDate={startDate}
          endDate={endDate}
          minimumValue={minimumValue}
          chronologicalOnly={chronologicalOnly}
          isRunning={isRunning}
          recentWallets={recentWallets}
          sourceError={sourceError}
          destError={destError}
          filterError={filterError}
          onSourceChange={setSourceWallet}
          onDestinationChange={setDestinationWallet}
          onNetworkChange={setNetwork}
          onMaxHopsChange={setMaxHops}
          onPresetChange={setTimeRangePreset}
          onStartDateChange={setStartDate}
          onEndDateChange={setEndDate}
          onMinimumValueChange={setMinimumValue}
          onChronologicalOnlyChange={setChronologicalOnly}
          onStart={handleStart}
          onCancel={handleCancel}
          onClearFilters={handleClearFilters}
          onReset={handleReset}
        />

        {/* Progress / Skeleton Loading */}
        {(loadingSaved || isRunning) && (
          <div className="space-y-4">
            {isRunning && (
              <div className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
                <span>
                  Running bounded multi-hop graph traversal (up to {maxHops} hop
                  {maxHops > 1 ? 's' : ''}) against real blockchain records…
                </span>
              </div>
            )}
            <FundFlowTracingSkeleton />
          </div>
        )}

        {/* Error state */}
        {!loadingSaved && !isRunning && error && (
          <ErrorState
            title="Multi-Hop Investigation Failed"
            message={error}
            onRetry={handleStart}
          />
        )}

        {/* Initial empty state */}
        {!loadingSaved && !isRunning && !error && !result && (
          <EmptyState
            icon={<GitBranch className="h-5 w-5" />}
            title="Configure a Multi-Hop Investigation"
            description="Enter a source wallet and destination wallet on Ethereum Mainnet, choose a search depth of 1–5 hops, and click Start Investigation to discover and compare transaction paths."
          />
        )}

        {/* Results Sections B–E */}
        {!loadingSaved && !isRunning && result && (
          <div className="space-y-6">
            {/* Section B: Investigation Summary */}
            <PathDiscoverySummary
              summary={result.summary}
              dataCoverage={result.dataCoverage}
              performanceWarnings={result.performanceWarnings || []}
              elapsedMs={result.graphMetrics?.elapsedMs}
            />

            {/* No Path Found Banner */}
            {result.paths.length === 0 && (
              <div className="wra-card flex flex-col items-center p-8 text-center">
                <SearchX className="h-10 w-10 text-slate-400" />
                <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                  No transaction path was found within the selected hop depth and available
                  transaction data.
                </h3>
                <p className="mt-1.5 max-w-xl text-xs text-slate-500 dark:text-slate-400">
                  This does not prove that no connection exists anywhere on the blockchain. Consider
                  expanding the hop depth, widening the UTC date range, or lowering the minimum
                  value filter.
                </p>
              </div>
            )}

            {/* Section C: Interactive Network Visualization */}
            <MultiHopNetworkGraph
              nodes={combinedNodes}
              edges={combinedEdges}
              paths={result.paths}
              selectedNodeId={selectedNodeId}
              selectedEdgeId={selectedEdgeId}
              highlightedPathId={highlightedPathId}
              comparedPathIds={comparedPathIds}
              highlightedIntermediary={highlightedIntermediary}
              hopFilter={hopFilter}
              expandingWallet={expandingWallet}
              onSelectNode={(n) => {
                setSelectedNodeId(n.id);
                setSelectedEdgeId(null);
              }}
              onSelectEdge={(e) => {
                setSelectedEdgeId(e.id);
                setSelectedNodeId(null);
              }}
              onHopFilterChange={setHopFilter}
              onExpandWallet={handleExpandWallet}
              onCollapseExpanded={() => {
                setExpandedNodes([]);
                setExpandedEdges([]);
              }}
              hasExpandedNodes={expandedNodes.length > 0}
            />

            {/* Section D: Path Comparison Panel */}
            {result.paths.length > 0 && (
              <section className="space-y-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  D. Path Discovery, Shared Intermediaries & Comparison
                </h2>

                <DiscoveredPathsList
                  paths={result.paths}
                  highlightedPathId={highlightedPathId}
                  comparedPathIds={comparedPathIds}
                  onHighlightPath={(id) => {
                    setHighlightedPathId(id);
                    setSelectedEdgeId(null);
                  }}
                  onToggleCompare={handleToggleCompare}
                  onCompareNow={handleCompareNow}
                  comparing={comparing}
                />

                <PathComparisonTable comparison={comparison} />

                <SharedIntermediaryPanel
                  intermediaries={result.sharedIntermediaries}
                  highlightedIntermediary={highlightedIntermediary}
                  onHighlightIntermediary={setHighlightedIntermediary}
                />

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <PathTimeline path={highlightedPath} />
                  <WalletRiskContext path={highlightedPath} />
                </div>
              </section>
            )}

            {/* Section E: Evidence & Details */}
            <PathEvidencePanel
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              selectedPath={highlightedPath}
              dataCoverage={result.dataCoverage}
              limitations={result.limitations}
              onExportEvidence={handleExportEvidenceJson}
            />
          </div>
        )}
      </div>

      {/* Save Investigation Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="wra-card w-full max-w-md p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Save Multi-Hop Investigation
              </h3>
              <button type="button" onClick={() => setShowSaveModal(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Investigation Title
                </label>
                <input
                  type="text"
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  placeholder="e.g. Treasury to Exchange 3-Hop Trace"
                  className="wra-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Notes
                </label>
                <textarea
                  rows={4}
                  value={saveNotes}
                  onChange={(e) => setSaveNotes(e.target.value)}
                  placeholder="Document observations, open questions, and evidence references..."
                  className="wra-input"
                />
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowSaveModal(false)} className="wra-btn-secondary">
                Cancel
              </button>
              <button type="button" disabled={saving} onClick={handleSave} className="wra-btn-primary">
                {saving ? 'Saving…' : 'Save Investigation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Link to Case Modal */}
      {showLinkCaseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="wra-card w-full max-w-md p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Link to Investigation Case
              </h3>
              <button type="button" onClick={() => setShowLinkCaseModal(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {availableCases.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No investigation cases found. Create a case in Investigation Cases first.
                </p>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Select Case
                  </label>
                  <select
                    value={selectedCaseId}
                    onChange={(e) => setSelectedCaseId(e.target.value)}
                    className="wra-select w-full"
                  >
                    {availableCases.map((c) => (
                      <option key={c.caseId} value={c.caseId}>
                        {c.caseId} — {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowLinkCaseModal(false)} className="wra-btn-secondary">
                Cancel
              </button>
              <button
                type="button"
                disabled={linkingCase || !selectedCaseId || availableCases.length === 0}
                onClick={handleLinkCase}
                className="wra-btn-primary"
              >
                {linkingCase ? 'Linking…' : 'Link Investigation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
