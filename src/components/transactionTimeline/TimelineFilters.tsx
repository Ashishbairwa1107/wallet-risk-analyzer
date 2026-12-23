import {
  ArrowDownUp,
  Calendar,
  Filter,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import {
  TimelineAvailableAsset,
  TimelineDirectionFilter,
  TimelineRangePreset,
  TimelineSortOrder,
  TimelineStatusFilter,
} from '@/types/transactionTimeline';

export interface TimelineFilterState {
  range: TimelineRangePreset;
  startDate: string;
  endDate: string;
  minAmount: string;
  maxAmount: string;
  direction: TimelineDirectionFilter;
  status: TimelineStatusFilter;
  asset: string;
  search: string;
  suspiciousOnly: boolean;
  sortOrder: TimelineSortOrder;
}

interface TimelineFiltersProps {
  filters: TimelineFilterState;
  availableAssets: TimelineAvailableAsset[];
  onChange: (patch: Partial<TimelineFilterState>) => void;
  onClear: () => void;
  disabled?: boolean;
}

const DATE_PRESETS: { id: TimelineRangePreset; label: string }[] = [
  { id: 'all', label: 'All History' },
  { id: '24h', label: 'Last 24h' },
  { id: '7d', label: 'Last 7d' },
  { id: '30d', label: 'Last 30d' },
  { id: 'custom', label: 'Custom Range' },
];

export function countActiveFilters(filters: TimelineFilterState): number {
  let count = 0;
  if (filters.range !== 'all') count += 1;
  if (filters.startDate) count += 1;
  if (filters.endDate) count += 1;
  if (filters.minAmount !== '') count += 1;
  if (filters.maxAmount !== '') count += 1;
  if (filters.direction !== 'all') count += 1;
  if (filters.status !== 'all') count += 1;
  if (filters.asset !== 'ALL') count += 1;
  if (filters.search.trim() !== '') count += 1;
  if (filters.suspiciousOnly) count += 1;
  return count;
}

export function TimelineFilters({
  filters,
  availableAssets,
  onChange,
  onClear,
  disabled = false,
}: TimelineFiltersProps) {
  const activeCount = countActiveFilters(filters);

  return (
    <div className="wra-card space-y-4 p-4 sm:p-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Filter className="h-3.5 w-3.5" />
          </span>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Timeline Filters
          </h3>
          {activeCount > 0 && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
              {activeCount} active
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              onChange({ sortOrder: filters.sortOrder === 'desc' ? 'asc' : 'desc' })
            }
            className="wra-btn-secondary"
            title="Toggle chronological sort order"
          >
            <ArrowDownUp className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            {filters.sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
          </button>

          {activeCount > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={onClear}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Date Range Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Calendar className="h-3.5 w-3.5" />
          Period:
        </span>
        {DATE_PRESETS.map((preset) => {
          const active = filters.range === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (preset.id === 'custom') {
                  onChange({ range: 'custom' });
                } else {
                  onChange({ range: preset.id, startDate: '', endDate: '' });
                }
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                active
                  ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-sm'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-300 hover:bg-amber-50/70 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300 dark:hover:border-amber-500/40'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Custom Date Inputs */}
      {filters.range === 'custom' && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-200/70 bg-amber-50/50 p-3 dark:border-amber-500/20 dark:bg-amber-950/15 sm:grid-cols-2">
          <div>
            <label
              htmlFor="tl-start-date"
              className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
            >
              Start Date
            </label>
            <input
              id="tl-start-date"
              type="date"
              disabled={disabled}
              value={filters.startDate}
              max={filters.endDate || undefined}
              onChange={(e) => onChange({ startDate: e.target.value, range: 'custom' })}
              className="wra-input"
            />
          </div>
          <div>
            <label
              htmlFor="tl-end-date"
              className="mb-1 block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
            >
              End Date
            </label>
            <input
              id="tl-end-date"
              type="date"
              disabled={disabled}
              value={filters.endDate}
              min={filters.startDate || undefined}
              onChange={(e) => onChange({ endDate: e.target.value, range: 'custom' })}
              className="wra-input"
            />
          </div>
        </div>
      )}

      {/* Attribute Filters Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
        {/* Search */}
        <div className="relative lg:col-span-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            disabled={disabled}
            value={filters.search}
            onChange={(e) => onChange({ search: e.target.value })}
            placeholder="Hash, sender, receiver..."
            aria-label="Search timeline transactions"
            className="wra-input pl-8 font-mono"
          />
        </div>

        {/* Direction */}
        <div className="lg:col-span-2">
          <select
            disabled={disabled}
            value={filters.direction}
            onChange={(e) =>
              onChange({ direction: e.target.value as TimelineDirectionFilter })
            }
            aria-label="Filter by transaction direction"
            className="wra-select w-full"
          >
            <option value="all">All Directions</option>
            <option value="incoming">Incoming Only</option>
            <option value="outgoing">Outgoing Only</option>
          </select>
        </div>

        {/* Asset */}
        <div className="lg:col-span-2">
          <select
            disabled={disabled}
            value={filters.asset}
            onChange={(e) => onChange({ asset: e.target.value })}
            aria-label="Filter by asset or token"
            className="wra-select w-full"
          >
            <option value="ALL">All Assets</option>
            {availableAssets.map((asset) => (
              <option key={asset.symbol} value={asset.symbol}>
                {asset.symbol} ({asset.count})
              </option>
            ))}
          </select>
        </div>

        {/* Status */}
        <div className="lg:col-span-1">
          <select
            disabled={disabled}
            value={filters.status}
            onChange={(e) =>
              onChange({ status: e.target.value as TimelineStatusFilter })
            }
            aria-label="Filter by transaction status"
            className="wra-select w-full px-2"
          >
            <option value="all">Status</option>
            <option value="confirmed">Confirmed</option>
            <option value="failed">Failed</option>
            <option value="unavailable">Unknown</option>
          </select>
        </div>

        {/* Min Amount */}
        <div className="lg:col-span-1">
          <input
            type="number"
            min="0"
            step="any"
            disabled={disabled}
            value={filters.minAmount}
            onChange={(e) => onChange({ minAmount: e.target.value })}
            placeholder="Min"
            aria-label="Minimum transaction amount"
            className="wra-input tabular-nums"
          />
        </div>

        {/* Max Amount */}
        <div className="lg:col-span-1">
          <input
            type="number"
            min="0"
            step="any"
            disabled={disabled}
            value={filters.maxAmount}
            onChange={(e) => onChange({ maxAmount: e.target.value })}
            placeholder="Max"
            aria-label="Maximum transaction amount"
            className="wra-input tabular-nums"
          />
        </div>

        {/* Suspicious Only Toggle */}
        <div className="lg:col-span-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange({ suspiciousOnly: !filters.suspiciousOnly })}
            className={`inline-flex h-full w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
              filters.suspiciousOnly
                ? 'border-red-500/50 bg-red-500/15 text-red-700 dark:text-red-300'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-red-300 hover:text-red-700 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300 dark:hover:border-red-500/40'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {filters.suspiciousOnly ? 'Flagged / Unusual' : 'All Activity'}
          </button>
        </div>
      </div>
    </div>
  );
}
