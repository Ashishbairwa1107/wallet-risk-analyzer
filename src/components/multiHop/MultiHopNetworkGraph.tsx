import { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { Core } from 'cytoscape';
import {
  Expand,
  Eye,
  EyeOff,
  Maximize2,
  Network,
  RotateCcw,
  Tag,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  MultiHopEdge,
  MultiHopNode,
  MultiHopPath,
} from '@/types/multiHopInvestigation';
import { useTheme } from '@/context/ThemeContext';

interface MultiHopNetworkGraphProps {
  nodes: MultiHopNode[];
  edges: MultiHopEdge[];
  paths: MultiHopPath[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  highlightedPathId: string | null;
  comparedPathIds: string[];
  highlightedIntermediary: string | null;
  hopFilter: number | 'all';
  expandingWallet?: string | null;
  onSelectNode: (node: MultiHopNode) => void;
  onSelectEdge: (edge: MultiHopEdge) => void;
  onHopFilterChange: (hop: number | 'all') => void;
  onExpandWallet?: (address: string) => void;
  onCollapseExpanded?: () => void;
  hasExpandedNodes?: boolean;
}

type LayoutMode = 'breadthfirst' | 'concentric' | 'circle';

const RISK_BORDER: Record<string, string> = {
  Critical: '#DC2626',
  High: '#EA580C',
  Medium: '#D97706',
  Low: '#16A34A',
  Unknown: '#94A3B8',
};

export function MultiHopNetworkGraph({
  nodes,
  edges,
  paths,
  selectedNodeId,
  selectedEdgeId,
  highlightedPathId,
  comparedPathIds,
  highlightedIntermediary,
  hopFilter,
  expandingWallet,
  onSelectNode,
  onSelectEdge,
  onHopFilterChange,
  onExpandWallet,
  onCollapseExpanded,
  hasExpandedNodes = false,
}: MultiHopNetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const { theme } = useTheme();

  const [layoutMode, setLayoutMode] = useState<LayoutMode>('breadthfirst');
  const [showWalletLabels, setShowWalletLabels] = useState(true);
  const [showEdgeLabels, setShowEdgeLabels] = useState(true);
  const [hoveredText, setHoveredText] = useState<string | null>(null);

  const visiblePathIds = useMemo(() => {
    if (hopFilter === 'all') return null;
    return new Set(paths.filter((p) => p.hopCount === hopFilter).map((p) => p.pathId));
  }, [paths, hopFilter]);

  const activePathIds = useMemo(() => {
    const set = new Set<string>();
    if (highlightedPathId) set.add(highlightedPathId);
    for (const id of comparedPathIds) set.add(id);
    return set;
  }, [highlightedPathId, comparedPathIds]);

  const filteredEdges = useMemo(() => {
    if (!visiblePathIds) return edges;
    return edges.filter(
      (e) => e.pathIds.length === 0 || e.pathIds.some((pid) => visiblePathIds.has(pid))
    );
  }, [edges, visiblePathIds]);

  const filteredNodes = useMemo(() => {
    if (!visiblePathIds) return nodes;
    const nodeIds = new Set<string>();
    for (const e of filteredEdges) {
      nodeIds.add(e.source);
      nodeIds.add(e.target);
    }
    return nodes.filter(
      (n) =>
        n.role === 'source' ||
        n.role === 'destination' ||
        nodeIds.has(n.id)
    );
  }, [nodes, filteredEdges, visiblePathIds]);

  const highlightedEdgeIds = useMemo(() => {
    const set = new Set<string>();
    if (selectedEdgeId) set.add(selectedEdgeId);
    if (activePathIds.size > 0) {
      for (const e of filteredEdges) {
        if (e.pathIds.some((pid) => activePathIds.has(pid))) set.add(e.id);
      }
    }
    if (highlightedIntermediary) {
      for (const e of filteredEdges) {
        if (e.source === highlightedIntermediary || e.target === highlightedIntermediary) {
          set.add(e.id);
        }
      }
    }
    return set;
  }, [filteredEdges, selectedEdgeId, activePathIds, highlightedIntermediary]);

  const highlightedNodeIds = useMemo(() => {
    const set = new Set<string>();
    if (highlightedIntermediary) set.add(highlightedIntermediary);
    if (activePathIds.size > 0) {
      for (const n of filteredNodes) {
        if (n.relatedPathIds.some((pid) => activePathIds.has(pid))) set.add(n.id);
      }
    }
    if (selectedEdgeId) {
      const e = filteredEdges.find((x) => x.id === selectedEdgeId);
      if (e) {
        set.add(e.source);
        set.add(e.target);
      }
    }
    return set;
  }, [filteredNodes, filteredEdges, activePathIds, selectedEdgeId, highlightedIntermediary]);

  const availableHops = useMemo(() => {
    const set = new Set(paths.map((p) => p.hopCount));
    return Array.from(set).sort((a, b) => a - b);
  }, [paths]);

  const getLayoutConfig = (mode: LayoutMode, animate: boolean) => {
    if (mode === 'circle') {
      return { name: 'circle', animate, padding: 40 } as const;
    }
    if (mode === 'concentric') {
      return {
        name: 'concentric',
        concentric: (node: cytoscape.NodeSingular) => {
          const role = node.data('role');
          if (role === 'source') return 10;
          if (role === 'destination') return 8;
          if (role === 'shared_intermediary') return 6;
          return 2;
        },
        levelWidth: () => 2,
        minNodeSpacing: 65,
        animate,
      } as const;
    }
    const sourceNode = filteredNodes.find((n) => n.role === 'source');
    return {
      name: 'breadthfirst',
      directed: true,
      roots: sourceNode ? [sourceNode.id] : undefined,
      spacingFactor: 1.35,
      padding: 36,
      animate,
    } as const;
  };

  // Build Cytoscape instance
  useEffect(() => {
    if (!containerRef.current) return;

    const isDark = theme === 'dark';
    const textColor = isDark ? '#F1F5F9' : '#0F172A';
    const textBg = isDark ? '#0D1526' : '#FFFFFF';
    const defaultEdge = isDark ? '#64748B' : '#94A3B8';

    const elements = [
      ...filteredNodes.map((n) => {
        const tag =
          n.role === 'source'
            ? ' [SRC]'
            : n.role === 'destination'
              ? ' [DST]'
              : n.isSharedIntermediary
                ? ` [SHARED ×${n.pathCount}]`
                : '';
        return {
          data: {
            id: n.id,
            label: `${n.shortAddress}${tag}`,
            role: n.role,
            riskCategory: n.riskCategory || 'Unknown',
            isShared: n.isSharedIntermediary,
            pathCount: n.pathCount,
            txTotal: n.incomingCount + n.outgoingCount,
          },
        };
      }),
      ...filteredEdges.map((e) => ({
        data: {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.txCount === 1 ? '1 tx' : `${e.txCount} txs`,
          txCount: e.txCount,
          isSharedEdge: e.isSharedEdge,
        },
      })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.25,
      maxZoom: 3,
      wheelSensitivity: 0.2,
      style: [
        {
          selector: 'node',
          style: {
            width: 44,
            height: 44,
            label: showWalletLabels ? 'data(label)' : '',
            'font-size': 10,
            'font-weight': 600,
            color: textColor,
            'text-valign': 'bottom',
            'text-margin-y': 7,
            'text-background-color': textBg,
            'text-background-opacity': 0.85,
            'text-background-padding': '3px',
            'text-background-shape': 'roundrectangle',
            'background-color': '#64748B',
            'border-width': 3,
            'border-color': (ele: cytoscape.NodeSingular) =>
              RISK_BORDER[ele.data('riskCategory')] || '#94A3B8',
            'transition-property': 'opacity, border-width, width, height',
            'transition-duration': 180,
          },
        },
        {
          selector: 'node[role = "source"]',
          style: {
            width: 56,
            height: 56,
            shape: 'round-hexagon',
            'background-color': '#10B981',
            'border-color': '#047857',
            'border-width': 4,
          },
        },
        {
          selector: 'node[role = "destination"]',
          style: {
            width: 56,
            height: 56,
            shape: 'round-hexagon',
            'background-color': '#F59E0B',
            'border-color': '#B45309',
            'border-width': 4,
          },
        },
        {
          selector: 'node[role = "shared_intermediary"]',
          style: {
            width: 52,
            height: 52,
            shape: 'diamond',
            'background-color': '#7C3AED',
            'border-color': '#DDD6FE',
            'border-width': 4,
          },
        },
        {
          selector: 'node[role = "intermediary"]',
          style: {
            'background-color': isDark ? '#334155' : '#475569',
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'mapData(txCount, 1, 10, 2, 5)',
            'curve-style': 'bezier',
            'line-color': defaultEdge,
            'target-arrow-color': defaultEdge,
            'target-arrow-shape': 'triangle',
            'arrow-scale': 1.05,
            label: showEdgeLabels ? 'data(label)' : '',
            'font-size': 9,
            'font-weight': 600,
            color: textColor,
            'text-background-color': textBg,
            'text-background-opacity': 0.9,
            'text-background-padding': '2px',
            'text-rotation': 'autorotate',
            'transition-property': 'opacity, line-color, width',
            'transition-duration': 180,
          },
        },
        {
          selector: 'edge[?isSharedEdge]',
          style: {
            'line-color': '#8B5CF6',
            'target-arrow-color': '#8B5CF6',
            'line-style': 'solid',
          },
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.2,
          },
        },
        {
          selector: '.highlighted-edge',
          style: {
            'line-color': '#2563EB',
            'target-arrow-color': '#2563EB',
            width: 4.5,
            opacity: 1,
            'z-index': 20,
          },
        },
        {
          selector: '.highlighted-node',
          style: {
            opacity: 1,
            'overlay-color': '#3B82F6',
            'overlay-opacity': 0.14,
            'overlay-padding': 6,
            'z-index': 25,
          },
        },
        {
          selector: '.selected-item',
          style: {
            'border-width': 5,
            'border-color': '#0EA5E9',
            'overlay-color': '#0EA5E9',
            'overlay-opacity': 0.2,
            'overlay-padding': 8,
            'z-index': 30,
          },
        },
      ],
      layout: getLayoutConfig(layoutMode, false),
    });

    cy.on('tap', 'node', (evt) => {
      const nodeId = evt.target.id();
      const found = filteredNodes.find((n) => n.id === nodeId);
      if (found) onSelectNode(found);
    });

    cy.on('tap', 'edge', (evt) => {
      const edgeId = evt.target.id();
      const found = filteredEdges.find((e) => e.id === edgeId);
      if (found) onSelectEdge(found);
    });

    cy.on('mouseover', 'node', (evt) => {
      const d = evt.target.data();
      setHoveredText(
        `Wallet ${d.id.slice(0, 8)}...${d.id.slice(-6)} • Risk: ${d.riskCategory} • ${d.txTotal} tx(s) • ${d.pathCount} path(s)`
      );
    });

    cy.on('mouseover', 'edge', (evt) => {
      const d = evt.target.data();
      setHoveredText(
        `Edge ${d.source.slice(0, 6)}… → ${d.target.slice(0, 6)}… • ${d.txCount} transaction reference(s)`
      );
    });

    cy.on('mouseout', () => setHoveredText(null));

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredNodes, filteredEdges, theme, layoutMode]);

  // Dynamically toggle labels without recreating graph
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().style('label', showWalletLabels ? (ele: cytoscape.NodeSingular) => ele.data('label') : '');
    cy.edges().style('label', showEdgeLabels ? (ele: cytoscape.EdgeSingular) => ele.data('label') : '');
  }, [showWalletLabels, showEdgeLabels]);

  // Dynamically update highlight classes
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const hasHighlight =
      activePathIds.size > 0 || Boolean(selectedEdgeId) || Boolean(highlightedIntermediary);

    cy.elements().removeClass('dimmed highlighted-edge highlighted-node selected-item');

    if (hasHighlight) {
      cy.nodes().forEach((n) => {
        if (highlightedNodeIds.has(n.id())) n.addClass('highlighted-node');
        else n.addClass('dimmed');
      });
      cy.edges().forEach((e) => {
        if (highlightedEdgeIds.has(e.id())) e.addClass('highlighted-edge');
        else e.addClass('dimmed');
      });
    }

    if (selectedNodeId) {
      cy.$id(selectedNodeId).removeClass('dimmed').addClass('selected-item');
    }
    if (selectedEdgeId) {
      cy.$id(selectedEdgeId).removeClass('dimmed').addClass('highlighted-edge');
    }
  }, [
    activePathIds,
    selectedNodeId,
    selectedEdgeId,
    highlightedIntermediary,
    highlightedEdgeIds,
    highlightedNodeIds,
  ]);

  const handleFit = () => cyRef.current?.fit(undefined, 36);
  const handleZoomIn = () => cyRef.current?.zoom(cyRef.current.zoom() * 1.25);
  const handleZoomOut = () => cyRef.current?.zoom(cyRef.current.zoom() * 0.8);
  const handleResetLayout = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.layout(getLayoutConfig(layoutMode, true)).run();
  };

  return (
    <section className="wra-card overflow-hidden">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-3.5 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300">
            <Network className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              C. Interactive Transaction Network
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Click a wallet to inspect risk & details, or click an edge to inspect all underlying transactions.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Hop count filter */}
          {availableHops.length > 1 && (
            <select
              value={hopFilter}
              onChange={(e) =>
                onHopFilterChange(e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              aria-label="Filter graph by hop count"
              className="wra-select py-1.5 text-[11px]"
            >
              <option value="all">All Hops ({paths.length})</option>
              {availableHops.map((h) => (
                <option key={h} value={h}>
                  {h} Hop{h > 1 ? 's' : ''} Only
                </option>
              ))}
            </select>
          )}

          {/* Layout selector */}
          <select
            value={layoutMode}
            onChange={(e) => setLayoutMode(e.target.value as LayoutMode)}
            aria-label="Graph layout"
            className="wra-select py-1.5 text-[11px]"
          >
            <option value="breadthfirst">Breadth-First</option>
            <option value="concentric">Concentric</option>
            <option value="circle">Circle</option>
          </select>

          <button
            type="button"
            onClick={() => setShowWalletLabels((v) => !v)}
            title="Toggle wallet labels"
            className={`wra-btn-secondary px-2.5 py-1.5 text-[11px] ${
              showWalletLabels ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300' : ''
            }`}
          >
            {showWalletLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            Wallets
          </button>

          <button
            type="button"
            onClick={() => setShowEdgeLabels((v) => !v)}
            title="Toggle transaction labels"
            className={`wra-btn-secondary px-2.5 py-1.5 text-[11px] ${
              showEdgeLabels ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300' : ''
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            Txs
          </button>

          {selectedNodeId && onExpandWallet && (
            <button
              type="button"
              disabled={expandingWallet === selectedNodeId}
              onClick={() => onExpandWallet(selectedNodeId)}
              title="Expand direct connections for selected wallet"
              className="wra-btn-secondary px-2.5 py-1.5 text-[11px]"
            >
              <Expand className="h-3.5 w-3.5" />
              {expandingWallet === selectedNodeId ? 'Expanding…' : 'Expand Node'}
            </button>
          )}

          {hasExpandedNodes && onCollapseExpanded && (
            <button
              type="button"
              onClick={onCollapseExpanded}
              className="wra-btn-secondary px-2.5 py-1.5 text-[11px]"
            >
              Collapse Expanded
            </button>
          )}

          <div className="flex items-center rounded-xl border border-slate-200 bg-white dark:border-[#263654] dark:bg-[#0F172A]">
            <button type="button" onClick={handleZoomIn} title="Zoom in" className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300">
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={handleZoomOut} title="Zoom out" className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300">
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={handleFit} title="Fit graph to screen" className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300">
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={handleResetLayout} title="Reset graph layout" className="p-1.5 text-slate-600 hover:text-slate-900 dark:text-slate-300">
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Canvas */}
      <div className="relative bg-slate-50/70 dark:bg-[#080F1E]">
        <div ref={containerRef} className="h-[460px] w-full" aria-label="Interactive multi-hop network graph" />

        {hoveredText && (
          <div className="pointer-events-none absolute left-3 top-3 rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 font-mono text-[11px] font-medium text-slate-700 shadow-sm backdrop-blur dark:border-[#263654] dark:bg-[#0D1526]/95 dark:text-slate-200">
            {hoveredText}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200/80 bg-white px-5 py-2.5 text-[11px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-emerald-500 ring-2 ring-emerald-700" /> Source
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-amber-500 ring-2 ring-amber-700" /> Destination
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rotate-45 bg-purple-600 ring-2 ring-purple-300" /> Shared Intermediary
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-slate-600" /> Intermediate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-blue-600" /> Selected Path
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-purple-500" /> Shared Edge
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-red-600" /> Critical/High Risk Ring
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-slate-400" /> Unknown Risk
        </span>
      </div>
    </section>
  );
}
