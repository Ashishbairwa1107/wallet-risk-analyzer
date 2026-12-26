import { AlertTriangle, Info } from 'lucide-react';
import { AnomalyHeatmapResponse, DrillDownTarget } from '@/types/riskHeatmap';
import { EmptyState } from '@/components/common/EmptyState';
import { HeatmapLegend } from './HeatmapLegend';
import { DETECTION_METHOD_META, INTENSITY_STYLES } from './heatmapStyles';

interface SuspiciousActivityHeatmapProps {
  data: AnomalyHeatmapResponse;
  onSelectCell: (target: DrillDownTarget) => void;
}

export function SuspiciousActivityHeatmap({
  data,
  onSelectCell,
}: SuspiciousActivityHeatmapProps) {
  return (
    <div className="wra-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Suspicious Activity Intensity Heatmap
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Distribution of detected unusual activity across categories and time periods. ML-based, rule-based, and persisted labels are strictly separated.
          </p>
        </div>

        {/* Summary pills by detection method */}
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
          <span className={`rounded-full border px-2.5 py-1 ${DETECTION_METHOD_META.ml_based.badgeClass}`}>
            ML-Based: {data.summaryByMethod.ml_based}
          </span>
          <span className={`rounded-full border px-2.5 py-1 ${DETECTION_METHOD_META.rule_based.badgeClass}`}>
            Rule-Based: {data.summaryByMethod.rule_based}
          </span>
          <span className={`rounded-full border px-2.5 py-1 ${DETECTION_METHOD_META.persisted_risk_label.badgeClass}`}>
            Persisted Labels: {data.summaryByMethod.persisted_risk_label}
          </span>
        </div>
      </div>

      <HeatmapLegend scaleNote="Event severity reflects existing rule/ML detection outputs — not confirmed fraud. Categories with zero backend events show 0 explicitly." />

      {data.periods.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            icon={<AlertTriangle className="h-5 w-5" />}
            title="No unusual activity periods recorded yet"
            description="No anomaly events or timestamped transactions match your current filters. No fabricated values are displayed."
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-1">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 min-w-[260px] rounded-lg bg-slate-100 px-3 py-2 text-left text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                  Activity Category &amp; Method
                </th>
                <th className="rounded-lg bg-slate-100 px-2 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                  Total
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
              {data.categories.map((cat) => {
                const methodMeta =
                  DETECTION_METHOD_META[cat.detectionMethod] || DETECTION_METHOD_META.rule_based;
                return (
                  <tr key={cat.id}>
                    <td className="sticky left-0 z-10 rounded-lg border border-slate-200/80 bg-white px-3 py-2 dark:border-[#1E2D47] dark:bg-[#131E34]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {cat.label}
                        </span>
                        <span className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${methodMeta.badgeClass}`}>
                          {methodMeta.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {cat.supported ? cat.description : cat.unsupportedReason || 'No data available'}
                      </p>
                    </td>

                    <td className="rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-2 text-center font-mono text-xs font-extrabold text-slate-900 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-white">
                      {cat.totalEvents}
                    </td>

                    {cat.cells.map((cell) => {
                      const s = cell.hasData
                        ? INTENSITY_STYLES[cell.intensityLevel]
                        : {
                            bg: 'bg-slate-50 dark:bg-[#0D1526]',
                            border: 'border-slate-200/60 dark:border-[#1E2D47]',
                            text: 'text-slate-400',
                            shortLabel: '—',
                          };
                      return (
                        <td key={cell.periodKey} className="p-0">
                          <button
                            type="button"
                            disabled={!cell.hasData}
                            onClick={() =>
                              onSelectCell({
                                dimension: 'anomaly',
                                periodKey: cell.periodKey,
                                category: cat.id,
                                title: `${cat.label} (${cell.periodKey})`,
                                subtitle: `${cell.eventCount} event(s) · ${cell.affectedTxCount} tx · ${cell.affectedWalletCount} wallet(s)`,
                              })
                            }
                            title={
                              cell.hasData
                                ? `${cat.label} (${cell.periodKey}): ${cell.eventCount} event(s), ${cell.affectedTxCount} tx, ${cell.affectedWalletCount} wallet(s), Severity: ${cell.maxSeverity}`
                                : `${cat.label} (${cell.periodKey}): 0 events`
                            }
                            className={`flex h-11 w-full flex-col items-center justify-center rounded-lg border font-mono text-[11px] font-bold transition ${s.bg} ${s.border} ${s.text} ${
                              cell.hasData ? 'cursor-pointer hover:ring-2 hover:ring-amber-400' : 'cursor-default opacity-60'
                            }`}
                          >
                            <span>{cell.hasData ? cell.eventCount : '0'}</span>
                            {cell.hasData && cell.maxSeverity && (
                              <span className="text-[8px] font-semibold uppercase opacity-85">
                                {cell.maxSeverity}
                              </span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex items-start gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 p-3 text-[11px] text-slate-600 dark:border-[#1E2D47] dark:bg-[#0D1526] dark:text-slate-300">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        <span>{data.methodologyNote}</span>
      </div>
    </div>
  );
}
