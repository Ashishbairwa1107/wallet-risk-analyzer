import { ArrowDownLeft, ArrowUpRight, AlertTriangle, ExternalLink, Hash } from 'lucide-react';
import { TransactionEvidenceCardItem } from '@/types/aiInvestigation';
import { formatDateTime, shortenAddress } from '@/utils/formatters';

interface TransactionEvidenceCardProps {
  tx: TransactionEvidenceCardItem;
  onInspect: (tx: TransactionEvidenceCardItem) => void;
}

export function TransactionEvidenceCard({ tx, onInspect }: TransactionEvidenceCardProps) {
  const isIncoming = tx.direction === 'incoming';

  return (
    <button
      type="button"
      onClick={() => onInspect(tx)}
      className="group w-full rounded-xl border border-slate-200/90 bg-slate-50/75 p-3 text-left transition-all hover:border-amber-400 hover:bg-amber-50/50 hover:shadow-sm dark:border-[#263654] dark:bg-[#0D1526]/90 dark:hover:border-amber-400/60 dark:hover:bg-amber-500/10"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
              isIncoming
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-orange-500/15 text-orange-700 dark:text-orange-300'
            }`}
          >
            {isIncoming ? (
              <ArrowDownLeft className="h-3 w-3" />
            ) : (
              <ArrowUpRight className="h-3 w-3" />
            )}
            {tx.direction}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
            <Hash className="h-3 w-3 text-amber-500" />
            {shortenAddress(tx.transactionHash, 8, 6)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
            {Number(tx.value || 0).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 6,
            })}{' '}
            {tx.assetSymbol}
          </span>
          <ExternalLink className="h-3 w-3 text-slate-400 transition group-hover:text-amber-600 dark:group-hover:text-amber-400" />
        </div>
      </div>

      <div className="mt-2 grid grid-cols-1 gap-1 text-[11px] text-slate-600 dark:text-slate-400 sm:grid-cols-2">
        <div className="truncate font-mono">
          From: <span className="text-slate-800 dark:text-slate-200">{shortenAddress(tx.fromAddress, 7, 5)}</span>
        </div>
        <div className="truncate font-mono">
          To: <span className="text-slate-800 dark:text-slate-200">{shortenAddress(tx.toAddress, 7, 5)}</span>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <span className="text-slate-500 dark:text-slate-400">
          {tx.timestamp ? formatDateTime(tx.timestamp) : 'Timestamp unavailable'}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {tx.riskIndicator && (
            <span className="inline-flex items-center gap-1 rounded-full border border-red-300/70 bg-red-500/10 px-2 py-0.5 font-semibold text-red-700 dark:border-red-500/30 dark:text-red-300">
              <AlertTriangle className="h-2.5 w-2.5" />
              {tx.riskIndicator}
            </span>
          )}
          {tx.evidenceRefId && (
            <span className="rounded-md bg-amber-100/90 px-1.5 py-0.5 font-mono font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
              {shortenAddress(tx.evidenceRefId, 9, 5)}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
