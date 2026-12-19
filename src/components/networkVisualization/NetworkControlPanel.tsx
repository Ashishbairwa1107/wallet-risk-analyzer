import {
  ChevronDown,
  ChevronRight,
  Expand,
  Minimize2,
  Search,
  Shrink,
} from 'lucide-react';
import {
  ClusterAlgorithm,
  ClusterRiskFilter,
  NetworkCluster,
  NetworkFilterState,
} from '@/types/networkVisualization';
import { NetworkFilters } from './NetworkFilters';
import { ClusterHighlightControls } from './ClusterHighlight';

interface NetworkControlPanelProps {
  searchQuery: string;
  searchMatchCount: number;
  depth: number;
  loading: boolean;
  expanding: boolean;
  selectedNodeId: string | null;
  canCollapseSelected: boolean;
  filters: NetworkFilterState;
  clusters: NetworkCluster[];
  selectedClusterId: string | null;
  clusterAlgorithm: ClusterAlgorithm;
  detectingClusters: boolean;
  onSearchChange: (q: string) => void;
  onFocusSearchMatch: () => void;
  onChangeDepth: (depth: number) => void;
  onExpandSelected: () => void;
  onCollapseSelected: () => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onChangeFilters: (next: NetworkFilterState) => void;
  onResetFilters: () => void;
  onSelectCluster: (clusterId: string | null) => void;
  onChangeClusterRiskFilter: (filter: ClusterRiskFilter) => void;
  onChangeClusterAlgorithm: (algo: ClusterAlgorithm) => void;
  onRedetectClusters: () => void;
  onToggleBoundaries: () => void;
}

export function NetworkControlPanel({
  searchQuery,
  searchMatchCount,
  depth,
  loading,
  expanding,
  selectedNodeId,
  canCollapseSelected,
  filters,
  clusters,
  selectedClusterId,
  clusterAlgorithm,
  detectingClusters,
  onSearchChange,
  onFocusSearchMatch,
  onChangeDepth,
  onExpandSelected,
  onCollapseSelected,
  onExpandAll,
  onCollapseAll,
  onChangeFilters,
  onResetFilters,
  onSelectCluster,
  onChangeClusterRiskFilter,
  onChangeClusterAlgorithm,
  onRedetectClusters,
  onToggleBoundaries,
}: NetworkControlPanelProps) {
  return (
    <aside className="flex flex-col gap-4 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm dark:border-[#1E2D47] dark:bg-[#131E34]">
      {/* Graph Wallet Search */}
      <div>
        <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
          <Search className="h-3.5 w-3.5 text-amber-500" />
          Search In Graph
        </label>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onFocusSearchMatch();
            }}
            placeholder="0x address or label..."
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-amber-400 focus:bg-white dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onFocusSearchMatch}
            disabled={!searchQuery.trim() || searchMatchCount === 0}
            className="rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-500 disabled:opacity-40"
          >
            Go
          </button>
        </div>
        {searchQuery.trim() && (
          <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
            {searchMatchCount} matching node{searchMatchCount === 1 ? '' : 's'} visible
          </p>
        )}
      </div>

      <hr className="border-slate-200/70 dark:border-[#1E2D47]" />

      {/* Connection Depth & Expand/Collapse */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Connection Depth
          </span>
          <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
            Level {depth}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1">
          {[1, 2, 3, 4, 5].map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => onChangeDepth(lvl)}
              disabled={loading}
              title={
                lvl === 1
                  ? 'Level 1: Direct counterparties'
                  : lvl === 2
                    ? 'Level 2: Counterparties of counterparties'
                    : lvl === 3
                      ? 'Level 3: Extended relationships'
                      : `Level ${lvl}: Deep investigation (if data exists)`
              }
              className={`rounded-lg border py-1 text-[11px] font-bold transition ${
                depth === lvl
                  ? 'border-amber-500 bg-amber-400 text-slate-950 shadow-sm'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300'
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>

        <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
          {depth === 1 && 'Direct counterparties only.'}
          {depth === 2 && 'Counterparties of direct counterparties.'}
          {depth === 3 && 'Extended multi-hop relationships.'}
          {depth >= 4 && 'Deep traversal (capped for performance & available stored data).'}
        </p>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onExpandSelected}
            disabled={!selectedNodeId || expanding || loading}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1.5 text-[10px] font-semibold text-blue-700 transition hover:bg-blue-100 disabled:opacity-40 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
          >
            <ChevronRight className="h-3 w-3" /> Expand Node
          </button>
          <button
            type="button"
            onClick={onCollapseSelected}
            disabled={!selectedNodeId || !canCollapseSelected}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300"
          >
            <ChevronDown className="h-3 w-3" /> Collapse Node
          </button>
          <button
            type="button"
            onClick={onExpandAll}
            disabled={loading || expanding}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[10px] font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
          >
            <Expand className="h-3 w-3" /> Expand All
          </button>
          <button
            type="button"
            onClick={onCollapseAll}
            disabled={loading}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300"
          >
            <Shrink className="h-3 w-3" /> Collapse All
          </button>
        </div>
      </div>

      <hr className="border-slate-200/70 dark:border-[#1E2D47]" />

      {/* Filters */}
      <NetworkFilters
        filters={filters}
        clusters={clusters}
        onChange={onChangeFilters}
        onReset={onResetFilters}
      />

      <hr className="border-slate-200/70 dark:border-[#1E2D47]" />

      {/* Cluster Detection Controls */}
      <ClusterHighlightControls
        clusters={clusters}
        selectedClusterId={selectedClusterId}
        clusterRiskFilter={filters.clusterRiskFilter}
        algorithm={clusterAlgorithm}
        detecting={detectingClusters}
        showBoundaries={filters.showClusterBoundaries}
        onSelectCluster={onSelectCluster}
        onChangeRiskFilter={onChangeClusterRiskFilter}
        onChangeAlgorithm={onChangeClusterAlgorithm}
        onRedetectClusters={onRedetectClusters}
        onToggleBoundaries={onToggleBoundaries}
      />

      <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-2 text-[10px] text-slate-500 dark:border-[#1E2D47] dark:bg-[#0D1526]/70 dark:text-slate-400">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
          <Minimize2 className="h-3 w-3" /> Tip:
        </span>{' '}
        Hold <kbd className="rounded border px-1 font-mono text-[9px]">Ctrl</kbd>/
        <kbd className="rounded border px-1 font-mono text-[9px]">Cmd</kbd> to multi-select
        wallets or right-click any node for actions.
      </div>
    </aside>
  );
}
