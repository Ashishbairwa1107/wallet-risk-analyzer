import { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { Core } from 'cytoscape';
import {
  Eye,
  Maximize2,
  Network,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BlockchainNetworkId,
  FundFlowEdge,
  FundFlowNode,
  FundFlowPath,
} from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';

interface FundFlowGraphProps {
  nodes: FundFlowNode[];
  edges: FundFlowEdge[];
  paths: FundFlowPath[];
  blockchain: BlockchainNetworkId;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  highlightedPathId: string | null;
  onSelectNode: (node: FundFlowNode) => void;
  onSelectEdge: (edge: FundFlowEdge) => void;
  onClearHighlight?: () => void;
}

type LayoutMode = 'breadthfirst' | 'concentric' | 'circle';

export function FundFlowGraph({
  nodes,
  edges,
  paths,
  selectedNodeId,
  selectedEdgeId,
  highlightedPathId,
  onSelectNode,
  onSelectEdge,
  onClearHighlight,
}: FundFlowGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const { theme } = useTheme();

  const [layoutMode, setLayoutMode] = useState<LayoutMode>('breadthfirst');
  const [selectedPathOnly, setSelectedPathOnly] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<string | null>(null);

  const activePath = useMemo(
    () => paths.find((p) => p.pathId === highlightedPathId) ?? null,
    [paths, highlightedPathId]
  );

  const highlightedEdgeIds = useMemo(() => {
    const set = new Set<string>();
    if (selectedEdgeId) set.add(selectedEdgeId);
    if (activePath) {
      for (const hop of activePath.hops) {
        const match = edges.find(
          (e) =>
            e.txHash === hop.txHash &&
            e.source === hop.from &&
            e.target === hop.to &&
            e.assetSymbol === hop.assetSymbol
        );
        if (match) set.add(match.id);
      }
    }
    return set;
  }, [activePath, edges, selectedEdgeId]);

  const highlightedNodeIds = useMemo(() => {
    const set = new Set<string>();
    if (activePath) {
      for (const w of activePath.wallets) set.add(w);
    }
    if (selectedEdgeId) {
      const e = edges.find((ed) => ed.id === selectedEdgeId);
      if (e) {
        set.add(e.source);
        set.add(e.target);
      }
    }
    return set;
  }, [activePath, edges, selectedEdgeId]);

  const visibleEdges = useMemo(() => {
    if (selectedPathOnly && activePath && highlightedEdgeIds.size > 0) {
      return edges.filter((e) => highlightedEdgeIds.has(e.id));
    }
    return edges;
  }, [edges, selectedPathOnly, activePath, highlightedEdgeIds]);

  const visibleNodes = useMemo(() => {
    if (selectedPathOnly && activePath && highlightedNodeIds.size > 0) {
      return nodes.filter((n) => highlightedNodeIds.has(n.id));
    }
    return nodes;
  }, [nodes, selectedPathOnly, activePath, highlightedNodeIds]);

  const buildLayoutConfig = (mode: LayoutMode, animate: boolean) => {
    if (mode === 'circle') {
      return { name: 'circle', animate, padding: 34 } as const;
    }
    if (mode === 'concentric') {
      return {
        name: 'concentric',
        concentric: (node: cytoscape.NodeSingular) => {
          const role = node.data('role');
          if (role === 'source') return 10;
          if (role === 'destination') return 4;
          return 2;
        },
        levelWidth: () => 2,
        minNodeSpacing: 65,
        animate,
      } as const;
    }
    const sourceNode = visibleNodes.find((n) => n.role === 'source');
    return {
      name: 'breadthfirst',
      directed: true,
      roots: sourceNode ? [sourceNode.id] : undefined,
      spacingFactor: 1.3,
      padding: 30,
      animate,
    } as const;
  };

  // Initialize / rebuild graph elements when structure or theme or layout changes
  useEffect(() => {
    if (!containerRef.current) return;

    const isDark = theme === 'dark';
    const labelColor = isDark ? '#F1F5F9' : '#0F172A';
    const defaultEdgeColor = isDark ? '#64748B' : '#94A3B8';

    const elements = [
      ...visibleNodes.map((node) => {
        const roleTag =
          node.role === 'source'
            ? ' [Source]'
            : node.role === 'destination'
              ? ' [Dest]'
              : node.hopDistance !== null
                ? ` [Hop ${node.hopDistance}]`
                : '';
        return {
          data: {
            id: node.id,
            label: `${node.shortAddress}${roleTag}`,
            role: node.role,
            riskCategory: node.riskAssessment?.riskCategory || '',
            hopDistance: node.hopDistance ?? -1,
            incomingCount: node.incomingCount,
            outgoingCount: node.outgoingCount,
          },
        };
      }),
      ...visibleEdges.map((edge) => ({
        data: {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          label: `${formatEth(edge.amount, 3)} ${edge.assetSymbol} · H${edge.hopNumber}`,
          direction: edge.direction,
          hopNumber: edge.hopNumber,
          txHash: edge.txHash,
          amount: edge.amount,
          assetSymbol: edge.assetSymbol,
          timestamp: edge.timestamp,
        },
      })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.3,
      maxZoom: 2.8,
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
            'text-max-width': '150px',
            'text-background-color': isDark ? '#070D19' : '#F8FAFC',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
            width: 36,
            height: 36,
            'border-width': 2.5,
            'background-color': '#06B6D4',
            'border-color': isDark ? '#164E63' : '#A5F3FC',
          },
        },
        {
          selector: 'node[role="source"]',
          style: {
            'background-color': '#F97316',
            'border-color': '#FED7AA',
            width: 50,
            height: 50,
            'font-weight': 'bold',
            'font-size': '11px',
          },
        },
        {
          selector: 'node[role="destination"]',
          style: {
            'background-color': '#10B981',
            'border-color': '#A7F3D0',
            width: 46,
            height: 46,
            'font-weight': 'bold',
          },
        },
        {
          selector: 'node[role="intermediate"]',
          style: {
            'background-color': '#8B5CF6',
            'border-color': '#DDD6FE',
          },
        },
        {
          selector: 'node[riskCategory="High"], node[riskCategory="Critical"]',
          style: {
            'border-color': '#EF4444',
            'border-width': 4,
            shape: 'diamond',
          },
        },
        {
          selector: 'node[riskCategory="Medium"]',
          style: {
            'border-color': '#F59E0B',
            'border-width': 3.5,
          },
        },
        {
          selector: 'node[riskCategory="Low"]',
          style: {
            'border-color': '#22C55E',
            'border-width': 3.5,
          },
        },
        {
          selector: 'node.highlighted-node',
          style: {
            'border-width': 4,
            'border-color': '#F59E0B',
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
          selector: 'node.dimmed',
          style: {
            opacity: 0.28,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 2.2,
            'line-color': defaultEdgeColor,
            'target-arrow-color': defaultEdgeColor,
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            'control-point-step-size': 42,
            label: 'data(label)',
            'font-size': '9px',
            color: isDark ? '#CBD5E1' : '#334155',
            'text-background-color': isDark ? '#070D19' : '#FFFFFF',
            'text-background-opacity': 0.9,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge[direction="outgoing"]',
          style: {
            'line-color': '#F97316',
            'target-arrow-color': '#F97316',
          },
        },
        {
          selector: 'edge[direction="incoming"]',
          style: {
            'line-color': '#06B6D4',
            'target-arrow-color': '#06B6D4',
          },
        },
        {
          selector: 'edge.highlighted-edge',
          style: {
            width: 4.5,
            'line-color': '#F59E0B',
            'target-arrow-color': '#F59E0B',
            'z-index': 99,
          },
        },
        {
          selector: 'edge.dimmed',
          style: {
            opacity: 0.2,
          },
        },
      ],
      layout: buildLayoutConfig(layoutMode, false),
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.data('id');
      const found = visibleNodes.find((n) => n.id === id);
      if (found) onSelectNode(found);
    });

    cy.on('tap', 'edge', (evt) => {
      const id = evt.target.data('id');
      const found = visibleEdges.find((e) => e.id === id);
      if (found) onSelectEdge(found);
    });

    cy.on('mouseover', 'node', (evt) => {
      const id = evt.target.data('id');
      const found = visibleNodes.find((n) => n.id === id);
      if (!found) return;
      const riskStr = found.riskAssessment ? ` · Risk: ${found.riskAssessment.riskCategory}` : '';
      setHoveredInfo(
        `${found.shortAddress}${riskStr} · In: ${found.incomingCount} / Out: ${found.outgoingCount}`
      );
    });

    cy.on('mouseover', 'edge', (evt) => {
      const d = evt.target.data();
      const tsStr = d.timestamp ? ` · ${formatDateTime(d.timestamp)}` : '';
      setHoveredInfo(
        `Hop ${d.hopNumber}: ${shortenAddress(d.source)} → ${shortenAddress(d.target)} · ${formatEth(d.amount, 4)} ${d.assetSymbol}${tsStr}`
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
  }, [visibleNodes, visibleEdges, theme, layoutMode]);

  // Apply path / node / edge highlighting classes without rebuilding layout
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.nodes().removeClass('highlighted-node active-selected dimmed');
    cy.edges().removeClass('highlighted-edge dimmed');

    const hasPathOrEdgeHighlight = highlightedEdgeIds.size > 0;
    if (hasPathOrEdgeHighlight) {
      cy.edges().forEach((edge) => {
        if (highlightedEdgeIds.has(edge.id())) {
          edge.addClass('highlighted-edge');
        } else {
          edge.addClass('dimmed');
        }
      });
      cy.nodes().forEach((node) => {
        if (highlightedNodeIds.has(node.id())) {
          node.addClass('highlighted-node');
        } else {
          node.addClass('dimmed');
        }
      });
    }

    if (selectedNodeId) {
      cy.getElementById(selectedNodeId).addClass('active-selected').removeClass('dimmed');
    }
  }, [highlightedEdgeIds, highlightedNodeIds, selectedNodeId]);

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
    const cy = cyRef.current;
    if (!cy) return;
    cy.layout(buildLayoutConfig(layoutMode, true)).run();
  };

  return (
    <div className="wra-card p-5">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47] lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-500/12 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
              <Network className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Interactive Fund Flow Graph
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Drag nodes, scroll to zoom, click a wallet or edge to inspect details. Nodes and edges reflect retrieved on-chain transactions only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={layoutMode}
            onChange={(e) => setLayoutMode(e.target.value as LayoutMode)}
            aria-label="Graph layout mode"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
          >
            <option value="breadthfirst">Directed Flow Tree</option>
            <option value="concentric">Concentric Depth</option>
            <option value="circle">Circle Layout</option>
          </select>

          {activePath && (
            <button
              type="button"
              onClick={() => setSelectedPathOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                selectedPathOnly
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              {selectedPathOnly ? 'Selected Path Only' : 'Isolate Path'}
            </button>
          )}

          {(highlightedPathId || selectedEdgeId) && onClearHighlight && (
            <button
              type="button"
              onClick={() => {
                setSelectedPathOnly(false);
                onClearHighlight();
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300"
            >
              Clear Highlight
            </button>
          )}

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
              aria-label="Fit graph to screen"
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

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#F97316]" /> Source Wallet
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#10B981]" /> Destination Wallet
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#8B5CF6]" /> Multi-Hop Intermediate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#06B6D4]" /> Direct Counterparty
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rotate-45 border-2 border-[#EF4444] bg-transparent" /> High/Critical Risk Assessed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-[#F59E0B]" /> Highlighted Path / Tx
        </span>
        {hoveredInfo && (
          <span className="ml-auto rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-800 dark:border-[#263654] dark:bg-[#0D1526] dark:text-white">
            {hoveredInfo}
          </span>
        )}
      </div>

      {/* Cytoscape Canvas */}
      <div className="mt-4">
        <div
          ref={containerRef}
          className="h-[440px] w-full rounded-2xl border border-slate-200/90 bg-slate-50/90 dark:border-[#1E2D47] dark:bg-[#070D19]"
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
        <span>
          Displaying {visibleNodes.length} wallet node(s) &amp; {visibleEdges.length} directed transaction edge(s)
        </span>
        {activePath && (
          <span className="font-medium text-amber-600 dark:text-amber-300">
            Highlighting {activePath.pathId} ({activePath.totalHops} hop{activePath.totalHops > 1 ? 's' : ''})
          </span>
        )}
      </div>
    </div>
  );
}
