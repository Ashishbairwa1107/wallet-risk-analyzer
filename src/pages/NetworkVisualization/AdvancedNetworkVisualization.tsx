import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  Info,
  Loader2,
  Network,
  Search,
  Shapes,
  ShieldAlert,
  Users,
  Waypoints,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ModuleHeader } from '@/components/common/ModuleHeader';
import { SkeletonGraph } from '@/components/common/SkeletonGraph';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { AddToWatchlistModal } from '@/components/watchlist/AddToWatchlistModal';
import { NetworkControlPanel } from '@/components/networkVisualization/NetworkControlPanel';
import { GraphToolbar } from '@/components/networkVisualization/GraphToolbar';
import { MultiNodeSelection } from '@/components/networkVisualization/MultiNodeSelection';
import { NetworkGraph, NetworkGraphHandle } from '@/components/networkVisualization/NetworkGraph';
import { WalletDetailsPanel } from '@/components/networkVisualization/WalletDetailsPanel';
import { WalletNodeLegend } from '@/components/networkVisualization/WalletNode';
import { useSettings } from '@/context/SettingsContext';
import { useWatchlist } from '@/context/WatchlistContext';
import { AnalysisHistoryItem, BlockchainNetworkId } from '@/types/wallet';
import { InvestigationListItem } from '@/types/investigation';
import {
  ClusterAlgorithm,
  ClusterRiskFilter,
  GraphLayoutMode,
  NetworkCluster,
  NetworkFilterState,
  NetworkVizEdge,
  NetworkVizMetadata,
  NetworkVizNode,
  WalletDetailsData,
} from '@/types/networkVisualization';
import {
  computeCommonCounterparties,
  detectNetworkClusters,
  expandWalletConnections,
  exportNetworkAsJson,
  exportRelationshipsAsCsv,
  fetchInitialNetwork,
  fetchWalletDetails,
} from '@/services/networkVisualizationService';
import { getAnalysisHistory } from '@/services/walletService';
import {
  addCaseNote,
  addWalletToCase,
  listInvestigationCases,
} from '@/services/investigationService';
import { validateWalletAddress } from '@/utils/validators';
import { shortenAddress } from '@/utils/formatters';

const DEFAULT_FILTERS: NetworkFilterState = {
  riskCategories: ['Low', 'Medium', 'High', 'Critical', 'Unknown'],
  minTxCount: 1,
  direction: 'all',
  startDate: '',
  endDate: '',
  clusterId: '',
  clusterRiskFilter: 'All',
  showLabels: true,
  showEdgeLabels: false,
  showClusterBoundaries: true,
  highlightSelectedConnections: true,
};

