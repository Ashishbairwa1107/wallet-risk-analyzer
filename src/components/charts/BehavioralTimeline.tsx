import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Clock,
  Filter,
  Flame,
  Info,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BehavioralTimelineBucket,
  BehavioralTimelineEvent,
  BehavioralTimelineFilterState,
  BehavioralTimelineResult,
  BlockchainNetworkId,
  TimelineDateRangePreset,
  TimelineTxFilter,
  TransactionRecord,
} from '@/types/wallet';
import { useTheme } from '@/context/ThemeContext';
import { useSettings } from '@/context/SettingsContext';
import { getBehavioralTimeline } from '@/services/walletService';
import {
  buildBehavioralTimeline,
  suggestDefaultTimelineFilter,
} from '@/utils/behavioralTimeline';
import { formatDateShort, formatDateTime, formatEth } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';
import { EmptyState } from '@/components/common/EmptyState';
import { BehavioralTimelineSkeleton } from '@/components/common/Skeleton';
import { BehavioralEventDetailPanel } from './BehavioralEventDetailPanel';

type ChartViewMode = 'overview' | 'direction' | 'intensity';

interface BehavioralTimelineProps {
  analysisId: string;
  walletAddress?: string;
  transactions: TransactionRecord[];
  chain: BlockchainNetworkId;
  dataSource: 'backend' | 'demo';
}

const DATE_RANGE_OPTIONS: { id: TimelineDateRangePreset; label: string }[] = [
  { id: '24h', label: 'Last 24 Hours' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
  { id: 'custom', label: 'Custom Date Range' },
];

const TX_FILTER_OPTIONS: { id: TimelineTxFilter; label: string }[] = [
  { id: 'all', label: 'All Transactions' },
  { id: 'incoming', label: 'Incoming' },
  { id: 'outgoing', label: 'Outgoing' },
  { id: 'suspicious', label: 'Suspicious Activity' },
];

const SEVERITY_DOT_COLOR: Record<string, string> = {
  critical: '#EF4444',
  high: '#F97316',
  medium: '#F59E0B',
  low: '#38BDF8',
};

const TIMELINE_TO_MODEL_FEATURE: Record<string, string> = {
  volume_spike: 'value_spike_ratio',
  rapid_transfer: 'rapid_turnaround_count',
  frequency_shift: 'tx_per_day',
  large_transaction: 'max_transaction_value',
  repeated_interval: 'tx_per_day',
  activity_pattern_change: 'in_out_tx_ratio',
};

function getBarFillColor(bucket: BehavioralTimelineBucket): string {
  if (bucket.hasSuspicious) return '#EF4444';
  if (bucket.hasAnomaly) {
    return bucket.maxSeverity === 'high' || bucket.maxSeverity === 'critical'
      ? '#F97316'
      : '#F59E0B';
  }
  return '#14B8A6';
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: BehavioralTimelineBucket }>;
  symbol: string;
  eventsByBucket: Map<string, BehavioralTimelineEvent[]>;
}

