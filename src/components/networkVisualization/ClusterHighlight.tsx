import { RefreshCw, Shapes, Info } from 'lucide-react';
import {
  ClusterAlgorithm,
  ClusterRiskFilter,
  NetworkCluster,
} from '@/types/networkVisualization';
import { shortenAddress } from '@/utils/formatters';

interface ClusterControlsProps {
  clusters: NetworkCluster[];
  selectedClusterId: string | null;
  clusterRiskFilter: ClusterRiskFilter;
  algorithm: ClusterAlgorithm;
  detecting: boolean;
  showBoundaries: boolean;
  onSelectCluster: (clusterId: string | null) => void;
  onChangeRiskFilter: (filter: ClusterRiskFilter) => void;
  onChangeAlgorithm: (algo: ClusterAlgorithm) => void;
  onRedetectClusters: () => void;
  onToggleBoundaries: () => void;
}

const RISK_FILTER_OPTIONS: Array<{ value: ClusterRiskFilter; label: string }> = [
  { value: 'All', label: 'All' },
  { value: 'High', label: 'High Risk' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Low', label: 'Low' },
  { value: 'Unknown', label: 'Insufficient Data' },
];

export function filterClustersByRisk(
  clusters: NetworkCluster[],
  riskFilter: ClusterRiskFilter
): NetworkCluster[] {
  switch (riskFilter) {
    case 'High':
      return clusters.filter((c) => c.hasHighRisk);
    case 'Medium':
      return clusters.filter((c) => c.hasMediumRisk);
    case 'Low':
      return clusters.filter((c) => c.hasLowRisk);
    case 'Unknown':
      return clusters.filter((c) => c.hasUnknownRisk);
    default:
      return clusters;
  }
}

export function ClusterHighlightControls({
  clusters,
  selectedClusterId,
  clusterRiskFilter,
  algorithm,
  detecting,
  showBoundaries,
  onSelectCluster,
  onChangeRiskFilter,
  onChangeAlgorithm,
  onRedetectClusters,
  onToggleBoundaries,
}: ClusterControlsProps) {
  const visibleClusters = filterClustersByRisk(clusters, clusterRiskFilter);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
          <Shapes className="h-3.5 w-3.5 text-purple-500" />
          Cluster Detection
        </span>
        <button
          type="button"
          onClick={onRedetectClusters}
          disabled={detecting}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300 dark:hover:bg-[#1A2640]"
        >
          <RefreshCw className={`h-3 w-3 ${detecting ? 'animate-spin' : ''}`} />
          Re-run
        </button>
      </div>

      {/* Algorithm Selector */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onChangeAlgorithm('label-propagation')}
          className={`rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition ${
            algorithm === 'label-propagation'
              ? 'border-purple-400 bg-purple-50 text-purple-700 dark:border-purple-500/50 dark:bg-purple-500/15 dark:text-purple-300'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-400'
          }`}
        >
          Label Propagation
        </button>
        <button
          type="button"
          onClick={() => onChangeAlgorithm('connected-components')}
          className={`rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition ${
            algorithm === 'connected-components'
              ? 'border-purple-400 bg-purple-50 text-purple-700 dark:border-purple-500/50 dark:bg-purple-500/15 dark:text-purple-300'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-400'
          }`}
        >
          Components
        </button>
      </div>

      <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
        <span>Show cluster boundaries</span>
        <input
          type="checkbox"
          checked={showBoundaries}
          onChange={onToggleBoundaries}
          className="h-3.5 w-3.5 rounded border-slate-300 accent-purple-600"
        />
      </label>

      {/* Risk Filter Pills */}
      <div className="flex flex-wrap gap-1">
        {RISK_FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChangeRiskFilter(opt.value)}
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
              clusterRiskFilter === opt.value
                ? 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/20 dark:text-amber-300'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Cluster Cards */}
      {visibleClusters.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-2.5 py-2 text-[11px] text-slate-500 dark:border-[#263654] dark:text-slate-400">
          No relationship clusters match the current filter.
        </p>
      ) : (
        <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
          {visibleClusters.map((cluster) => {
            const active = selectedClusterId === cluster.id;
            return (
              <button
                key={cluster.id}
                type="button"
                onClick={() => onSelectCluster(active ? null : cluster.id)}
                className={`w-full rounded-xl border p-2.5 text-left transition ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 shadow-sm dark:border-sky-500/60 dark:bg-sky-500/10'
                    : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-[#1E2D47] dark:bg-[#131E34] dark:hover:border-[#2E4063]'
                }`}
              >
                <div className="flex items-start gap-2">
                  <span
                    className="mt-0.5 h-3 w-3 shrink-0 rounded-full ring-2 ring-white dark:ring-[#131E34]"
                    style={{ backgroundColor: cluster.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-bold text-slate-900 dark:text-white">
                      {cluster.label}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                      {cluster.nodeCount} wallets · {cluster.internalEdgeCount} internal links
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1 text-[9px] font-semibold">
                      {(cluster.riskDistribution.High + cluster.riskDistribution.Critical) > 0 && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-red-700 dark:bg-red-500/20 dark:text-red-300">
                          {cluster.riskDistribution.High + cluster.riskDistribution.Critical} High
                        </span>
                      )}
                      {cluster.riskDistribution.Medium > 0 && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          {cluster.riskDistribution.Medium} Med
                        </span>
                      )}
                      {cluster.riskDistribution.Low > 0 && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                          {cluster.riskDistribution.Low} Low
                        </span>
                      )}
                      {cluster.riskDistribution.Unknown > 0 && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-700/40 dark:text-slate-300">
                          {cluster.riskDistribution.Unknown} Unk
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface ClusterDetailsPanelProps {
  cluster: NetworkCluster;
  onSelectWallet: (address: string) => void;
}

export function ClusterDetailsPanel({ cluster, onSelectWallet }: ClusterDetailsPanelProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5">
        <span
          className="mt-1 h-4 w-4 shrink-0 rounded-full ring-2 ring-white shadow dark:ring-[#131E34]"
          style={{ backgroundColor: cluster.color }}
        />
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{cluster.label}</h3>
          <p className="text-[11px] capitalize text-slate-500 dark:text-slate-400">
            Detected via {cluster.algorithm.replace('-', ' ')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-center dark:border-[#1E2D47] dark:bg-[#131E34]">
          <p className="text-[10px] font-semibold uppercase text-slate-400">Wallets</p>
          <p className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-white">
            {cluster.nodeCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-center dark:border-[#1E2D47] dark:bg-[#131E34]">
          <p className="text-[10px] font-semibold uppercase text-slate-400">Links</p>
          <p className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-white">
            {cluster.internalEdgeCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-center dark:border-[#1E2D47] dark:bg-[#131E34]">
          <p className="text-[10px] font-semibold uppercase text-slate-400">Density</p>
          <p className="mt-0.5 font-mono text-base font-bold text-slate-900 dark:text-white">
            {cluster.density}
          </p>
        </div>
      </div>

      {/* Risk Distribution */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70">
        <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Risk Distribution
        </p>
        <div className="grid grid-cols-2 gap-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-red-600 dark:text-red-400">High / Critical</span>
            <span className="font-mono font-bold">
              {cluster.riskDistribution.High + cluster.riskDistribution.Critical}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-amber-600 dark:text-amber-400">Medium</span>
            <span className="font-mono font-bold">{cluster.riskDistribution.Medium}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-emerald-600 dark:text-emerald-400">Low</span>
            <span className="font-mono font-bold">{cluster.riskDistribution.Low}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Unknown</span>
            <span className="font-mono font-bold">{cluster.riskDistribution.Unknown}</span>
          </div>
        </div>
      </div>

      {/* Evidence Reasons */}
      {cluster.reasons.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Observed Characteristics
          </p>
          <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
            {cluster.reasons.map((r, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Neutral Analytical Note */}
      <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-2.5 text-[11px] leading-relaxed text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/25 dark:text-amber-200">
        <div className="flex items-start gap-1.5">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>{cluster.note}</span>
        </div>
      </div>

      {/* Member Wallets */}
      <div className="space-y-1.5">
        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Member Wallets ({cluster.nodeIds.length})
        </p>
        <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
          {cluster.nodeIds.map((addr) => (
            <button
              key={addr}
              type="button"
              onClick={() => onSelectWallet(addr)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-left font-mono text-[11px] text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50 dark:border-[#1E2D47] dark:bg-[#131E34] dark:text-slate-200 dark:hover:border-sky-500/40"
            >
              <span>{shortenAddress(addr, 8, 6)}</span>
              <span className="text-[10px] text-blue-600 dark:text-sky-400">Inspect</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
