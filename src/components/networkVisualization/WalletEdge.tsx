import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Hash,
  Layers,
  Link2,
} from 'lucide-react';
import { NetworkVizEdge } from '@/types/networkVisualization';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

export function formatEdgeVolume(edge: NetworkVizEdge): string {
  if (edge.mixedUnits) {
    return 'Mixed token units';
  }
  if (edge.volume !== null && edge.assetSymbol) {
    return `${edge.volume.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${edge.assetSymbol}`;
  }
  const entries = Object.entries(edge.volumeByAsset || {}).filter(([, v]) => v > 0);
  if (entries.length === 1) {
    return `${entries[0][1].toLocaleString(undefined, { maximumFractionDigits: 6 })} ${entries[0][0]}`;
  }
  if (entries.length > 1) {
    return 'Mixed token units';
  }
  return 'Not recorded';
}

interface WalletEdgeDetailsProps {
  edge: NetworkVizEdge;
  onSelectWallet?: (address: string) => void;
}

export function WalletEdgeDetails({ edge, onSelectWallet }: WalletEdgeDetailsProps) {
  const volumeEntries = Object.entries(edge.volumeByAsset || {}).filter(([, v]) => Number(v) > 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
            <Link2 className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Wallet Relationship
            </h3>
            <p className="text-[11px] capitalize text-slate-500 dark:text-slate-400">
              Direction: {edge.direction.replace('_', ' ')}
            </p>
          </div>
        </div>
        {edge.sharedRelationship && (
          <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-300">
            Shared
          </span>
        )}
      </div>

      {/* Source -> Target */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/70">
        <div className="space-y-2">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Source Wallet
            </p>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectWallet?.(edge.source)}
                className="truncate font-mono text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
              >
                {shortenAddress(edge.source)}
              </button>
              <CopyButton value={edge.source} label="Copy source address" />
            </div>
          </div>

          <div className="flex items-center justify-center text-slate-400">
            <ArrowRight className="h-4 w-4 rotate-90" />
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Destination Wallet
            </p>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectWallet?.(edge.target)}
                className="truncate font-mono text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400"
              >
                {shortenAddress(edge.target)}
              </button>
              <CopyButton value={edge.target} label="Copy destination address" />
            </div>
          </div>
        </div>
      </div>

      {/* Risk Association Warning */}
      {edge.riskAssociation && (
        <div className="rounded-xl border border-red-200/90 bg-red-50/80 p-3 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div>
              <p className="font-bold">High-Risk-Associated Connection</p>
              <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">
                {edge.riskAssociation.reason}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-[#1E2D47] dark:bg-[#131E34]">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase text-slate-400">
            <Layers className="h-3 w-3" /> Tx Count
          </p>
          <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white">
            {edge.transactionCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 dark:border-[#1E2D47] dark:bg-[#131E34]">
          <p className="text-[10px] font-semibold uppercase text-slate-400">
            Recorded Volume
          </p>
          <p className="mt-1 truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
            {formatEdgeVolume(edge)}
          </p>
        </div>
      </div>

      {/* Per-asset breakdown when multiple tokens exist */}
      {volumeEntries.length > 1 && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 dark:border-[#1E2D47] dark:bg-[#0D1526]/60">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Volume By Asset (Not Merged)
          </p>
          <div className="space-y-1">
            {volumeEntries.map(([symbol, amount]) => (
              <div key={symbol} className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">{symbol}</span>
                <span className="font-mono text-slate-900 dark:text-white">
                  {Number(amount).toLocaleString(undefined, { maximumFractionDigits: 6 })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Dates */}
      <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-white p-3 text-xs dark:border-[#1E2D47] dark:bg-[#131E34]">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <Calendar className="h-3 w-3" /> Interaction Window
        </p>
        <div className="flex items-center justify-between">
          <span className="text-slate-500 dark:text-slate-400">First seen</span>
          <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
            {edge.firstInteractionAt ? formatDateTime(edge.firstInteractionAt) : 'Unknown'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500 dark:text-slate-400">Latest</span>
          <span className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
            {edge.lastInteractionAt ? formatDateTime(edge.lastInteractionAt) : 'Unknown'}
          </span>
        </div>
      </div>

      {/* Transaction References */}
      {edge.txHashes && edge.txHashes.length > 0 && (
        <div className="space-y-1.5">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <Hash className="h-3 w-3" /> Transaction References ({edge.txHashes.length})
          </p>
          <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
            {edge.txHashes.slice(0, 10).map((hash) => (
              <div
                key={hash}
                className="flex items-center justify-between rounded-lg border border-slate-200/70 bg-slate-50 px-2.5 py-1.5 dark:border-[#1E2D47] dark:bg-[#0D1526]"
              >
                <span className="truncate font-mono text-[11px] text-slate-700 dark:text-slate-300">
                  {shortenAddress(hash, 10, 6)}
                </span>
                <CopyButton value={hash} label="Copy tx hash" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
