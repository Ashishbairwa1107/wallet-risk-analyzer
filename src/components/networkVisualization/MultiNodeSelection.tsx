import {
  BookmarkPlus,
  Briefcase,
  GitCompare,
  Network,
  Sparkles,
  X,
} from 'lucide-react';
import { CommonCounterpartyGroup } from '@/types/networkVisualization';
import { WalletNodeBadge } from './WalletNode';

interface MultiNodeSelectionProps {
  selectedIds: string[];
  highlightBetweenOnly: boolean;
  commonCounterparties: CommonCounterpartyGroup[];
  showCommonPanel: boolean;
  onCompareSelected: () => void;
  onToggleCommonCounterparties: () => void;
  onToggleHighlightBetween: () => void;
  onAddSelectedToWatchlist: () => void;
  onAddSelectedToCase: () => void;
  onClearSelection: () => void;
  onSelectWallet: (address: string) => void;
}

export function MultiNodeSelection({
  selectedIds,
  highlightBetweenOnly,
  commonCounterparties,
  showCommonPanel,
  onCompareSelected,
  onToggleCommonCounterparties,
  onToggleHighlightBetween,
  onAddSelectedToWatchlist,
  onAddSelectedToCase,
  onClearSelection,
  onSelectWallet,
}: MultiNodeSelectionProps) {
  if (selectedIds.length < 2) return null;

  const canCompare = selectedIds.length >= 2 && selectedIds.length <= 4;

  return (
    <div className="border-b border-amber-200/90 bg-gradient-to-r from-amber-50/95 via-yellow-50/70 to-white px-3 py-2.5 dark:border-amber-500/30 dark:from-amber-950/35 dark:via-[#131E34] dark:to-[#131E34]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-amber-400 px-2 font-mono text-xs font-extrabold text-slate-950 shadow-sm">
            {selectedIds.length}
          </span>
          <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Wallets Selected
          </span>
          <span className="hidden text-[10px] text-slate-500 dark:text-slate-400 sm:inline">
            (Ctrl/Cmd + Click or drag box)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onCompareSelected}
            disabled={!canCompare}
            title={
              canCompare
                ? 'Open selected wallets in Wallet Comparison'
                : 'Wallet Comparison supports 2 to 4 wallets'
            }
            className="inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-sky-500/40"
          >
            <GitCompare className="h-3.5 w-3.5" />
            Compare ({selectedIds.length})
          </button>

          <button
            type="button"
            onClick={onToggleCommonCounterparties}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              showCommonPanel
                ? 'border-purple-400 bg-purple-100 text-purple-800 dark:border-purple-500/50 dark:bg-purple-500/20 dark:text-purple-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200'
            }`}
          >
            <Network className="h-3.5 w-3.5" />
            Common Counterparties ({commonCounterparties.length})
          </button>

          <button
            type="button"
            onClick={onToggleHighlightBetween}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
              highlightBetweenOnly
                ? 'border-amber-500 bg-amber-400 text-slate-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Highlight Links
          </button>

          <button
            type="button"
            onClick={onAddSelectedToWatchlist}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            Watchlist
          </button>

          <button
            type="button"
            onClick={onAddSelectedToCase}
            className="inline-flex items-center gap-1 rounded-lg border border-pink-200 bg-pink-50 px-2.5 py-1 text-[11px] font-semibold text-pink-700 transition hover:bg-pink-100 dark:border-pink-500/30 dark:bg-pink-500/15 dark:text-pink-300"
          >
            <Briefcase className="h-3.5 w-3.5" />
            Add to Case
          </button>

          <button
            type="button"
            onClick={onClearSelection}
            title="Clear selection"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-red-50 hover:text-red-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-300"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Common Counterparties Drawer */}
      {showCommonPanel && (
        <div className="mt-2.5 rounded-xl border border-purple-200/80 bg-white p-2.5 dark:border-purple-500/30 dark:bg-[#0D1526]">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-300">
            Shared Counterparties Across Loaded Graph
          </p>
          {commonCounterparties.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              No common counterparties observed among the selected wallets in the currently loaded graph.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {commonCounterparties.map((cp) => (
                <button
                  key={cp.address}
                  type="button"
                  onClick={() => onSelectWallet(cp.address)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] transition hover:border-purple-400 hover:bg-purple-50 dark:border-[#263654] dark:bg-[#131E34] dark:hover:border-purple-500/50"
                >
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {cp.shortAddress}
                  </span>
                  <WalletNodeBadge category={cp.riskCategory} score={cp.riskScore} compact />
                  <span className="text-[10px] text-slate-500">
                    {cp.connectedSelectedWallets.length} shared · {cp.totalSharedTransactions} tx
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
