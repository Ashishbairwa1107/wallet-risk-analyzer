import { ExternalLink, Info, Share2 } from 'lucide-react';
import { SharedIntermediary } from '@/types/multiHopInvestigation';
import { RiskBadge } from '@/components/common/RiskBadge';
import { CopyButton } from '@/components/common/CopyButton';

interface SharedIntermediaryPanelProps {
  intermediaries: SharedIntermediary[];
  highlightedIntermediary: string | null;
  onHighlightIntermediary: (address: string | null) => void;
}

export function SharedIntermediaryPanel({
  intermediaries,
  highlightedIntermediary,
  onHighlightIntermediary,
}: SharedIntermediaryPanelProps) {
  return (
    <div className="wra-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-3.5 dark:border-[#1E2D47]">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300">
            <Share2 className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Shared Intermediary Detection ({intermediaries.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Wallets appearing across two or more discovered paths (excluding source & destination).
            </p>
          </div>
        </div>
        {highlightedIntermediary && (
          <button
            type="button"
            onClick={() => onHighlightIntermediary(null)}
            className="wra-btn-secondary py-1 text-[11px]"
          >
            Clear Highlight
          </button>
        )}
      </div>

      {intermediaries.length === 0 ? (
        <p className="px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          No intermediary wallet appeared across multiple discovered paths in the current results.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2">
          {intermediaries.map((item) => {
            const active = highlightedIntermediary === item.address;
            return (
              <div
                key={item.address}
                onClick={() => onHighlightIntermediary(active ? null : item.address)}
                className={`cursor-pointer rounded-xl border p-3.5 transition ${
                  active
                    ? 'border-purple-500 bg-purple-50/70 ring-1 ring-purple-400 dark:border-purple-400 dark:bg-purple-500/10'
                    : 'border-slate-200/80 bg-white hover:border-purple-300 dark:border-[#263654] dark:bg-[#0D1526] dark:hover:border-purple-500/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {item.shortAddress}
                      </span>
                      <CopyButton value={item.address} label="Copy wallet address" />
                      {item.explorerUrl && (
                        <a
                          href={item.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-slate-400 hover:text-blue-600"
                          title="Open in block explorer"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                      Present in {item.pathCount} path(s): {item.pathIds.join(', ')}
                    </p>
                  </div>

                  {item.riskCategory !== 'Unknown' ? (
                    <RiskBadge category={item.riskCategory} />
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-700/60 dark:text-slate-300">
                      Unknown Risk
                    </span>
                  )}
                </div>

                <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center text-[10px] dark:bg-[#131E34]">
                  <div>
                    <p className="text-slate-400">Connected Txs</p>
                    <p className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                      {item.transactionCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Incoming</p>
                    <p className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {item.incomingCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">Outgoing</p>
                    <p className="font-mono text-xs font-bold text-orange-600 dark:text-orange-400">
                      {item.outgoingCount}
                    </p>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap gap-1">
                  {item.supportingEvidenceIds.slice(0, 6).map((evId) => (
                    <span
                      key={evId}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-[#1A2640] dark:text-slate-300"
                    >
                      {evId}
                    </span>
                  ))}
                  {item.supportingEvidenceIds.length > 6 && (
                    <span className="text-[10px] text-slate-400">
                      +{item.supportingEvidenceIds.length - 6} more
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-start gap-2 border-t border-slate-200/80 bg-purple-50/50 px-5 py-2.5 text-[11px] text-purple-900 dark:border-[#1E2D47] dark:bg-purple-950/20 dark:text-purple-200">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-purple-600 dark:text-purple-400" />
        <span>
          Shared intermediary detection is a graph relationship observation only. It does not prove
          common ownership, coordinated activity, or suspicious intent.
        </span>
      </div>
    </div>
  );
}
