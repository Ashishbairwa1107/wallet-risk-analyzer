import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SlidersHorizontal } from 'lucide-react';
import { XAIFeatureContribution } from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';

type FilterMode = 'all' | 'risk_increasing' | 'risk_reducing';

interface XaiFeatureContributionChartProps {
  contributions: XAIFeatureContribution[];
  outputSpace?: string | null;
  explainedClass?: string | number | null;
}

function ContributionTooltip({
  active,
  payload,
  outputSpace,
}: {
  active?: boolean;
  payload?: Array<{ payload: XAIFeatureContribution }>;
  outputSpace?: string | null;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;

  return (
    <div className="max-w-xs rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-[#263449] dark:bg-[#0B1120] dark:text-[#F8FAFC]">
      <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{item.displayName}</p>
      <p className="font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">{item.featureName}</p>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
        <dt className="text-slate-500 dark:text-[#94A3B8]">Observed Value:</dt>
        <dd className="text-right font-mono font-semibold">{String(item.featureValue)}</dd>

        <dt className="text-slate-500 dark:text-[#94A3B8]">Contribution:</dt>
        <dd
          className={`text-right font-mono font-bold ${
            item.contributionValue > 0
              ? 'text-red-500'
              : item.contributionValue < 0
                ? 'text-emerald-500'
                : 'text-slate-400'
          }`}
        >
          {item.contributionValue > 0 ? '+' : ''}
          {item.contributionValue}
        </dd>

        <dt className="text-slate-500 dark:text-[#94A3B8]">Relative Share:</dt>
        <dd className="text-right font-mono">{(item.relativeImportance * 100).toFixed(1)}%</dd>

        <dt className="text-slate-500 dark:text-[#94A3B8]">Output Space:</dt>
        <dd className="text-right font-mono">{outputSpace || 'model_output'}</dd>
      </dl>
    </div>
  );
}

export function XaiFeatureContributionChart({
  contributions,
  outputSpace,
  explainedClass,
}: XaiFeatureContributionChartProps) {
  const { theme } = useTheme();
  const [filterMode, setFilterMode] = useState<FilterMode>('all');

  const chartData = useMemo(() => {
    const filtered = contributions.filter((c) => {
      if (filterMode === 'risk_increasing') return c.direction === 'risk_increasing';
      if (filterMode === 'risk_reducing') return c.direction === 'risk_reducing';
      return true;
    });
    return filtered.slice(0, 10);
  }, [contributions, filterMode]);

  const gridColor = theme === 'dark' ? '#263449' : '#e2e8f0';
  const tickColor = theme === 'dark' ? '#94A3B8' : '#64748b';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449] sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Top Feature Contributions (Local Explanation)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
            Positive bars push toward{' '}
            <strong className="text-slate-700 dark:text-slate-200">
              {explainedClass !== undefined && explainedClass !== null ? String(explainedClass) : 'target risk'}
            </strong>
            ; negative bars push away ({outputSpace || 'model output'} space)
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 text-xs dark:border-[#263449] dark:bg-[#111827]">
          <SlidersHorizontal className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
          {(
            [
              { id: 'all', label: 'All Features' },
              { id: 'risk_increasing', label: 'Risk Increasing' },
              { id: 'risk_reducing', label: 'Risk Reducing' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                filterMode === tab.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-[#172033] dark:text-[#38BDF8]'
                  : 'text-slate-600 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center text-xs text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
          No {filterMode === 'risk_increasing' ? 'risk-increasing' : filterMode === 'risk_reducing' ? 'risk-reducing' : ''} feature contributions were produced for this prediction.
        </div>
      ) : (
        <>
          <div className="mt-4 h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 20, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="displayName"
                  width={175}
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine x={0} stroke={tickColor} strokeWidth={1} />
                <Tooltip content={<ContributionTooltip outputSpace={outputSpace} />} />
                <Bar dataKey="contributionValue" name="Contribution" radius={[0, 4, 4, 0]} maxBarSize={22}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.featureName}
                      fill={
                        entry.contributionValue > 0
                          ? '#EF4444'
                          : entry.contributionValue < 0
                            ? '#22C55E'
                            : '#64748B'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#EF4444]" />
              Risk-Increasing Contribution (+)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#22C55E]" />
              Risk-Reducing Contribution (−)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#64748B]" />
              Neutral / Zero Delta
            </span>
          </div>
        </>
      )}
    </div>
  );
}
