import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Filter,
  Globe,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  HeatmapDatePreset,
  HeatmapDirection,
  HeatmapFilterState,
  HeatmapInterval,
  HeatmapRiskFilter,
} from '@/types/riskHeatmap';
import { shortenAddress } from '@/utils/formatters';

interface HeatmapFiltersBarProps {
  filters: HeatmapFilterState;
  onChange: (next: HeatmapFilterState) => void;
  onReset: () => void;
  availableBlockchains: string[];
  availableAssets: string[];
  availableClusters: { clusterId: string; label: string; blockchain: string; walletCount: number }[];
  availableWallets: { walletAddress: string; blockchain: string; riskScore: number | null; riskCategory: string }[];
}

const DATE_PRESETS: { id: HeatmapDatePreset; label: string }[] = [
  { id: 'all', label: 'All History' },
  { id: '24h', label: 'Last 24h' },
  { id: '7d', label: 'Last 7d' },
  { id: '30d', label: 'Last 30d' },
  { id: '90d', label: 'Last 90d' },
  { id: 'custom', label: 'Custom' },
];

const INTERVALS: { id: HeatmapInterval; label: string }[] = [
  { id: 'hour', label: 'Hourly' },
  { id: 'day', label: 'Daily' },
  { id: 'week', label: 'Weekly' },
  { id: 'month', label: 'Monthly' },
];

