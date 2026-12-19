import {
  CheckSquare,
  Download,
  Eye,
  Maximize2,
  RotateCcw,
  Shapes,
  Sparkles,
  Tag,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GraphLayoutMode } from '@/types/networkVisualization';

interface GraphToolbarProps {
  layoutMode: GraphLayoutMode;
  showLabels: boolean;
  showEdgeLabels: boolean;
  showClusterBoundaries: boolean;
  highlightSelectedConnections: boolean;
  visibleNodeCount: number;
  visibleEdgeCount: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  onResetLayout: () => void;
  onChangeLayout: (mode: GraphLayoutMode) => void;
  onToggleLabels: () => void;
  onToggleEdgeLabels: () => void;
  onToggleClusterBoundaries: () => void;
  onToggleHighlightConnections: () => void;
  onSelectAllVisible: () => void;
  onExportPng: () => void;
  onExportCsv: () => void;
  onExportJson: () => void;
}

const LAYOUT_OPTIONS: Array<{ value: GraphLayoutMode; label: string }> = [
  { value: 'cose', label: 'Force' },
  { value: 'breadthfirst', label: 'Hierarchical' },
  { value: 'circle', label: 'Circular' },
  { value: 'concentric', label: 'Concentric' },
];

export function GraphToolbar({
  layoutMode,
  showLabels,
  showEdgeLabels,
  showClusterBoundaries,
  highlightSelectedConnections,
  visibleNodeCount,
  visibleEdgeCount,
  onZoomIn,
  onZoomOut,
  onFit,
  onResetLayout,
  onChangeLayout,
  onToggleLabels,
  onToggleEdgeLabels,
  onToggleClusterBoundaries,
  onToggleHighlightConnections,
  onSelectAllVisible,
  onExportPng,
  onExportCsv,
  onExportJson,
}: GraphToolbarProps) {
  const iconBtn =
    'rounded-lg border border-slate-200/90 bg-white p-1.5 text-slate-600 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300 dark:hover:border-sky-500/40 dark:hover:text-sky-300';

  const toggleBtn = (active: boolean) =>
    `inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
      active
        ? 'border-blue-400 bg-blue-50 text-blue-700 dark:border-sky-500/50 dark:bg-sky-500/15 dark:text-sky-300'
        : 'border-slate-200/90 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-400'
    }`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-[#1E2D47] dark:bg-[#0D1526]/80">
      {/* Layout & Zoom Controls */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-200/90 bg-white dark:border-[#263654] dark:bg-[#131E34]">
          {LAYOUT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChangeLayout(opt.value)}
              className={`px-2 py-1 text-[10px] font-semibold transition ${
                layoutMode === opt.value
                  ? 'bg-amber-400 text-slate-900 dark:bg-amber-500 dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#1A2640]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <button type="button" onClick={onZoomIn} title="Zoom in" className={iconBtn}>
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={onZoomOut} title="Zoom out" className={iconBtn}>
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={onFit} title="Fit to screen" className={iconBtn}>
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={onResetLayout} title="Reset layout" className={iconBtn}>
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Display Toggles */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleLabels}
          className={toggleBtn(showLabels)}
          title="Toggle wallet labels"
        >
          <Tag className="h-3 w-3" /> Labels
        </button>
        <button
          type="button"
          onClick={onToggleEdgeLabels}
          className={toggleBtn(showEdgeLabels)}
          title="Toggle edge labels"
        >
          <Eye className="h-3 w-3" /> Edges
        </button>
        <button
          type="button"
          onClick={onToggleClusterBoundaries}
          className={toggleBtn(showClusterBoundaries)}
          title="Toggle cluster boundaries"
        >
          <Shapes className="h-3 w-3" /> Clusters
        </button>
        <button
          type="button"
          onClick={onToggleHighlightConnections}
          className={toggleBtn(highlightSelectedConnections)}
          title="Highlight connected edges"
        >
          <Sparkles className="h-3 w-3" /> Highlight
        </button>
        <button
          type="button"
          onClick={onSelectAllVisible}
          className={toggleBtn(false)}
          title="Select all visible nodes"
        >
          <CheckSquare className="h-3 w-3" /> Select All
        </button>
      </div>

      {/* Export Controls */}
      <div className="flex items-center gap-1.5">
        <span className="mr-1 hidden text-[10px] font-medium text-slate-400 xl:inline">
          {visibleNodeCount} nodes · {visibleEdgeCount} edges
        </span>
        <button
          type="button"
          onClick={onExportPng}
          title="Export graph as PNG"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300"
        >
          <Download className="h-3 w-3" /> PNG
        </button>
        <button
          type="button"
          onClick={onExportCsv}
          title="Export edges as CSV"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300"
        >
          CSV
        </button>
        <button
          type="button"
          onClick={onExportJson}
          title="Export graph as JSON"
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300"
        >
          JSON
        </button>
      </div>
    </div>
  );
}
