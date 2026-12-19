import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import cytoscape, { Core, ElementDefinition, Position } from 'cytoscape';
import {
  BookmarkPlus,
  Briefcase,
  ChevronRight,
  Copy,
  Minimize2,
  MousePointerClick,
  UserCheck,
} from 'lucide-react';
import {
  GraphLayoutMode,
  NetworkCluster,
  NetworkVizEdge,
  NetworkVizNode,
} from '@/types/networkVisualization';
import { useTheme } from '@/context/ThemeContext';
import { NODE_RISK_PALETTE, WalletNodeTooltip } from './WalletNode';
import { formatEdgeVolume } from './WalletEdge';
import { toast } from 'sonner';

export interface NetworkGraphHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  resetLayout: () => void;
  focusNode: (nodeId: string) => void;
  selectAllVisible: () => void;
  exportPng: () => string | null;
}

interface NetworkGraphProps {
  nodes: NetworkVizNode[];
  edges: NetworkVizEdge[];
  clusters: NetworkCluster[];
  rootWallet: string;
  layoutMode: GraphLayoutMode;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  selectedIds: string[];
  selectedClusterId: string | null;
  searchMatchIds: string[];
  showLabels: boolean;
  showEdgeLabels: boolean;
  showClusterBoundaries: boolean;
  highlightSelectedConnections: boolean;
  highlightBetweenOnly: boolean;
  collapsedParents: Set<string>;
  canCollapseNode: (nodeId: string) => boolean;
  onSelectNode: (node: NetworkVizNode | null) => void;
  onSelectEdge: (edge: NetworkVizEdge | null) => void;
  onMultiSelectChange: (ids: string[]) => void;
  onExpandNode: (address: string) => void;
  onCollapseNode: (address: string) => void;
  onOpenProfile: (address: string) => void;
  onAddToWatchlist: (address: string) => void;
  onAddToCase: (address: string) => void;
}

interface ContextMenuState {
  node: NetworkVizNode;
  x: number;
  y: number;
}

/**
 * Simple Monotone Chain 2D convex hull for cluster boundary overlays.
 */