const TIMEZONES = ['UTC', 'Asia/Kolkata', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Tokyo'];

export function countHeatmapActiveFilters(f: HeatmapFilterState): number {
  let count = 0;
  if (f.datePreset !== 'all') count += 1;
  if (f.blockchain !== 'all') count += 1;
  if (f.riskCategory !== 'all') count += 1;
  if (f.direction !== 'all') count += 1;
  if (f.unusualOnly) count += 1;
  if (f.asset !== 'ALL') count += 1;
  if (f.minAmount.trim() !== '' || f.maxAmount.trim() !== '') count += 1;
  if (f.wallets.length > 0) count += 1;
  if (f.clusterIds.length > 0) count += 1;
  if (f.search.trim() !== '') count += 1;
  return count;
}

export function HeatmapFiltersBar({
  filters,
  onChange,
  onReset,
  availableBlockchains,
  availableAssets,
  availableClusters,
  availableWallets,
}: HeatmapFiltersBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [walletDraft, setWalletDraft] = useState('');

  const activeCount = countHeatmapActiveFilters(filters);

  const update = <K extends keyof HeatmapFilterState>(key: K, value: HeatmapFilterState[K]) => {
    onChange({ ...filters, [key]: value });
  };

  const toggleWallet = (addr: string) => {
    const lower = addr.trim().toLowerCase();
    if (!lower) return;
    const exists = filters.wallets.includes(lower);
    update(
      'wallets',
      exists ? filters.wallets.filter((w) => w !== lower) : [...filters.wallets, lower]
    );
  };

  const toggleCluster = (clusterId: string) => {
    const exists = filters.clusterIds.includes(clusterId);
    update(
      'clusterIds',
      exists ? filters.clusterIds.filter((c) => c !== clusterId) : [...filters.clusterIds, clusterId]
    );
  };

  const addWalletDraft = () => {
    const cleaned = walletDraft.trim().toLowerCase();
    if (!cleaned) return;
    if (!filters.wallets.includes(cleaned)) {
      update('wallets', [...filters.wallets, cleaned]);
    }
    setWalletDraft('');
  };

  const chainOptions = Array.from(
    new Set(['ethereum', 'polygon', 'arbitrum', 'bsc', ...availableBlockchains])
  );

  return (
    <div className="wra-card p-4">
      {/* Primary Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
            <Filter className="h-3.5 w-3.5 text-amber-500" />
            Filters
            {activeCount > 0 && (
              <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                {activeCount}
              </span>
            )}
          </span>

          {/* Date Preset Pills */}
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-50/90 p-1 dark:border-[#1E2D47] dark:bg-[#0D1526]">
            {DATE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => update('datePreset', preset.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  filters.datePreset === preset.id
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1A2640] dark:hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Interval Selector */}
          <select
            aria-label="Time interval"
            value={filters.interval}
            onChange={(e) => update('interval', e.target.value as HeatmapInterval)}
            className="wra-select py-1.5 text-[11px]"
          >
            {INTERVALS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label} Grid
              </option>
            ))}
          </select>

          {/* Timezone Selector */}
          <div className="flex items-center gap-1 rounded-xl border border-slate-300/90 bg-white px-2.5 py-1.5 dark:border-[#263654] dark:bg-[#0D1526]">
            <Globe className="h-3.5 w-3.5 text-slate-400" />
            <select
              aria-label="Display timezone"
              value={filters.timezone}
              onChange={(e) => update('timezone', e.target.value)}
              className="bg-transparent text-[11px] font-medium text-slate-800 focus:outline-none dark:text-slate-200"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz} className="bg-white dark:bg-[#0D1526]">
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="wra-btn-secondary px-3 py-1.5 text-[11px]"
          >
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {expanded ? 'Hide Advanced' : 'More Filters'}
          </button>

          {activeCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
            >
              <RotateCcw className="h-3 w-3" />
              Clear All
            </button>
          )}
        </div>
      </div>

      {/* Custom Date Range */}
      {filters.datePreset === 'custom' && (
        <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-slate-200/70 pt-3 dark:border-[#1E2D47]">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Start Date
            </label>
            <input
              type="date"
              value={filters.startDate}
              onChange={(e) => update('startDate', e.target.value)}
              className="wra-input py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              End Date
            </label>
            <input
              type="date"
              value={filters.endDate}
              onChange={(e) => update('endDate', e.target.value)}
              className="wra-input py-1.5 text-xs"
            />
          </div>
        </div>
      )}

      {/* Secondary Quick Filters */}
      <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => update('search', e.target.value)}
            placeholder="Search wallet or tx hash..."
            aria-label="Search wallet or transaction hash"
            className="wra-input py-1.5 pl-8 text-xs"
          />
        </div>

        <select
          aria-label="Blockchain filter"
          value={filters.blockchain}
          onChange={(e) => update('blockchain', e.target.value)}
          className="wra-select py-1.5 text-xs"
        >
          <option value="all">All Blockchains</option>
          {chainOptions.map((c) => (
            <option key={c} value={c}>
              {c.charAt(0).toUpperCase() + c.slice(1)}
            </option>
          ))}
        </select>

        <select
          aria-label="Risk category filter"
          value={filters.riskCategory}
          onChange={(e) => update('riskCategory', e.target.value as HeatmapRiskFilter)}
          className="wra-select py-1.5 text-xs"
        >
          <option value="all">All Risk Categories</option>
          <option value="Low">Low Risk</option>
          <option value="Medium">Medium Risk</option>
          <option value="High">High Risk</option>
          <option value="Critical">Critical Risk</option>
          <option value="Unavailable">Unavailable / Unknown</option>
        </select>

        <select
          aria-label="Activity direction filter"
          value={filters.unusualOnly ? 'unusual' : filters.direction}
          onChange={(e) => {
            const val = e.target.value;
            if (val === 'unusual') {
              onChange({ ...filters, unusualOnly: true, direction: 'all' });
            } else {
              onChange({ ...filters, unusualOnly: false, direction: val as HeatmapDirection });
            }
          }}
          className="wra-select py-1.5 text-xs"
        >
          <option value="all">All Activity</option>
          <option value="incoming">Incoming Only</option>
          <option value="outgoing">Outgoing Only</option>
          <option value="unusual">Unusual Activity Only</option>
        </select>

        <select
          aria-label="Asset filter"
          value={filters.asset}
          onChange={(e) => update('asset', e.target.value)}
          className="wra-select py-1.5 text-xs"
        >
          <option value="ALL">All Assets (Separated)</option>
          {availableAssets.map((sym) => (
            <option key={sym} value={sym}>
              {sym}
            </option>
          ))}
        </select>
      </div>

      {/* Expandable Advanced Filters */}
      {expanded && (
        <div className="mt-3.5 space-y-3 border-t border-slate-200/70 pt-3.5 dark:border-[#1E2D47]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Min Amount
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={filters.minAmount}
                onChange={(e) => update('minAmount', e.target.value)}
                placeholder="e.g. 0.5"
                className="wra-input py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Max Amount
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={filters.maxAmount}
                onChange={(e) => update('maxAmount', e.target.value)}
                placeholder="e.g. 100"
                className="wra-input py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Add Wallet Address Filter (Multi-Select)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={walletDraft}
                  onChange={(e) => setWalletDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addWalletDraft();
                    }
                  }}
                  placeholder="0x... address and press Enter"
                  className="wra-input flex-1 py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={addWalletDraft}
                  className="wra-btn-secondary shrink-0 px-3 py-1.5 text-xs"
                >
                  Add
                </button>
              </div>
            </div>
          </div>

          {availableWallets.length > 0 && (
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Analyzed Wallets
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableWallets.slice(0, 14).map((w) => {
                  const selected = filters.wallets.includes(w.walletAddress.toLowerCase());
                  return (
                    <button
                      key={`${w.blockchain}-${w.walletAddress}`}
                      type="button"
                      onClick={() => toggleWallet(w.walletAddress)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
                        selected
                          ? 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-400/60 dark:bg-amber-500/20 dark:text-amber-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-amber-300 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300'
                      }`}
                    >
                      <span>{shortenAddress(w.walletAddress, 6, 4)}</span>
                      {w.riskScore !== null && <span className="opacity-70">({w.riskScore})</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {availableClusters.length > 0 && (
            <div>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Relationship Clusters (Multi-Select / Compare)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableClusters.map((c) => {
                  const selected = filters.clusterIds.includes(c.clusterId);
                  return (
                    <button
                      key={c.clusterId}
                      type="button"
                      onClick={() => toggleCluster(c.clusterId)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                        selected
                          ? 'border-purple-400 bg-purple-100 text-purple-900 dark:border-purple-400/60 dark:bg-purple-500/20 dark:text-purple-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-purple-300 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300'
                      }`}
                    >
                      <span>{c.clusterId}</span>
                      <span className="opacity-70">({c.walletCount} wallets)</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Selected Chips */}
      {(filters.wallets.length > 0 || filters.clusterIds.length > 0) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {filters.wallets.map((w) => (
            <span
              key={w}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
            >
              Wallet: {shortenAddress(w, 6, 4)}
              <button type="button" onClick={() => toggleWallet(w)} aria-label={`Remove wallet ${w}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {filters.clusterIds.map((c) => (
            <span
              key={c}
              className="inline-flex items-center gap-1 rounded-full border border-purple-300 bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-900 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-200"
            >
              Cluster: {c}
              <button type="button" onClick={() => toggleCluster(c)} aria-label={`Remove cluster ${c}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