export function AdvancedNetworkVisualization() {
  const { address: paramAddress } = useParams<{ address?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, useDemoMode } = useSettings();
  const { addWallet, isWatched } = useWatchlist();
  const graphRef = useRef<NetworkGraphHandle | null>(null);

  const initialQueryAddr = paramAddress || searchParams.get('address') || '';
  const initialChain =
    (searchParams.get('blockchain') as BlockchainNetworkId) || settings.defaultChain || 'ethereum';

  // Loader state
  const [walletInput, setWalletInput] = useState(initialQueryAddr);
  const [blockchain, setBlockchain] = useState<BlockchainNetworkId>(initialChain);
  const [inputError, setInputError] = useState<string | null>(null);
  const [recentWallets, setRecentWallets] = useState<AnalysisHistoryItem[]>([]);

  // Graph data (underlying data preserved across collapse operations!)
  const [rootWallet, setRootWallet] = useState('');
  const [allNodes, setAllNodes] = useState<NetworkVizNode[]>([]);
  const [allEdges, setAllEdges] = useState<NetworkVizEdge[]>([]);
  const [clusters, setClusters] = useState<NetworkCluster[]>([]);
  const [metadata, setMetadata] = useState<NetworkVizMetadata | null>(null);
  const [collapsedParents, setCollapsedParents] = useState<Set<string>>(new Set());

  // UI/loading state
  const [depth, setDepth] = useState<number>(2);
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>('cose');
  const [clusterAlgorithm, setClusterAlgorithm] = useState<ClusterAlgorithm>('label-propagation');
  const [filters, setFilters] = useState<NetworkFilterState>(DEFAULT_FILTERS);
  const [loading, setLoading] = useState(false);
  const [expanding, setExpanding] = useState(false);
  const [detectingClusters, setDetectingClusters] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Selection state
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [highlightBetweenOnly, setHighlightBetweenOnly] = useState(false);
  const [showCommonPanel, setShowCommonPanel] = useState(false);

  // Details panel state
  const [walletDetails, setWalletDetails] = useState<WalletDetailsData | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  // Debounced in-graph search
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchQuery.trim().toLowerCase()), 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Modals: Watchlist & Add to Investigation Case
  const [watchlistModalAddr, setWatchlistModalAddr] = useState<string | null>(null);
  const [caseModalOpen, setCaseModalOpen] = useState(false);
  const [caseModalWallets, setCaseModalWallets] = useState<string[]>([]);
  const [availableCases, setAvailableCases] = useState<InvestigationListItem[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [caseNote, setCaseNote] = useState('');
  const [savingToCase, setSavingToCase] = useState(false);

  // Load recent wallet analyses for quick-launch selector
  useEffect(() => {
    let active = true;
    if (useDemoMode) {
      setRecentWallets([]);
      return;
    }
    getAnalysisHistory({ useDemoMode: false })
      .then((items) => {
        if (!active) return;
        const seen = new Set<string>();
        const unique = items.filter((item) => {
          const key = `${item.walletAddress.toLowerCase()}-${item.chain}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setRecentWallets(unique.slice(0, 12));
      })
      .catch(() => {
        // Silent fallback when history isn't accessible yet
      });
    return () => {
      active = false;
    };
  }, [useDemoMode]);

  const loadNetwork = useCallback(
    async (address: string, targetChain: BlockchainNetworkId, targetDepth: number) => {
      const check = validateWalletAddress(address, targetChain);
      if (!check.valid) {
        setInputError(check.error || 'Please enter a valid wallet address.');
        return;
      }
      setInputError(null);
      setLoadError(null);
      setLoading(true);
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setSelectedIds([]);
      setSelectedClusterId(null);
      setHighlightBetweenOnly(false);
      setShowCommonPanel(false);
      setCollapsedParents(new Set());
      setWalletDetails(null);

      try {
        const normalized = address.trim().toLowerCase();
        const res = await fetchInitialNetwork(
          normalized,
          {
            blockchain: targetChain,
            depth: targetDepth,
            includeClusters: true,
            algorithm: clusterAlgorithm,
          },
          { useDemoMode }
        );
        setRootWallet(res.rootWallet);
        setAllNodes(res.nodes || []);
        setAllEdges(res.edges || []);
        setClusters(res.clusters || []);
        setMetadata(res.metadata || null);
        if (res.nodes && res.nodes.length > 0) {
          setSelectedNodeId(res.rootWallet);
          setSelectedIds([res.rootWallet]);
        }
        if (res.metadata?.notice) {
          toast.info(res.metadata.notice);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load wallet network.';
        setLoadError(msg);
        setAllNodes([]);
        setAllEdges([]);
        setClusters([]);
        setMetadata(null);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [clusterAlgorithm, useDemoMode]
  );

  // Auto-load when navigated with an address param/query
  useEffect(() => {
    if (initialQueryAddr) {
      loadNetwork(initialQueryAddr, initialChain, depth);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQueryAddr, initialChain]);

  // Fetch wallet details when a single node is selected
  useEffect(() => {
    if (!selectedNodeId || !rootWallet) {
      setWalletDetails(null);
      return;
    }
    let active = true;
    setDetailsLoading(true);
    fetchWalletDetails(selectedNodeId, blockchain, { useDemoMode })
      .then((res) => {
        if (active) setWalletDetails(res.wallet);
      })
      .catch(() => {
        if (active) setWalletDetails(null);
      })
      .finally(() => {
        if (active) setDetailsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedNodeId, blockchain, rootWallet, useDemoMode]);

  // Expand a specific node dynamically (or restore if previously collapsed!)
  const handleExpandNode = useCallback(
    async (address: string) => {
      const targetAddr = address.toLowerCase();
      if (collapsedParents.has(targetAddr)) {
        const next = new Set(collapsedParents);
        next.delete(targetAddr);
        setCollapsedParents(next);
        toast.success(`Restored connections for ${shortenAddress(targetAddr)}`);
        return;
      }

      setExpanding(true);
      try {
        const res = await expandWalletConnections(
          targetAddr,
          {
            blockchain,
            depth: 1,
            limit: 30,
            edgeLimit: 90,
            excludeNodes: allNodes.map((n) => n.id),
          },
          { useDemoMode }
        );

        const existingNodeIds = new Set(allNodes.map((n) => n.id));
        const existingEdgeIds = new Set(allEdges.map((e) => e.id));

        const addedNodes = (res.nodes || [])
          .filter((n) => !existingNodeIds.has(n.id))
          .map((n) => ({ ...n, expandedFrom: targetAddr }));
        const addedEdges = (res.edges || [])
          .filter((e) => !existingEdgeIds.has(e.id))
          .map((e) => ({ ...e, isNew: true }));

        if (addedNodes.length === 0 && addedEdges.length === 0) {
          toast.info(`No additional connections found for ${shortenAddress(targetAddr)}.`);
          return;
        }

        const mergedNodes = [...allNodes, ...addedNodes];
        const mergedEdges = [
          ...allEdges.map((e) => (e.isNew ? { ...e, isNew: false } : e)),
          ...addedEdges,
        ];
        setAllNodes(mergedNodes);
        setAllEdges(mergedEdges);
        toast.success(
          `Expanded ${shortenAddress(targetAddr)}: +${addedNodes.length} wallets, +${addedEdges.length} links`
        );

        // Refresh clusters silently on updated graph
        detectNetworkClusters(mergedNodes, mergedEdges, clusterAlgorithm, { useDemoMode })
          .then((cRes) => setClusters(cRes.clusters || []))
          .catch(() => {});
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to expand wallet connections.');
      } finally {
        setExpanding(false);
      }
    },
    [allEdges, allNodes, blockchain, clusterAlgorithm, collapsedParents, useDemoMode]
  );

  // Collapse hides child connections without deleting underlying graph data
  const handleCollapseNode = useCallback(
    (address: string) => {
      const targetAddr = address.toLowerCase();
      setCollapsedParents((prev) => {
        const next = new Set(prev);
        next.add(targetAddr);
        return next;
      });
      toast.info(`Collapsed expanded connections under ${shortenAddress(targetAddr)}`);
    },
    []
  );

  const canCollapseNode = useCallback(
    (nodeId: string) => {
      const id = nodeId.toLowerCase();
      if (collapsedParents.has(id)) return false;
      return allNodes.some((n) => n.expandedFrom === id);
    },
    [allNodes, collapsedParents]
  );

  const handleExpandAll = useCallback(async () => {
    if (!rootWallet) return;
    const nextDepth = Math.min(depth + 1, 5);
    setDepth(nextDepth);
    await loadNetwork(rootWallet, blockchain, nextDepth);
  }, [blockchain, depth, loadNetwork, rootWallet]);

  const handleCollapseAll = useCallback(() => {
    if (!rootWallet) return;
    setDepth(1);
    loadNetwork(rootWallet, blockchain, 1);
  }, [blockchain, loadNetwork, rootWallet]);

  const handleChangeDepth = useCallback(
    (newDepth: number) => {
      setDepth(newDepth);
      if (rootWallet) {
        loadNetwork(rootWallet, blockchain, newDepth);
      }
    },
    [blockchain, loadNetwork, rootWallet]
  );

  const handleRedetectClusters = useCallback(
    async (overrideAlgo?: ClusterAlgorithm) => {
      const algo = overrideAlgo || clusterAlgorithm;
      if (allNodes.length < 2) {
        setClusters([]);
        return;
      }
      setDetectingClusters(true);
      try {
        const res = await detectNetworkClusters(allNodes, allEdges, algo, { useDemoMode });
        setClusters(res.clusters || []);
        toast.success(`Detected ${res.clusters.length} relationship cluster(s)`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Cluster detection failed.');
      } finally {
        setDetectingClusters(false);
      }
    },
    [allEdges, allNodes, clusterAlgorithm, useDemoMode]
  );

  // Compute hidden node IDs from collapsed parents
  const hiddenByCollapse = useMemo(() => {
    const hidden = new Set<string>();
    if (collapsedParents.size === 0) return hidden;
    for (const n of allNodes) {
      if (n.expandedFrom && collapsedParents.has(n.expandedFrom)) {
        hidden.add(n.id);
      }
    }
    return hidden;
  }, [allNodes, collapsedParents]);

  // Apply active filters (memoized for performance)
  const { visibleNodes, visibleEdges, searchMatchIds } = useMemo(() => {
    const riskSet = new Set(filters.riskCategories);
    const startMs = filters.startDate ? Date.parse(filters.startDate) : null;
    const endMs = filters.endDate
      ? Date.parse(filters.endDate) + 24 * 60 * 60 * 1000 - 1
      : null;

    const clusterMemberSet = filters.clusterId
      ? new Set(clusters.find((c) => c.id === filters.clusterId)?.nodeIds || [])
      : null;

    const nodesFiltered = allNodes.filter((n) => {
      if (hiddenByCollapse.has(n.id)) return false;
      if (clusterMemberSet && !clusterMemberSet.has(n.id)) return false;
      if (n.isRoot) return true;
      return riskSet.has(n.riskCategory);
    });

    const nodeIdSet = new Set(nodesFiltered.map((n) => n.id));

    const edgesFiltered = allEdges.filter((e) => {
      if (!nodeIdSet.has(e.source) || !nodeIdSet.has(e.target)) return false;
      if (e.transactionCount < filters.minTxCount) return false;
      if (filters.direction === 'incoming' && e.target !== rootWallet) return false;
      if (filters.direction === 'outgoing' && e.source !== rootWallet) return false;
      if (startMs !== null || endMs !== null) {
        const tsList =
          e.txTimestamps && e.txTimestamps.length > 0
            ? e.txTimestamps
            : [e.firstInteractionAt, e.lastInteractionAt].filter(Boolean) as string[];
        if (tsList.length === 0) return false;
        const matched = tsList.some((ts) => {
          const ms = Date.parse(ts);
          if (Number.isNaN(ms)) return false;
          if (startMs !== null && ms < startMs) return false;
          if (endMs !== null && ms > endMs) return false;
          return true;
        });
        if (!matched) return false;
      }
      return true;
    });

    const matches = debouncedSearch
      ? nodesFiltered
          .filter(
            (n) =>
              n.address.toLowerCase().includes(debouncedSearch) ||
              n.label.toLowerCase().includes(debouncedSearch)
          )
          .map((n) => n.id)
      : [];

    return {
      visibleNodes: nodesFiltered,
      visibleEdges: edgesFiltered,
      searchMatchIds: matches,
    };
  }, [allNodes, allEdges, clusters, debouncedSearch, filters, hiddenByCollapse, rootWallet]);

  const commonCounterparties = useMemo(
    () => computeCommonCounterparties(selectedIds, visibleNodes, visibleEdges),
    [selectedIds, visibleEdges, visibleNodes]
  );

  const selectedNode = useMemo(
    () => visibleNodes.find((n) => n.id === selectedNodeId) || null,
    [selectedNodeId, visibleNodes]
  );
  const selectedEdge = useMemo(
    () => visibleEdges.find((e) => e.id === selectedEdgeId) || null,
    [selectedEdgeId, visibleEdges]
  );
  const selectedCluster = useMemo(
    () => clusters.find((c) => c.id === selectedClusterId) || null,
    [clusters, selectedClusterId]
  );

  const highRiskCount = useMemo(
    () => visibleNodes.filter((n) => n.riskCategory === 'High' || n.riskCategory === 'Critical').length,
    [visibleNodes]
  );

  // Actions
  const handleSubmitWallet = (e: React.FormEvent) => {
    e.preventDefault();
    loadNetwork(walletInput, blockchain, depth);
  };

  const handleCompareSelected = () => {
    if (selectedIds.length < 2 || selectedIds.length > 4) {
      toast.error('Select between 2 and 4 wallets to open Wallet Comparison.');
      return;
    }
    navigate('/wallet-comparison', {
      state: {
        wallets: selectedIds.map((address) => ({ address, network: blockchain })),
      },
    });
  };

  const handleBulkAddToWatchlist = async () => {
    if (selectedIds.length === 0) return;
    let added = 0;
    let skipped = 0;
    for (const addr of selectedIds) {
      if (isWatched(addr, blockchain)) {
        skipped += 1;
        continue;
      }
      try {
        await addWallet({
          walletAddress: addr,
          blockchain,
          label: `Network Node ${shortenAddress(addr)}`,
          notes: `Added from Advanced Network Visualization (root: ${rootWallet}).`,
        });
        added += 1;
      } catch {
        skipped += 1;
      }
    }
    if (added > 0) {
      toast.success(`Added ${added} wallet(s) to watchlist${skipped ? ` (${skipped} skipped)` : ''}.`);
    } else {
      toast.info('Selected wallet(s) are already in your watchlist.');
    }
  };

  const openCaseModal = async (wallets: string[]) => {
    setCaseModalWallets(wallets);
    setCaseNote(
      `Wallets added from Advanced Network Visualization (root: ${rootWallet}, network: ${blockchain}, depth: ${depth}). Relationship presence does not prove common ownership.`
    );
    setCaseModalOpen(true);
    try {
      const res = await listInvestigationCases({ limit: 50 }, { useDemoMode });
      setAvailableCases(res.items || []);
      if (res.items && res.items.length > 0) {
        setSelectedCaseId(res.items[0].id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to load investigation cases.');
    }
  };

  const handleSaveToCase = async () => {
    if (!selectedCaseId) {
      toast.error('Please select an investigation case.');
      return;
    }
    setSavingToCase(true);
    try {
      let added = 0;
      for (const addr of caseModalWallets) {
        try {
          await addWalletToCase(
            selectedCaseId,
            {
              walletAddress: addr,
              blockchain,
              investigationLabel: addr === rootWallet ? 'Primary Wallet' : 'Connected Wallet',
              description: `Added via Advanced Network Visualization`,
            },
            { useDemoMode }
          );
          added += 1;
        } catch (walletErr) {
          const isDuplicate =
            walletErr &&
            typeof walletErr === 'object' &&
            'status' in walletErr &&
            (walletErr as { status?: number }).status === 409;
          if (!isDuplicate) {
            throw walletErr;
          }
        }
      }
      if (caseNote.trim()) {
        await addCaseNote(
          selectedCaseId,
          { content: caseNote.trim(), category: 'Relationship Findings' },
          { useDemoMode }
        );
      }
      toast.success(`Saved ${added} wallet(s) and findings note to investigation case.`);
      setCaseModalOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save to investigation case.');
    } finally {
      setSavingToCase(false);
    }
  };

  const handleExportPng = () => {
    const dataUrl = graphRef.current?.exportPng();
    if (!dataUrl) {
      toast.error('No graph rendered to export.');
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `network-graph-${(rootWallet || 'wallet').slice(0, 10)}.png`;
    a.click();
    toast.success('Graph exported as PNG');
  };

  return (
    <DashboardLayout
      title="Advanced Network Visualization"
      subtitle="Interactive multi-hop wallet exploration, cluster detection & relationship analysis"
    >
      <div className="space-y-4">
        <ModuleHeader
          icon={Network}
          badge="Graph Investigation"
          title="Advanced Network Visualization"
          description="Explore real blockchain wallet relationships, dynamically expand counterparties, multi-select nodes, and inspect neutral relationship clusters."
          accent="amber"
        />

        {/* Wallet Loader Bar */}
        <form
          onSubmit={handleSubmitWallet}
          className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]"
        >
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Root Wallet Address
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={walletInput}
                  onChange={(e) => {
                    setWalletInput(e.target.value);
                    if (inputError) setInputError(null);
                  }}
                  placeholder="Enter 0x wallet address from your analyzed records..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 font-mono text-xs text-slate-900 outline-none focus:border-amber-400 focus:bg-white dark:border-[#263654] dark:bg-[#0D1526] dark:text-white"
                />
              </div>
              {inputError && <p className="mt-1 text-xs text-red-600">{inputError}</p>}
            </div>

            <div className="lg:col-span-3">
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Blockchain Network
              </label>
              <BlockchainSelector
                value={blockchain}
                onChange={(next) => setBlockchain(next)}
              />
            </div>

            <div className="flex items-end lg:col-span-3">
              <button
                type="submit"
                disabled={loading || !walletInput.trim()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm transition hover:from-amber-500 hover:to-yellow-500 disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading Graph...
                  </>
                ) : (
                  <>
                    <Network className="h-4 w-4" />
                    Load Wallet Network
                  </>
                )}
              </button>
            </div>
          </div>

          {recentWallets.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-[#1E2D47]">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Recent Analyzed:
              </span>
              {recentWallets.slice(0, 6).map((item) => (
                <button
                  key={`${item.walletAddress}-${item.chain}`}
                  type="button"
                  onClick={() => {
                    setWalletInput(item.walletAddress);
                    setBlockchain(item.chain);
                    loadNetwork(item.walletAddress, item.chain, depth);
                  }}
                  className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 transition hover:border-amber-400 hover:bg-amber-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300"
                >
                  {shortenAddress(item.walletAddress, 6, 4)} · {item.riskCategory}
                </button>
              ))}
            </div>
          )}
        </form>

        {/* Demo Mode / Config Notice */}
        {useDemoMode && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">API Mode Required for Real Network Visualization</p>
                <p className="mt-0.5 leading-relaxed">
                  To avoid displaying static or fabricated graphs, Advanced Network Visualization
                  loads exclusively from your authenticated backend&apos;s stored blockchain
                  analyses, transactions, relationship analyses, and fund flow traces. Disable Demo
                  Mode in Settings to explore live data.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Colourful Statistic Cards */}
        {rootWallet && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-blue-200/80 bg-gradient-to-br from-blue-50 to-white p-3.5 shadow-sm dark:border-blue-500/25 dark:from-blue-950/35 dark:to-[#131E34]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-300">
                  Wallets Loaded
                </span>
                <Users className="h-4 w-4 text-blue-600 dark:text-sky-400" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
                {visibleNodes.length}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50 to-white p-3.5 shadow-sm dark:border-amber-500/25 dark:from-amber-950/35 dark:to-[#131E34]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Relationships
                </span>
                <Waypoints className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
                {visibleEdges.length}
              </p>
            </div>
            <div className="rounded-2xl border border-purple-200/80 bg-gradient-to-br from-purple-50 to-white p-3.5 shadow-sm dark:border-purple-500/25 dark:from-purple-950/35 dark:to-[#131E34]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                  Clusters
                </span>
                <Shapes className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
                {clusters.length}
              </p>
            </div>
            <div className="rounded-2xl border border-red-200/80 bg-gradient-to-br from-red-50 to-white p-3.5 shadow-sm dark:border-red-500/25 dark:from-red-950/35 dark:to-[#131E34]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-red-700 dark:text-red-300">
                  High / Critical Risk
                </span>
                <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400" />
              </div>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
                {highRiskCount}
              </p>
            </div>
          </div>
        )}

        {/* Warnings */}
        {(metadata?.largeGraphWarning || metadata?.truncated) && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/25 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              {metadata.truncated
                ? 'Graph traversal reached configured node/edge limits for browser responsiveness. Use filters or expand individual wallets selectively.'
                : 'Large graph loaded. Consider toggling off edge labels or filtering by risk/minimum transactions for smoother panning.'}
            </span>
          </div>
        )}

        {/* Main Three-Column Workspace */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* A. Left Control Panel */}
          <div className="xl:col-span-3">
            <NetworkControlPanel
              searchQuery={searchQuery}
              searchMatchCount={searchMatchIds.length}
              depth={depth}
              loading={loading}
              expanding={expanding}
              selectedNodeId={selectedNodeId}
              canCollapseSelected={selectedNodeId ? canCollapseNode(selectedNodeId) : false}
              filters={filters}
              clusters={clusters}
              selectedClusterId={selectedClusterId}
              clusterAlgorithm={clusterAlgorithm}
              detectingClusters={detectingClusters}
              onSearchChange={setSearchQuery}
              onFocusSearchMatch={() => {
                if (searchMatchIds.length > 0) {
                  setSelectedNodeId(searchMatchIds[0]);
                  setSelectedIds([searchMatchIds[0]]);
                  graphRef.current?.focusNode(searchMatchIds[0]);
                }
              }}
              onChangeDepth={handleChangeDepth}
              onExpandSelected={() => selectedNodeId && handleExpandNode(selectedNodeId)}
              onCollapseSelected={() => selectedNodeId && handleCollapseNode(selectedNodeId)}
              onExpandAll={handleExpandAll}
              onCollapseAll={handleCollapseAll}
              onChangeFilters={setFilters}
              onResetFilters={() => {
                setFilters(DEFAULT_FILTERS);
                setSelectedClusterId(null);
              }}
              onSelectCluster={(cid) => {
                setSelectedClusterId(cid);
                if (cid) {
                  setSelectedNodeId(null);
                  setSelectedEdgeId(null);
                }
              }}
              onChangeClusterRiskFilter={(filter: ClusterRiskFilter) =>
                setFilters((prev) => ({ ...prev, clusterRiskFilter: filter }))
              }
              onChangeClusterAlgorithm={(algo) => {
                setClusterAlgorithm(algo);
                if (allNodes.length >= 2) handleRedetectClusters(algo);
              }}
              onRedetectClusters={() => handleRedetectClusters()}
              onToggleBoundaries={() =>
                setFilters((prev) => ({
                  ...prev,
                  showClusterBoundaries: !prev.showClusterBoundaries,
                }))
              }
            />
          </div>

          {/* B. Central Network Graph */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34] xl:col-span-6">
            <GraphToolbar
              layoutMode={layoutMode}
              showLabels={filters.showLabels}
              showEdgeLabels={filters.showEdgeLabels}
              showClusterBoundaries={filters.showClusterBoundaries}
              highlightSelectedConnections={filters.highlightSelectedConnections}
              visibleNodeCount={visibleNodes.length}
              visibleEdgeCount={visibleEdges.length}
              onZoomIn={() => graphRef.current?.zoomIn()}
              onZoomOut={() => graphRef.current?.zoomOut()}
              onFit={() => graphRef.current?.fit()}
              onResetLayout={() => graphRef.current?.resetLayout()}
              onChangeLayout={setLayoutMode}
              onToggleLabels={() =>
                setFilters((prev) => ({ ...prev, showLabels: !prev.showLabels }))
              }
              onToggleEdgeLabels={() =>
                setFilters((prev) => ({ ...prev, showEdgeLabels: !prev.showEdgeLabels }))
              }
              onToggleClusterBoundaries={() =>
                setFilters((prev) => ({
                  ...prev,
                  showClusterBoundaries: !prev.showClusterBoundaries,
                }))
              }
              onToggleHighlightConnections={() =>
                setFilters((prev) => ({
                  ...prev,
                  highlightSelectedConnections: !prev.highlightSelectedConnections,
                }))
              }
              onSelectAllVisible={() => graphRef.current?.selectAllVisible()}
              onExportPng={handleExportPng}
              onExportCsv={() => exportRelationshipsAsCsv(rootWallet || 'network', visibleEdges)}
              onExportJson={() =>
                exportNetworkAsJson({
                  rootWallet: rootWallet || 'network',
                  network: blockchain,
                  nodes: visibleNodes,
                  edges: visibleEdges,
                  clusters,
                })
              }
            />

            <MultiNodeSelection
              selectedIds={selectedIds}
              highlightBetweenOnly={highlightBetweenOnly}
              commonCounterparties={commonCounterparties}
              showCommonPanel={showCommonPanel}
              onCompareSelected={handleCompareSelected}
              onToggleCommonCounterparties={() => setShowCommonPanel((v) => !v)}
              onToggleHighlightBetween={() => setHighlightBetweenOnly((v) => !v)}
              onAddSelectedToWatchlist={handleBulkAddToWatchlist}
              onAddSelectedToCase={() => openCaseModal(selectedIds)}
              onClearSelection={() => {
                setSelectedIds([]);
                setHighlightBetweenOnly(false);
                setShowCommonPanel(false);
              }}
              onSelectWallet={(addr) => {
                setSelectedNodeId(addr);
                setSelectedEdgeId(null);
                graphRef.current?.focusNode(addr);
              }}
            />

            {loading ? (
              <div className="p-6">
                <SkeletonGraph />
              </div>
            ) : loadError ? (
              <div className="flex h-[560px] flex-col items-center justify-center p-6 text-center">
                <AlertTriangle className="h-10 w-10 text-red-500" />
                <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-white">
                  Unable to Load Network
                </h3>
                <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  {loadError}
                </p>
              </div>
            ) : !rootWallet ? (
              <div className="flex h-[560px] flex-col items-center justify-center p-6 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/20 to-yellow-300/30 text-amber-600 dark:text-amber-400">
                  <Network className="h-8 w-8" />
                </div>
                <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                  Start an Interactive Wallet Investigation
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Enter a wallet address above (or select one from your recent analyses) to load
                  its real stored transaction network, detect relationship clusters, and expand
                  counterparties interactively.
                </p>
              </div>
            ) : (
              <div className="relative">
                {expanding && (
                  <div className="pointer-events-none absolute right-3 top-3 z-30 inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white/95 px-3 py-1 text-[11px] font-semibold text-blue-700 shadow dark:border-sky-500/30 dark:bg-[#131E34] dark:text-sky-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Expanding connections...
                  </div>
                )}
                <NetworkGraph
                  ref={graphRef}
                  nodes={visibleNodes}
                  edges={visibleEdges}
                  clusters={clusters}
                  rootWallet={rootWallet}
                  layoutMode={layoutMode}
                  selectedNodeId={selectedNodeId}
                  selectedEdgeId={selectedEdgeId}
                  selectedIds={selectedIds}
                  selectedClusterId={selectedClusterId}
                  searchMatchIds={searchMatchIds}
                  showLabels={filters.showLabels}
                  showEdgeLabels={filters.showEdgeLabels}
                  showClusterBoundaries={filters.showClusterBoundaries}
                  highlightSelectedConnections={filters.highlightSelectedConnections}
                  highlightBetweenOnly={highlightBetweenOnly}
                  collapsedParents={collapsedParents}
                  canCollapseNode={canCollapseNode}
                  onSelectNode={(node) => {
                    setSelectedNodeId(node ? node.id : null);
                    if (node) setSelectedClusterId(null);
                  }}
                  onSelectEdge={(edge) => {
                    setSelectedEdgeId(edge ? edge.id : null);
                    if (edge) setSelectedClusterId(null);
                  }}
                  onMultiSelectChange={setSelectedIds}
                  onExpandNode={handleExpandNode}
                  onCollapseNode={handleCollapseNode}
                  onOpenProfile={(addr) =>
                    navigate(`/intelligence-profile?address=${encodeURIComponent(addr)}&chain=${blockchain}&autorun=1`)
                  }
                  onAddToWatchlist={(addr) => setWatchlistModalAddr(addr)}
                  onAddToCase={(addr) => openCaseModal([addr])}
                />
              </div>
            )}

            {/* Footer Legend + Responsible Analytics Notice */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/70 px-3.5 py-2 dark:border-[#1E2D47] dark:bg-[#0D1526]/70">
              <WalletNodeLegend compact />
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                <Info className="h-3 w-3 shrink-0" />
                Connections do not prove ownership or illicit intent.
              </span>
            </div>
          </div>

          {/* C. Right Information Panel */}
          <div className="xl:col-span-3">
            <WalletDetailsPanel
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              selectedCluster={selectedCluster}
              walletDetails={walletDetails}
              detailsLoading={detailsLoading}
              expandingNode={expanding}
              canCollapseSelected={selectedNode ? canCollapseNode(selectedNode.id) : false}
              onExpandNode={handleExpandNode}
              onCollapseNode={handleCollapseNode}
              onSelectWallet={(addr) => {
                setSelectedNodeId(addr);
                setSelectedEdgeId(null);
                setSelectedClusterId(null);
                graphRef.current?.focusNode(addr);
              }}
              onOpenProfile={(addr, analysisId) =>
                navigate(
                  `/intelligence-profile?address=${encodeURIComponent(addr)}&chain=${blockchain}${analysisId ? `&analysisId=${encodeURIComponent(analysisId)}` : ''}&autorun=1`
                )
              }
              onOpenTransactions={(addr) =>
                navigate(`/transactions?search=${encodeURIComponent(addr)}`)
              }
              onOpenAnalysis={(addr, analysisId) =>
                navigate(
                  analysisId
                    ? `/results/${analysisId}`
                    : `/analyze?address=${encodeURIComponent(addr)}&chain=${blockchain}`
                )
              }
              onAddToWatchlist={(addr) => setWatchlistModalAddr(addr)}
              onAddToCase={(addr) => openCaseModal([addr])}
            />
          </div>
        </div>
      </div>

      {/* Existing Watchlist Modal */}
      <AddToWatchlistModal
        open={Boolean(watchlistModalAddr)}
        onClose={() => setWatchlistModalAddr(null)}
        initialAddress={watchlistModalAddr || ''}
        initialChain={blockchain}
        suggestedLabel={
          watchlistModalAddr ? `Network Node ${shortenAddress(watchlistModalAddr)}` : ''
        }
      />

      {/* Add to Investigation Case Modal (uses existing Investigation APIs) */}
      {caseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-[#263654] dark:bg-[#131E34]">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Briefcase className="h-4 w-4 text-pink-500" />
                Add {caseModalWallets.length} Wallet(s) to Investigation Case
              </h3>
              <button
                type="button"
                onClick={() => setCaseModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1A2640]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {availableCases.length === 0 ? (
              <div className="mt-4 space-y-3 text-xs text-slate-600 dark:text-slate-300">
                <p>No investigation cases found yet. Create a case to save wallets and notes.</p>
                <button
                  type="button"
                  onClick={() => {
                    setCaseModalOpen(false);
                    navigate('/investigations/new');
                  }}
                  className="w-full rounded-xl bg-pink-600 px-3 py-2 font-semibold text-white hover:bg-pink-700"
                >
                  Create New Investigation Case
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Select Case
                  </label>
                  <select
                    value={selectedCaseId}
                    onChange={(e) => setSelectedCaseId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-pink-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-white"
                  >
                    {availableCases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.caseId} — {c.title} ({c.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Findings Note (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={caseNote}
                    onChange={(e) => setCaseNote(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-pink-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-white"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCaseModalOpen(false)}
                    className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-[#263654] dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveToCase}
                    disabled={savingToCase}
                    className="rounded-xl bg-pink-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-pink-700 disabled:opacity-50"
                  >
                    {savingToCase ? 'Saving...' : 'Save to Case'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
