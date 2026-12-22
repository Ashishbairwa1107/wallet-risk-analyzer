import React from 'react';
import {
  AlertCircle,
  Calendar,
  Eraser,
  Play,
  RotateCcw,
  Square,
  Wallet,
} from 'lucide-react';
import { BlockchainSelector } from '@/components/wallet/BlockchainSelector';
import { WalletInput } from '@/components/wallet/WalletInput';
import { HopDepthSelector } from './HopDepthSelector';
import { TimeRangePreset } from '@/types/multiHopInvestigation';
import { AnalysisHistoryItem, BlockchainNetworkId } from '@/types/wallet';
import { shortenAddress } from '@/utils/formatters';

interface InvestigationConfigPanelProps {
  sourceWallet: string;
  destinationWallet: string;
  network: BlockchainNetworkId;
  maxHops: number;
  timeRangePreset: TimeRangePreset;
  startDate: string;
  endDate: string;
  minimumValue: string;
  chronologicalOnly: boolean;
  isRunning: boolean;
  recentWallets: AnalysisHistoryItem[];
  sourceError?: string;
  destError?: string;
  filterError?: string;
  onSourceChange: (value: string) => void;
  onDestinationChange: (value: string) => void;
  onNetworkChange: (network: BlockchainNetworkId) => void;
  onMaxHopsChange: (hops: number) => void;
  onPresetChange: (preset: TimeRangePreset) => void;
  onStartDateChange: (value: string) => void;
  onEndDateChange: (value: string) => void;
  onMinimumValueChange: (value: string) => void;
  onChronologicalOnlyChange: (checked: boolean) => void;
  onStart: () => void;
  onCancel: () => void;
  onClearFilters: () => void;
  onReset: () => void;
}

const PRESETS: { id: TimeRangePreset; label: string }[] = [
  { id: 'all', label: 'All Available' },
  { id: '24h', label: 'Last 24h' },
  { id: '7d', label: 'Last 7d' },
  { id: '30d', label: 'Last 30d' },
  { id: 'custom', label: 'Custom Range' },
];

export function InvestigationConfigPanel({
  sourceWallet,
  destinationWallet,
  network,
  maxHops,
  timeRangePreset,
  startDate,
  endDate,
  minimumValue,
  chronologicalOnly,
  isRunning,
  recentWallets,
  sourceError,
  destError,
  filterError,
  onSourceChange,
  onDestinationChange,
  onNetworkChange,
  onMaxHopsChange,
  onPresetChange,
  onStartDateChange,
  onEndDateChange,
  onMinimumValueChange,
  onChronologicalOnlyChange,
  onStart,
  onCancel,
  onClearFilters,
  onReset,
}: InvestigationConfigPanelProps) {
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRunning) onStart();
  };

  const uniqueRecent = recentWallets
    .filter((item, idx, arr) => arr.findIndex((x) => x.walletAddress === item.walletAddress) === idx)
    .slice(0, 8);

  return (
    <form onSubmit={handleSubmit} className="wra-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/20 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
            <Wallet className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              A. Investigation Configuration
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Define source & destination wallets on a single blockchain network to discover connecting paths.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300">
          Single-Chain Graph Traversal
        </span>
      </div>

      {/* Wallets + Network */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <WalletInput
            label="Source Wallet Address"
            value={sourceWallet}
            onChange={onSourceChange}
            error={sourceError}
            placeholder="0x... (starting address)"
            disabled={isRunning}
          />
          {uniqueRecent.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-medium text-slate-400">Recent:</span>
              {uniqueRecent.slice(0, 3).map((w) => (
                <button
                  key={`src-${w.walletAddress}`}
                  type="button"
                  disabled={isRunning}
                  onClick={() => onSourceChange(w.walletAddress)}
                  className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 transition hover:bg-amber-100 hover:text-amber-900 dark:bg-[#1A2640] dark:text-slate-300 dark:hover:bg-amber-500/20 dark:hover:text-amber-300"
                >
                  {shortenAddress(w.walletAddress)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4">
          <WalletInput
            label="Destination Wallet Address"
            value={destinationWallet}
            onChange={onDestinationChange}
            error={destError}
            placeholder="0x... (target address)"
            disabled={isRunning}
          />
          {uniqueRecent.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-medium text-slate-400">Recent:</span>
              {uniqueRecent.slice(0, 3).map((w) => (
                <button
                  key={`dst-${w.walletAddress}`}
                  type="button"
                  disabled={isRunning}
                  onClick={() => onDestinationChange(w.walletAddress)}
                  className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 transition hover:bg-amber-100 hover:text-amber-900 dark:bg-[#1A2640] dark:text-slate-300 dark:hover:bg-amber-500/20 dark:hover:text-amber-300"
                >
                  {shortenAddress(w.walletAddress)}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4">
          <BlockchainSelector
            value={network}
            onChange={onNetworkChange}
            disabled={isRunning}
          />
        </div>
      </div>

      {/* Hop depth + Time Range + Min Value */}
      <div className="mt-5 grid grid-cols-1 gap-5 border-t border-slate-200/70 pt-4 dark:border-[#1E2D47] lg:grid-cols-12">
        <div className="lg:col-span-5">
          <HopDepthSelector value={maxHops} onChange={onMaxHopsChange} disabled={isRunning} />
        </div>

        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Calendar className="h-3.5 w-3.5 text-blue-500" />
              Time-Based Path Filter (UTC)
            </label>
            <div className="flex flex-wrap gap-1">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isRunning}
                  onClick={() => onPresetChange(preset.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    timeRangePreset === preset.id
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#1A2640] dark:text-slate-300 dark:hover:bg-[#243456]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Start Date (UTC)
              </label>
              <input
                type="date"
                value={startDate}
                disabled={isRunning}
                onChange={(e) => {
                  onPresetChange('custom');
                  onStartDateChange(e.target.value);
                }}
                className="wra-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                End Date (UTC)
              </label>
              <input
                type="date"
                value={endDate}
                disabled={isRunning}
                onChange={(e) => {
                  onPresetChange('custom');
                  onEndDateChange(e.target.value);
                }}
                className="wra-input"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Min Value (per asset unit)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={minimumValue}
                disabled={isRunning}
                onChange={(e) => onMinimumValueChange(e.target.value)}
                placeholder="0.0 (optional)"
                className="wra-input"
              />
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={chronologicalOnly}
              disabled={isRunning}
              onChange={(e) => onChronologicalOnlyChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Show only chronologically ordered paths (hop timestamps non-decreasing in UTC)
          </label>
        </div>
      </div>

      {filterError && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{filterError}</span>
        </div>
      )}

      {/* Action Controls */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-4 dark:border-[#1E2D47]">
        <div className="flex flex-wrap items-center gap-2">
          {!isRunning ? (
            <button type="submit" className="wra-btn-primary px-5 py-2.5">
              <Play className="h-4 w-4" />
              Start Investigation
            </button>
          ) : (
            <button type="button" onClick={onCancel} className="wra-btn-danger px-5 py-2.5">
              <Square className="h-3.5 w-3.5 fill-current" />
              Cancel Investigation
            </button>
          )}

          <button
            type="button"
            onClick={onClearFilters}
            disabled={isRunning}
            className="wra-btn-secondary"
          >
            <Eraser className="h-3.5 w-3.5" />
            Clear Filters
          </button>

          <button
            type="button"
            onClick={onReset}
            disabled={isRunning}
            className="wra-btn-secondary"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Investigation
          </button>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Cross-chain path stitching is disabled unless a verified bridge tracer exists.
        </p>
      </div>
    </form>
  );
}
