import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Calendar,
  GitCompare,
  History,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AnalysisHistoryItem,
  BlockchainNetworkId,
  WatchlistEntry,
} from '@/types/wallet';
import { ComparisonWalletInput } from '@/types/walletComparison';
import { RiskBadge } from '@/components/common/RiskBadge';
import { formatDateShort, shortenAddress } from '@/utils/formatters';
import {
  getNetworkMeta,
  SUPPORTED_NETWORKS,
  validateWalletAddress,
} from '@/utils/validators';

interface WalletSelectorProps {
  selectedWallets: ComparisonWalletInput[];
  onAddWallet: (wallet: ComparisonWalletInput) => string | null;
  onRemoveWallet: (address: string) => void;
  onClearAll: () => void;
  historyItems: AnalysisHistoryItem[];
  watchlistItems: WatchlistEntry[];
  loadingSources?: boolean;
  startDate: string;
  endDate: string;
  onStartDateChange: (val: string) => void;
  onEndDateChange: (val: string) => void;
  onCompare: () => void;
  comparing?: boolean;
  onLoadSample?: () => void;
}

const WALLET_PILL_COLORS = [
  'border-blue-300 bg-blue-50/90 text-blue-900 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-200',
  'border-purple-300 bg-purple-50/90 text-purple-900 dark:border-purple-500/40 dark:bg-purple-500/15 dark:text-purple-200',
  'border-cyan-300 bg-cyan-50/90 text-cyan-900 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200',
  'border-amber-300 bg-amber-50/90 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200',
];