function TimelineTooltip({ active, payload, symbol, eventsByBucket }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const bucket = payload[0].payload;
  const bucketEvents = eventsByBucket.get(bucket.bucketKey) ?? [];

  return (
    <div className="max-w-xs rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg dark:border-[#263449] dark:bg-[#0B1120] dark:text-[#F8FAFC]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-1.5 dark:border-[#263449]">
        <span className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{bucket.label}</span>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-[#172033] dark:text-[#94A3B8]">
          Intensity {bucket.activityIntensity}/100
        </span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
        <span className="text-slate-500 dark:text-[#94A3B8]">Transactions:</span>
        <span className="text-right font-semibold">{bucket.txCount}</span>

        <span className="text-slate-500 dark:text-[#94A3B8]">Total Volume:</span>
        <span className="text-right font-semibold">
          {formatEth(bucket.volumeEth, 3)} {symbol}
        </span>

        <span className="text-[#22C55E]">Incoming:</span>
        <span className="text-right font-medium text-[#22C55E]">
          {bucket.incomingCount} ({formatEth(bucket.incomingEth, 2)} {symbol})
        </span>

        <span className="text-[#F59E0B]">Outgoing:</span>
        <span className="text-right font-medium text-[#F59E0B]">
          {bucket.outgoingCount} ({formatEth(bucket.outgoingEth, 2)} {symbol})
        </span>
      </div>

      {bucketEvents.length > 0 && (
        <div className="mt-2 border-t border-slate-200 pt-2 dark:border-[#263449]">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Detected Events (click to inspect)
          </p>
          <ul className="mt-1 space-y-1">
            {bucketEvents.slice(0, 3).map((evt) => (
              <li key={evt.id} className="flex items-start gap-1.5 text-[11px]">
                <span
                  className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                    evt.classification === 'suspicious' ? 'bg-[#EF4444]' : 'bg-[#F59E0B]'
                  }`}
                />
                <span className="leading-snug text-slate-700 dark:text-slate-200">
                  {evt.typeLabel}: {evt.comparisonMetric ?? `${formatEth(evt.amountEth, 2)} ${symbol}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function BehavioralTimeline({
  analysisId,
  walletAddress,
  transactions,
  chain,
  dataSource,
}: BehavioralTimelineProps) {
  const { theme } = useTheme();
  const { useDemoMode } = useSettings();
  const network = getNetworkMeta(chain);
  const isDemo = dataSource === 'demo';

  const observedBounds = useMemo(() => {
    const valid = transactions
      .map((t) => Date.parse(t.timestamp))
      .filter((ms) => !Number.isNaN(ms));
    if (valid.length === 0) return null;
    const min = Math.min(...valid);
    const max = Math.max(...valid);
    return {
      startDate: new Date(min).toISOString().slice(0, 10),
      endDate: new Date(max).toISOString().slice(0, 10),
      latestIso: new Date(max).toISOString(),
    };
  }, [transactions]);

  const [filter, setFilter] = useState<BehavioralTimelineFilterState>(() =>
    suggestDefaultTimelineFilter(transactions)
  );
  const [chartView, setChartView] = useState<ChartViewMode>('overview');
  const [timelineResult, setTimelineResult] = useState<BehavioralTimelineResult>(() =>
    buildBehavioralTimeline(transactions, suggestDefaultTimelineFilter(transactions), {
      symbol: network.symbol,
      dataSource,
    })
  );
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  // Reset default filter when switching to a different analysis
  useEffect(() => {
    const nextFilter = suggestDefaultTimelineFilter(transactions);
    setFilter(nextFilter);
    setSelectedEventId(null);
  }, [analysisId, transactions]);

  const loadTimeline = async (activeFilter: BehavioralTimelineFilterState) => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await getBehavioralTimeline(
        {
          analysisId,
          transactions,
          symbol: network.symbol,
          dataSource,
          filter: activeFilter,
        },
        { useDemoMode }
      );
      setTimelineResult(res);
      setSelectedEventId((prev) =>
        prev && res.events.some((e) => e.id === prev) ? prev : null
      );
    } catch (err) {
      setApiError(
        err instanceof Error ? err.message : 'Unable to aggregate behavioral timeline.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTimeline(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analysisId, filter, useDemoMode, dataSource, network.symbol, transactions]);

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#1E2D47' : '#E2E8F0';
  const tickColor = isDark ? '#94A3B8' : '#64748B';

  const eventsByBucket = useMemo(() => {
    const map = new Map<string, BehavioralTimelineEvent[]>();
    for (const evt of timelineResult.events) {
      const arr = map.get(evt.bucketKey) ?? [];
      arr.push(evt);
      map.set(evt.bucketKey, arr);
    }
    return map;
  }, [timelineResult.events]);

  const selectedEvent = useMemo(
    () => timelineResult.events.find((e) => e.id === selectedEventId) ?? null,
    [timelineResult.events, selectedEventId]
  );

  const markerBuckets = useMemo(
    () => timelineResult.buckets.filter((b) => b.hasAnomaly || b.hasSuspicious),
    [timelineResult.buckets]
  );

  const anomalyCount = timelineResult.events.filter((e) => e.classification === 'anomaly').length;
  const suspiciousCount = timelineResult.events.filter(
    (e) => e.classification === 'suspicious'
  ).length;
  const totalWindowVolume = timelineResult.buckets.reduce((s, b) => s + b.volumeEth, 0);

  const handleSelectBucket = (bucketKey: string) => {
    const evts = eventsByBucket.get(bucketKey);
    if (!evts || evts.length === 0) return;
    // Prefer suspicious event first, otherwise first anomaly in bucket
    const prioritized = evts.find((e) => e.classification === 'suspicious') ?? evts[0];
    setSelectedEventId(prioritized.id);
  };

  const handleRangeChange = (preset: TimelineDateRangePreset) => {
    if (preset === 'custom') {
      setFilter((prev) => ({
        ...prev,
        rangePreset: 'custom',
        customStart: prev.customStart ?? observedBounds?.startDate ?? new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
        customEnd: prev.customEnd ?? observedBounds?.endDate ?? new Date().toISOString().slice(0, 10),
      }));
    } else {
      setFilter((prev) => ({ ...prev, rangePreset: preset }));
    }
  };

  const handleJumpToObserved = () => {
    if (!observedBounds) return;
    setFilter({
      rangePreset: 'custom',
      customStart: observedBounds.startDate,
      customEnd: observedBounds.endDate,
      txFilter: 'all',
    });
  };

  const freq = timelineResult.frequencyComparison;

  return (
    <section
      className="wra-card space-y-4 p-6"
      aria-label="Behavioral Timeline"
    >
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-4 dark:border-[#1E2D47] lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Behavioral Timeline
            </h2>
            <span className="rounded-full border border-cyan-300/60 bg-cyan-500/12 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-cyan-700 dark:border-cyan-500/30 dark:text-cyan-300">
              {timelineResult.granularity} Intervals
            </span>
            {isDemo && (
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
                Illustrative Demo Data
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            Chronological transaction activity, volume spikes, rapid transfer bursts, and behavioral anomalies (
            {formatDateShort(timelineResult.rangeStartIso)} –{' '}
            {formatDateShort(timelineResult.rangeEndIso)})
          </p>
        </div>

        {/* Summary Badges */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-[#263449] dark:bg-[#111827]">
            <span className="text-slate-500 dark:text-[#94A3B8]">Transfers: </span>
            <span className="font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
              {timelineResult.totalFilteredTx}
            </span>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-[#263449] dark:bg-[#111827]">
            <span className="text-slate-500 dark:text-[#94A3B8]">Volume: </span>
            <span className="font-bold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
              {formatEth(totalWindowVolume, 2)} {network.symbol}
            </span>
          </div>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-amber-700 dark:text-amber-300">
            <span className="font-semibold tabular-nums">{anomalyCount}</span>{' '}
            Anomal{anomalyCount === 1 ? 'y' : 'ies'}
          </div>

          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-red-600 dark:text-red-400">
            <span className="font-semibold tabular-nums">{suspiciousCount}</span>{' '}
            Suspicious
          </div>

          {freq.sufficientHistoricalData && freq.frequencyChangePct !== null ? (
            <div
              className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 font-medium ${
                freq.frequencyChangePct >= 50
                  ? 'border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400'
                  : freq.frequencyChangePct <= -50
                    ? 'border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-[#38BDF8]'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              }`}
              title={`Comparison basis: ${freq.comparisonBasis === 'previous_period' ? 'previous equal period' : 'second half vs first half of observed window'}`}
            >
              {freq.frequencyChangePct >= 0 ? (
                <TrendingUp className="h-3.5 w-3.5" />
              ) : (
                <TrendingDown className="h-3.5 w-3.5" />
              )}
              <span>
                Freq: {freq.frequencyChangePct > 0 ? '+' : ''}
                {freq.frequencyChangePct}%
              </span>
            </div>
          ) : (
            <div
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]"
              title="Additional historical data required before computing percentage comparisons"
            >
              Baseline comparison unavailable
            </div>
          )}

          {dataSource === 'backend' && /^[a-fA-F0-9]{24}$/.test(analysisId) && (
            <Link
              to={`/ai-investigation-assistant?analysisId=${encodeURIComponent(analysisId)}${walletAddress ? `&wallet=${encodeURIComponent(walletAddress)}` : ''}&chain=${chain}&source=behavioral_timeline`}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-300"
            >
              <Sparkles className="h-3 w-3" />
              Ask AI
            </Link>
          )}
        </div>
      </div>

      {/* Interactive Filter Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-[#263449] dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Date Range Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              <Calendar className="h-3.5 w-3.5 text-[#38BDF8]" />
              Range:
            </span>
            {DATE_RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleRangeChange(opt.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  filter.rangePreset === opt.id
                    ? 'bg-[#38BDF8] text-slate-950 shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Chart Metric Mode Toggle */}
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 text-xs dark:border-[#263449] dark:bg-[#172033]">
            <button
              type="button"
              onClick={() => setChartView('overview')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                chartView === 'overview'
                  ? 'bg-slate-100 text-slate-900 dark:bg-[#111827] dark:text-[#38BDF8]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
              }`}
            >
              Volume &amp; Count
            </button>
            <button
              type="button"
              onClick={() => setChartView('direction')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                chartView === 'direction'
                  ? 'bg-slate-100 text-slate-900 dark:bg-[#111827] dark:text-[#38BDF8]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
              }`}
            >
              In vs Out
            </button>
            <button
              type="button"
              onClick={() => setChartView('intensity')}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                chartView === 'intensity'
                  ? 'bg-slate-100 text-slate-900 dark:bg-[#111827] dark:text-[#38BDF8]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
              }`}
            >
              Activity Intensity
            </button>
          </div>
        </div>

        {/* Custom Date Range Pickers + Transaction Type Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-2.5 dark:border-[#263449]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
              <Filter className="h-3.5 w-3.5 text-[#14B8A6]" />
              Transactions:
            </span>
            {TX_FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, txFilter: opt.id }))}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  filter.txFilter === opt.id
                    ? opt.id === 'suspicious'
                      ? 'bg-red-500/20 text-red-600 ring-1 ring-red-500/40 dark:text-red-400'
                      : opt.id === 'incoming'
                        ? 'bg-emerald-500/20 text-emerald-700 ring-1 ring-emerald-500/40 dark:text-emerald-400'
                        : opt.id === 'outgoing'
                          ? 'bg-amber-500/20 text-amber-700 ring-1 ring-amber-500/40 dark:text-amber-400'
                          : 'bg-[#14B8A6]/20 text-[#0F766E] ring-1 ring-[#14B8A6]/40 dark:text-[#14B8A6]'
                    : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-[#263449] dark:bg-[#172033] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {filter.rangePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-slate-500 dark:text-[#94A3B8]">
                <span>From</span>
                <input
                  type="date"
                  value={filter.customStart ?? ''}
                  onChange={(e) =>
                    setFilter((prev) => ({
                      ...prev,
                      rangePreset: 'custom',
                      customStart: e.target.value,
                    }))
                  }
                  aria-label="Custom start date"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-slate-500 dark:text-[#94A3B8]">
                <span>To</span>
                <input
                  type="date"
                  value={filter.customEnd ?? ''}
                  onChange={(e) =>
                    setFilter((prev) => ({
                      ...prev,
                      rangePreset: 'custom',
                      customEnd: e.target.value,
                    }))
                  }
                  aria-label="Custom end date"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-[#38BDF8] focus:outline-none dark:border-[#263449] dark:bg-[#172033] dark:text-[#F8FAFC]"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Main Chart Area (Loading / Error / Empty / Chart) */}
      {loading ? (
        <BehavioralTimelineSkeleton />
      ) : apiError ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/5 p-5 text-xs dark:bg-red-500/10 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
            <div>
              <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Failed to load server-aggregated timeline
              </p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">{apiError}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => loadTimeline(filter)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#38BDF8] px-3 py-1.5 font-semibold text-slate-950 hover:bg-sky-300"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                setApiError(null);
                setTimelineResult(
                  buildBehavioralTimeline(transactions, filter, {
                    symbol: network.symbol,
                    dataSource,
                  })
                );
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 dark:border-[#263449] dark:bg-[#172033] dark:text-slate-200"
            >
              Use Loaded Transactions
            </button>
          </div>
        </div>
      ) : timelineResult.totalFilteredTx === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-6 dark:border-[#263449] dark:bg-[#111827]">
          <EmptyState
            title="No transactions in selected timeline filter"
            description={
              observedBounds
                ? `No matching transfers occurred between ${formatDateShort(timelineResult.rangeStartIso)} and ${formatDateShort(timelineResult.rangeEndIso)}. Latest recorded activity was on ${formatDateShort(observedBounds.latestIso)}.`
                : 'No transaction records are available for this wallet.'
            }
            action={
              observedBounds ? (
                <button
                  type="button"
                  onClick={handleJumpToObserved}
                  className="rounded-lg bg-[#38BDF8] px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
                >
                  View Observed Activity Window
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          {/* Color Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#14B8A6]" />
                Normal Activity
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#F59E0B]" />
                Behavioral Anomaly
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#EF4444]" />
                Suspicious Indicator
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full border-2 border-white bg-[#38BDF8] dark:border-[#0B1120]" />
                Tx Count
              </span>
            </div>
            <span>Click any highlighted bar or marker to inspect event details</span>
          </div>

          {/* Recharts Visualization */}
          <div className="h-80 w-full rounded-xl border border-slate-200 bg-slate-50/40 p-3 dark:border-[#263449] dark:bg-[#111827]/70">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={timelineResult.buckets}
                margin={{ top: 16, right: 16, left: -8, bottom: 4 }}
                onClick={(state) => {
                  const activePayload = state?.activePayload as
                    | Array<{ payload: BehavioralTimelineBucket }>
                    | undefined;
                  const clickedBucket = activePayload?.[0]?.payload;
                  if (clickedBucket) {
                    handleSelectBucket(clickedBucket.bucketKey);
                  }
                }}
              >
                <defs>
                  <linearGradient id="intensityGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.02} />
                  </linearGradient>
                </defs>

                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={16}
                />

                {chartView === 'intensity' ? (
                  <YAxis
                    yAxisId="left"
                    domain={[0, 100]}
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                ) : (
                  <YAxis
                    yAxisId="left"
                    tick={{ fill: tickColor, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                )}

                <YAxis
                  yAxisId="right"
                  orientation="right"
                  allowDecimals={false}
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />

                <Tooltip
                  content={
                    <TimelineTooltip symbol={network.symbol} eventsByBucket={eventsByBucket} />
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />

                {chartView === 'overview' && (
                  <>
                    <Bar
                      yAxisId="left"
                      dataKey="volumeEth"
                      name={`Volume (${network.symbol})`}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                      className="cursor-pointer"
                    >
                      {timelineResult.buckets.map((bucket) => (
                        <Cell key={bucket.bucketKey} fill={getBarFillColor(bucket)} />
                      ))}
                    </Bar>
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="txCount"
                      name="Tx Count"
                      stroke="#38BDF8"
                      strokeWidth={2.2}
                      dot={{ r: 3, fill: '#38BDF8' }}
                      activeDot={{ r: 5 }}
                    />
                  </>
                )}

                {chartView === 'direction' && (
                  <>
                    <Bar
                      yAxisId="left"
                      dataKey="incomingEth"
                      name={`Incoming (${network.symbol})`}
                      fill="#22C55E"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="outgoingEth"
                      name={`Outgoing (${network.symbol})`}
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={22}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="txCount"
                      name="Tx Count"
                      stroke="#38BDF8"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#38BDF8' }}
                    />
                  </>
                )}

                {chartView === 'intensity' && (
                  <>
                    <Area
                      yAxisId="left"
                      type="monotone"
                      dataKey="activityIntensity"
                      name="Activity Intensity (0–100)"
                      stroke="#38BDF8"
                      strokeWidth={2}
                      fill="url(#intensityGradient)"
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="txCount"
                      name="Tx Count"
                      stroke="#14B8A6"
                      strokeWidth={2}
                      dot={{ r: 3, fill: '#14B8A6' }}
                    />
                  </>
                )}

                {/* Highlighted Event Markers on Anomalous / Suspicious Intervals */}
                {markerBuckets.map((bucket) => {
                  const yVal =
                    chartView === 'intensity'
                      ? bucket.activityIntensity
                      : chartView === 'direction'
                        ? Math.max(bucket.incomingEth, bucket.outgoingEth)
                        : bucket.volumeEth;
                  const dotColor = bucket.hasSuspicious
                    ? '#EF4444'
                    : SEVERITY_DOT_COLOR[bucket.maxSeverity ?? 'medium'];

                  return (
                    <ReferenceDot
                      key={`marker-${bucket.bucketKey}`}
                      yAxisId="left"
                      x={bucket.label}
                      y={yVal}
                      r={6}
                      fill={dotColor}
                      stroke={theme === 'dark' ? '#0B1120' : '#ffffff'}
                      strokeWidth={2}
                      onClick={() => handleSelectBucket(bucket.bucketKey)}
                    />
                  );
                })}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Highlighted Timeline Events Strip */}
          {timelineResult.events.length > 0 && (
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#94A3B8]">
                  <Flame className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Highlighted Timeline Events ({timelineResult.events.length})
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                  Select an event to inspect hashes, addresses &amp; detection reasoning
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {timelineResult.events.map((evt) => {
                  const isSelected = selectedEvent?.id === evt.id;
                  const isSuspicious = evt.classification === 'suspicious';
                  return (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={() => setSelectedEventId(isSelected ? null : evt.id)}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                        isSelected
                          ? 'border-[#38BDF8] bg-[#38BDF8]/10 ring-1 ring-[#38BDF8]/40'
                          : isSuspicious
                            ? 'border-red-500/30 bg-red-500/5 hover:border-red-500/60 dark:bg-red-500/10'
                            : 'border-slate-200 bg-slate-50 hover:border-amber-500/50 dark:border-[#263449] dark:bg-[#111827] dark:hover:border-amber-500/40'
                      }`}
                    >
                      <div className="flex w-full items-start justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isSuspicious
                              ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {isSuspicious ? (
                            <ShieldAlert className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {evt.typeLabel}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                          {formatEth(evt.amountEth, 2)} {network.symbol}
                        </span>
                      </div>

                      <p className="mt-2 line-clamp-2 text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                        {evt.title}
                      </p>
                      {TIMELINE_TO_MODEL_FEATURE[evt.type] && (
                        <p className="mt-1 font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
                          Related feature: {TIMELINE_TO_MODEL_FEATURE[evt.type]}
                        </p>
                      )}

                      <div className="mt-2 flex w-full items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDateTime(evt.timestamp)}
                        </span>
                        <span className="font-medium text-[#0284C7] dark:text-[#38BDF8]">
                          {isSelected ? 'Viewing' : 'Inspect'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Event Details Panel */}
          <AnimatePresence mode="wait">
            {selectedEvent && (
              <BehavioralEventDetailPanel
                key={selectedEvent.id}
                event={selectedEvent}
                chain={chain}
                isDemo={isDemo}
                onClose={() => setSelectedEventId(null)}
              />
            )}
          </AnimatePresence>
        </>
      )}

      {/* Behavioral Insights Panel */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#263449] dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#263449]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#38BDF8]" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Behavioral Insights
            </h3>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
            Dynamically derived from observed transactions in active filter
          </span>
        </div>

        <ul className="mt-3 space-y-2.5">
          {timelineResult.insights.map((item) => {
            const isSuspicious = item.classification === 'suspicious';
            const isAnomaly = item.classification === 'anomaly';
            const isNormal = item.classification === 'normal';

            return (
              <li
                key={item.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-[#263449] dark:bg-[#172033] sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2.5">
                  {isSuspicious ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                  ) : isAnomaly ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                  ) : isNormal ? (
                    <Activity className="mt-0.5 h-4 w-4 shrink-0 text-[#22C55E]" />
                  ) : (
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#38BDF8]" />
                  )}
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                      {item.message}
                    </p>
                    <p className="mt-0.5 leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                      {item.detail}
                    </p>
                  </div>
                </div>

                {item.relatedEventId && (
                  <button
                    type="button"
                    onClick={() => setSelectedEventId(item.relatedEventId ?? null)}
                    className="shrink-0 self-start rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] transition hover:bg-[#38BDF8]/20 dark:text-[#38BDF8] sm:self-center"
                  >
                    Inspect Event
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {/* Directional breakdown micro-footer */}
        {timelineResult.totalFilteredTx > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-500 dark:border-[#263449] dark:text-[#94A3B8]">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 text-[#22C55E]">
                <ArrowDownLeft className="h-3.5 w-3.5" />
                {timelineResult.buckets.reduce((s, b) => s + b.incomingCount, 0)} incoming
              </span>
              <span className="inline-flex items-center gap-1 text-[#F59E0B]">
                <ArrowUpRight className="h-3.5 w-3.5" />
                {timelineResult.buckets.reduce((s, b) => s + b.outgoingCount, 0)} outgoing
              </span>
            </div>
            <span>
              Single behavioral anomalies do not classify a wallet as fraudulent; review supporting evidence and counterparty context.
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
