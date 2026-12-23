import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { TimelineTransaction } from '@/types/transactionTimeline';
import { CopyButton } from '@/components/common/CopyButton';
import { Pagination } from '@/components/common/Pagination';
import { formatDateTime, formatEth, shortenAddress } from '@/utils/formatters';

interface TransactionTimelineListProps {
  transactions: TimelineTransaction[];
  totalItems: number;
  page: number;
  pageSize: number;
  selectedTxId: string | null;
  onPageChange: (page: number) => void;
  onOpenDetails: (tx: TimelineTransaction) => void;
}

const STATUS_BADGE: Record<string, string> = {
  confirmed:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  failed:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300',
  unavailable:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400',
};

function getLocalTimezoneLabel(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  } catch {
    return 'Local';
  }
}

export function TransactionTimelineList({
  transactions,
  totalItems,
  page,
  pageSize,
  selectedTxId,
  onPageChange,
  onOpenDetails,
}: TransactionTimelineListProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const timezoneLabel = getLocalTimezoneLabel();

  return (
    <div className="wra-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-5 py-4 dark:border-[#1E2D47]">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Chronological Transaction Timeline
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Timestamps displayed in your timezone ({timezoneLabel})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Incoming
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500" />
            Outgoing
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            Flagged / Unusual
          </span>
        </div>
      </div>

      {/* Vertical Timeline Spine */}
      <div className="relative px-4 py-5 sm:px-6">
        <div
          aria-hidden="true"
          className="absolute bottom-5 left-8 top-5 w-0.5 bg-slate-200 dark:bg-[#1E2D47] sm:left-10"
        />

        <div className="space-y-4">
          {transactions.map((tx) => {
            const isIncoming = tx.direction === 'incoming';
            const hasRisk = tx.flaggedCounterparty || tx.riskIndicators.length > 0;
            const isExpanded = expandedId === tx.id;
            const isSelected = selectedTxId === tx.id;

            return (
              <div key={tx.id} className="relative pl-10 sm:pl-12">
                {/* Spine Marker */}
                <span
                  aria-hidden="true"
                  className={`absolute left-1.5 top-4 flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white dark:ring-[#131E34] ${
                    hasRisk
                      ? 'bg-red-500 text-white'
                      : isIncoming
                        ? 'bg-emerald-500 text-white'
                        : 'bg-orange-500 text-white'
                  }`}
                >
                  {isIncoming ? (
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  )}
                </span>

                {/* Event Card */}
                <div
                  className={`rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? 'border-amber-400 bg-amber-50/40 shadow-sm dark:border-amber-500/60 dark:bg-amber-950/15'
                      : hasRisk
                        ? 'border-red-200/90 bg-white hover:border-red-300 dark:border-red-500/25 dark:bg-[#0D1526]/80 dark:hover:border-red-500/45'
                        : 'border-slate-200/90 bg-white hover:border-amber-300 dark:border-[#1E2D47] dark:bg-[#0D1526]/65 dark:hover:border-amber-500/35'
                  }`}
                >
                  {/* Top Summary Row */}
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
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

                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${STATUS_BADGE[tx.status] || STATUS_BADGE.unavailable}`}
                        >
                          {tx.status}
                        </span>

                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300">
                          {tx.assetType === 'erc20' ? `ERC-20 · ${tx.assetSymbol}` : tx.assetSymbol}
                        </span>

                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {tx.timestamp ? formatDateTime(tx.timestamp) : 'Timestamp unavailable'}
                        </span>
                      </div>

                      {/* Hash & Block Row */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400">Tx:</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {shortenAddress(tx.transactionHash, 10, 8)}
                          </span>
                          <CopyButton
                            value={tx.transactionHash}
                            label="Copy transaction hash"
                            toastMessage="Transaction hash copied"
                            className="p-1"
                          />
                        </div>

                        <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <Layers className="h-3 w-3" />
                          {tx.blockNumber !== null ? (
                            <span className="font-mono tabular-nums">
                              Block #{tx.blockNumber.toLocaleString()}
                            </span>
                          ) : (
                            <span>Block unavailable</span>
                          )}
                        </div>
                      </div>

                      {/* Sender -> Receiver */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <span className="text-slate-400">From:</span>
                          <span>{tx.fromAddress ? shortenAddress(tx.fromAddress, 6, 4) : 'Unavailable'}</span>
                        </span>
                        <span className="text-slate-400">→</span>
                        <span className="inline-flex items-center gap-1">
                          <span className="text-slate-400">To:</span>
                          <span>{tx.toAddress ? shortenAddress(tx.toAddress, 6, 4) : 'Unavailable'}</span>
                        </span>
                      </div>

                      {/* Risk / Anomaly Indicator Chips */}
                      {tx.riskIndicators.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {tx.riskIndicators.map((ind, idx) => (
                            <span
                              key={`${ind.type}-${idx}`}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                                ind.severity === 'critical'
                                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300'
                                  : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                              }`}
                            >
                              {ind.severity === 'critical' ? (
                                <ShieldAlert className="h-3 w-3" />
                              ) : (
                                <AlertTriangle className="h-3 w-3" />
                              )}
                              {ind.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Right Amount & Action Buttons */}
                    <div className="flex shrink-0 flex-row items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-[#1E2D47] lg:flex-col lg:items-end lg:border-t-0 lg:pt-0">
                      <div className="lg:text-right">
                        <p
                          className={`text-base font-extrabold tabular-nums ${
                            isIncoming
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-orange-600 dark:text-orange-400'
                          }`}
                        >
                          {isIncoming ? '+' : '-'}
                          {formatEth(tx.amount, 6)}{' '}
                          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {tx.assetSymbol}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : tx.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-[#263654] dark:bg-[#131E34] dark:text-slate-300 dark:hover:bg-[#1A2640]"
                        >
                          {isExpanded ? (
                            <>
                              Less <ChevronUp className="h-3 w-3" />
                            </>
                          ) : (
                            <>
                              Expand <ChevronDown className="h-3 w-3" />
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenDetails(tx)}
                          className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-slate-950 transition hover:bg-amber-400"
                        >
                          <Eye className="h-3 w-3" />
                          Details
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expandable Inline Details */}
                  {isExpanded && (
                    <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-3 text-xs dark:border-[#1E2D47]">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-[#263654] dark:bg-[#131E34]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                              Full Sender Address
                            </span>
                            {tx.fromAddress && (
                              <CopyButton
                                value={tx.fromAddress}
                                label="Copy sender address"
                                toastMessage="Sender address copied"
                                className="p-1"
                              />
                            )}
                          </div>
                          <p className="mt-1 break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                            {tx.fromAddress || 'Unavailable'}
                          </p>
                        </div>

                        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-[#263654] dark:bg-[#131E34]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                              Full Receiver Address
                            </span>
                            {tx.toAddress && (
                              <CopyButton
                                value={tx.toAddress}
                                label="Copy receiver address"
                                toastMessage="Receiver address copied"
                                className="p-1"
                              />
                            )}
                          </div>
                          <p className="mt-1 break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                            {tx.toAddress || 'Unavailable'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <div className="flex flex-wrap items-center gap-3">
                          <span>UTC: {tx.timestamp || 'Unavailable'}</span>
                          {tx.isContractDeployment && (
                            <span className="rounded bg-blue-500/10 px-1.5 py-0.5 font-semibold text-blue-700 dark:text-sky-300">
                              Contract Deployment
                            </span>
                          )}
                          {tx.isContractInteraction && !tx.isContractDeployment && (
                            <span className="rounded bg-cyan-500/10 px-1.5 py-0.5 font-semibold text-cyan-700 dark:text-cyan-300">
                              Contract Interaction
                            </span>
                          )}
                        </div>

                        {tx.explorerUrl && (
                          <a
                            href={tx.explorerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline dark:text-sky-400"
                          >
                            Explorer <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Pagination
        currentPage={page}
        totalItems={totalItems}
        pageSize={pageSize}
        onPageChange={onPageChange}
      />
    </div>
  );
}