export function WalletSelector({
  selectedWallets,
  onAddWallet,
  onRemoveWallet,
  onClearAll,
  historyItems,
  watchlistItems,
  loadingSources = false,
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  onCompare,
  comparing = false,
  onLoadSample,
}: WalletSelectorProps) {
  const [sourceTab, setSourceTab] = useState<'history' | 'watchlist' | 'manual'>('history');
  const [searchQuery, setSearchQuery] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [manualNetwork, setManualNetwork] = useState<BlockchainNetworkId>('ethereum');
  const [selectionError, setSelectionError] = useState<string | null>(null);

  const lockedNetwork =
    selectedWallets.length > 0 ? selectedWallets[0].network : null;

  const selectedAddressSet = useMemo(
    () => new Set(selectedWallets.map((w) => w.address.toLowerCase())),
    [selectedWallets]
  );

  // Deduplicate history items by (address, chain) keeping latest analysis
  const uniqueHistory = useMemo(() => {
    const map = new Map<string, AnalysisHistoryItem>();
    for (const item of historyItems) {
      const key = `${item.walletAddress.toLowerCase()}:${item.chain}`;
      const existing = map.get(key);
      if (
        !existing ||
        new Date(item.analyzedAt).getTime() > new Date(existing.analyzedAt).getTime()
      ) {
        map.set(key, item);
      }
    }
    const q = searchQuery.trim().toLowerCase();
    return Array.from(map.values()).filter((item) => {
      if (!q) return true;
      return (
        item.walletAddress.toLowerCase().includes(q) ||
        item.chain.toLowerCase().includes(q) ||
        item.riskCategory.toLowerCase().includes(q)
      );
    });
  }, [historyItems, searchQuery]);

  const filteredWatchlist = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return watchlistItems.filter((item) => {
      if (item.addressType === 'contract') return false;
      if (!q) return true;
      return (
        item.walletAddress.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.blockchain.toLowerCase().includes(q)
      );
    });
  }, [watchlistItems, searchQuery]);

  const attemptAdd = (candidate: ComparisonWalletInput) => {
    setSelectionError(null);
    const err = onAddWallet(candidate);
    if (err) {
      setSelectionError(err);
      return false;
    }
    return true;
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualAddress.trim();
    const validation = validateWalletAddress(trimmed, manualNetwork);
    if (!validation.valid) {
      setSelectionError(validation.error ?? 'Invalid wallet address.');
      return;
    }
    const ok = attemptAdd({
      address: trimmed.toLowerCase(),
      network: manualNetwork,
      source: 'manual',
    });
    if (ok) {
      setManualAddress('');
    }
  };

  const canCompare = selectedWallets.length >= 2 && selectedWallets.length <= 4;

  return (
    <section className="wra-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            Select Wallets to Compare (2–4)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Choose from previous analysis history, Watchlist, or enter an address manually.
            {lockedNetwork && (
              <span className="ml-1 font-semibold text-amber-600 dark:text-amber-400">
                Network locked to {getNetworkMeta(lockedNetwork).name}.
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onLoadSample && (
            <button
              type="button"
              onClick={() => {
                setSelectionError(null);
                onLoadSample();
              }}
              className="wra-btn-secondary text-xs"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Load Sample Wallets
            </button>
          )}
          {selectedWallets.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectionError(null);
                onClearAll();
              }}
              className="wra-btn-secondary text-xs text-red-600 hover:text-red-700 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear ({selectedWallets.length})
            </button>
          )}
        </div>
      </div>

      {/* Selected Wallet Chips */}
      <div className="mt-4">
        {selectedWallets.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-4 text-center text-xs text-slate-500 dark:border-[#263654] dark:bg-[#0D1526]/70 dark:text-slate-400">
            No wallets selected yet. Pick 2 to 4 wallets below to start comparing.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {selectedWallets.map((w, idx) => {
              const netMeta = getNetworkMeta(w.network);
              return (
                <div
                  key={w.address}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs ${
                    WALLET_PILL_COLORS[idx % WALLET_PILL_COLORS.length]
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold">Wallet {idx + 1}</span>
                      <span className="rounded-md bg-white/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase dark:bg-slate-900/50">
                        {netMeta.symbol}
                      </span>
                      {w.source && (
                        <span className="text-[10px] opacity-75 capitalize">· {w.source}</span>
                      )}
                    </div>
                    <p
                      className="mt-0.5 truncate font-mono text-[11px] font-semibold"
                      title={w.address}
                    >
                      {w.label ? `${w.label} (${shortenAddress(w.address)})` : shortenAddress(w.address)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectionError(null);
                      onRemoveWallet(w.address);
                    }}
                    aria-label={`Remove wallet ${w.address}`}
                    className="rounded-lg p-1 transition hover:bg-black/10 dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectionError && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-300/80 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{selectionError}</span>
        </div>
      )}

      {/* Source Tabs + Search */}
      <div className="mt-5 flex flex-col justify-between gap-3 border-t border-slate-200/80 pt-4 dark:border-[#1E2D47] md:flex-row md:items-center">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/90 p-1 text-xs dark:border-[#263654] dark:bg-[#0D1526]">
          <button
            type="button"
            onClick={() => setSourceTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              sourceTab === 'history'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#192642] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Analysis History ({uniqueHistory.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('watchlist')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              sourceTab === 'watchlist'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#192642] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Watchlist ({filteredWatchlist.length})
          </button>
          <button
            type="button"
            onClick={() => setSourceTab('manual')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold transition ${
              sourceTab === 'manual'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-[#192642] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            Manual Address
          </button>
        </div>

        {sourceTab !== 'manual' && (
          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search address, label, or risk..."
              className="wra-input pl-8 text-xs"
            />
          </div>
        )}
      </div>

      {/* Picker Content */}
      <div className="mt-3">
        {sourceTab === 'history' && (
          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-[#1E2D47]">
            {loadingSources ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Loading analysis history...
              </div>
            ) : uniqueHistory.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No analyzed wallets match your filter. Use Manual Address to add any wallet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-[#1E2D47]">
                {uniqueHistory.map((item) => {
                  const isAdded = selectedAddressSet.has(item.walletAddress.toLowerCase());
                  const incompatible =
                    lockedNetwork !== null && lockedNetwork !== item.chain;
                  return (
                    <div
                      key={`${item.analysisId}-${item.walletAddress}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-slate-50/80 dark:hover:bg-[#192642]/50"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {shortenAddress(item.walletAddress, 8, 6)}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                          {item.chain}
                        </span>
                        <RiskBadge category={item.riskCategory} score={item.riskScore} size="sm" />
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.totalTransactions} tx · {formatDateShort(item.analyzedAt)}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isAdded || selectedWallets.length >= 4 || incompatible}
                        onClick={() =>
                          attemptAdd({
                            address: item.walletAddress.toLowerCase(),
                            network: item.chain,
                            analysisId: item.analysisId,
                            source: 'history',
                          })
                        }
                        title={
                          incompatible
                            ? `Incompatible network (${item.chain} vs ${lockedNetwork})`
                            : undefined
                        }
                        className="wra-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        {isAdded ? 'Selected' : incompatible ? 'Different Network' : '+ Add'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {sourceTab === 'watchlist' && (
          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200/80 dark:border-[#1E2D47]">
            {loadingSources ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Loading watchlist...
              </div>
            ) : filteredWatchlist.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No matching Watchlist wallets found.
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-[#1E2D47]">
                {filteredWatchlist.map((entry) => {
                  const isAdded = selectedAddressSet.has(entry.walletAddress.toLowerCase());
                  const incompatible =
                    lockedNetwork !== null && lockedNetwork !== entry.blockchain;
                  return (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-slate-50/80 dark:hover:bg-[#192642]/50"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                        {entry.label && (
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {entry.label}
                          </span>
                        )}
                        <span className="font-mono text-slate-700 dark:text-slate-300">
                          {shortenAddress(entry.walletAddress, 8, 6)}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-[#0D1526] dark:text-slate-300">
                          {entry.blockchain}
                        </span>
                        {entry.latestRiskCategory && typeof entry.latestRiskScore === 'number' ? (
                          <RiskBadge
                            category={entry.latestRiskCategory}
                            score={entry.latestRiskScore}
                            size="sm"
                          />
                        ) : (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400">
                            Not Analyzed
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isAdded || selectedWallets.length >= 4 || incompatible}
                        onClick={() =>
                          attemptAdd({
                            address: entry.walletAddress.toLowerCase(),
                            network: entry.blockchain,
                            analysisId: entry.latestAnalysisId,
                            label: entry.label || undefined,
                            source: 'watchlist',
                          })
                        }
                        className="wra-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        {isAdded ? 'Selected' : incompatible ? 'Different Network' : '+ Add'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {sourceTab === 'manual' && (
          <form
            onSubmit={handleManualAdd}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-[#1E2D47] dark:bg-[#0D1526]/70 sm:grid-cols-12"
          >
            <div className="sm:col-span-6">
              <label
                htmlFor="manual-wallet-input"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Wallet Address
              </label>
              <input
                id="manual-wallet-input"
                type="text"
                value={manualAddress}
                onChange={(e) => setManualAddress(e.target.value)}
                placeholder="0x..."
                spellCheck={false}
                className="wra-input font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="manual-network-select"
                className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Blockchain Network
              </label>
              <select
                id="manual-network-select"
                value={manualNetwork}
                onChange={(e) => setManualNetwork(e.target.value as BlockchainNetworkId)}
                className="wra-select w-full text-xs"
              >
                {SUPPORTED_NETWORKS.map((net) => (
                  <option key={net.id} value={net.id}>
                    {net.name} ({net.symbol})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end sm:col-span-2">
              <button
                type="submit"
                disabled={selectedWallets.length >= 4}
                className="wra-btn-secondary w-full py-2 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Wallet
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Date Filters & Compare CTA */}
      <div className="mt-4 flex flex-col justify-between gap-3 border-t border-slate-200/80 pt-4 dark:border-[#1E2D47] lg:flex-row lg:items-end">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="compare-start-date"
              className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              <Calendar className="h-3 w-3" />
              Start Date (Optional)
            </label>
            <input
              id="compare-start-date"
              type="date"
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="wra-input w-40 py-1.5 text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="compare-end-date"
              className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              <Calendar className="h-3 w-3" />
              End Date (Optional)
            </label>
            <input
              id="compare-end-date"
              type="date"
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="wra-input w-40 py-1.5 text-xs"
            />
          </div>

          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                onStartDateChange('');
                onEndDateChange('');
              }}
              className="wra-btn-secondary py-1.5 text-xs"
            >
              Reset Dates
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onCompare}
          disabled={!canCompare || comparing}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FFC400] to-[#FF9F00] px-5 py-2.5 text-xs font-bold text-slate-950 shadow-sm transition hover:brightness-105 disabled:pointer-events-none disabled:opacity-50"
        >
          <GitCompare className="h-4 w-4" />
          {comparing
            ? 'Comparing Wallets...'
            : `Compare ${selectedWallets.length >= 2 ? `${selectedWallets.length} ` : ''}Wallets`}
        </button>
      </div>
    </section>
  );
}
