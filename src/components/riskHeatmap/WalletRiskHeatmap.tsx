import { Link } from 'react-router-dom';
import { ArrowUpDown, ExternalLink, Shield } from 'lucide-react';
import {
  DrillDownTarget,
  WalletHeatmapMetric,
  WalletHeatmapResponse,
  WalletHeatmapSortBy,
} from '@/types/riskHeatmap';
import { EmptyState } from '@/components/common/EmptyState';
import { Pagination } from '@/components/common/Pagination';
import { HeatmapLegend } from './HeatmapLegend';
import { INTENSITY_STYLES } from './heatmapStyles';

interface WalletRiskHeatmapProps {
  data: WalletHeatmapResponse;
  metric: WalletHeatmapMetric;
  onMetricChange: (m: WalletHeatmapMetric) => void;
  sortBy: WalletHeatmapSortBy;
  sortOrder: 'asc' | 'desc';
  onSortChange: (s: WalletHeatmapSortBy, order: 'asc' | 'desc') => void;
  onPageChange: (page: number) => void;
  onSelectCell: (target: DrillDownTarget) => void;
}

const METRIC_OPTIONS: { id: WalletHeatmapMetric; label: string }[] = [
  { id: 'avgRiskScore', label: 'Avg Risk Score' },
  { id: 'maxRiskScore', label: 'Max Risk Score' },
  { id: 'highRiskCount', label: 'High-Risk Assessments' },
  { id: 'anomalyCount', label: 'Anomaly Events' },
  { id: 'txCount', label: 'Tx Frequency' },
];

export function WalletRiskHeatmap({
  data,
  metric,
  onMetricChange,
  sortBy,
  sortOrder,
  onSortChange,
  onPageChange,
  onSelectCell,
}: WalletRiskHeatmapProps) {
  if (!data.dataCoverage.hasData || data.wallets.length === 0) {
    return (
      <EmptyState
        icon={<Shield className="h-5 w-5" />}
        title="No analyzed wallets match these filters"
        description="Run a Wallet Analysis or clear active filters to compare individual wallet risk scores over time."
      />
    );
  }

  return (
    <div className="wra-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Wallet Risk Heatmap
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click a wallet address to open its Intelligence Profile, or click any cell to inspect supporting records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Wallet heatmap metric"
            value={metric}
            onChange={(e) => onMetricChange(e.target.value as WalletHeatmapMetric)}
            className="wra-select py-1.5 text-[11px]"
          >
            {METRIC_OPTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                Metric: {m.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort wallets by"
            value={sortBy}
            onChange={(e) => onSortChange(e.target.value as WalletHeatmapSortBy, sortOrder)}
            className="wra-select py-1.5 text-[11px]"
          >
            <option value="riskScore">Sort: Risk Score</option>
            <option value="activity">Sort: Activity</option>
            <option value="anomalies">Sort: Anomalies</option>
            <option value="recent">Sort: Most Recent</option>
          </select>

          <button
            type="button"
            onClick={() => onSortChange(sortBy, sortOrder === 'desc' ? 'asc' : 'desc')}
            className="wra-btn-secondary px-2.5 py-1.5 text-[11px]"
            title="Toggle sort direction"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {sortOrder === 'desc' ? 'Desc' : 'Asc'}
          </button>
        </div>
      </div>

      <HeatmapLegend scaleNote="Hatched N/A cells indicate missing data — strictly distinct from zero risk (0). Scores are never inherited from cluster peers." />

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[680px] border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-[200px] rounded-lg bg-slate-100 px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                Wallet Address
              </th>
              <th className="rounded-lg bg-slate-100 px-2 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                Latest
              </th>
              {data.periods.map((p) => (
                <th
                  key={p.periodKey}
                  className="min-w-[68px] rounded-lg bg-slate-100 px-2 py-2 text-center text-[10px] font-bold text-slate-600 dark:bg-[#0D1526] dark:text-slate-300"
                >
                  {p.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.wallets.map((wallet) => (
              <tr key={`${wallet.blockchain}-${wallet.walletAddress}`}>
                <td className="sticky left-0 z-10 rounded-lg border border-slate-200/80 bg-white px-3 py-2 dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={`/intelligence-profile?address=${encodeURIComponent(wallet.walletAddress)}&chain=${wallet.blockchain}`}
                      className="inline-flex items-center gap-1 font-mono text-xs font-bold text-amber-700 hover:underline dark:text-amber-300"
                      title={`Open Wallet Intelligence Profile for ${wallet.walletAddress}`}
                    >
                      {wallet.shortAddress}
                      <ExternalLink className="h-3 w-3 opacity-70" />
                    </Link>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-600 dark:bg-[#0D1526] dark:text-slate-400">
                      {wallet.blockchain}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    {wallet.totalTxCount} tx · {wallet.totalAnomalyCount} anomalies
                  </p>
                </td>

                <td className="rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-2 text-center font-mono text-xs font-extrabold dark:border-[#1E2D47] dark:bg-[#0D1526]">
                  {wallet.latestRiskScore !== null ? (
                    <span className="text-slate-900 dark:text-white">{wallet.latestRiskScore}</span>
                  ) : (
                    <span className="text-slate-400">N/A</span>
                  )}
                </td>

                {wallet.cells.map((cell) => {
                  const isMissing = !cell.hasData || cell.value === null;
                  const s = isMissing
                    ? INTENSITY_STYLES.unavailable
                    : INTENSITY_STYLES[cell.intensityLevel];

                  return (
                    <td key={cell.periodKey} className="p-0">
                      <button
                        type="button"
                        disabled={isMissing}
                        onClick={() =>
                          onSelectCell({
                            dimension: 'wallet',
                            periodKey: cell.periodKey,
                            cellWallet: wallet.walletAddress,
                            title: `Wallet ${wallet.shortAddress} — ${cell.periodKey}`,
                            subtitle: `${cell.txCount} tx · Avg Risk: ${cell.avgRiskScore ?? 'N/A'} · Anomalies: ${cell.anomalyCount}`,
                          })
                        }
                        title={
                          isMissing
                            ? `${wallet.shortAddress} (${cell.periodKey}): No data (distinct from 0 risk)`
                            : `${wallet.shortAddress} (${cell.periodKey}): Avg Risk ${cell.avgRiskScore ?? 'N/A'}, Max ${cell.maxRiskScore ?? 'N/A'}, Txs ${cell.txCount}, Anomalies ${cell.anomalyCount}`
                        }
                        className={`flex h-11 w-full flex-col items-center justify-center rounded-lg border font-mono text-[11px] font-bold transition ${s.bg} ${s.border} ${s.text} ${
                          isMissing ? 'cursor-default' : 'cursor-pointer hover:ring-2 hover:ring-amber-400'
                        }`}
                      >
                        <span>{isMissing ? 'N/A' : cell.value}</span>
                        {!isMissing && (
                          <span className="text-[8px] font-normal opacity-80">{s.shortLabel}</span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">{data.missingDataNote}</p>

      {data.pagination.totalPages > 1 && (
        <div className="mt-4">
          <Pagination
            currentPage={data.pagination.page}
            totalItems={data.pagination.total}
            pageSize={data.pagination.limit}
            onPageChange={onPageChange}
          />
        </div>
      )}
    </div>
  );
}
