import { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { Core } from 'cytoscape';
import {
  Maximize2,
  Network,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CounterpartyGraphEdge,
  CounterpartyGraphNode,
} from '@/types/walletComparison';
import { useTheme } from '@/context/ThemeContext';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';

interface CounterpartyNetworkGraphProps {
  nodes: CounterpartyGraphNode[];
  edges: CounterpartyGraphEdge[];
  truncated?: boolean;
}

type LayoutMode = 'cose' | 'concentric' | 'circle';

const WALLET_NODE_COLORS = ['#2563EB', '#7C3AED', '#0891B2', '#D97706'];

export function CounterpartyNetworkGraph({
  nodes,
  edges,
  truncated = false,
}: CounterpartyNetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const { theme } = useTheme();

  const [layoutMode, setLayoutMode] = useState<LayoutMode>('concentric');
  const [selectedNode, setSelectedNode] = useState<CounterpartyGraphNode | null>(
    () => nodes[0] ?? null
  );
  const [selectedEdge, setSelectedEdge] = useState<CounterpartyGraphEdge | null>(null);

  useEffect(() => {
    setSelectedNode(nodes[0] ?? null);
    setSelectedEdge(null);
  }, [nodes]);

  const connectedEdgesForNode = useMemo(() => {
    if (!selectedNode) return [];
    return edges.filter(
      (e) => e.source === selectedNode.id || e.target === selectedNode.id
    );
  }, [edges, selectedNode]);

  const buildLayoutConfig = (mode: LayoutMode) => {
    if (mode === 'circle') {
      return { name: 'circle', animate: false, padding: 36 } as const;
    }
    if (mode === 'cose') {
      return {
        name: 'cose',
        animate: false,
        padding: 36,
        nodeRepulsion: () => 8000,
      } as const;
    }
    return {
      name: 'concentric',
      concentric: (node: cytoscape.NodeSingular) =>
        node.data('nodeType') === 'selected_wallet' ? 10 : 1,
      levelWidth: () => 2,
      minNodeSpacing: 60,
      animate: false,
      padding: 36,
    } as const;
  };

  useEffect(() => {
    if (!containerRef.current || nodes.length === 0) return;

    const isDark = theme === 'dark';
    const labelColor = isDark ? '#F1F5F9' : '#0F172A';
    const edgeColor = isDark ? '#475569' : '#94A3B8';

    const elements = [
      ...nodes.map((node) => ({
        data: {
          id: node.id,
          label: node.label,
          nodeType: node.nodeType,
          walletColor:
            node.nodeType === 'selected_wallet'
              ? WALLET_NODE_COLORS[(node.walletIndex ?? 0) % WALLET_NODE_COLORS.length]
              : node.flagged
                ? '#EF4444'
                : '#10B981',
          flagged: Boolean(node.flagged),
        },
      })),
      ...edges.map((edge) => ({
        data: {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          label: `${edge.txCount} tx`,
          direction: edge.direction,
        },
      })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.35,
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
            'text-valign': 'bottom',
            'text-margin-y': 6,
            'text-wrap': 'ellipsis',
            'text-max-width': '130px',
            'text-background-color': isDark ? '#070D19' : '#F8FAFC',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
            'background-color': 'data(walletColor)',
            'border-width': 2.5,
            'border-color': isDark ? '#E2E8F0' : '#FFFFFF',
            width: 34,
            height: 34,
          },
        },
        {
          selector: 'node[nodeType="selected_wallet"]',
          style: {
            shape: 'round-rectangle',
            width: 48,
            height: 48,
            'border-width': 3,
            'border-color': '#FFC400',
            'font-size': '11px',
          },
        },
        {
          selector: 'node:selected',
          style: {
            'border-width': 4,
            'border-color': '#38BDF8',
          },
        },
        {
          selector: 'edge',
          style: {
            width: 2,
            'line-color': edgeColor,
            'target-arrow-color': edgeColor,
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-size': '9px',
            color: isDark ? '#CBD5E1' : '#475569',
            'text-background-color': isDark ? '#0D1526' : '#FFFFFF',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge[direction="direct"]',
          style: {
            'line-style': 'dashed',
            'line-color': '#F59E0B',
            'target-arrow-color': '#F59E0B',
            width: 2.5,
          },
        },
        {
          selector: 'edge:selected',
          style: {
            width: 3.5,
            'line-color': '#38BDF8',
            'target-arrow-color': '#38BDF8',
          },
        },
      ],
      layout: buildLayoutConfig(layoutMode),
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      const found = nodes.find((n) => n.id === id) ?? null;
      setSelectedNode(found);
      setSelectedEdge(null);
    });

    cy.on('tap', 'edge', (evt) => {
      const id = evt.target.id();
      const found = edges.find((e) => e.id === id) ?? null;
      setSelectedEdge(found);
      setSelectedNode(null);
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [nodes, edges, layoutMode, theme]);

  const handleZoom = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: cy.zoom() * factor,
      renderedPosition: {
        x: cy.width() / 2,
        y: cy.height() / 2,
      },
    });
  };

  const handleFit = () => {
    cyRef.current?.fit(undefined, 36);
  };

  const handleResetLayout = () => {
    cyRef.current?.layout(buildLayoutConfig(layoutMode)).run();
  };

  const hasCommonEdges = edges.length > 0;

  return (
    <div className="wra-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            <Network className="h-4 w-4 text-purple-600 dark:text-purple-400" />
            <span>Common Counterparty Network Graph</span>
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Click any node or edge to inspect recorded transaction links. Drag to pan, scroll or use controls to zoom.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Graph layout"
            value={layoutMode}
            onChange={(e) => setLayoutMode(e.target.value as LayoutMode)}
            className="wra-select py-1.5 text-xs"
          >
            <option value="concentric">Concentric</option>
            <option value="cose">Force-Directed</option>
            <option value="circle">Circle</option>
          </select>

          <button
            type="button"
            onClick={() => handleZoom(1.25)}
            title="Zoom in"
            aria-label="Zoom in"
            className="wra-btn-secondary p-2"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(0.8)}
            title="Zoom out"
            aria-label="Zoom out"
            className="wra-btn-secondary p-2"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFit}
            title="Fit graph"
            aria-label="Fit graph"
            className="wra-btn-secondary p-2"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleResetLayout}
            title="Re-run layout"
            aria-label="Re-run layout"
            className="wra-btn-secondary p-2"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border-2 border-[#FFC400] bg-blue-600" />
          Selected Wallet
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-emerald-500" />
          Common Counterparty
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-red-500" />
          Flagged Counterparty
        </span>
        {truncated && (
          <span className="text-amber-600 dark:text-amber-400">
            Showing top 40 common counterparties in graph for readability.
          </span>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="relative h-[380px] overflow-hidden rounded-xl border border-slate-200/90 bg-slate-50/70 dark:border-[#1E2D47] dark:bg-[#070D19] lg:col-span-8">
          <div ref={containerRef} className="h-full w-full" />
          {!hasCommonEdges && (
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 rounded-lg border border-slate-200/80 bg-white/90 px-3 py-2 text-center text-[11px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#0D1526]/90 dark:text-slate-300">
              No shared counterparty edges observed between the selected wallets in this window.
            </div>
          )}
        </div>

        {/* Node / Edge Inspector */}
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526] lg:col-span-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Selection Inspector
          </h4>

          {selectedNode ? (
            <div className="mt-3 space-y-3 text-xs">
              <div>
                <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:bg-blue-500/15 dark:text-sky-300">
                  {selectedNode.nodeType === 'selected_wallet'
                    ? 'Selected Wallet'
                    : 'Common Counterparty'}
                </span>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="break-all font-mono text-[11px] font-semibold text-slate-900 dark:text-white">
                    {selectedNode.address}
                  </span>
                  <CopyButton
                    value={selectedNode.address}
                    label="Copy selected node address"
                    toastMessage="Address copied"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <span className="text-[10px] text-slate-500">Observed Tx</span>
                  <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                    {selectedNode.txCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <span className="text-[10px] text-slate-500">Native Volume</span>
                  <p className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                    {formatEth(selectedNode.totalNativeVolume, 3)} {selectedNode.nativeSymbol}
                  </p>
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Connected Links ({connectedEdgesForNode.length})
                </p>
                {connectedEdgesForNode.length === 0 ? (
                  <p className="text-[11px] text-slate-500">No shared edges attached.</p>
                ) : (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto">
                    {connectedEdgesForNode.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => {
                          setSelectedEdge(e);
                          setSelectedNode(null);
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-left text-[11px] transition hover:border-blue-300 dark:border-[#1E2D47] dark:bg-[#131E34] dark:hover:border-sky-500/40"
                      >
                        <div className="flex items-center justify-between font-mono font-semibold text-slate-800 dark:text-slate-200">
                          <span>
                            {shortenAddress(e.source)} → {shortenAddress(e.target)}
                          </span>
                          <span>{e.txCount} tx</span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {formatEth(e.totalNativeVolume, 4)} {e.nativeSymbol} · {e.direction}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : selectedEdge ? (
            <div className="mt-3 space-y-3 text-xs">
              <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-bold uppercase text-purple-700 dark:bg-purple-500/15 dark:text-purple-300">
                Transaction Link ({selectedEdge.direction})
              </span>
              <p className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {shortenAddress(selectedEdge.walletAddress)} ↔{' '}
                {shortenAddress(selectedEdge.counterpartyAddress)}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {selectedEdge.txCount} recorded tx ·{' '}
                {formatEth(selectedEdge.totalNativeVolume, 4)} {selectedEdge.nativeSymbol}
              </p>

              <div className="max-h-48 space-y-1.5 overflow-y-auto">
                {selectedEdge.sampleTxRefs.map((ref) => (
                  <div
                    key={ref.hash}
                    className="rounded-lg border border-slate-200 bg-white p-2 font-mono text-[10px] dark:border-[#1E2D47] dark:bg-[#131E34]"
                  >
                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                      {ref.hash}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      {formatEth(ref.value, 4)} {selectedEdge.nativeSymbol} ·{' '}
                      {formatDateTime(ref.timestamp)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              Select a node or edge on the graph to view its recorded transaction details.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
