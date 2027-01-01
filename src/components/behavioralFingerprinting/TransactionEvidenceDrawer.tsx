import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  ExternalLink,
  X,
} from 'lucide-react';
import { BlockchainNetworkId } from '@/types/wallet';
import {
  BehavioralDeviationRecord,
  CounterpartyRecord,
} from '@/types/behavioralFingerprinting';
import { CopyButton } from '@/components/common/CopyButton';
import { formatDateTime, shortenAddress } from '@/utils/formatters';
import { getNetworkMeta } from '@/utils/validators';

export type EvidenceDrawerTarget =
  | { type: 'deviation'; record: BehavioralDeviationRecord }
  | { type: 'counterparty'; record: CounterpartyRecord }
  | null;

interface TransactionEvidenceDrawerProps {
  target: EvidenceDrawerTarget;
  walletAddress: string;
  blockchain: BlockchainNetworkId;
  onClose: () => void;
}

export function TransactionEvidenceDrawer({
  target,
  walletAddress,
  blockchain,
  onClose,
}: TransactionEvidenceDrawerProps) {
  if (!target) return null;
  const network = getNetworkMeta(blockchain);
  const volumeByAsset =
    target.type === 'counterparty' && Array.isArray(target.record.volumeByAsset)
      ? target.record.volumeByAsset
      : [];
  const txHashes =
    target.type === 'deviation'
      ? Array.isArray(target.record.supportingTxHashes)
        ? target.record.supportingTxHashes
        : []
      : Array.isArray(target.record.relatedTxHashes)
        ? target.record.relatedTxHashes
        : [];
  const timelineHref =
    target.type === 'deviation'
      ? `/transaction-timeline/${encodeURIComponent(walletAddress)}?chain=${encodeURIComponent(blockchain)}&version=${encodeURIComponent(String(target.record.fingerprintVersion || 1))}${txHashes[0] ? `&tx=${encodeURIComponent(txHashes[0])}` : ''}`
      : `/transaction-timeline/${encodeURIComponent(walletAddress)}?chain=${encodeURIComponent(blockchain)}${txHashes[0] ? `&tx=${encodeURIComponent(txHashes[0])}` : ''}`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Transaction Evidence Drawer"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-[#1E2D47] dark:bg-[#0D1526]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-5 dark:border-[#1E2D47]">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              {target.type === 'deviation' ? 'Deviation Evidence' : 'Counterparty Detail'}
            </p>
            <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
              {target.type === 'deviation'
                ? target.record.title
                : target.record.label || shortenAddress(target.record.walletAddress, 8, 6)}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#1A2640] dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {target.type === 'counterparty' && (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#1E2D47] dark:bg-[#131E34]">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Counterparty Address
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="break-all font-mono text-xs font-semibold text-slate-900 dark:text-white">
                    {target.record.walletAddress}
                  </span>
                  <CopyButton value={target.record.walletAddress} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Total Interactions</p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-900 dark:text-white">
                    {target.record.txCount}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Direction Split</p>
                  <div className="mt-1 flex items-center gap-3 font-mono text-xs font-bold">
                    <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                      <ArrowDownLeft className="h-3.5 w-3.5" />
                      {target.record.incomingCount}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                      <ArrowUpRight className="h-3.5 w-3.5" />
                      {target.record.outgoingCount}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">First Observed</p>
                  <p className="mt-1 text-slate-800 dark:text-slate-200">
                    {target.record.firstInteractionDate
                      ? formatDateTime(target.record.firstInteractionDate)
                      : 'Unavailable'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47] dark:bg-[#131E34]">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Last Observed</p>
                  <p className="mt-1 text-slate-800 dark:text-slate-200">
                    {target.record.lastInteractionDate
                      ? formatDateTime(target.record.lastInteractionDate)
                      : 'Unavailable'}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Observed Volume (Separated by Asset)
                </h4>
                {volumeByAsset.length === 0 ? (
                  <p className="text-slate-500">No numeric transfer values available.</p>
                ) : (
                  <div className="space-y-2">
                    {volumeByAsset.map((v) => (
                      <div
                        key={v.asset}
                        className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-[#1E2D47] dark:bg-[#131E34]"
                      >
                        <div>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">{v.asset}</span>
                          <span className="ml-2 text-[10px] text-slate-500">
                            {v.assetType.toUpperCase()} · {v.txCount} tx
                          </span>
                        </div>
                        <div className="text-right font-mono">
                          <p className="font-bold text-slate-900 dark:text-white">{v.totalVolume.toFixed(4)} {v.asset}</p>
                          <p className="text-[10px] text-slate-500">
                            In: {v.incomingVolume.toFixed(3)} · Out: {v.outgoingVolume.toFixed(3)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <p className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/30 dark:text-amber-200">
                A shared or repeated counterparty is an observed behavioral pattern, not proof of common ownership or coordination.
              </p>
            </>
          )}

          {target.type === 'deviation' && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#1E2D47] dark:bg-[#131E34]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    {target.record.detectionId}
                  </span>
                  <span className="rounded-full border border-slate-300 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:border-slate-600 dark:text-slate-300">
                    {target.record.methodology.replace('_', ' ')}
                  </span>
                </div>
                <p className="mt-2 leading-relaxed text-slate-700 dark:text-slate-300">
                  {target.record.explanation}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47]">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Historical Baseline</p>
                  <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-white">
                    {String(target.record.historicalValue ?? 'Unavailable')}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3 dark:border-[#1E2D47]">
                  <p className="text-[10px] font-semibold uppercase text-slate-500">Current Observed</p>
                  <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-white">
                    {String(target.record.currentValue ?? 'Unavailable')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Supporting Transaction Hashes */}
          <div>
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Supporting Transaction Hashes ({txHashes.length})
            </h4>
            <div className="space-y-1.5">
              {txHashes.map((hash) => (
                <div
                  key={hash}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 font-mono text-[11px] dark:border-[#1E2D47] dark:bg-[#131E34]"
                >
                  <span className="truncate text-slate-800 dark:text-slate-200">{hash}</span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <CopyButton value={hash} />
                    <a
                      href={`${network.explorerBaseUrl}/tx/${hash}`}
                      target="_blank"
                      rel="noreferrer"
                      title="View on block explorer"
                      className="text-slate-400 hover:text-amber-600 dark:hover:text-amber-400"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ))}
              {txHashes.length === 0 && (
                <p className="text-slate-500">No transaction hash references attached.</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-200 p-4 dark:border-[#1E2D47]">
          <Link
            to={timelineHref}
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Open in Transaction Timeline
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E2D47] dark:text-slate-200 dark:hover:bg-[#1A2640]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
