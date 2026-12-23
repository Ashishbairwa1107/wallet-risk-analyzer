import { useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { TimelineChartBucket } from '@/types/transactionTimeline';
import { useTheme } from '@/context/ThemeContext';
import { formatEth } from '@/utils/formatters';

type ChartMode = 'frequency' | 'direction' | 'volume';

interface TimelineChartsProps {
  buckets: TimelineChartBucket[];
  granularity: 'hourly' | 'daily' | 'weekly';
  nativeSymbol: string;
  onSelectBucket?: (bucket: TimelineChartBucket) => void;
}

function getBucketColor(bucket: TimelineChartBucket): string {
  if (!bucket.hasAnomaly) return '#3B82F6';
  if (bucket.maxSeverity === 'critical') return '#EF4444';
  if (bucket.maxSeverity === 'high') return '#F97316';
  return '#F59E0B';
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload: TimelineChartBucket }>;
  nativeSymbol: string;
}

function CustomTimelineTooltip({ active, payload, nativeSymbol }: TooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const bucket = payload[0].payload;

  return (
    <div className="max-w-xs rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-100">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-1.5 dark:border-[#1E2D47]">
        <span className="font-bold text-slate-900 dark:text-white">{bucket.label}</span>
        {bucket.hasAnomaly && (
          <span className="rounded-full bg-red-500/15 px-1.5 py-0.5 text-[10px] font-bold text-red-600 dark:text-red-400">
            {bucket.anomalyCount} flag{bucket.anomalyCount === 1 ? '' : 's'}
          </span>
        )}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
        <span className="text-slate-500 dark:text-slate-400">Total Txs:</span>
        <span className="text-right font-semibold">{bucket.txCount}</span>
        <span className="text-emerald-600 dark:text-emerald-400">Incoming:</span>
        <span className="text-right font-semibold text-emerald-600 dark:text-emerald-400">
          {bucket.incomingCount} ({formatEth(bucket.nativeIncomingVolume, 3)} {nativeSymbol})
        </span>
        <span className="text-orange-600 dark:text-orange-400">Outgoing:</span>
        <span className="text-right font-semibold text-orange-600 dark:text-orange-400">
          {bucket.outgoingCount} ({formatEth(bucket.nativeOutgoingVolume, 3)} {nativeSymbol})
        </span>
        <span className="text-slate-500 dark:text-slate-400">Native Vol:</span>
        <span className="text-right font-semibold">
          {formatEth(bucket.nativeVolume, 4)} {nativeSymbol}
        </span>
        {bucket.tokenTxCount > 0 && (
          <>
            <span className="text-slate-500 dark:text-slate-400">ERC-20 Txs:</span>
            <span className="text-right font-semibold">{bucket.tokenTxCount}</span>
          </>
        )}
      </div>
      {bucket.anomalyCategories.length > 0 && (
        <div className="mt-2 border-t border-slate-200 pt-1.5 dark:border-[#1E2D47]">
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Unusual Indicators
          </p>
          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            {bucket.anomalyCategories.join(' · ')}
          </p>
        </div>
      )}
    </div>
  );
}

export function TimelineCharts({
  buckets,
  granularity,
  nativeSymbol,
  onSelectBucket,
}: TimelineChartsProps) {
  const [mode, setMode] = useState<ChartMode>('frequency');
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1E2D47' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  const anomalyBuckets = buckets.filter((b) => b.hasAnomaly);

  if (buckets.length === 0) {
    return (
      <div className="wra-card flex flex-col items-center justify-center p-8 text-center">
        <BarChart3 className="h-7 w-7 text-slate-300 dark:text-slate-600" />
        <p className="mt-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          No timestamped activity buckets match the current filters.
        </p>
      </div>
    );
  }

  return (
    <div className="wra-card p-5 sm:p-6">
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47] sm:flex-row sm:items-center">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Activity &amp; Volume Timeline ({granularity})
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {buckets.length} active {granularity === 'hourly' ? 'hour' : granularity === 'weekly' ? 'week' : 'day'}
            {buckets.length === 1 ? '' : 's'} ·{' '}
            <span className="font-semibold text-amber-600 dark:text-amber-400">
              {anomalyBuckets.length} highlighted period{anomalyBuckets.length === 1 ? '' : 's'}
            </span>
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs dark:border-[#263654] dark:bg-[#0D1526]">
          {(
            [
              { id: 'frequency', label: 'Frequency' },
              { id: 'direction', label: 'In vs Out' },
              { id: 'volume', label: `Volume (${nativeSymbol})` },
            ] as { id: ChartMode; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`rounded-lg px-3 py-1.5 font-semibold transition ${
                mode === tab.id
                  ? 'bg-white text-amber-700 shadow-sm dark:bg-[#131E34] dark:text-amber-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Color Legend for Anomaly Highlighting */}
      <div className="mt-3 flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        {mode === 'frequency' && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />
              Normal Activity
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
              Moderate Indicator
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" />
              Elevated Indicator
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
              Critical / Flagged
            </span>
          </>
        )}
        {mode === 'direction' && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
              Incoming Txs
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" />
              Outgoing Txs
            </span>
          </>
        )}
        {mode === 'volume' && (
          <span className="inline-flex items-center gap-1.5">
            Native {nativeSymbol} volume only (ERC-20 units excluded to avoid distortion)
          </span>
        )}
      </div>

      <div className="mt-4 h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {mode === 'frequency' ? (
            <BarChart
              data={buckets}
              margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
              onClick={(state) => {
                if (state?.activePayload?.[0]?.payload && onSelectBucket) {
                  onSelectBucket(state.activePayload[0].payload as TimelineChartBucket);
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<CustomTimelineTooltip nativeSymbol={nativeSymbol} />} />
              <Bar dataKey="txCount" name="Transactions" radius={[6, 6, 0, 0]} cursor="pointer">
                {buckets.map((bucket) => (
                  <Cell key={bucket.bucketKey} fill={getBucketColor(bucket)} />
                ))}
              </Bar>
            </BarChart>
          ) : mode === 'direction' ? (
            <BarChart
              data={buckets}
              margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
              onClick={(state) => {
                if (state?.activePayload?.[0]?.payload && onSelectBucket) {
                  onSelectBucket(state.activePayload[0].payload as TimelineChartBucket);
                }
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<CustomTimelineTooltip nativeSymbol={nativeSymbol} />} />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
              <Bar
                dataKey="incomingCount"
                name="Incoming Txs"
                fill="#10B981"
                radius={[4, 4, 0, 0]}
                cursor="pointer"
              />
              <Bar
                dataKey="outgoingCount"
                name="Outgoing Txs"
                fill="#F97316"
                radius={[4, 4, 0, 0]}
                cursor="pointer"
              />
            </BarChart>
          ) : (
            <ComposedChart
              data={buckets}
              margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
            >
              <defs>
                <linearGradient id="tlNativeVolGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: tickColor, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<CustomTimelineTooltip nativeSymbol={nativeSymbol} />} />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
              <Area
                type="monotone"
                dataKey="nativeVolume"
                name={`Total ${nativeSymbol} Volume`}
                stroke="#F59E0B"
                strokeWidth={2.5}
                fill="url(#tlNativeVolGrad)"
              />
              {anomalyBuckets.map((bucket) => (
                <ReferenceDot
                  key={bucket.bucketKey}
                  x={bucket.label}
                  y={bucket.nativeVolume}
                  r={5}
                  fill={bucket.maxSeverity === 'critical' ? '#EF4444' : '#F97316'}
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
              ))}
            </ComposedChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