function convexHull(points: Array<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  if (points.length <= 2) return points;
  const sorted = [...points].sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

  const lower: Array<{ x: number; y: number }> = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Array<{ x: number; y: number }> = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function buildLayoutOptions(mode: GraphLayoutMode, rootWallet: string) {
  switch (mode) {
    case 'breadthfirst':
      return {
        name: 'breadthfirst' as const,
        directed: true,
        padding: 48,
        spacingFactor: 1.25,
        roots: rootWallet ? `[id = "${rootWallet}"]` : undefined,
        animate: true,
        animationDuration: 350,
      };
    case 'circle':
      return {
        name: 'circle' as const,
        padding: 52,
        animate: true,
        animationDuration: 350,
      };
    case 'concentric':
      return {
        name: 'concentric' as const,
        padding: 48,
        minNodeSpacing: 52,
        animate: true,
        animationDuration: 350,
        concentric: (node: cytoscape.NodeSingular) => {
          if (node.data('isRoot')) return 100;
          const hop = Number(node.data('hopDistance') ?? 3);
          return Math.max(10, 80 - hop * 20);
        },
        levelWidth: () => 2,
      };
    default:
      return {
        name: 'cose' as const,
        padding: 54,
        animate: true,
        animationDuration: 400,
        nodeRepulsion: () => 6500,
        idealEdgeLength: () => 115,
        gravity: 0.35,
        numIter: 400,
      };
  }
}

export const NetworkGraph = forwardRef<NetworkGraphHandle, NetworkGraphProps>(
  function NetworkGraph(
    {
      nodes,
      edges,
      clusters,
      rootWallet,
      layoutMode,
      selectedNodeId,
      selectedEdgeId,
      selectedIds,
      selectedClusterId,
      searchMatchIds,
      showLabels,
      showEdgeLabels,
      showClusterBoundaries,
      highlightSelectedConnections,
      highlightBetweenOnly,
      canCollapseNode,
      onSelectNode,
      onSelectEdge,
      onMultiSelectChange,
      onExpandNode,
      onCollapseNode,
      onOpenProfile,
      onAddToWatchlist,
      onAddToCase,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const cyRef = useRef<Core | null>(null);
    const positionsRef = useRef<Map<string, Position>>(new Map());
    const lastLayoutRef = useRef<GraphLayoutMode>(layoutMode);
    const lastRootRef = useRef<string>(rootWallet);
    const suppressSelectSyncRef = useRef(false);

    const { theme } = useTheme();
    const isDark = theme === 'dark';

    const [tooltip, setTooltip] = useState<{ node: NetworkVizNode; x: number; y: number } | null>(
      null
    );
    const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

    // Latest callbacks/data refs so Cytoscape event listeners never go stale
    const nodesMapRef = useRef<Map<string, NetworkVizNode>>(new Map());
    const edgesMapRef = useRef<Map<string, NetworkVizEdge>>(new Map());
    const callbacksRef = useRef({
      onSelectNode,
      onSelectEdge,
      onMultiSelectChange,
      onExpandNode,
    });
    const overlayDataRef = useRef({
      clusters,
      selectedClusterId,
      showClusterBoundaries,
      isDark,
    });

    nodesMapRef.current = new Map(nodes.map((n) => [n.id, n]));
    edgesMapRef.current = new Map(edges.map((e) => [e.id, e]));
    callbacksRef.current = {
      onSelectNode,
      onSelectEdge,
      onMultiSelectChange,
      onExpandNode,
    };
    overlayDataRef.current = {
      clusters,
      selectedClusterId,
      showClusterBoundaries,
      isDark,
    };

    const drawClusterOverlay = useCallback(() => {
      const cy = cyRef.current;
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!cy || !canvas || !container) return;

      const { clusters: activeClusters, selectedClusterId: selCluster, showClusterBoundaries: show, isDark: dark } =
        overlayDataRef.current;

      const width = container.clientWidth;
      const height = container.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      if (!show || activeClusters.length === 0) return;

      for (const cluster of activeClusters) {
        const pts: Array<{ x: number; y: number }> = [];
        for (const id of cluster.nodeIds) {
          const el = cy.getElementById(id);
          if (el.length > 0 && el.isNode()) {
            const rp = el.renderedPosition();
            pts.push({ x: rp.x, y: rp.y });
          }
        }
        if (pts.length < 2) continue;

        const isSelected = selCluster === cluster.id;
        const pad = 34 * Math.min(Math.max(cy.zoom(), 0.55), 1.4);

        ctx.save();
        ctx.fillStyle = isSelected
          ? `${cluster.color}28`
          : dark
            ? `${cluster.color}16`
            : `${cluster.color}14`;
        ctx.strokeStyle = isSelected ? cluster.color : `${cluster.color}88`;
        ctx.lineWidth = isSelected ? 2.5 : 1.5;
        ctx.setLineDash(isSelected ? [] : [6, 5]);

        let labelX = pts[0].x;
        let labelY = pts[0].y;

        if (pts.length === 2) {
          const cx = (pts[0].x + pts[1].x) / 2;
          const cyPos = (pts[0].y + pts[1].y) / 2;
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          const rx = Math.hypot(dx, dy) / 2 + pad;
          const ry = pad;
          const angle = Math.atan2(dy, dx);
          ctx.translate(cx, cyPos);
          ctx.rotate(angle);
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          labelX = cx;
          labelY = Math.min(pts[0].y, pts[1].y) - pad - 6;
        } else {
          const hull = convexHull(pts);
          const centroid = hull.reduce(
            (acc, p) => ({ x: acc.x + p.x / hull.length, y: acc.y + p.y / hull.length }),
            { x: 0, y: 0 }
          );
          const expanded = hull.map((p) => {
            const vx = p.x - centroid.x;
            const vy = p.y - centroid.y;
            const len = Math.hypot(vx, vy) || 1;
            return {
              x: p.x + (vx / len) * pad,
              y: p.y + (vy / len) * pad,
            };
          });

          ctx.beginPath();
          expanded.forEach((p, idx) => {
            const prev = expanded[(idx - 1 + expanded.length) % expanded.length];
            const next = expanded[(idx + 1) % expanded.length];
            const mid1x = (prev.x + p.x) / 2;
            const mid1y = (prev.y + p.y) / 2;
            const mid2x = (p.x + next.x) / 2;
            const mid2y = (p.y + next.y) / 2;
            if (idx === 0) ctx.moveTo(mid1x, mid1y);
            ctx.quadraticCurveTo(p.x, p.y, mid2x, mid2y);
          });
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          labelX = centroid.x;
          labelY = Math.min(...expanded.map((p) => p.y)) - 8;
        }

        // Draw neutral cluster label pill
        const text = `${cluster.label} (${cluster.nodeCount})`;
        ctx.font = '600 10px Inter, system-ui, sans-serif';
        ctx.setLineDash([]);
        const tw = ctx.measureText(text).width;
        const bx = labelX - tw / 2 - 7;
        const by = labelY - 12;
        ctx.fillStyle = dark ? 'rgba(15, 25, 46, 0.88)' : 'rgba(255, 255, 255, 0.92)';
        ctx.strokeStyle = `${cluster.color}99`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + 14, 17, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = dark ? '#F1F5F9' : '#0F172A';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, labelX, by + 8.5);
        ctx.restore();
      }
    }, []);

    // Initialize Cytoscape once
    useEffect(() => {
      if (!containerRef.current) return;

      const cy = cytoscape({
        container: containerRef.current,
        elements: [],
        boxSelectionEnabled: true,
        selectionType: 'additive',
        minZoom: 0.25,
        maxZoom: 3.5,
        wheelSensitivity: 0.25,
      });

      cyRef.current = cy;

      cy.on('render pan zoom resize', () => {
        drawClusterOverlay();
      });

      cy.on('position', 'node', (evt) => {
        const node = evt.target;
        positionsRef.current.set(node.id(), { ...node.position() });
        drawClusterOverlay();
      });

      cy.on('tap', 'node', (evt) => {
        setContextMenu(null);
        const nodeData = nodesMapRef.current.get(evt.target.id());
        if (!nodeData) return;

        const originalEvt = evt.originalEvent as MouseEvent | undefined;
        const isMultiKey = Boolean(originalEvt?.ctrlKey || originalEvt?.metaKey || originalEvt?.shiftKey);

        if (isMultiKey) {
          // Let Cytoscape toggle selection then broadcast
          setTimeout(() => {
            const ids = cy.nodes(':selected').map((n) => n.id());
            callbacksRef.current.onMultiSelectChange(ids);
            callbacksRef.current.onSelectNode(nodeData);
          }, 0);
        } else {
          callbacksRef.current.onSelectEdge(null);
          callbacksRef.current.onSelectNode(nodeData);
          callbacksRef.current.onMultiSelectChange([nodeData.id]);
        }
      });

      cy.on('dbltap', 'node', (evt) => {
        setContextMenu(null);
        const nodeData = nodesMapRef.current.get(evt.target.id());
        if (nodeData) {
          callbacksRef.current.onExpandNode(nodeData.address);
        }
      });

      cy.on('tap', 'edge', (evt) => {
        setContextMenu(null);
        const edgeData = edgesMapRef.current.get(evt.target.id());
        if (edgeData) {
          callbacksRef.current.onSelectNode(null);
          callbacksRef.current.onSelectEdge(edgeData);
        }
      });

      cy.on('tap', (evt) => {
        if (evt.target === cy) {
          setContextMenu(null);
          callbacksRef.current.onSelectNode(null);
          callbacksRef.current.onSelectEdge(null);
          callbacksRef.current.onMultiSelectChange([]);
        }
      });

      cy.on('boxselect', () => {
        setTimeout(() => {
          const ids = cy.nodes(':selected').map((n) => n.id());
          callbacksRef.current.onMultiSelectChange(ids);
        }, 0);
      });

      cy.on('mouseover', 'node', (evt) => {
        const nodeData = nodesMapRef.current.get(evt.target.id());
        const rp = evt.target.renderedPosition();
        if (nodeData) {
          setTooltip({ node: nodeData, x: rp.x, y: rp.y });
        }
      });

      cy.on('mousemove', 'node', (evt) => {
        const nodeData = nodesMapRef.current.get(evt.target.id());
        const rp = evt.target.renderedPosition();
        if (nodeData) {
          setTooltip({ node: nodeData, x: rp.x, y: rp.y });
        }
      });

      cy.on('mouseout', 'node', () => {
        setTooltip(null);
      });

      cy.on('cxttap', 'node', (evt) => {
        evt.originalEvent?.preventDefault?.();
        const nodeData = nodesMapRef.current.get(evt.target.id());
        if (!nodeData) return;
        setTooltip(null);
        const rp = evt.target.renderedPosition();
        setContextMenu({
          node: nodeData,
          x: Math.min(rp.x + 8, (containerRef.current?.clientWidth || 500) - 210),
          y: Math.min(rp.y + 8, (containerRef.current?.clientHeight || 400) - 270),
        });
      });

      const handleResize = () => {
        cy.resize();
        drawClusterOverlay();
      };
      window.addEventListener('resize', handleResize);

      return () => {
        window.removeEventListener('resize', handleResize);
        cy.destroy();
        cyRef.current = null;
      };
    }, [drawClusterOverlay]);

    // Sync Cytoscape elements while preserving existing node positions
    useEffect(() => {
      const cy = cyRef.current;
      if (!cy) return;

      const rootChanged = lastRootRef.current !== rootWallet;
      const layoutChanged = lastLayoutRef.current !== layoutMode;
      if (rootChanged) {
        positionsRef.current.clear();
        lastRootRef.current = rootWallet;
      }

      const existingIds = new Set(cy.nodes().map((n) => n.id()));
      const incomingNodeIds = new Set(nodes.map((n) => n.id));
      let hasNewNodes = false;

      // Remove nodes/edges no longer visible
      cy.batch(() => {
        cy.nodes().forEach((n) => {
          if (!incomingNodeIds.has(n.id())) {
            cy.remove(n);
          }
        });

        const incomingEdgeIds = new Set(edges.map((e) => e.id));
        cy.edges().forEach((e) => {
          if (!incomingEdgeIds.has(e.id())) {
            cy.remove(e);
          }
        });

        // Add or update nodes
        const toAdd: ElementDefinition[] = [];
        nodes.forEach((n, idx) => {
          const palette = NODE_RISK_PALETTE[n.riskCategory] || NODE_RISK_PALETTE.Unknown;
          const displayLabel = n.isRoot
            ? `ROOT\n${n.shortAddress}`
            : n.riskScore !== null
              ? `${n.shortAddress}\n${Math.round(n.riskScore)}`
              : n.shortAddress;
          const size = n.isRoot
            ? 48
            : Math.min(42, Math.max(28, 26 + Math.sqrt(n.connectionCount || 1) * 5));

          const data = {
            id: n.id,
            label: displayLabel,
            bgColor: palette.bg,
            borderColor: palette.border,
            size,
            isRoot: n.isRoot,
            isContract: n.isContract,
            hopDistance: n.hopDistance,
            riskCategory: n.riskCategory,
            connectionCount: n.connectionCount,
          };

          const existing = cy.getElementById(n.id);
          if (existing.length > 0) {
            existing.data(data);
          } else {
            hasNewNodes = true;
            let position = positionsRef.current.get(n.id);
            if (!position && !rootChanged && existingIds.size > 0) {
              // Place newly expanded node radially around its parent (preserving existing positions!)
              const parentPos = n.expandedFrom
                ? positionsRef.current.get(n.expandedFrom)
                : positionsRef.current.get(rootWallet);
              if (parentPos) {
                const angle = ((idx * 2.39996) % (Math.PI * 2));
                const radius = 125 + (idx % 3) * 32;
                position = {
                  x: parentPos.x + Math.cos(angle) * radius,
                  y: parentPos.y + Math.sin(angle) * radius,
                };
              }
            }
            toAdd.push({ data, position });
          }
        });

        // Add or update edges
        edges.forEach((e) => {
          if (!incomingNodeIds.has(e.source) || !incomingNodeIds.has(e.target)) return;
          const edgeLabel = `${e.transactionCount} tx${e.volume !== null && e.assetSymbol ? ` · ${e.volume} ${e.assetSymbol}` : ''}`;
          const edgeColor = e.isNew
            ? '#0EA5E9'
            : e.riskAssociation
              ? '#EF4444'
              : e.sharedRelationship
                ? '#8B5CF6'
                : isDark
                  ? '#475569'
                  : '#94A3B8';

          const data = {
            id: e.id,
            source: e.source,
            target: e.target,
            label: edgeLabel,
            edgeColor,
            width: Math.min(5, Math.max(1.5, 1 + Math.log2(e.transactionCount + 1) * 1.1)),
            isRisk: Boolean(e.riskAssociation),
            isShared: Boolean(e.sharedRelationship),
            isNew: Boolean(e.isNew),
          };

          const existing = cy.getElementById(e.id);
          if (existing.length > 0) {
            existing.data(data);
          } else {
            toAdd.push({ data });
          }
        });

        if (toAdd.length > 0) {
          cy.add(toAdd);
        }
      });

      // Run layout only on initial load, root change, or explicit layout mode switch
      if (nodes.length > 0 && (rootChanged || layoutChanged || existingIds.size === 0)) {
        lastLayoutRef.current = layoutMode;
        const layout = cy.layout(buildLayoutOptions(layoutMode, rootWallet));
        layout.one('layoutstop', () => {
          cy.nodes().forEach((n) => {
            positionsRef.current.set(n.id(), { ...n.position() });
          });
          drawClusterOverlay();
        });
        layout.run();
      } else if (hasNewNodes) {
        drawClusterOverlay();
      } else {
        drawClusterOverlay();
      }
    }, [nodes, edges, rootWallet, layoutMode, isDark, drawClusterOverlay]);

    // Update Cytoscape stylesheet dynamically for theme, labels, highlights & selections
    useEffect(() => {
      const cy = cyRef.current;
      if (!cy) return;

      const labelColor = isDark ? '#E2E8F0' : '#0F172A';
      const labelBg = isDark ? 'rgba(15, 25, 46, 0.85)' : 'rgba(255, 255, 255, 0.88)';
      const edgeTextColor = isDark ? '#CBD5E1' : '#334155';

      cy.style([
        {
          selector: 'node',
          style: {
            'background-color': 'data(bgColor)',
            'border-color': 'data(borderColor)',
            'border-width': 2.5,
            width: 'data(size)',
            height: 'data(size)',
            shape: 'ellipse',
            label: showLabels ? 'data(label)' : '',
            'font-size': 9,
            'font-family': 'Inter, ui-monospace, monospace',
            'font-weight': 600,
            color: labelColor,
            'text-valign': 'bottom',
            'text-margin-y': 5,
            'text-wrap': 'wrap',
            'text-background-color': labelBg,
            'text-background-opacity': showLabels ? 0.9 : 0,
            'text-background-padding': '2px',
            'text-background-shape': 'roundrectangle',
            'transition-property': 'opacity, border-width, border-color',
            'transition-duration': 150,
          },
        },
        {
          selector: 'node[?isContract]',
          style: {
            shape: 'round-rectangle',
          },
        },
        {
          selector: 'node[?isRoot]',
          style: {
            'border-color': '#F59E0B',
            'border-width': 4,
            'font-weight': 700,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'data(width)',
            'line-color': 'data(edgeColor)',
            'target-arrow-color': 'data(edgeColor)',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 0.9,
            'curve-style': 'bezier',
            opacity: 0.78,
            label: showEdgeLabels ? 'data(label)' : '',
            'font-size': 8.5,
            'font-family': 'Inter, ui-monospace, monospace',
            color: edgeTextColor,
            'text-background-color': labelBg,
            'text-background-opacity': showEdgeLabels ? 0.9 : 0,
            'text-background-padding': '2px',
            'text-background-shape': 'roundrectangle',
          },
        },
        {
          selector: 'edge[?isRisk]',
          style: {
            'line-style': 'solid',
            opacity: 0.92,
          },
        },
        {
          selector: 'edge[?isShared]',
          style: {
            'line-style': 'dashed',
          },
        },
        {
          selector: '.dimmed',
          style: {
            opacity: 0.16,
          },
        },
        {
          selector: '.highlighted',
          style: {
            opacity: 1,
            'border-color': '#F59E0B',
            'border-width': 4,
            'line-color': '#F59E0B',
            'target-arrow-color': '#F59E0B',
            'z-index': 20,
          },
        },
        {
          selector: '.search-match',
          style: {
            'border-color': '#0EA5E9',
            'border-width': 5,
            opacity: 1,
          },
        },
        {
          selector: 'node:selected',
          style: {
            'border-color': '#2563EB',
            'border-width': 4.5,
            opacity: 1,
          },
        },
        {
          selector: 'edge:selected',
          style: {
            'line-color': '#2563EB',
            'target-arrow-color': '#2563EB',
            width: 4,
            opacity: 1,
          },
        },
      ]);
    }, [isDark, showLabels, showEdgeLabels]);

    // Sync selection & highlighting classes
    useEffect(() => {
      const cy = cyRef.current;
      if (!cy) return;

      suppressSelectSyncRef.current = true;
      cy.batch(() => {
        cy.elements().removeClass('dimmed highlighted search-match');
        cy.elements().unselect();

        const multiSet = new Set(selectedIds);
        selectedIds.forEach((id) => {
          const el = cy.getElementById(id);
          if (el.length > 0) el.select();
        });
        if (selectedNodeId) {
          const el = cy.getElementById(selectedNodeId);
          if (el.length > 0) el.select();
        }
        if (selectedEdgeId) {
          const el = cy.getElementById(selectedEdgeId);
          if (el.length > 0) el.select();
        }

        // Highlight search matches
        if (searchMatchIds.length > 0) {
          searchMatchIds.forEach((id) => {
            cy.getElementById(id).addClass('search-match');
          });
        }

        // Highlight cluster members
        if (selectedClusterId) {
          const cluster = clusters.find((c) => c.id === selectedClusterId);
          if (cluster) {
            const memberSet = new Set(cluster.nodeIds);
            cy.elements().addClass('dimmed');
            cluster.nodeIds.forEach((nid) => {
              const el = cy.getElementById(nid);
              el.removeClass('dimmed').addClass('highlighted');
            });
            cy.edges().forEach((e) => {
              if (memberSet.has(e.data('source')) && memberSet.has(e.data('target'))) {
                e.removeClass('dimmed').addClass('highlighted');
              }
            });
            return;
          }
        }

        // Highlight connections strictly between multi-selected wallets
        if (highlightBetweenOnly && multiSet.size >= 2) {
          cy.elements().addClass('dimmed');
          multiSet.forEach((id) => {
            cy.getElementById(id).removeClass('dimmed').addClass('highlighted');
          });
          cy.edges().forEach((e) => {
            if (multiSet.has(e.data('source')) && multiSet.has(e.data('target'))) {
              e.removeClass('dimmed').addClass('highlighted');
            }
          });
          return;
        }

        // Highlight neighborhood of selected node
        if (highlightSelectedConnections && selectedNodeId && multiSet.size <= 1) {
          const focus = cy.getElementById(selectedNodeId);
          if (focus.length > 0) {
            cy.elements().addClass('dimmed');
            const hood = focus.closedNeighborhood();
            hood.removeClass('dimmed');
            hood.edges().addClass('highlighted');
          }
        }
      });
      suppressSelectSyncRef.current = false;
      drawClusterOverlay();
    }, [
      selectedIds,
      selectedNodeId,
      selectedEdgeId,
      selectedClusterId,
      clusters,
      searchMatchIds,
      highlightSelectedConnections,
      highlightBetweenOnly,
      drawClusterOverlay,
    ]);

    // Imperative API for GraphToolbar & page
    useImperativeHandle(ref, () => ({
      zoomIn: () => {
        const cy = cyRef.current;
        if (!cy) return;
        cy.zoom({ level: Math.min(cy.zoom() * 1.25, 3.5), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
      },
      zoomOut: () => {
        const cy = cyRef.current;
        if (!cy) return;
        cy.zoom({ level: Math.max(cy.zoom() * 0.8, 0.25), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
      },
      fit: () => {
        cyRef.current?.fit(undefined, 48);
      },
      resetLayout: () => {
        const cy = cyRef.current;
        if (!cy) return;
        positionsRef.current.clear();
        const layout = cy.layout(buildLayoutOptions(layoutMode, rootWallet));
        layout.one('layoutstop', () => {
          cy.nodes().forEach((n) => {
            positionsRef.current.set(n.id(), { ...n.position() });
          });
          cy.fit(undefined, 48);
          drawClusterOverlay();
        });
        layout.run();
      },
      focusNode: (nodeId: string) => {
        const cy = cyRef.current;
        if (!cy) return;
        const el = cy.getElementById(nodeId);
        if (el.length > 0) {
          cy.animate({
            center: { eles: el },
            zoom: Math.max(cy.zoom(), 1.35),
            duration: 300,
          });
        }
      },
      selectAllVisible: () => {
        const cy = cyRef.current;
        if (!cy) return;
        const ids = cy.nodes().map((n) => n.id());
        onMultiSelectChange(ids);
      },
      exportPng: () => {
        const cy = cyRef.current;
        if (!cy) return null;
        return cy.png({
          full: true,
          scale: 2,
          bg: isDark ? '#0D1526' : '#FFFFFF',
        });
      },
    }));

    return (
      <div
        className="relative h-[560px] w-full overflow-hidden bg-slate-50/70 dark:bg-[#0A1120] sm:h-[620px]"
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Synchronized Cluster Boundary Overlay Canvas */}
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {/* Cytoscape Interactive Layer */}
        <div ref={containerRef} className="relative z-10 h-full w-full" />

        {/* Hover Tooltip */}
        {tooltip && !contextMenu && (
          <WalletNodeTooltip node={tooltip.node} x={tooltip.x} y={tooltip.y} />
        )}

        {/* Right-Click Context Menu */}
        {contextMenu && (
          <div
            className="absolute z-40 w-52 overflow-hidden rounded-xl border border-slate-200/90 bg-white py-1 shadow-2xl dark:border-[#263654] dark:bg-[#131E34]"
            style={{ left: contextMenu.x, top: contextMenu.y }}
          >
            <div className="border-b border-slate-100 px-3 py-2 dark:border-[#1E2D47]">
              <p className="truncate font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                {contextMenu.node.shortAddress}
              </p>
              <p className="text-[10px] text-slate-500">
                {contextMenu.node.riskCategory} Risk · {contextMenu.node.connectionCount} conn.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onSelectNode(contextMenu.node);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#1A2640]"
            >
              <MousePointerClick className="h-3.5 w-3.5 text-blue-500" /> Inspect Wallet
            </button>
            <button
              type="button"
              onClick={() => {
                onExpandNode(contextMenu.node.address);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#1A2640]"
            >
              <ChevronRight className="h-3.5 w-3.5 text-amber-500" /> Expand Connections
            </button>
            {canCollapseNode(contextMenu.node.address) && (
              <button
                type="button"
                onClick={() => {
                  onCollapseNode(contextMenu.node.address);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#1A2640]"
              >
                <Minimize2 className="h-3.5 w-3.5 text-slate-500" /> Collapse Connections
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(contextMenu.node.address);
                toast.success('Wallet address copied');
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#1A2640]"
            >
              <Copy className="h-3.5 w-3.5 text-slate-500" /> Copy Full Address
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenProfile(contextMenu.node.address);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#1A2640]"
            >
              <UserCheck className="h-3.5 w-3.5 text-cyan-500" /> Intelligence Profile
            </button>
            <button
              type="button"
              onClick={() => {
                onAddToWatchlist(contextMenu.node.address);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#1A2640]"
            >
              <BookmarkPlus className="h-3.5 w-3.5 text-emerald-500" /> Add to Watchlist
            </button>
            <button
              type="button"
              onClick={() => {
                onAddToCase(contextMenu.node.address);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#1A2640]"
            >
              <Briefcase className="h-3.5 w-3.5 text-pink-500" /> Add to Case
            </button>
          </div>
        )}

        {/* Selected Edge Floating Hint */}
        {selectedEdgeId && edgesMapRef.current.has(selectedEdgeId) && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 rounded-xl border border-slate-200/90 bg-white/90 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-md backdrop-blur dark:border-[#263654] dark:bg-[#131E34]/90 dark:text-slate-200">
            Edge selected: {edgesMapRef.current.get(selectedEdgeId)!.transactionCount} tx ·{' '}
            {formatEdgeVolume(edgesMapRef.current.get(selectedEdgeId)!)}
          </div>
        )}
      </div>
    );
  }
);
