import { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { Core } from 'cytoscape';
import {
  Crosshair,
  Filter,
  Maximize2,
  Network,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  RelationshipEdge,
  RelationshipNode,
  RelationshipRiskDisplayCategory,
} from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';

interface SuspiciousWalletGraphProps {
  nodes: RelationshipNode[];
  edges: RelationshipEdge[];
  rootWalletAddress: string;
  analyzedDepth: number;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (node: RelationshipNode) => void;
  onSelectEdge: (edge: RelationshipEdge) => void;
}

type LayoutMode = 'concentric' | 'cose' | 'breadthfirst' | 'circle';
type RiskFilter = 'All' | RelationshipRiskDisplayCategory;
type DirectionFilter = 'all' | 'outgoing' | 'incoming' | 'between_connected';

const RISK_NODE_COLORS: Record<RelationshipRiskDisplayCategory, { bg: string; border: string }> = {
  Critical: { bg: '#EF4444', border: '#FCA5A5' },
  High: { bg: '#F97316', border: '#FDBA74' },
  Medium: { bg: '#F59E0B', border: '#FCD34D' },
  Low: { bg: '#22C55E', border: '#86EFAC' },
  'Not Analyzed': { bg: '#64748B', border: '#CBD5E1' },
};

export function SuspiciousWalletGraph({
  nodes,
  edges,
  rootWalletAddress,
  analyzedDepth,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
}: SuspiciousWalletGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const { theme } = useTheme();

  const [layoutMode, setLayoutMode] = useState<LayoutMode>('concentric');
  const [graphDepth, setGraphDepth] = useState<number>(analyzedDepth);
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('All');
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightConnections, setHighlightConnections] = useState(true);
  const [hoveredInfo, setHoveredInfo] = useState<string | null>(null);

  useEffect(() => {
    setGraphDepth(analyzedDepth);
  }, [analyzedDepth, rootWalletAddress]);

  const filteredEdges = useMemo(() => {
    const startMs = startDate ? Date.parse(startDate) : null;
    const endMs = endDate ? Date.parse(endDate) + 24 * 60 * 60 * 1000 - 1 : null;

    return edges.filter((edge) => {
      if (edge.hopDistance > graphDepth) return false;
      if (directionFilter !== 'all' && edge.direction !== directionFilter) return false;

      if (startMs !== null || endMs !== null) {
        const tsList =
          edge.txTimestamps && edge.txTimestamps.length > 0
            ? edge.txTimestamps
            : [edge.firstInteractionAt, edge.lastInteractionAt].filter(
                (v): v is string => Boolean(v)
              );

        if (tsList.length === 0) return false;
        const hasMatch = tsList.some((ts) => {
          const ms = Date.parse(ts);
          if (Number.isNaN(ms)) return false;
          if (startMs !== null && ms < startMs) return false;
          if (endMs !== null && ms > endMs) return false;
          return true;
        });
        if (!hasMatch) return false;
      }

      return true;
    });
  }, [edges, graphDepth, directionFilter, startDate, endDate]);

  const filteredNodes = useMemo(() => {
    const depthNodes = nodes.filter(
      (n) => n.address === rootWalletAddress || (n.hopDistance ?? 99) <= graphDepth
    );

    const riskScoped =
      riskFilter === 'All'
        ? depthNodes
        : depthNodes.filter(
            (n) => n.address === rootWalletAddress || n.existingRiskCategory === riskFilter
          );

    const hasEdgeFilter = directionFilter !== 'all' || Boolean(startDate) || Boolean(endDate);
    if (!hasEdgeFilter) {
      return riskScoped;
    }

    const activeAddrs = new Set<string>([rootWalletAddress]);
    const riskIds = new Set(riskScoped.map((n) => n.id));
    for (const e of filteredEdges) {
      if (riskIds.has(e.source) && riskIds.has(e.target)) {
        activeAddrs.add(e.source);
        activeAddrs.add(e.target);
      }
    }
    return riskScoped.filter((n) => activeAddrs.has(n.id));
  }, [
    nodes,
    rootWalletAddress,
    graphDepth,
    riskFilter,
    directionFilter,
    startDate,
    endDate,
    filteredEdges,
  ]);

  const visibleNodeIds = useMemo(
    () => new Set(filteredNodes.map((n) => n.id)),
    [filteredNodes]
  );

  const visibleEdges = useMemo(
    () =>
      filteredEdges.filter(
        (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)
      ),
    [filteredEdges, visibleNodeIds]
  );

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return filteredNodes.filter((n) => n.address.includes(q));
  }, [filteredNodes, searchQuery]);

  const maxNodeActivity = useMemo(
    () =>
      Math.max(
        1,
        ...filteredNodes.map((n) => Math.max(n.totalTransactions, n.connectedWalletCount))
      ),
    [filteredNodes]
  );

  const maxEdgeTxCount = useMemo(
    () => Math.max(1, ...visibleEdges.map((e) => e.txCount)),
    [visibleEdges]
  );

  const buildLayoutConfig = (mode: LayoutMode, animate: boolean) => {
    if (mode === 'circle') {
      return { name: 'circle', animate, padding: 36 } as const;
    }
    if (mode === 'cose') {
      return {
        name: 'cose',
        animate,
        padding: 36,
        nodeRepulsion: () => 8500,
        idealEdgeLength: () => 110,
      } as const;
    }
    if (mode === 'breadthfirst') {
      return {
        name: 'breadthfirst',
        directed: false,
        roots: [rootWalletAddress],
        spacingFactor: 1.3,
        padding: 34,
        animate,
      } as const;
    }
    return {
      name: 'concentric',
      concentric: (node: cytoscape.NodeSingular) => {
        const hop = node.data('hopDistance');
        if (hop === 0) return 10;
        if (hop === 1) return 6;
        if (hop === 2) return 3;
        return 1;
      },
      levelWidth: () => 2,
      minNodeSpacing: 65,
      padding: 34,
      animate,
    } as const;
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const isDark = theme === 'dark';
    const labelColor = isDark ? '#E2E8F0' : '#0F172A';
    const defaultEdgeColor = isDark ? '#64748B' : '#94A3B8';

    const elements = [
      ...filteredNodes.map((node) => {
        const activityMetric = Math.max(node.totalTransactions, node.connectedWalletCount);
        const ratio = maxNodeActivity > 0 ? activityMetric / maxNodeActivity : 0;
        const sizePx = node.role === 'root' ? 52 : Math.round(30 + ratio * 22);
        const colors = RISK_NODE_COLORS[node.existingRiskCategory] || RISK_NODE_COLORS['Not Analyzed'];

        return {
          data: {
            id: node.id,
            label:
              node.role === 'root'
                ? `${node.shortAddress} [Root]`
                : `${node.shortAddress}`,
            address: node.address,
            role: node.role,
            hopDistance: node.hopDistance ?? 1,
            riskCategory: node.existingRiskCategory,
            nodeColor: colors.bg,
            nodeBorder: node.role === 'root' ? '#38BDF8' : colors.border,
            sizePx,
            totalTransactions: node.totalTransactions,
            connectedWalletCount: node.connectedWalletCount,
          },
        };
      }),
      ...visibleEdges.map((edge) => {
        const ratio = maxEdgeTxCount > 0 ? edge.txCount / maxEdgeTxCount : 0;
        const widthPx = Number((1.5 + ratio * 5.5).toFixed(2));
        const primaryAsset = edge.volumeByAsset[0];
        const volText = primaryAsset
          ? ` · ${formatEth(primaryAsset.totalVolume, 2)} ${primaryAsset.symbol}`
          : '';
        return {
          data: {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            label: `${edge.txCount} tx${volText}`,
            direction: edge.direction,
            txCount: edge.txCount,
            widthPx,
            isReciprocal: edge.isReciprocal ? 'yes' : 'no',
            lastInteractionAt: edge.lastInteractionAt,
          },
        };
      }),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.25,
      maxZoom: 3,
      wheelSensitivity: 0.25,
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            color: labelColor,
            'font-size': '10px',
            'font-weight': 'bold',
            'font-family': 'Inter, sans-serif',
            'text-valign': 'bottom',
            'text-margin-y': 7,
            'text-wrap': 'ellipsis',
            'text-max-width': '140px',
            'text-background-color': isDark ? '#070D19' : '#F8FAFC',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
            width: 'data(sizePx)',
            height: 'data(sizePx)',
            'background-color': 'data(nodeColor)',
            'border-color': 'data(nodeBorder)',
            'border-width': 2.5,
          },
        },
        {
          selector: 'node[role="root"]',
          style: {
            'border-width': 4.5,
            'border-color': '#EC4899',
            'font-weight': 'bold',
            'font-size': '11px',
          },
        },
        {
          selector: 'node.search-match',
          style: {
            'border-width': 4.5,
            'border-color': '#A855F7',
          },
        },
        {
          selector: 'node.active-selected',
          style: {
            'border-width': 5,
            'border-color': isDark ? '#F8FAFC' : '#0F172A',
          },
        },
        {
          selector: 'node.connected-highlight',
          style: {
            opacity: 1,
          },
        },
        {
          selector: 'node.dimmed',
          style: {
            opacity: 0.22,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'data(widthPx)',
            'line-color': defaultEdgeColor,
            'target-arrow-color': defaultEdgeColor,
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            'control-point-step-size': 40,
            label: 'data(label)',
            'font-size': '9px',
            color: isDark ? '#CBD5E1' : '#334155',
            'text-background-color': isDark ? '#0B1120' : '#ffffff',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge[direction="outgoing"]',
          style: {
            'line-color': '#38BDF8',
            'target-arrow-color': '#38BDF8',
          },
        },
        {
          selector: 'edge[direction="incoming"]',
          style: {
            'line-color': '#14B8A6',
            'target-arrow-color': '#14B8A6',
          },
        },
        {
          selector: 'edge[isReciprocal="yes"]',
          style: {
            'line-style': 'dashed',
          },
        },
        {
          selector: 'edge.highlighted-edge',
          style: {
            'line-color': '#F59E0B',
            'target-arrow-color': '#F59E0B',
            'z-index': 99,
          },
        },
        {
          selector: 'edge.dimmed',
          style: {
            opacity: 0.16,
          },
        },
      ],
      layout: buildLayoutConfig(layoutMode, false),
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.data('id');
      const found = filteredNodes.find((n) => n.id === id);
      if (found) onSelectNode(found);
    });

    cy.on('tap', 'edge', (evt) => {
      const id = evt.target.data('id');
      const found = visibleEdges.find((e) => e.id === id);
      if (found) onSelectEdge(found);
    });

    cy.on('mouseover', 'node', (evt) => {
      const d = evt.target.data();
      setHoveredInfo(
        `${d.address} · Risk: ${d.riskCategory} · ${d.totalTransactions} tx · ${d.connectedWalletCount} connections`
      );
    });

    cy.on('mouseover', 'edge', (evt) => {
      const d = evt.target.data();
      const ts = d.lastInteractionAt ? ` · Last: ${formatDateTime(d.lastInteractionAt)}` : '';
      const rec = d.isReciprocal === 'yes' ? ' · Reciprocal' : '';
      setHoveredInfo(
        `${shortenAddress(d.source)} → ${shortenAddress(d.target)} · ${d.txCount} tx(s)${rec}${ts}`
      );
    });

    cy.on('mouseout', 'node, edge', () => {
      setHoveredInfo(null);
    });

    cyRef.current = cy;

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredNodes, visibleEdges, theme, layoutMode, maxNodeActivity, maxEdgeTxCount]);

  // Apply selection, neighbor connection highlighting, and search matches without rebuilding graph
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.nodes().removeClass('active-selected connected-highlight dimmed search-match');
    cy.edges().removeClass('highlighted-edge dimmed');

    const searchSet = new Set(searchMatches.map((m) => m.id));
    searchSet.forEach((id) => {
      cy.getElementById(id).addClass('search-match');
    });

    if (selectedEdgeId) {
      const selEdge = cy.getElementById(selectedEdgeId);
      if (selEdge && selEdge.length > 0) {
        cy.edges().addClass('dimmed');
        cy.nodes().addClass('dimmed');
        selEdge.removeClass('dimmed').addClass('highlighted-edge');
        selEdge.connectedNodes().removeClass('dimmed').addClass('connected-highlight');
      }
    } else if (selectedNodeId && highlightConnections) {
      const selNode = cy.getElementById(selectedNodeId);
      if (selNode && selNode.length > 0) {
        const neighborhood = selNode.closedNeighborhood();
        cy.nodes().addClass('dimmed');
        cy.edges().addClass('dimmed');
        neighborhood.nodes().removeClass('dimmed').addClass('connected-highlight');
        neighborhood.edges().removeClass('dimmed').addClass('highlighted-edge');
        selNode.addClass('active-selected');
      }
    } else if (selectedNodeId) {
      cy.getElementById(selectedNodeId).addClass('active-selected');
    }
  }, [selectedNodeId, selectedEdgeId, highlightConnections, searchMatches]);

  const handleZoom = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: cy.zoom() * factor,
      renderedPosition: {
        x: (containerRef.current?.clientWidth ?? 400) / 2,
        y: (containerRef.current?.clientHeight ?? 300) / 2,
      },
    });
  };

  const handleFit = () => {
    cyRef.current?.fit(undefined, 36);
  };

  const handleResetLayout = () => {
    cyRef.current?.layout(buildLayoutConfig(layoutMode, true)).run();
  };

  const handleFocusSearchMatch = () => {
    const match = searchMatches[0];
    if (!match) return;
    onSelectNode(match);
    const cy = cyRef.current;
    const ele = cy?.getElementById(match.id);
    if (cy && ele && ele.length > 0) {
      cy.animate({ center: { eles: ele }, zoom: Math.max(cy.zoom(), 1.2) }, { duration: 250 });
    }
  };

  return (
    <div className="wra-card p-5">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47] lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-pink-500/12 text-pink-600 dark:bg-pink-500/15 dark:text-pink-400">
              <Network className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Interactive Wallet Relationship Network
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Node size reflects transaction activity; node color reflects existing wallet risk category; edge thickness reflects transaction frequency.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={layoutMode}
            onChange={(e) => setLayoutMode(e.target.value as LayoutMode)}
            aria-label="Graph layout mode"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
          >
            <option value="concentric">Concentric Hops</option>
            <option value="cose">Force-Directed (COSE)</option>
            <option value="breadthfirst">Radial Tree</option>
            <option value="circle">Circle Layout</option>
          </select>

          <button
            type="button"
            onClick={() => setHighlightConnections((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              highlightConnections
                ? 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#0284C7] dark:text-[#38BDF8]'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Highlight Connections
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleZoom(1.25)}
              title="Zoom in"
              aria-label="Zoom in"
              className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.8)}
              title="Zoom out"
              aria-label="Zoom out"
              className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              title="Fit graph"
              aria-label="Fit graph"
              className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleResetLayout}
              title="Reset layout"
              aria-label="Reset graph layout"
              className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Graph Filters */}
      <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#263449] dark:bg-[#111827] sm:grid-cols-2 lg:grid-cols-6">
        <div className="lg:col-span-2">
          <label
            htmlFor="graph-wallet-search"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]"
          >
            <Search className="h-3 w-3" /> Search Connected Wallet
          </label>
          <div className="flex gap-1.5">
            <input
              id="graph-wallet-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleFocusSearchMatch();
                }
              }}
              placeholder="0x... address prefix"
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 placeholder-slate-400 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
            />
            {searchMatches.length > 0 && (
              <button
                type="button"
                onClick={handleFocusSearchMatch}
                className="shrink-0 rounded-lg bg-[#38BDF8] px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-sky-300"
              >
                Focus ({searchMatches.length})
              </button>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="graph-risk-filter"
            className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]"
          >
            <Filter className="h-3 w-3" /> Risk Category
          </label>
          <select
            id="graph-risk-filter"
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value as RiskFilter)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
          >
            <option value="All">All Categories</option>
            <option value="Critical">Critical Risk</option>
            <option value="High">High Risk</option>
            <option value="Medium">Medium Risk</option>
            <option value="Low">Low Risk</option>
            <option value="Not Analyzed">Not Analyzed</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="graph-direction-filter"
            className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]"
          >
            Direction
          </label>
          <select
            id="graph-direction-filter"
            value={directionFilter}
            onChange={(e) => setDirectionFilter(e.target.value as DirectionFilter)}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
          >
            <option value="all">All Directions</option>
            <option value="outgoing">Outgoing from Root</option>
            <option value="incoming">Incoming to Root</option>
            <option value="between_connected">Between Connected</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="graph-depth-control"
            className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]"
          >
            Display Depth (1–{analyzedDepth})
          </label>
          <select
            id="graph-depth-control"
            value={graphDepth}
            onChange={(e) => setGraphDepth(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
          >
            {[1, 2, 3]
              .filter((d) => d <= analyzedDepth)
              .map((d) => (
                <option key={d} value={d}>
                  {d} Hop{d > 1 ? 's' : ''}
                </option>
              ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="graph-date-start"
            className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-[#94A3B8]"
          >
            Date Range
          </label>
          <div className="flex items-center gap-1">
            <input
              id="graph-date-start"
              type="date"
              aria-label="Graph start date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-1/2 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-[11px] text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
            />
            <input
              type="date"
              aria-label="Graph end date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-1/2 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-[11px] text-slate-800 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
            />
          </div>
        </div>
      </div>

      {/* Legend & Hover Telemetry */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-600 dark:text-[#94A3B8]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border-2 border-[#38BDF8] bg-slate-500" /> Root Wallet
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#EF4444]" /> Critical Risk
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#F97316]" /> High Risk
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#F59E0B]" /> Medium Risk
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#22C55E]" /> Low Risk
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#64748B]" /> Not Analyzed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#38BDF8]" /> Outgoing
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#14B8A6]" /> Incoming
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-slate-400" /> Reciprocal
        </span>
      </div>

      {hoveredInfo && (
        <div className="mt-2 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 font-mono text-[11px] text-slate-800 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]">
          {hoveredInfo}
        </div>
      )}

      {/* Cytoscape Canvas */}
      <div className="mt-3">
        <div
          ref={containerRef}
          className="h-[460px] w-full rounded-2xl border border-slate-200/90 bg-slate-50/90 dark:border-[#1E2D47] dark:bg-[#070D19]"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
        <span>
          Showing {filteredNodes.length} of {nodes.length} wallet node(s) &amp; {visibleEdges.length} of{' '}
          {edges.length} relationship edge(s)
        </span>
        <span>Drag nodes to rearrange · Scroll to zoom · Click node or edge to inspect</span>
      </div>
    </div>
  );
}
