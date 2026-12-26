import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { ChevronDown, ChevronUp, Info, Network, Waypoints } from 'lucide-react';
import { ClusterHeatmapResponse, DrillDownTarget } from '@/types/riskHeatmap';
import { EmptyState } from '@/components/common/EmptyState';
import { HeatmapLegend } from './HeatmapLegend';
import { formatAssetVolumes, INTENSITY_STYLES } from './heatmapStyles';

interface RelationshipClusterHeatmapProps {
  data: ClusterHeatmapResponse;
  onSelectCell: (target: DrillDownTarget) => void;
}

export function RelationshipClusterHeatmap({
  data,
  onSelectCell,
}: RelationshipClusterHeatmapProps) {
  const [expandedCluster, setExpandedCluster] = useState<string | null>(null);
  const [comparedIds, setComparedIds] = useState<string[]>([]);

  const toggleCompare = (clusterId: string) => {
    setComparedIds((prev) =>
      prev.includes(clusterId) ? prev.filter((id) => id !== clusterId) : [...prev, clusterId]
    );
  };

  const comparisonData = useMemo(() => {
    const source =
      comparedIds.length > 0
        ? data.clusters.filter((c) => comparedIds.includes(c.clusterId))
        : data.clusters.slice(0, 8);
    return source.map((c) => ({
      name: c.clusterId,
      wallets: c.walletCount,
      uniqueTxs: c.uniqueTransactionCount,
      anomalies: c.observedAnomalyCount,
      intensity: c.clusterIntensityIndex,
    }));
  }, [data.clusters, comparedIds]);

  if (!data.dataCoverage.hasData || data.clusters.length === 0) {
    return (
      <EmptyState
        icon={<Network className="h-5 w-5" />}
        title="No relationship clusters detected yet"
        description="Run Wallet Analysis or Suspicious Wallet Relationship Detection to build graph clusters from your workspace's blockchain records."
        action={
          <Link to="/suspicious-wallets" className="wra-btn-primary">
            Open Relationship Detection
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="wra-card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Relationship Cluster Heatmap
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select multiple clusters to compare activity. Click any cluster row to inspect member wallets (each retains its own individual risk score).
            </p>
          </div>
          {comparedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setComparedIds([])}
              className="wra-btn-secondary px-3 py-1.5 text-[11px]"
            >
              Clear Comparison ({comparedIds.length})
            </button>
          )}
        </div>

        <HeatmapLegend scaleNote="Cluster intensity is a normalized structural index over unique transactions, scored wallets, and anomalies — not proof of a fraud ring." />

        <div className="mt-4 space-y-2.5">
          {data.clusters.map((cluster) => {
            const s = INTENSITY_STYLES[cluster.intensityLevel] || INTENSITY_STYLES.unavailable;
            const isExpanded = expandedCluster === cluster.clusterId;
            const isCompared = comparedIds.includes(cluster.clusterId);
            const densityPct = Math.min(100, Math.round((cluster.density || 0) * 100));

            return (
              <div
                key={cluster.clusterId}
                className="overflow-hidden rounded-xl border border-slate-200/90 bg-white dark:border-[#1E2D47] dark:bg-[#0F172A]"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={isCompared}
                      onChange={() => toggleCompare(cluster.clusterId)}
                      aria-label={`Select cluster ${cluster.clusterId} for comparison`}
                      className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                    />
                    <div
                      className={`flex h-11 w-14 shrink-0 flex-col items-center justify-center rounded-lg border font-mono text-xs font-extrabold ${s.bg} ${s.border} ${s.text}`}
                    >
                      <span>{cluster.clusterIntensityIndex}</span>
                      <span className="text-[8px] font-semibold uppercase">{s.shortLabel}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {cluster.clusterId}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300">
                          {cluster.label}
                        </span>
                        <span className="text-[10px] font-semibold uppercase text-amber-600 dark:text-amber-400">
                          {cluster.blockchain}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                        <strong>{cluster.walletCount}</strong> wallets ·{' '}
                        <strong>{cluster.relationshipCount}</strong> edges ·{' '}
                        <strong>{cluster.uniqueTransactionCount}</strong> unique txs ·{' '}
                        <strong>{cluster.sharedCounterpartyCount}</strong> shared CPs ·{' '}
                        <strong>{cluster.observedAnomalyCount}</strong> anomalies
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-right text-[11px]">
                      <p className="font-mono font-bold text-slate-900 dark:text-white">
                        Avg Risk: {cluster.avgRiskScore !== null ? cluster.avgRiskScore : 'N/A'}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {cluster.scoredWalletCount}/{cluster.walletCount} scored
                      </p>
                    </div>

                    <div className="hidden w-24 sm:block">
                      <p className="text-[9px] font-semibold uppercase text-slate-400">
                        Density ({cluster.density})
                      </p>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E2D47]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500"
                          style={{ width: `${densityPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectCell({
                            dimension: 'cluster',
                            cellClusterId: cluster.clusterId,
                            title: `Cluster ${cluster.clusterId}`,
                            subtitle: `${cluster.walletCount} wallets · ${cluster.uniqueTransactionCount} unique txs`,
                          })
                        }
                        className="wra-btn-secondary px-2.5 py-1.5 text-[10px]"
                      >
                        Drill Down
                      </button>
                      {cluster.rootWalletForGraph && (
                        <Link
                          to={`/network-visualization/${encodeURIComponent(cluster.rootWalletForGraph)}?chain=${cluster.blockchain}`}
                          className="inline-flex items-center gap-1 rounded-xl border border-amber-300/80 bg-amber-50 px-2.5 py-1.5 text-[10px] font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                        >
                          <Waypoints className="h-3 w-3" />
                          Graph
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCluster(isExpanded ? null : cluster.clusterId)
                        }
                        aria-label="Toggle cluster member wallets"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-[#263654] dark:hover:bg-[#1A2640]"
                      >
                        {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Activity Mini-Strip & Asset Volume */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 bg-slate-50/70 px-3.5 py-2 text-[10px] dark:border-[#1E2D47] dark:bg-[#0D1526]">
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    <strong>Volume (Separated):</strong> {formatAssetVolumes(cluster.volumeByAsset)}
                  </span>
                  {cluster.activityByPeriod.length > 0 && (
                    <div className="flex items-center gap-1">
                      <span className="text-slate-400">Activity:</span>
                      {cluster.activityByPeriod.slice(-8).map((ap) => (
                        <button
                          key={ap.periodKey}
                          type="button"
                          onClick={() =>
                            onSelectCell({
                              dimension: 'cluster',
                              cellClusterId: cluster.clusterId,
                              periodKey: ap.periodKey,
                              title: `${cluster.clusterId} — ${ap.label}`,
                              subtitle: `${ap.txCount} unique txs`,
                            })
                          }
                          title={`${ap.label}: ${ap.txCount} tx`}
                          className="rounded border border-amber-300/70 bg-amber-100/80 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-900 hover:bg-amber-200 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-200"
                        >
                          {ap.label}: {ap.txCount}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Expanded Member Wallets */}
                {isExpanded && (
                  <div className="border-t border-slate-200/70 p-3.5 dark:border-[#1E2D47]">
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Member Wallets (Individual Risk Scores — Never Inherited)
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {cluster.memberWallets.map((mw) => (
                        <Link
                          key={mw.address}
                          to={`/intelligence-profile?address=${encodeURIComponent(mw.address)}&chain=${mw.blockchain}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-2 text-[11px] transition hover:border-amber-400 dark:border-[#263654] dark:bg-[#131E34]"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-mono font-bold text-amber-700 dark:text-amber-300">
                              {mw.shortAddress}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {mw.isSharedCounterparty ? 'Shared Counterparty · ' : ''}
                              {mw.riskCategory}
                            </p>
                          </div>
                          <span className="shrink-0 rounded bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-800 shadow-sm dark:bg-[#0D1526] dark:text-slate-200">
                            {mw.hasOwnAssessment && mw.riskScore !== null ? mw.riskScore : 'N/A'}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200/70 bg-amber-50/70 p-3 text-[11px] text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/20 dark:text-amber-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="space-y-1">
            <p>{data.calculationNote}</p>
            <p className="font-semibold">{data.disclaimer}</p>
          </div>
        </div>
      </div>

      {/* Multi-Cluster Comparison Chart */}
      <div className="wra-card p-5">
        <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          {comparedIds.length > 0
            ? `Cluster Comparison (${comparedIds.length} Selected)`
            : 'Top Clusters Comparison'}
        </h4>
        <p className="mb-3 text-[11px] text-slate-500 dark:text-slate-400">
          Compares unique transactions, observed anomalies, and visualization intensity index across selected clusters.
        </p>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={comparisonData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94A3B8' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#94A3B8' }} />
              <RechartsTooltip
                contentStyle={{
                  backgroundColor: '#0F172A',
                  borderColor: '#1E2D47',
                  borderRadius: '10px',
                  fontSize: '11px',
                  color: '#F8FAFC',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="uniqueTxs" name="Unique Txs" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="anomalies" name="Anomalies" fill="#F97316" radius={[4, 4, 0, 0]} />
              <Bar dataKey="intensity" name="Intensity Index" fill="#F59E0B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
