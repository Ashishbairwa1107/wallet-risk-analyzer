import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  CartesianGrid,
} from 'recharts';
import { CalendarDays, Clock, Info } from 'lucide-react';
import {
  DrillDownTarget,
  HourDayCell,
  TimeHeatmapResponse,
  TimePeriodCell,
} from '@/types/riskHeatmap';
import { EmptyState } from '@/components/common/EmptyState';
import { HeatmapLegend } from './HeatmapLegend';
import { formatAssetVolumes, INTENSITY_STYLES } from './heatmapStyles';

interface TimeRiskHeatmapProps {
  data: TimeHeatmapResponse;
  onSelectCell: (target: DrillDownTarget) => void;
}

const WEEKDAY_ORDER = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function TimeRiskHeatmap({ data, onSelectCell }: TimeRiskHeatmapProps) {
  const [viewMode, setViewMode] = useState<'calendar' | 'hourDay'>('calendar');
  const [hoveredPeriod, setHoveredPeriod] = useState<TimePeriodCell | null>(null);
  const [hoveredHD, setHoveredHD] = useState<HourDayCell | null>(null);

  const hdLookup = useMemo(() => {
    const map = new Map<string, HourDayCell>();
    for (const c of data.hourDayMatrix) {
      map.set(`${c.weekday}__${c.hour}`, c);
    }
    return map;
  }, [data.hourDayMatrix]);

  const chartData = useMemo(
    () =>
      data.periods.slice(-24).map((p) => ({
        label: p.label,
        incoming: p.incomingCount,
        outgoing: p.outgoingCount,
        intensity: p.intensityIndex,
      })),
    [data.periods]
  );

  if (!data.dataCoverage.hasData || data.periods.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays className="h-5 w-5" />}
        title="No timestamped activity for selected filters"
        description="Analyze a wallet or adjust the date range / blockchain filters to visualize time-based risk indicators."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="wra-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Time-Based Risk Heatmap
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Interval: <strong className="uppercase">{data.interval}</strong> · Timezone:{' '}
              <strong>{data.timezone}</strong> · Click any cell to inspect underlying transactions
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-[#1E2D47] dark:bg-[#0D1526]">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                viewMode === 'calendar'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Period Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('hourDay')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
                viewMode === 'hourDay'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              Hour × Day Matrix
            </button>
          </div>
        </div>

        <HeatmapLegend />

        {viewMode === 'calendar' ? (
          <div className="mt-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7">
              {data.periods.map((cell) => {
                const s = INTENSITY_STYLES[cell.intensityLevel] || INTENSITY_STYLES.unavailable;
                return (
                  <button
                    key={cell.periodKey}
                    type="button"
                    onMouseEnter={() => setHoveredPeriod(cell)}
                    onMouseLeave={() => setHoveredPeriod(null)}
                    onFocus={() => setHoveredPeriod(cell)}
                    onClick={() =>
                      onSelectCell({
                        dimension: 'time',
                        periodKey: cell.periodKey,
                        title: `Time Period: ${cell.label}`,
                        subtitle: `${cell.txCount} tx · ${cell.anomalyCount} anomalies · ${data.timezone}`,
                      })
                    }
                    aria-label={`${cell.label}: ${cell.txCount} transactions, average risk ${cell.avgRiskScore ?? 'unavailable'}, ${cell.anomalyCount} anomalies, ${cell.intensityLabel}`}
                    className={`group flex flex-col justify-between rounded-xl border p-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${s.bg} ${s.border} ${s.text}`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className="truncate text-[10px] font-bold">{cell.label}</span>
                      <span className="rounded bg-white/60 px-1 py-0.5 font-mono text-[9px] font-bold dark:bg-black/25">
                        {cell.intensityIndex}
                      </span>
                    </div>

                    <div className="mt-2 space-y-0.5 text-[10px]">
                      <p className="font-mono font-bold tabular-nums">
                        {cell.txCount} tx{' '}
                        <span className="font-normal opacity-80">
                          ({cell.incomingCount}↓/{cell.outgoingCount}↑)
                        </span>
                      </p>
                      <p className="truncate opacity-85">
                        Risk: {cell.avgRiskScore !== null ? `${cell.avgRiskScore}` : 'N/A'} · Anom:{' '}
                        {cell.anomalyCount}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Tooltip Inspection Strip */}
            <div className="mt-4 min-h-[68px] rounded-xl border border-slate-200/80 bg-slate-50/90 p-3 text-xs dark:border-[#1E2D47] dark:bg-[#0D1526]">
              {hoveredPeriod ? (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Period</p>
                    <p className="font-bold text-slate-900 dark:text-white">{hoveredPeriod.label}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Transactions</p>
                    <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {hoveredPeriod.txCount} ({hoveredPeriod.incomingCount} in / {hoveredPeriod.outgoingCount} out)
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Volume</p>
                    <p className="truncate font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {formatAssetVolumes(hoveredPeriod.volumeByAsset)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Avg Risk Score</p>
                    <p className="font-mono font-bold text-slate-900 dark:text-white">
                      {hoveredPeriod.avgRiskScore !== null ? `${hoveredPeriod.avgRiskScore} / 100` : 'Unavailable'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Anomalies</p>
                    <p className="font-mono font-bold text-slate-900 dark:text-white">
                      {hoveredPeriod.anomalyCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Risk Coverage</p>
                    <p className="font-mono text-slate-700 dark:text-slate-300">
                      {hoveredPeriod.dataCoverage.scoredTxRatio !== null
                        ? `${Math.round(hoveredPeriod.dataCoverage.scoredTxRatio * 100)}% scored`
                        : 'No scores'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Label</p>
                    <p className="font-semibold text-amber-700 dark:text-amber-300">
                      {hoveredPeriod.intensityLabel}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <Info className="h-4 w-4 text-amber-500" />
                  Hover over any time cell to view exact incoming/outgoing counts, asset-separated volume, average risk score, anomalies, and coverage. Click to drill down.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[760px]">
              {/* Hour header */}
              <div className="mb-1 grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1">
                <div />
                {Array.from({ length: 24 }).map((_, h) => (
                  <div key={h} className="text-center font-mono text-[9px] font-semibold text-slate-500 dark:text-slate-400">
                    {String(h).padStart(2, '0')}
                  </div>
                ))}
              </div>

              {WEEKDAY_ORDER.map((dayName, wIdx) => (
                <div key={dayName} className="mb-1 grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1">
                  <div className="flex items-center text-[10px] font-bold text-slate-600 dark:text-slate-300">
                    {dayName}
                  </div>
                  {Array.from({ length: 24 }).map((_, h) => {
                    const cell = hdLookup.get(`${wIdx}__${h}`);
                    const level = cell?.hasData ? cell.intensityLevel : 'unavailable';
                    const s = cell?.hasData
                      ? INTENSITY_STYLES[level]
                      : {
                          bg: 'bg-slate-100/80 dark:bg-[#0D1526]',
                          border: 'border-slate-200/70 dark:border-[#1E2D47]',
                          text: 'text-slate-400',
                        };
                    return (
                      <button
                        key={h}
                        type="button"
                        disabled={!cell?.hasData}
                        onMouseEnter={() => cell && setHoveredHD(cell)}
                        onMouseLeave={() => setHoveredHD(null)}
                        onClick={() =>
                          cell?.hasData &&
                          onSelectCell({
                            dimension: 'hour_day',
                            weekday: wIdx,
                            hour: h,
                            title: `${dayName} ${String(h).padStart(2, '0')}:00 (${data.timezone})`,
                            subtitle: `${cell.txCount} tx · ${cell.anomalyCount} anomalies`,
                          })
                        }
                        title={
                          cell?.hasData
                            ? `${dayName} ${String(h).padStart(2, '0')}:00 — ${cell.txCount} tx (${cell.incomingCount} in / ${cell.outgoingCount} out), Avg Risk: ${cell.avgRiskScore ?? 'N/A'}, Anomalies: ${cell.anomalyCount}`
                            : `${dayName} ${String(h).padStart(2, '0')}:00 — No activity`
                        }
                        className={`flex h-8 items-center justify-center rounded border font-mono text-[9px] font-bold transition ${s.bg} ${s.border} ${s.text} ${
                          cell?.hasData ? 'cursor-pointer hover:scale-110 hover:z-10' : 'cursor-default opacity-60'
                        }`}
                      >
                        {cell?.hasData ? cell.txCount : ''}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/20 dark:text-amber-200">
              {hoveredHD && hoveredHD.hasData ? (
                <span>
                  <strong>
                    {hoveredHD.weekdayLabel} {hoveredHD.hourLabel} ({data.timezone}):
                  </strong>{' '}
                  {hoveredHD.txCount} tx ({hoveredHD.incomingCount} in / {hoveredHD.outgoingCount} out) · Volume:{' '}
                  {formatAssetVolumes(hoveredHD.volumeByAsset)} · Avg Risk:{' '}
                  {hoveredHD.avgRiskScore !== null ? hoveredHD.avgRiskScore : 'Unavailable'} · Anomalies:{' '}
                  {hoveredHD.anomalyCount}
                </span>
              ) : (
                <span>{data.methodologyNote}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Supporting Trend Chart */}
      <div className="wra-card p-5">
        <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          Incoming vs Outgoing Transaction Cadence
        </h4>
        <p className="mb-3 text-[11px] text-slate-500 dark:text-slate-400">
          Recent {chartData.length} period bucket(s) ({data.timezone})
        </p>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94A3B8' }} />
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
              <Bar dataKey="incoming" name="Incoming Tx" stackId="a" fill="#10B981" radius={[0, 0, 0, 0]} />
              <Bar dataKey="outgoing" name="Outgoing Tx" stackId="a" fill="#F59E0B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
