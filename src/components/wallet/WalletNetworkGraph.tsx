import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import cytoscape, { Core } from 'cytoscape';
import {
  ExternalLink,
  Filter,
  Maximize2,
  Network,
  RotateCcw,
  SearchCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BlockchainNetworkId, NetworkGraphEdge, NetworkGraphNode } from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';
import { CopyButton } from '@/components/common/CopyButton';
import { formatEth, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

interface WalletNetworkGraphProps {
  nodes: NetworkGraphNode[];
  edges: NetworkGraphEdge[];
  chain?: BlockchainNetworkId;
  symbol?: string;
  isDemo?: boolean;
}

type LayoutMode = 'concentric' | 'circle' | 'breadthfirst';

export function WalletNetworkGraph({
  nodes,
  edges,
  chain = 'ethereum',
  symbol = 'ETH',
  isDemo = false,
}: WalletNetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const { theme } = useTheme();
  const navigate = useNavigate();
  const network = getNetworkMeta(chain);

  const [layoutMode, setLayoutMode] = useState<LayoutMode>('concentric');
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [selectedNode, setSelectedNode] = useState<NetworkGraphNode | null>(
    () => nodes.find((n) => n.role === 'analyzed') ?? null
  );
  const [hoveredInfo, setHoveredInfo] = useState<string | null>(null);

  const visibleNodes = useMemo(() => {
    if (!flaggedOnly) return nodes;
    return nodes.filter((n) => n.role === 'analyzed' || n.role === 'flagged');
  }, [nodes, flaggedOnly]);

  const visibleNodeIds = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (e) => visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)
      ),
    [edges, visibleNodeIds]
  );

  useEffect(() => {
    setSelectedNode(nodes.find((n) => n.role === 'analyzed') ?? null);
  }, [nodes]);

  const buildLayoutConfig = (mode: LayoutMode, animate: boolean) => {
    if (mode === 'circle') {
      return { name: 'circle', animate, padding: 30 } as const;
    }
    if (mode === 'breadthfirst') {
      return {
        name: 'breadthfirst',
        directed: true,
        spacingFactor: 1.25,
        animate,
      } as const;
    }
    return {
      name: 'concentric',
      concentric: (node: cytoscape.NodeSingular) =>
        node.data('role') === 'analyzed' ? 10 : 1,
      levelWidth: () => 2,
      minNodeSpacing: 65,
      animate,
    } as const;
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const isDark = theme === 'dark';
    const labelColor = isDark ? '#F1F5F9' : '#0F172A';
    const edgeColor = isDark ? '#475569' : '#94A3B8';

    const elements = [
      ...visibleNodes.map((node) => ({
        data: {
          id: node.id,
          label: node.label,
          role: node.role,
          txCount: node.txCount,
          totalVolumeEth: node.totalVolumeEth,
          riskTag: node.riskTag ?? '',
        },
      })),
      ...visibleEdges.map((edge) => ({
        data: {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          label: `${edge.txCount} tx · ${formatEth(edge.totalVolumeEth, 2)} ${symbol}`,
          direction: edge.direction,
          txCount: edge.txCount,
          totalVolumeEth: edge.totalVolumeEth,
        },
      })),
    ];

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      minZoom: 0.4,
      maxZoom: 2.5,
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
            'text-max-width': '130px',
            'text-background-color': isDark ? '#070D19' : '#F8FAFC',
            'text-background-opacity': 0.85,
            'text-background-padding': '2px',
            width: 36,
            height: 36,
            'border-width': 2.5,
          },
        },
        {
          selector: 'node[role="analyzed"]',
          style: {
            'background-color': '#3B82F6',
            'border-color': '#93C5FD',
            width: 50,
            height: 50,
            'font-weight': 'bold',
            'font-size': '11px',
          },
        },
        {
          selector: 'node[role="ordinary"]',
          style: {
            'background-color': '#06B6D4',
            'border-color': isDark ? '#164E63' : '#A5F3FC',
          },
        },
        {
          selector: 'node[role="flagged"]',
          style: {
            'background-color': '#EF4444',
            'border-color': '#FCA5A5',
            shape: 'diamond',
            width: 42,
            height: 42,
          },
        },
        {
          selector: 'node:selected',
          style: {
            'border-width': 4.5,
            'border-color': '#F59E0B',
          },
        },
        {
          selector: 'edge',
          style: {
            width: 2.2,
            'line-color': edgeColor,
            'target-arrow-color': edgeColor,
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-size': '9px',
            color: isDark ? '#CBD5E1' : '#334155',
            'text-background-color': isDark ? '#070D19' : '#FFFFFF',
            'text-background-opacity': 0.9,
            'text-background-padding': '2px',
          },
        },
        {
          selector: 'edge[direction="bidirectional"]',
          style: {
            'source-arrow-shape': 'triangle',
            'source-arrow-color': '#3B82F6',
            'line-color': '#3B82F6',
            'target-arrow-color': '#3B82F6',
          },
        },
      ],
      layout: buildLayoutConfig(layoutMode, false),
    });

    cy.on('tap', 'node', (evt) => {
      const data = evt.target.data();
      const found = visibleNodes.find((n) => n.id === data.id) ?? null;
      setSelectedNode(found);
    });

    cy.on('mouseover', 'node', (evt) => {
      const data = evt.target.data();
      const tag = data.riskTag ? ` [${data.riskTag}]` : '';
      setHoveredInfo(
        `${data.label}${tag} — ${data.txCount} tx (${formatEth(data.totalVolumeEth)} ${symbol})`
      );
    });

    cy.on('mouseover', 'edge', (evt) => {
      const data = evt.target.data();
      setHoveredInfo(
        `Transfer Flow (${data.direction}): ${shortenAddress(data.source)} → ${shortenAddress(data.target)} · ${data.label}`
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
  }, [visibleNodes, visibleEdges, theme, symbol, layoutMode]);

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

  const flaggedCount = nodes.filter((n) => n.role === 'flagged').length;

  return (
    <div className="wra-card p-6">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47] lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/12 text-blue-600 dark:bg-sky-500/15 dark:text-sky-400">
              <Network className="h-4 w-4" />
            </span>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Interactive Counterparty Network Graph
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            {isDemo
              ? 'Derived strictly from illustrative sample transactions (drag to pan, scroll to zoom, hover edges/nodes).'
              : 'Observed direct counterparty relationships and transfer direction from public ledger history.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={layoutMode}
            onChange={(e) => setLayoutMode(e.target.value as LayoutMode)}
            aria-label="Graph layout algorithm"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200"
          >
            <option value="concentric">Concentric Layout</option>
            <option value="circle">Circle Layout</option>
            <option value="breadthfirst">Directed Tree</option>
          </select>

          <button
            type="button"
            onClick={() => setFlaggedOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              flaggedOnly
                ? 'border-red-500/40 bg-red-500/10 text-red-500'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            {flaggedOnly ? 'Showing Flagged Only' : `Flagged (${flaggedCount})`}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleZoom(1.2)}
              title="Zoom in"
              aria-label="Zoom in graph"
              className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-[#1e293b]"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.8)}
              title="Zoom out"
              aria-label="Zoom out graph"
              className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-[#1e293b]"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              title="Fit graph"
              aria-label="Fit graph to view"
              className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-[#1e293b]"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleResetLayout}
              title="Reset layout"
              aria-label="Reset graph layout"
              className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-[#1e293b]"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Legend & Hover Telemetry */}
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-[#94A3B8]">
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#38BDF8]" />
          <span>Target Wallet</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#14B8A6]" />
          <span>Counterparty</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rotate-45 bg-[#EF4444]" />
          <span>Verified Flagged Counterparty</span>
        </div>
        {hoveredInfo && (
          <span className="ml-auto rounded border border-slate-200 bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-800 dark:border-[#263449] dark:bg-[#111827] dark:text-[#F8FAFC]">
            {hoveredInfo}
          </span>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-4">
        <div
          ref={containerRef}
          className="h-[390px] w-full rounded-2xl border border-slate-200/90 bg-slate-50/90 dark:border-[#1E2D47] dark:bg-[#070D19] lg:col-span-3"
        />

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-slate-50/90 p-4 dark:border-[#1E2D47] dark:bg-[#0D1526]">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              Selected Node Inspector
            </h3>

            {selectedNode ? (
              <div className="mt-3 space-y-3 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-[#94A3B8]">Address</span>
                  <div className="mt-1 flex items-start justify-between gap-2">
                    <p className="break-all font-mono text-slate-900 dark:text-[#F8FAFC]">
                      {selectedNode.id}
                    </p>
                    <CopyButton
                      value={selectedNode.id}
                      label="Copy node address"
                      toastMessage="Node address copied"
                    />
                  </div>
                </div>

                <div>
                  <span className="text-slate-500 dark:text-[#94A3B8]">Role</span>
                  <p className="mt-0.5 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {selectedNode.role === 'analyzed'
                      ? 'Target Analyzed Wallet'
                      : selectedNode.role === 'flagged'
                        ? 'Flagged Counterparty'
                        : 'Connected Counterparty'}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#263449] dark:bg-[#172033]">
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Transfers
                    </span>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                      {selectedNode.txCount}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#263449] dark:bg-[#172033]">
                    <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                      Volume
                    </span>
                    <p className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                      {formatEth(selectedNode.totalVolumeEth, 2)} {symbol}
                    </p>
                  </div>
                </div>

                {selectedNode.riskTag && (
                  <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-red-600 dark:text-red-400">
                    <span className="font-semibold">Label:</span> {selectedNode.riskTag}
                  </div>
                )}

                {selectedNode.role !== 'analyzed' && (
                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/analyze?address=${encodeURIComponent(selectedNode.id)}&chain=${chain}`
                        )
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#38BDF8]/15 px-3 py-2 text-xs font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/25 dark:text-[#38BDF8]"
                    >
                      <SearchCheck className="h-3.5 w-3.5" />
                      Analyze This Address
                    </button>

                    {!isDemo && (
                      <a
                        href={`${network.explorerBaseUrl}/address/${selectedNode.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-[#38BDF8] hover:text-[#38BDF8] dark:border-[#263449] dark:bg-[#172033] dark:text-slate-300"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        View on {network.name}
                      </a>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500 dark:text-[#94A3B8]">
                Click any node in the graph to inspect its address, transfer count, and observed
                volume.
              </p>
            )}
          </div>

          <p className="mt-4 border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500 dark:border-[#263449] dark:text-[#94A3B8]">
            Rendering {visibleNodes.length} of {nodes.length} nodes &amp; {visibleEdges.length}{' '}
            directed edges.
          </p>
        </div>
      </div>
    </div>
  );
}
