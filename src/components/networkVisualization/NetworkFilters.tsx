import { Filter, RotateCcw } from 'lucide-react';
import {
  EdgeDirectionFilter,
  NetworkCluster,
  NetworkFilterState,
  NetworkRiskCategory,
} from '@/types/networkVisualization';

interface NetworkFiltersProps {
  filters: NetworkFilterState;
  clusters: NetworkCluster[];
  onChange: (next: NetworkFilterState) => void;
  onReset: () => void;
}

const ALL_RISK_CATEGORIES: NetworkRiskCategory[] = [
  'Low',
  'Medium',
  'High',
  'Critical',
  'Unknown',
];

const RISK_CHIP_STYLES: Record<NetworkRiskCategory, { active: string; inactive: string }> = {
  Low: {
    active: 'border-emerald-400 bg-emerald-100 text-emerald-800 dark:border-emerald-500/60 dark:bg-emerald-500/20 dark:text-emerald-300',
    inactive: 'border-slate-200 bg-white text-slate-500 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400',
  },
  Medium: {
    active: 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/20 dark:text-amber-300',
    inactive: 'border-slate-200 bg-white text-slate-500 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400',
  },
  High: {
    active: 'border-red-400 bg-red-100 text-red-800 dark:border-red-500/60 dark:bg-red-500/20 dark:text-red-300',
    inactive: 'border-slate-200 bg-white text-slate-500 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400',
  },
  Critical: {
    active: 'border-rose-500 bg-rose-100 text-rose-900 dark:border-rose-500/60 dark:bg-rose-500/25 dark:text-rose-200',
    inactive: 'border-slate-200 bg-white text-slate-500 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400',
  },
  Unknown: {
    active: 'border-slate-400 bg-slate-200 text-slate-800 dark:border-slate-500 dark:bg-slate-600/40 dark:text-slate-200',
    inactive: 'border-slate-200 bg-white text-slate-500 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400',
  },
};

export function NetworkFilters({
  filters,
  clusters,
  onChange,
  onReset,
}: NetworkFiltersProps) {
  const toggleRisk = (cat: NetworkRiskCategory) => {
    const exists = filters.riskCategories.includes(cat);
    const next = exists
      ? filters.riskCategories.filter((c) => c !== cat)
      : [...filters.riskCategories, cat];
    onChange({ ...filters, riskCategories: next });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
          <Filter className="h-3.5 w-3.5 text-blue-500" />
          Graph Filters
        </span>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-sky-400"
        >
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
      </div>

      {/* Risk Category */}
      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Risk Categories
        </p>
        <div className="flex flex-wrap gap-1">
          {ALL_RISK_CATEGORIES.map((cat) => {
            const active = filters.riskCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleRisk(cat)}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                  active ? RISK_CHIP_STYLES[cat].active : RISK_CHIP_STYLES[cat].inactive
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Direction */}
      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Connection Direction
        </p>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { value: 'all', label: 'All' },
              { value: 'incoming', label: 'Incoming' },
              { value: 'outgoing', label: 'Outgoing' },
            ] as Array<{ value: EdgeDirectionFilter; label: string }>
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange({ ...filters, direction: opt.value })}
              className={`rounded-lg border py-1 text-[10px] font-semibold transition ${
                filters.direction === opt.value
                  ? 'border-blue-400 bg-blue-50 text-blue-700 dark:border-sky-500/50 dark:bg-sky-500/15 dark:text-sky-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Min Transaction Count */}
      <div>
        <div className="mb-1 flex items-center justify-between text-[10px]">
          <span className="font-semibold uppercase tracking-wider text-slate-400">
            Min Tx Count
          </span>
          <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
            {filters.minTxCount}
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={10}
          value={filters.minTxCount}
          onChange={(e) => onChange({ ...filters, minTxCount: Number(e.target.value) })}
          className="w-full accent-amber-500"
        />
      </div>

      {/* Cluster Membership Filter */}
      {clusters.length > 0 && (
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Cluster Membership
          </p>
          <select
            value={filters.clusterId}
            onChange={(e) => onChange({ ...filters, clusterId: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-700 outline-none focus:border-blue-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
          >
            <option value="">All Wallets</option>
            {clusters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} ({c.nodeCount})
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Date Range */}
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
            From
          </label>
          <input
            type="date"
            value={filters.startDate}
            onChange={(e) => onChange({ ...filters, startDate: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-blue-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
          />
        </div>
        <div>
          <label className="mb-0.5 block text-[10px] font-semibold uppercase text-slate-400">
            To
          </label>
          <input
            type="date"
            value={filters.endDate}
            onChange={(e) => onChange({ ...filters, endDate: e.target.value })}
            className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700 outline-none focus:border-blue-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200"
          />
        </div>
      </div>
    </div>
  );
}
